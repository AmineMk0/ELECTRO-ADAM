<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Order;
use App\Models\Product;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class GuestOrderTest extends TestCase
{
    private Product $product;

    protected function setUp(): void
    {
        parent::setUp();
        if (getenv('ORDER_TEST_MYSQL') === '1') {
            $env = \Dotenv\Dotenv::parse(file_get_contents(base_path('.env')));
            $connection = $env['DB_CONNECTION'];
            $this->assertContains($connection, ['mysql', 'mariadb']);
            foreach (['host'=>'DB_HOST','port'=>'DB_PORT','database'=>'DB_DATABASE','username'=>'DB_USERNAME','password'=>'DB_PASSWORD'] as $key=>$name) {
                config(["database.connections.$connection.$key" => $env[$name] ?? '']);
            }
            config(['database.default' => $connection]);
            DB::purge($connection);
            DB::beginTransaction();
            // Exercise a real catalogue row. All test orders and stock changes roll back.
            $this->product = Product::where('is_active', true)->where('stock', '>=', 2)->lockForUpdate()->firstOrFail();
        } else {
            $this->assertSame(':memory:', config('database.connections.sqlite.database'));
            $this->artisan('migrate', ['--force' => true])->assertSuccessful();
            DB::beginTransaction();
            $this->product = Product::create(['name' => 'Isolated test product', 'slug' => 'isolated-order-test',
                'reference' => 'ORDER-TEST', 'brand' => 'Test', 'category_id' => Category::firstOrFail()->id,
                'price' => '125.99', 'promotional_price' => '100.25', 'stock' => 100, 'is_active' => true]);
        }
        $this->withHeader('Origin', 'http://127.0.0.1:5173');
    }

    protected function tearDown(): void { DB::rollBack(); parent::tearDown(); }

    private function payload(): array
    {
        return ['product_id' => $this->product->id, 'name' => 'اختبار تقني غير تجاري', 'phone' => '06 12 34 56 78',
            'city' => 'الرباط', 'neighborhood' => 'حي الرياض', 'quantity' => 2, 'submission_id' => (string) Str::uuid()];
    }

    public function test_guest_order_is_stored_with_server_prices_and_visible_to_admin_only(): void
    {
        $payload = $this->payload();
        $stock = $this->product->stock;
        $price = $this->product->promotional_price ?? $this->product->price;
        $response = $this->postJson('/api/v1/orders', $payload + ['unit_price' => '0.01', 'total' => '0.01', 'status' => 'delivered'])
            ->assertCreated()->assertJsonStructure(['message', 'data' => ['id']]);
        $id = $response->json('data.id');
        $order = Order::findOrFail($id);
        $this->assertSame($price, $order->unit_price);
        $this->assertEquals((float) $price * 2, (float) $order->total);
        $this->assertDatabaseHas('orders', ['id' => $id, 'product_id' => $this->product->id,
            'product_name' => $this->product->name, 'customer_name' => $payload['name'], 'phone' => '0612345678',
            'city' => $payload['city'], 'neighborhood' => $payload['neighborhood'], 'quantity' => 2, 'status' => 'new']);
        $this->assertSame($stock, $this->product->fresh()->stock);
        $this->assertArrayNotHasKey('customer', $response->json('data'));
        $this->postJson('/api/v1/orders', $payload)->assertOk()->assertJsonPath('data.id', $id);
        $this->assertSame(1, Order::where('submission_id', $payload['submission_id'])->count());
        $this->assertSame($stock, $this->product->fresh()->stock);
        $this->postJson('/api/v1/orders', array_replace($payload, ['quantity' => 1]))->assertConflict();
        $this->getJson('/api/v1/admin/orders')->assertUnauthorized();
        $this->postJson("/api/v1/admin/orders/$id/status", ['status' => 'confirmed'])->assertUnauthorized();
        $user = new User(['name' => 'Transactional admin', 'email' => Str::uuid().'@example.test', 'password' => Str::random(30)]);
        $user->role = 'user'; $user->save(); $this->actingAs($user, 'web');
        $this->getJson('/api/v1/admin/orders')->assertForbidden();
        $user->role = 'admin'; $user->save(); $this->actingAs($user, 'web');
        $this->getJson('/api/v1/admin/orders')->assertOk()->assertJsonPath('data.0.id', $id)
            ->assertJsonPath('data.0.customer.neighborhood', $payload['neighborhood'])
            ->assertJsonPath('data.0.items.0.id', $this->product->id);
        $this->postJson("/api/v1/admin/orders/$id/status", ['status' => 'cancelled'])->assertOk()->assertJsonPath('data.status', 'cancelled');
        $this->assertSame($stock, $this->product->fresh()->stock);
        $this->postJson("/api/v1/admin/orders/$id/status", ['status' => 'cancelled'])->assertOk();
        $this->assertSame($stock, $this->product->fresh()->stock);
        $this->postJson("/api/v1/admin/orders/$id/status", ['status' => 'confirmed'])->assertOk();
        $this->assertSame($stock - 2, $this->product->fresh()->stock);
        $this->postJson("/api/v1/admin/orders/$id/status", ['status' => 'bad'])->assertUnprocessable();
    }

    public function test_invalid_customer_product_and_stock_do_not_create_orders(): void
    {
        $before = Order::count(); $payload = $this->payload();
        foreach (['name' => '', 'phone' => '0512345678', 'city' => '', 'neighborhood' => '', 'quantity' => 100, 'product_id' => 999999999] as $field => $value) {
            $this->postJson('/api/v1/orders', array_replace($payload, [$field => $value]))->assertUnprocessable();
        }
        $this->product->update(['stock' => 1]);
        $this->postJson('/api/v1/orders', $payload)->assertUnprocessable()->assertJsonValidationErrors('quantity');
        $this->product->update(['is_active' => false]);
        $this->postJson('/api/v1/orders', $payload)->assertUnprocessable()->assertJsonValidationErrors('product_id');
        $this->assertSame($before, Order::count());
    }

    public function test_cors_preflight_allows_frontend_and_rejects_other_origins(): void
    {
        $this->options('/api/v1/orders', [], ['Origin' => 'http://127.0.0.1:5173',
            'Access-Control-Request-Method' => 'POST', 'Access-Control-Request-Headers' => 'content-type,x-xsrf-token'])
            ->assertNoContent()->assertHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:5173')
            ->assertHeader('Access-Control-Allow-Credentials', 'true');
        $this->options('/api/v1/orders', [], ['Origin' => 'https://untrusted.example', 'Access-Control-Request-Method' => 'POST'])
            ->assertHeaderMissing('Access-Control-Allow-Origin');
    }

    public function test_guest_csrf_and_rate_limit_are_enforced(): void
    {
        config(['sanctum.middleware.validate_csrf_token' => StrictGuestOrderCsrf::class]);
        $this->postJson('/api/v1/orders', $this->payload())->assertStatus(419);
        $token = Str::random(40);
        $this->withSession(['_token' => $token])->withHeader('X-CSRF-TOKEN', $token);
        $this->postJson('/api/v1/orders', $this->payload())->assertCreated();
        for ($i = 0; $i < 9; $i++) $this->postJson('/api/v1/orders', [])->assertUnprocessable();
        $this->postJson('/api/v1/orders', [])->assertStatus(429)->assertHeader('Retry-After');
    }
}

class StrictGuestOrderCsrf extends \Illuminate\Foundation\Http\Middleware\ValidateCsrfToken
{
    protected function runningUnitTests() { return false; }
}

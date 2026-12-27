<?php
namespace Tests\Feature;

use App\Models\{Category,Product,Order,User,StockMovement};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class StockManagementTest extends TestCase
{
    private Product $product;
    protected function setUp(): void
    {
        parent::setUp();
        if (getenv('STOCK_TEST_MYSQL') === '1') {
            $env = \Dotenv\Dotenv::parse(file_get_contents(base_path('.env')));
            $connection = $env['DB_CONNECTION'];
            $this->assertContains($connection,['mysql','mariadb']);
            foreach (['host'=>'DB_HOST','port'=>'DB_PORT','database'=>'DB_DATABASE','username'=>'DB_USERNAME','password'=>'DB_PASSWORD'] as $key=>$name) config(["database.connections.$connection.$key"=>$env[$name] ?? '']);
            config(['database.default'=>$connection]); DB::purge($connection);
        } else {
            $this->assertSame(':memory:',config('database.connections.sqlite.database'));
            $this->artisan('migrate',['--force'=>true])->assertSuccessful();
        }
        DB::beginTransaction();
        $category = Category::create(['name'=>'Isolated stock test','slug'=>'stock-'.Str::uuid(),'status'=>'active']);
        $this->product = Product::create(['category_id'=>$category->id,'name'=>'Isolated stock test','slug'=>'stock-'.Str::uuid(),
            'reference'=>'ST-'.Str::random(20),'price'=>100,'stock'=>10,'low_stock_threshold'=>5,'is_active'=>true]);
        $this->withHeader('Origin','http://127.0.0.1:5173');
    }
    protected function tearDown(): void { DB::rollBack(); parent::tearDown(); }
    private function admin(string $role = 'admin'): void
    {
        $u = new User(['name'=>'Stock test admin','email'=>Str::uuid().'@example.test','password'=>'TestPassword!123']);
        $u->role=$role; $u->save(); $this->actingAs($u,'web');
    }
    private function adjust(string $type, int $quantity, ?string $id = null)
    {
        return $this->postJson('/api/v1/admin/stock/'.$this->product->id.'/adjust', ['type'=>$type,'quantity'=>$quantity,'request_id'=>$id ?? (string)Str::uuid(),'reason'=>'Isolated transactional test']);
    }
    public function test_adjustments_history_idempotency_and_catalogue_sync(): void
    {
        $this->admin(); $id=(string)Str::uuid();
        $this->adjust('add',10,$id)->assertOk()->assertJsonPath('data.stock_after',20);
        $this->adjust('add',10,$id)->assertOk();
        $this->assertSame(20,$this->product->fresh()->stock);
        $this->adjust('remove',3)->assertOk()->assertJsonPath('data.stock_after',17);
        $this->adjust('correction',4)->assertOk()->assertJsonPath('data.stock_after',4);
        $this->adjust('add',-1)->assertUnprocessable();
        $this->adjust('remove',5)->assertUnprocessable();
        $this->adjust('correction',-1)->assertUnprocessable();
        $this->assertSame(3,StockMovement::where('product_id',$this->product->id)->count());
        $this->getJson('/api/v1/admin/products/'.$this->product->id)->assertOk()->assertJsonPath('data.stock',4);
        $this->getJson('/api/v1/products/'.$this->product->slug)->assertOk()->assertJsonPath('data.stock',4);
        $this->getJson('/api/v1/admin/stock/movements?product_id='.$this->product->id.'&type=remove&from='.now()->subDay()->toDateString().'&to='.now()->addDay()->toDateString())
            ->assertOk()->assertJsonPath('total',1)->assertJsonPath('data.0.quantity_change',-3);
        $this->deleteJson('/api/v1/admin/stock/movements/1')->assertNotFound();
    }
    public function test_stats_filters_sorting_and_pagination(): void
    {
        $this->admin();
        $before=$this->getJson('/api/v1/admin/stock/stats')->assertOk()->json('data');
        $this->getJson('/api/v1/admin/stock?search='.$this->product->reference.'&category_id='.$this->product->category_id.'&status=available&per_page=1&sort=desc')
            ->assertOk()->assertJsonPath('meta.total',1)->assertJsonPath('data.0.id',$this->product->id);
        $this->adjust('correction',3)->assertOk();
        $after=$this->getJson('/api/v1/admin/stock/stats')->assertOk()->json('data');
        $this->assertEquals($before['low']+1,$after['low']);
        $this->assertEquals($before['total'],$after['total']);
        $this->getJson('/api/v1/admin/stock?category_id='.$this->product->category_id.'&status=low')->assertOk()->assertJsonPath('meta.total',1);
        $this->adjust('correction',0)->assertOk();
        $after=$this->getJson('/api/v1/admin/stock/stats')->json('data');
        $this->assertEquals($before['out']+1,$after['out']); $this->assertEquals($before['available']-1,$after['available']);
        $this->getJson('/api/v1/admin/stock?category_id='.$this->product->category_id.'&status=out&page=1&per_page=1')->assertJsonPath('meta.total',1);
        $this->getJson('/api/v1/admin/stock?category_id='.$this->product->category_id.'&page=2&per_page=1')->assertJsonCount(0,'data');
        $this->getJson('/api/v1/admin/stock?sort=invalid')->assertUnprocessable();
    }
    private function order(): Order
    {
        $response=$this->postJson('/api/v1/orders',['product_id'=>$this->product->id,'name'=>'Stock test','phone'=>'0612345678','city'=>'Rabat','neighborhood'=>'Agdal','quantity'=>2,'submission_id'=>(string)Str::uuid()])->assertCreated();
        return Order::findOrFail($response->json('data.id'));
    }
    public function test_order_confirmation_cancellation_retries_and_insufficient_stock(): void
    {
        $order=$this->order(); $this->assertSame(10,$this->product->fresh()->stock);
        $this->admin(); $url='/api/v1/admin/orders/'.$order->id.'/status';
        foreach (['confirmed','confirmed','shipping','delivered'] as $status) $this->postJson($url,['status'=>$status])->assertOk();
        $this->assertSame(8,$this->product->fresh()->stock);
        $this->assertSame(1,StockMovement::where('order_id',$order->id)->count());
        foreach (['cancelled','cancelled'] as $status) $this->postJson($url,['status'=>$status])->assertOk();
        $this->assertSame(10,$this->product->fresh()->stock);
        $this->assertSame(2,StockMovement::where('order_id',$order->id)->count());
        $this->adjust('correction',1)->assertOk();
        $this->postJson($url,['status'=>'confirmed'])->assertUnprocessable();
        $this->assertSame('cancelled',$order->fresh()->status);
        $this->assertFalse($order->fresh()->stock_deducted);
        $this->adjust('correction',0)->assertOk();
        $this->postJson('/api/v1/orders',['product_id'=>$this->product->id,'name'=>'Stock test','phone'=>'0612345678','city'=>'Rabat','neighborhood'=>'Agdal','quantity'=>1,'submission_id'=>(string)Str::uuid()])->assertUnprocessable();
    }
    public function test_admin_authorization_and_history_protection(): void
    {
        foreach (['stock','stock/stats','stock/movements'] as $path) $this->getJson('/api/v1/admin/'.$path)->assertUnauthorized();
        $this->adjust('add',10)->assertUnauthorized();
        $this->admin('user');
        foreach (['stock','stock/stats','stock/movements'] as $path) $this->getJson('/api/v1/admin/'.$path)->assertForbidden();
        $this->adjust('add',10)->assertForbidden();
    }
    public function test_threshold_product_edit_and_date_filter(): void
    {
        $this->admin();
        $this->postJson('/api/v1/admin/stock/'.$this->product->id.'/adjust', ['type'=>'correction','quantity'=>10,'low_stock_threshold'=>12,'request_id'=>(string)Str::uuid()])->assertOk();
        $this->getJson('/api/v1/admin/stock?category_id='.$this->product->category_id.'&status=low')->assertJsonPath('meta.total',1);
        $this->putJson('/api/v1/admin/products/'.$this->product->id, ['name'=>$this->product->name,'reference'=>$this->product->reference,
            'category_id'=>$this->product->category_id,'price'=>100,'stock'=>8])->assertOk()->assertJsonPath('data.stock',8);
        $this->assertDatabaseHas('stock_movements',['product_id'=>$this->product->id,'type'=>'correction','stock_before'=>10,'stock_after'=>8]);
        $this->getJson('/api/v1/admin/stock/movements?product_id='.$this->product->id.'&to='.now()->addDay()->toDateString())->assertOk()->assertJsonPath('total',2);
    }
    public function test_stock_adjustment_requires_csrf(): void
    {
        $this->admin();
        config(['sanctum.middleware.validate_csrf_token'=>StrictStockCsrf::class]);
        $this->adjust('add',10)->assertStatus(419);
        $this->assertSame(10,$this->product->fresh()->stock);
    }
}

class StrictStockCsrf extends \Illuminate\Foundation\Http\Middleware\ValidateCsrfToken
{
    protected function runningUnitTests() { return false; }
}

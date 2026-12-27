<?php
namespace Tests\Feature;

use App\Models\Product;
use App\Models\Category;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class ProductCatalogTest extends TestCase {
    protected function setUp(): void {
        parent::setUp();
        if (getenv('PRODUCT_TEST_MYSQL') === '1') {
            // Use the existing local configuration, without changing .env. Every write is rolled back.
            $env = \Dotenv\Dotenv::parse(file_get_contents(base_path('.env')));
            $connection = $env['DB_CONNECTION'];
            $this->assertContains($connection, ['mysql','mariadb']);
            foreach (['host'=>'DB_HOST','port'=>'DB_PORT','database'=>'DB_DATABASE','username'=>'DB_USERNAME','password'=>'DB_PASSWORD'] as $key=>$name) {
                config(["database.connections.$connection.$key"=>$env[$name] ?? '']);
            }
            config(['database.default'=>$connection]);
            DB::purge($connection);
        } else {
            $this->assertSame(':memory:', config('database.connections.sqlite.database'));
            $this->artisan('migrate', ['--force'=>true])->assertSuccessful();
        }
        DB::beginTransaction();
        Storage::fake('public');
        $this->withHeader('Origin','http://127.0.0.1:5173');
    }
    protected function tearDown(): void {
        DB::rollBack();
        parent::tearDown();
    }
    private function admin(string $role='admin'): void {
        $user = new User(['name'=>'Transactional test','email'=>Str::uuid().'@example.test','password'=>Str::random(30)]);
        $user->role=$role; $user->save();
        $this->actingAs($user,'web');
    }
    private function payload(bool $active=true): array {
        // Isolated test fixture: never seeded into the real catalogue.
        return ['name'=>'Transactional drone','reference'=>'TEST-'.Str::upper(Str::random(16)),
            'brand'=>'Test','category_id'=>Category::where('slug','drones')->value('id'),
            'price'=>'1200.50','promotional_price'=>'1000.25','stock'=>7,'is_active'=>$active,
            'images'=>[
                UploadedFile::fake()->createWithContent('primary.png',base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=')),
                UploadedFile::fake()->createWithContent('second.png',base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=')),
            ],
            'description_points'=>['First point','Second point'],
            'specifications'=>[['name'=>'Weight','value'=>'250 g']], 'package_contents'=>['Drone','Cable']];
    }
    public function test_create_persists_every_relation_and_public_and_admin_share_the_same_product(): void {
        $this->admin(); $v=$this->payload();
        $data=$this->post('/api/v1/admin/products',$v,['Accept'=>'application/json'])->assertCreated()->json('data');
        $id=$data['id'];
        $this->assertDatabaseHas('products',['id'=>$id,'reference'=>$v['reference'],'price'=>'1200.50','stock'=>7]);
        $this->assertDatabaseHas('stock_movements',['product_id'=>$id,'type'=>'initial','stock_before'=>0,'stock_after'=>7]);
        $this->getJson('/api/v1/admin/stock?search='.$v['reference'])->assertOk()->assertJsonPath('data.0.stock',7);
        $p=Product::findOrFail($id);
        $this->assertCount(2,$p->images);
        $this->assertTrue((bool) $p->images[0]->is_primary);
        foreach ($p->images as $image) Storage::disk('public')->assertExists($image->path);
        $this->assertStringContainsString('/storage/products/',$data['images'][0]['url']);
        $this->assertSame($v['description_points'],$data['description_points']);
        $this->assertSame($v['specifications'],$data['specifications']);
        $this->assertSame($v['package_contents'],$data['package_contents']);
        $this->getJson('/api/v1/admin/products?search='.$v['reference'])->assertOk()->assertJsonPath('data.0.id',$id);
        $this->getJson('/api/v1/admin/products/'.$id)->assertOk()->assertJsonPath('data',$data);
        $this->getJson('/api/v1/products?search='.$v['reference'])->assertOk()->assertJsonPath('data.0.id',$id);
        $this->getJson('/api/v1/products/'.$data['slug'])->assertOk()->assertJsonPath('data',$data);
        $this->getJson('/api/v1/products?offers=1&search='.$v['reference'])->assertOk()->assertJsonPath('data.0.id',$id);
    }
    public function test_inactive_products_are_visible_only_to_admin_and_pagination_is_bounded(): void {
        $this->admin(); $v=$this->payload(false);
        $data=$this->post('/api/v1/admin/products',$v,['Accept'=>'application/json'])->assertCreated()->json('data');
        $this->getJson('/api/v1/admin/products?search='.$v['reference'])->assertOk()->assertJsonPath('data.0.id',$data['id']);
        $this->getJson('/api/v1/products?search='.$v['reference'])->assertOk()->assertJsonCount(0,'data');
        $this->getJson('/api/v1/products/'.$data['slug'])->assertNotFound();
        $this->getJson('/api/v1/products?per_page=101')->assertUnprocessable();
        $this->getJson('/api/v1/products?per_page=1')->assertOk()->assertJsonStructure(['data','meta'=>['current_page','last_page','total'],'links']);
    }
    public function test_admin_routes_reject_guests_and_non_admins(): void {
        foreach (['/api/v1/admin/products','/api/v1/admin/products/1'] as $url) $this->getJson($url)->assertUnauthorized();
        $this->postJson('/api/v1/admin/products',[])->assertUnauthorized();
        $this->admin('user');
        $this->getJson('/api/v1/admin/products')->assertForbidden();
        $this->getJson('/api/v1/admin/products/1')->assertForbidden();
        $this->postJson('/api/v1/admin/products',[])->assertForbidden();
    }
    public function test_invalid_prices_files_and_duplicate_sku_leave_no_partial_data(): void {
        $this->admin(); $before=Product::count();
        $v=$this->payload(); $v['promotional_price']='1300'; $v['stock']=-1;
        $v['images']=[UploadedFile::fake()->create('unsafe.svg',10,'image/svg+xml')];
        $this->post('/api/v1/admin/products',$v,['Accept'=>'application/json'])->assertUnprocessable()->assertJsonValidationErrors(['promotional_price','stock','images.0']);
        $this->assertSame($before,Product::count());
        $v=$this->payload();
        $this->post('/api/v1/admin/products',$v,['Accept'=>'application/json'])->assertCreated();
        $this->post('/api/v1/admin/products',$v,['Accept'=>'application/json'])->assertUnprocessable()->assertJsonValidationErrors('reference');
        $this->assertSame($before+1,Product::count());
    }

    public function test_edit_preserves_identity_images_orders_and_records_stock_changes(): void {
        $this->admin(); $v=$this->payload();
        $data=$this->post('/api/v1/admin/products',$v,['Accept'=>'application/json'])->assertCreated()->json('data');
        $id=$data['id']; $before=Product::count();
        $orderId=$this->postJson('/api/v1/orders',['product_id'=>$id,'name'=>'Historical customer','phone'=>'0612345678','city'=>'الرباط','neighborhood'=>'حي الرياض','quantity'=>1,'submission_id'=>(string)Str::uuid()])->assertCreated()->json('data.id');
        $order=\App\Models\Order::findOrFail($orderId)->getRawOriginal();
        $base=collect($v)->except(['images','description_points','specifications','package_contents'])->all();
        $url='/api/v1/admin/products/'.$id;
        $this->putJson($url,array_replace($base,['name'=>'Renamed product']))->assertOk()->assertJsonPath('data.images',$data['images'])->assertJsonPath('data.description_points',$data['description_points']);
        $this->putJson($url,$base+['image_manifest'=>[['id'=>$data['images'][1]['id']],['id'=>$data['images'][0]['id']]]])->assertOk()->assertJsonPath('data.images.0.id',$data['images'][1]['id']);
        $category=Category::create(['name'=>'Edit category','slug'=>'edit-'.Str::uuid(),'status'=>'active']);
        $changes=array_replace($base,['name'=>'Updated product','price'=>'1500.50','stock'=>13,'category_id'=>$category->id,
            'description_points'=>['Updated description'], 'specifications'=>[['name'=>'Battery','value'=>'5000 mAh']], 'package_contents'=>[]]);
        $manifest=[['id'=>$data['images'][1]['id']],['upload'=>0]];
        $updated=$this->post($url,$changes+['_method'=>'PUT','image_manifest'=>json_encode($manifest),'images'=>[$v['images'][0]]],['Accept'=>'application/json'])->assertOk()->json('data');
        $this->assertSame($id,$updated['id']); $this->assertSame($data['slug'],$updated['slug']);
        $this->assertSame($before,Product::count());
        $this->assertCount(2,$updated['images']); $this->assertSame($data['images'][1]['id'],$updated['images'][0]['id']);
        $this->assertTrue($updated['images'][0]['is_primary']);
        $this->assertDatabaseMissing('product_images',['id'=>$data['images'][0]['id']]);
        $this->assertDatabaseHas('stock_movements',['product_id'=>$id,'type'=>'correction','stock_before'=>7,'stock_after'=>13]);
        $this->assertSame($order,\App\Models\Order::findOrFail($orderId)->getRawOriginal());
        $this->getJson($url)->assertOk()->assertJsonPath('data',$updated);
        $this->getJson('/api/v1/products/'.$data['slug'])->assertOk()->assertJsonPath('data',$updated);
        $this->getJson('/api/v1/categories/'.$category->slug.'/products')->assertOk()->assertJsonPath('data.0.id',$id);
        $this->getJson('/api/v1/admin/stock?search='.$v['reference'])->assertOk()->assertJsonPath('data.0.stock',13);
        $this->putJson($url,array_replace($changes,['image_manifest'=>[]]))->assertUnprocessable();
        $this->putJson($url,array_replace($changes,['image_manifest'=>[['id'=>999999999]]]))->assertUnprocessable();
        $this->putJson($url,array_replace($changes,['price'=>-1]))->assertUnprocessable();
        $this->getJson($url)->assertOk()->assertJsonPath('data',$updated);
        $this->putJson($url,array_replace($changes,['is_active'=>false]))->assertOk();
        $this->getJson('/api/v1/products/'.$data['slug'])->assertNotFound();
        $this->getJson('/api/v1/admin/products/999999999')->assertNotFound();
    }
}

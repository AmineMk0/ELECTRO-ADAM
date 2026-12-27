<?php
namespace Tests\Feature;

use App\Models\Category;
use App\Models\Product;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class CategoryManagementTest extends TestCase {
    protected function setUp(): void {
        parent::setUp();
        if (getenv('CATEGORY_TEST_MYSQL') === '1') {
            $env=\Dotenv\Dotenv::parse(file_get_contents(base_path('.env')));
            $connection=$env['DB_CONNECTION']; $this->assertContains($connection,['mysql','mariadb']);
            foreach (['host'=>'DB_HOST','port'=>'DB_PORT','database'=>'DB_DATABASE','username'=>'DB_USERNAME','password'=>'DB_PASSWORD'] as $key=>$name) config(["database.connections.$connection.$key"=>$env[$name] ?? '']);
            config(['database.default'=>$connection]); DB::purge($connection);
        } else {
            $this->assertSame(':memory:',config('database.connections.sqlite.database'));
            $this->artisan('migrate',['--force'=>true])->assertSuccessful();
        }
        DB::beginTransaction(); Storage::fake('public');
        $this->withHeader('Origin','http://127.0.0.1:5173');
    }
    protected function tearDown(): void { DB::rollBack(); parent::tearDown(); }
    private function admin(string $role='admin'): void {
        if ($u=auth('web')->user()) { $u->role=$role; $u->save(); $this->actingAs($u,'web'); return; }
        $u=new User(['name'=>'Transactional test','email'=>Str::uuid().'@example.test','password'=>Str::random(30)]);
        $u->role=$role; $u->save(); $this->actingAs($u,'web');
    }
    private function category(string $name='الدرونات — Électronique'): array {
        return $this->postJson('/api/v1/admin/categories',['name'=>$name,'status'=>'active'])->assertCreated()->json('data');
    }
    private function product(array $category): array {
        return ['name'=>'Transactional E88 4K','reference'=>'CAT-'.Str::upper(Str::random(10)),
            'category_id'=>$category['id'],'price'=>'1200.50','stock'=>5,'is_active'=>true,
            'images'=>[UploadedFile::fake()->createWithContent('one.png',base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='))]];
    }
    public function test_create_products_move_rename_disable_and_reactivate(): void {
        $this->admin(); $a=$this->category(); $b=$this->category('Autre catégorie');
        $this->assertDatabaseHas('categories',['id'=>$a['id'],'name'=>$a['name'],'status'=>'active','image_path'=>null]);
        $this->assertStringContainsString('الدرونات',$a['slug']);
        $this->assertStringContainsString('electronique',$a['slug']);
        $this->assertNotSame($a['slug'],$this->category()['slug']);
        $this->getJson('/api/v1/categories/'.$a['slug'].'/products')->assertOk()->assertJsonCount(0,'data');
        $p=$this->post('/api/v1/admin/products',$this->product($a),['Accept'=>'application/json'])->assertCreated()->json('data');
        $this->getJson('/api/v1/categories/'.$a['slug'].'/products')->assertOk()->assertJsonPath('data.0.id',$p['id']);
        $this->getJson('/api/v1/products?search='.$p['reference'])->assertOk()->assertJsonPath('data.0.id',$p['id']);
        $this->getJson('/api/v1/admin/categories/'.$a['id'])->assertOk()->assertJsonPath('data.products_count',1);
        $this->deleteJson('/api/v1/admin/categories/'.$a['id'])->assertUnprocessable()->assertJsonValidationErrors('form');
        $edit=['name'=>$p['name'],'reference'=>$p['reference'],'price'=>$p['price'],'stock'=>5,'category_id'=>$b['id']];
        $this->putJson('/api/v1/admin/products/'.$p['id'],$edit)->assertOk()->assertJsonPath('data.category_id',$b['id']);
        $this->assertDatabaseHas('products',['id'=>$p['id'],'category_id'=>$b['id']]);
        $this->getJson('/api/v1/categories/'.$a['slug'].'/products')->assertOk()->assertJsonCount(0,'data');
        $this->getJson('/api/v1/categories/'.$b['slug'].'/products')->assertOk()->assertJsonPath('data.0.id',$p['id']);
        $renamed=$this->putJson('/api/v1/admin/categories/'.$b['id'],['name'=>'Électronique renommée','status'=>'active'])
            ->assertOk()->assertJsonPath('data.slug',$b['slug'])->json('data');
        $this->getJson('/api/v1/products/'.$p['slug'])->assertOk()->assertJsonPath('data.category.name',$renamed['name']);
        $this->putJson('/api/v1/admin/categories/'.$b['id'],['name'=>$renamed['name'],'status'=>'inactive'])->assertOk();
        $this->assertFalse(collect($this->getJson('/api/v1/categories')->assertOk()->json('data'))->contains('id',$b['id']));
        $this->getJson('/api/v1/categories/'.$b['slug'].'/products')->assertNotFound();
        $this->getJson('/api/v1/products?category='.$b['slug'])->assertOk()->assertJsonCount(0,'data');
        $this->getJson('/api/v1/products?search='.$p['reference'])->assertOk()->assertJsonPath('data.0.id',$p['id']);
        $this->assertDatabaseHas('products',['id'=>$p['id']]);
        $this->post('/api/v1/admin/products',$this->product($b),['Accept'=>'application/json'])->assertUnprocessable()->assertJsonValidationErrors('category_id');
        $this->putJson('/api/v1/admin/categories/'.$b['id'],['name'=>$renamed['name'],'status'=>'active'])->assertOk();
        $this->getJson('/api/v1/categories/'.$b['slug'].'/products')->assertOk()->assertJsonPath('data.0.id',$p['id']);
        Product::findOrFail($p['id'])->update(['is_active'=>false]);
        $this->getJson('/api/v1/categories/'.$b['slug'].'/products')->assertOk()->assertJsonCount(0,'data');
        $this->deleteJson('/api/v1/admin/categories/'.$a['id'])->assertNoContent();
        $this->assertDatabaseMissing('categories',['id'=>$a['id']]);
    }
    public function test_images_validation_tree_and_permissions(): void {
        $this->getJson('/api/v1/admin/categories')->assertUnauthorized();
        $this->postJson('/api/v1/admin/categories',[])->assertUnauthorized();
        $this->putJson('/api/v1/admin/categories/1',[])->assertUnauthorized();
        $this->getJson('/api/v1/admin/categories/1')->assertUnauthorized();
        $this->putJson('/api/v1/admin/products/1',[])->assertUnauthorized();
        $this->deleteJson('/api/v1/admin/categories/1')->assertUnauthorized();
        $this->admin('user'); $this->getJson('/api/v1/admin/categories')->assertForbidden();
        $this->postJson('/api/v1/admin/categories',[])->assertForbidden();
        $this->putJson('/api/v1/admin/categories/1',[])->assertForbidden();
        $this->getJson('/api/v1/admin/categories/1')->assertForbidden();
        $this->putJson('/api/v1/admin/products/1',[])->assertForbidden();
        $this->deleteJson('/api/v1/admin/categories/1')->assertForbidden();
        $this->admin(); $this->postJson('/api/v1/admin/categories',['status'=>'unknown'])->assertUnprocessable();
        $this->post('/api/v1/admin/categories',['name'=>'Bad image','status'=>'active','image'=>UploadedFile::fake()->create('bad.svg',1,'image/svg+xml')],['Accept'=>'application/json'])->assertUnprocessable();
        $image=UploadedFile::fake()->createWithContent('one.png',base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='));
        $a=$this->post('/api/v1/admin/categories',['name'=>'Image réelle','status'=>'active','image'=>$image],['Accept'=>'application/json'])->assertCreated()->json('data');
        Storage::disk('public')->assertExists($a['image_path']);
        $replacement=UploadedFile::fake()->createWithContent('replacement.png',file_get_contents(Storage::disk('public')->path($a['image_path'])));
        $updated=$this->post('/api/v1/admin/categories/'.$a['id'],['_method'=>'PUT','name'=>$a['name'],'status'=>'active','image'=>$replacement],['Accept'=>'application/json'])->assertOk()->json('data');
        $this->assertNotSame($a['image_path'],$updated['image_path']);
        Storage::disk('public')->assertExists($updated['image_path']);
        $child=$this->postJson('/api/v1/admin/categories',['name'=>'Enfant','status'=>'active','parent_id'=>$a['id']])->assertCreated()->json('data');
        $this->putJson('/api/v1/admin/categories/'.$a['id'],['name'=>$a['name'],'status'=>'active','parent_id'=>$child['id']])->assertUnprocessable()->assertJsonValidationErrors('parent_id');
        $this->deleteJson('/api/v1/admin/categories/'.$a['id'])->assertUnprocessable();
        $this->getJson('/api/v1/admin/categories')->assertOk();
        $this->putJson('/api/v1/admin/categories/'.$a['id'],['name'=>$a['name'],'status'=>'active','remove_image'=>true])->assertOk()->assertJsonPath('data.image_path',null);
        Storage::disk('public')->assertExists($a['image_path']);
    }
}

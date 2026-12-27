<?php
namespace Tests\Feature;

use App\Models\{User,Category,Product,Order,StoreSetting};
use App\Services\StoreSettings;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\{DB,Hash,Storage};
use Illuminate\Support\Str;
use Tests\TestCase;

class SettingsTest extends TestCase
{
    private Product $product;
    private User $admin;
    protected function setUp(): void
    {
        parent::setUp();
        // All mutable fixtures and credential tests are confined to disposable memory.
        $this->assertSame('sqlite',config('database.default'));
        $this->assertSame(':memory:',config('database.connections.sqlite.database'));
        $this->artisan('migrate',['--force'=>true])->assertSuccessful();
        $category=Category::create(['name'=>'Memory test','slug'=>'memory','status'=>'active']);
        $this->product=Product::create(['category_id'=>$category->id,'name'=>'Memory test','slug'=>'memory','reference'=>'memory','price'=>'50.10','stock'=>500,'is_active'=>true]);
        $this->admin=new User(['name'=>'Memory Admin','email'=>'admin@example.test','password'=>'CurrentPassword!123']);$this->admin->role='admin';$this->admin->save();
        $this->withHeader('Origin','http://127.0.0.1:5173');
    }
    private function login(): void {$this->actingAs($this->admin,'web');}
    private function payload(): array
    {
        return ['product_id'=>$this->product->id,'name'=>'Memory Buyer','phone'=>'0612345678','city'=>'الرباط','neighborhood'=>'أكدال','quantity'=>2,'submission_id'=>(string)Str::uuid()];
    }
    public function test_defaults_do_not_create_a_settings_row_and_checkout_is_unchanged(): void
    {
        $this->getJson('/api/v1/store/settings')->assertOk()->assertJsonPath('data.configured',false)->assertJsonPath('data.orders_enabled',true)->assertJsonPath('data.max_quantity',99)->assertJsonPath('data.logo_url',null);
        $this->assertSame(0,StoreSetting::count());
        $this->postJson('/api/v1/orders',$this->payload())->assertCreated();
        $o=Order::firstOrFail();$this->assertSame('100.20',$o->total);$this->assertSame('0.00',$o->delivery_fee);
        $this->postJson('/api/v1/orders',array_replace($this->payload(),['quantity'=>100]))->assertUnprocessable();
        $this->assertSame(0,StoreSetting::count());
    }
    public function test_singleton_partial_updates_public_allowlist_and_logo(): void
    {
        $this->login();Storage::fake('public');
        $this->putJson('/api/v1/admin/settings',['name'=>'متجر محفوظ','phone'=>'+212611223344','whatsapp'=>'212611223344','email'=>'contact@example.test','address'=>'الرباط','facebook_url'=>'https://www.facebook.com/shop','role'=>'admin','logo_path'=>'unsafe.php'])
            ->assertOk()->assertJsonPath('data.name','متجر محفوظ');
        $this->putJson('/api/v1/admin/settings',['delivery_fee'=>'25.50','free_shipping'=>false])->assertOk();
        $this->assertSame(1,StoreSetting::count());$this->assertNull(StoreSetting::current()->logo_path);
        $r=$this->getJson('/api/v1/store/settings')->assertOk()->assertJsonPath('data.phone','+212611223344')->assertJsonPath('data.whatsapp','212611223344')->assertJsonPath('data.delivery_fee','25.50');
        foreach(['id','logo_path','password','role','updated_at','user'] as $key)$this->assertArrayNotHasKey($key,$r->json('data'));
        $image=UploadedFile::fake()->createWithContent('logo.png',file_get_contents(base_path('../public/assets/logo-transparent.png')));
        $this->post('/api/v1/admin/settings/logo',['logo'=>$image],['Accept'=>'application/json'])->assertOk();
        $setting=StoreSetting::current();Storage::disk('public')->assertExists($setting->logo_path);
        $bytes=Storage::disk('public')->get($setting->logo_path);$this->assertSame('image/png',getimagesizefromstring($bytes)['mime']);
        $this->getJson('/api/v1/store/settings')->assertJsonPath('data.logo_url',Storage::disk('public')->url($setting->logo_path))->assertJsonPath('data.name','متجر محفوظ');
        $this->assertSame(1,StoreSetting::count());
    }
    public function test_input_validation_rejects_bad_money_unsafe_links_and_non_image_logos(): void
    {
        $this->login();Storage::fake('public');
        foreach([['delivery_fee'=>'-1'],['delivery_fee'=>'2.555'],['max_quantity'=>0],['email'=>'bad'],['whatsapp'=>'+212 123'],['phone'=>'javascript:alert(1)'],['phone'=>'+'.str_repeat('1',24)],['facebook_url'=>'javascript:alert(1)'],['instagram_url'=>'https://instagram.com.evil.test'],['tiktok_url'=>'https://example.test'],['orders_enabled'=>'wrong']] as $values)
            $this->putJson('/api/v1/admin/settings',$values)->assertUnprocessable();
        $this->post('/api/v1/admin/settings/logo',['logo'=>UploadedFile::fake()->createWithContent('logo.svg','<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],['Accept'=>'application/json'])->assertUnprocessable();
        $this->post('/api/v1/admin/settings/logo',['logo'=>UploadedFile::fake()->createWithContent('large.png',file_get_contents(base_path('../public/assets/logo-transparent.png')))->size(2049)],['Accept'=>'application/json'])->assertUnprocessable();
        $this->assertSame(0,StoreSetting::count());
    }
    public function test_disabled_orders_and_cod_are_enforced_but_catalogue_and_existing_retries_work(): void
    {
        $payload=$this->payload();$this->postJson('/api/v1/orders',$payload)->assertCreated();
        app(StoreSettings::class)->save(['orders_enabled'=>false]);
        $this->postJson('/api/v1/orders',$this->payload())->assertUnprocessable()->assertJsonValidationErrors('order');
        $this->getJson('/api/v1/products/'.$this->product->slug)->assertOk();
        $this->postJson('/api/v1/orders',$payload)->assertOk();$this->assertSame(1,Order::count());
        app(StoreSettings::class)->save(['orders_enabled'=>true,'cod_enabled'=>false]);
        $this->postJson('/api/v1/orders',$this->payload())->assertUnprocessable()->assertJsonValidationErrors('order');
        app(StoreSettings::class)->save(['cod_enabled'=>true,'max_quantity'=>1]);
        $this->postJson('/api/v1/orders',$this->payload())->assertUnprocessable()->assertJsonValidationErrors('quantity');
        app(StoreSettings::class)->save(['max_quantity'=>2]);
        $this->postJson('/api/v1/orders',$this->payload())->assertCreated();$this->assertSame(2,Order::count());
    }
    public function test_delivery_thresholds_snapshot_history_confirmation_and_client_amounts(): void
    {
        app(StoreSettings::class)->save(['delivery_fee'=>'25.35','free_shipping'=>false,'confirmation_message'=>'شكراً، تم استلام الطلب.']);
        $payload=$this->payload();
        $this->postJson('/api/v1/orders',$payload+['total'=>1,'delivery_fee'=>0,'unit_price'=>1])->assertCreated()->assertJsonPath('message','شكراً، تم استلام الطلب.');
        $first=Order::firstOrFail();$this->assertSame('100.20',$first->subtotal);$this->assertSame('25.35',$first->delivery_fee);$this->assertSame('125.55',$first->total);
        app(StoreSettings::class)->save(['delivery_fee'=>'30.00','free_shipping_threshold'=>'100.20','confirmation_message'=>'رسالة جديدة']);
        $this->postJson('/api/v1/orders',$payload)->assertOk()->assertJsonPath('message','شكراً، تم استلام الطلب.');
        $this->postJson('/api/v1/orders',$this->payload())->assertCreated();$this->assertSame('100.20',Order::latest('id')->first()->total);
        $this->postJson('/api/v1/orders',array_replace($this->payload(),['quantity'=>1]))->assertCreated();$this->assertSame('80.10',Order::latest('id')->first()->total);
        app(StoreSettings::class)->save(['free_shipping'=>true,'free_shipping_threshold'=>null]);
        $this->postJson('/api/v1/orders',array_replace($this->payload(),['quantity'=>1]))->assertCreated();$this->assertSame('50.10',Order::latest('id')->first()->total);
        $this->assertSame('125.55',$first->fresh()->total);$this->assertSame('25.35',$first->fresh()->delivery_fee);
        $this->login();$this->getJson('/api/v1/admin/orders')->assertOk()->assertJsonPath('data.3.delivery_fee',25.35)->assertJsonPath('data.3.amount',125.55);
    }
    public function test_legacy_null_subtotals_are_preserved_when_settings_change(): void
    {
        $this->postJson('/api/v1/orders',$this->payload())->assertCreated();$old=Order::firstOrFail();$old->update(['subtotal'=>null,'confirmation_message'=>null]);
        app(StoreSettings::class)->save(['delivery_fee'=>'99.00','free_shipping'=>false]);
        $this->assertNull($old->fresh()->subtotal);$this->assertSame('100.20',$old->fresh()->total);
        $this->login();$this->getJson('/api/v1/admin/orders')->assertJsonPath('data.0.subtotal',100.2)->assertJsonPath('data.0.delivery_fee',0);
    }
    public function test_profile_edits_only_the_connected_admin_and_email_is_normalized_and_unique(): void
    {
        $this->login();
        $this->putJson('/api/v1/admin/profile',['name'=>'اسم جديد','email'=>'NEW@EXAMPLE.TEST','role'=>'user','id'=>99999])->assertOk()->assertJsonPath('user.email','new@example.test')->assertJsonMissingPath('user.password');
        $this->assertSame('admin',$this->admin->fresh()->role);$this->assertTrue(Hash::check('CurrentPassword!123',$this->admin->fresh()->password));
        $this->getJson('/api/v1/admin/me')->assertOk()->assertJsonPath('user.name','اسم جديد');
        User::create(['name'=>'Other memory user','email'=>'taken@example.test','password'=>Str::random(30)]);
        $this->putJson('/api/v1/admin/profile',['name'=>'Name','email'=>'taken@example.test'])->assertUnprocessable();
    }
    public function test_password_requires_current_password_policy_and_confirmation_and_is_hashed(): void
    {
        $this->login();$old=$this->admin->password;
        foreach([
            ['current_password'=>'wrong','password'=>'NewPassword!456','password_confirmation'=>'NewPassword!456'],
            ['current_password'=>'CurrentPassword!123','password'=>'weak','password_confirmation'=>'weak'],
            ['current_password'=>'CurrentPassword!123','password'=>'NewPassword!456','password_confirmation'=>'Mismatch!456'],
            ['current_password'=>'CurrentPassword!123','password'=>'Aa1!'.str_repeat('ع',35),'password_confirmation'=>'Aa1!'.str_repeat('ع',35)],
        ] as $payload)$this->putJson('/api/v1/admin/profile/password',$payload)->assertUnprocessable();
        $this->assertSame($old,$this->admin->fresh()->password);
        $this->putJson('/api/v1/admin/profile/password',['current_password'=>'CurrentPassword!123','password'=>'NewPassword!456','password_confirmation'=>'NewPassword!456'])->assertOk()->assertJsonMissingPath('password');
        $this->assertTrue(Hash::check('NewPassword!456',$this->admin->fresh()->password));$this->assertFalse(Hash::check('CurrentPassword!123',$this->admin->fresh()->password));
        $this->getJson('/api/v1/admin/me')->assertOk();
        $this->withSession(['password_hash_web'=>$old])->getJson('/api/v1/admin/me')->assertUnauthorized();
    }
    public function test_settings_and_profile_endpoints_require_admin_and_reject_bearer_tokens(): void
    {
        $routes=[['GET','settings'],['PUT','settings'],['POST','settings/logo'],['PUT','profile'],['PUT','profile/password']];
        foreach($routes as [$method,$path])$this->json($method,'/api/v1/admin/'.$path)->assertUnauthorized();
        $this->admin->role='user';$this->admin->save();$this->login();
        foreach($routes as [$method,$path])$this->json($method,'/api/v1/admin/'.$path)->assertForbidden();
        $this->admin->role='admin';$this->admin->save();$this->login();
        $this->withHeader('Authorization','Bearer ignored')->getJson('/api/v1/admin/settings')->assertUnauthorized();
    }
    public function test_settings_writes_require_csrf_for_a_stateful_spa_session(): void
    {
        $this->login();config(['sanctum.middleware.validate_csrf_token'=>StrictSettingsCsrf::class]);
        $this->putJson('/api/v1/admin/settings',['name'=>'Memory'])->assertStatus(419);
        $this->putJson('/api/v1/admin/profile',['name'=>'Memory','email'=>'admin@example.test'])->assertStatus(419);
        $this->putJson('/api/v1/admin/profile/password',[])->assertStatus(419);
        $this->postJson('/api/v1/admin/settings/logo',[])->assertStatus(419);
        $token=Str::random(40);$this->withSession(['_token'=>$token])->withHeader('X-CSRF-TOKEN',$token)->putJson('/api/v1/admin/settings',['name'=>'Memory'])->assertOk();
    }
    public function test_password_rate_limit_is_separate_from_profile_saves(): void
    {
        $this->login();
        for($i=0;$i<6;$i++)$this->putJson('/api/v1/admin/profile',['name'=>'Memory Admin','email'=>'admin@example.test'])->assertOk();
        $payload=['current_password'=>'wrong','password'=>'NewPassword!456','password_confirmation'=>'NewPassword!456'];
        for($i=0;$i<5;$i++)$this->putJson('/api/v1/admin/profile/password',$payload)->assertUnprocessable();
        $this->putJson('/api/v1/admin/profile/password',$payload)->assertStatus(429)->assertHeader('Retry-After');
        $this->assertTrue(Hash::check('CurrentPassword!123',$this->admin->fresh()->password));
    }
}
class StrictSettingsCsrf extends \Illuminate\Foundation\Http\Middleware\ValidateCsrfToken
{
    protected function runningUnitTests(){return false;}
}

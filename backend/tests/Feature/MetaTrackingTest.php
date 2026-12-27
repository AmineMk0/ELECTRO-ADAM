<?php
namespace Tests\Feature;

use App\Models\{User,Category,Product,Order,MetaTrackingSetting,MetaConversionEvent,MarketingConsent};
use App\Services\{MetaEventDelivery,MetaTracking};
use Illuminate\Support\Facades\{DB,Http,Crypt};
use Illuminate\Support\Str;
use Tests\TestCase;

class MetaTrackingTest extends TestCase
{
    private Product $product;
    private User $admin;
    private string $token='isolated-test-secret-never-sent-to-Meta';
    protected function setUp(): void
    {
        parent::setUp();$this->assertSame('sqlite',config('database.default'));$this->assertSame(':memory:',config('database.connections.sqlite.database'));
        $this->artisan('migrate',['--force'=>true])->assertSuccessful();
        Http::preventStrayRequests();
        $c=Category::create(['name'=>'Isolated Meta category','slug'=>'meta-memory','status'=>'active']);
        $this->product=Product::create(['category_id'=>$c->id,'name'=>'منتج الاختبار المعزول','slug'=>'meta-memory','reference'=>'meta-memory','price'=>'75.50','stock'=>200,'is_active'=>true]);
        $this->admin=new User(['name'=>'Memory Admin','email'=>'meta@example.test','password'=>Str::random(30)]);$this->admin->role='admin';$this->admin->save();
        $this->withHeader('Origin','http://127.0.0.1:5173')->withHeader('User-Agent','Isolated browser')->withCredentials();
    }
    private function configure(array $replace=[]): MetaTrackingSetting
    {
        $s=new MetaTrackingSetting(array_replace(MetaTrackingSetting::defaults(),['pixel_id'=>'123456789012345','access_token'=>$this->token,'tracking_enabled'=>true,'pixel_enabled'=>true,'capi_enabled'=>true],$replace));
        $s->id=1;$s->save();return $s;
    }
    private function consent(): MarketingConsent
    {
        $this->postJson('/api/v1/store/marketing-consent',['granted'=>true])->assertOk()->assertCookie(config('meta.cookie'));
        $c=MarketingConsent::latest('created_at')->firstOrFail();$this->withCookie(config('meta.cookie'),$c->id);return $c;
    }
    private function payload(): array
    {
        return ['product_id'=>$this->product->id,'name'=>'Isolated customer','phone'=>'0612345678','city'=>'الرباط','neighborhood'=>'أكدال','quantity'=>2,
            'submission_id'=>(string)Str::uuid(),'marketing_consent'=>true,'meta_source_path'=>'/products/meta-memory','meta_fbp'=>'fb.1.1700000000000.12345'];
    }
    private function fakeSuccess(): void {Http::fake(['https://graph.facebook.com/*/events'=>Http::response(['events_received'=>1,'messages'=>[]],200)]);}

    public function test_admin_configuration_encrypts_token_masks_every_response_and_can_replace_or_delete_it(): void
    {
        $this->actingAs($this->admin,'web');
        $body=collect(MetaTrackingSetting::defaults())->except(['last_test_at','last_test_result','last_test_error'])->merge(['pixel_id'=>'123456789012345','access_token'=>$this->token,'tracking_enabled'=>true,'pixel_enabled'=>true,'capi_enabled'=>true])->all();
        $r=$this->putJson('/api/v1/admin/settings/meta',$body)->assertOk()->assertJsonPath('data.token_present',true)->assertJsonPath('data.access_token_masked','••••••••');
        $this->assertStringNotContainsString($this->token,$r->getContent());
        $raw=DB::table('meta_tracking_settings')->value('access_token');$this->assertNotSame($this->token,$raw);$this->assertSame($this->token,Crypt::decryptString($raw));
        $public=$this->getJson('/api/v1/store/meta-config')->assertOk()->assertJsonPath('data.consent','unknown');
        foreach(['access_token','access_token_masked','token_present','test_event_code','last_test_result'] as $key)$public->assertJsonMissingPath('data.'.$key);
        $body['access_token']='replacement-memory-token';$this->putJson('/api/v1/admin/settings/meta',$body)->assertOk();
        $this->assertSame('replacement-memory-token',MetaTrackingSetting::current()->access_token);
        unset($body['access_token']);$this->putJson('/api/v1/admin/settings/meta',$body)->assertOk();$this->assertSame('replacement-memory-token',MetaTrackingSetting::current()->access_token);
        $body['remove_token']=true;$body['capi_enabled']=false;$this->putJson('/api/v1/admin/settings/meta',$body)->assertOk()->assertJsonPath('data.token_present',false);
        $this->assertNull(DB::table('meta_tracking_settings')->value('access_token'));$this->assertSame(1,MetaTrackingSetting::count());Http::assertNothingSent();
    }
    public function test_purchase_is_recorded_with_new_order_and_queued_without_waiting_for_confirmation_or_network(): void
    {
        $this->configure();$c=$this->consent();$this->fakeSuccess();
        $p=$this->payload();$r=$this->postJson('/api/v1/orders',$p)->assertCreated()->assertJsonPath('tracking.event_name','Purchase')->assertJsonPath('tracking.custom_data.value',151)->assertJsonPath('tracking.custom_data.currency','MAD')->assertJsonPath('tracking.custom_data.num_items',2);
        $order=Order::findOrFail($r->json('data.id'));$this->assertSame('new',$order->status);$id=$order->meta_purchase_event_id;
        $this->assertSame($id,$r->json('tracking.event_id'));$this->assertSame($c->id,$order->meta_consent_id);$this->assertSame(1,MetaConversionEvent::count());
        $this->assertSame(1,DB::table('meta_tracking_jobs')->count());Http::assertNothingSent();
        $event=MetaConversionEvent::findOrFail($id);$this->assertSame('pending',$event->status);
        $raw=DB::table('meta_conversion_events')->value('payload');$this->assertStringNotContainsString('Isolated browser',$raw);$this->assertStringNotContainsString($this->token,$raw);
        $job=DB::table('meta_tracking_jobs')->value('payload');$this->assertStringContainsString($id,$job);$this->assertStringNotContainsString($this->token,$job);$this->assertStringNotContainsString('0612345678',$job);
        $this->product->update(['price'=>'1000.00']); // Delivery must retain the order snapshot, never today's product price.
        app(MetaEventDelivery::class)->attempt($id);
        Http::assertSent(function($request)use($id){$data=$request['data'][0];return $data['event_name']==='Purchase'&&$data['event_id']===$id&&$data['action_source']==='website'
            &&$data['custom_data']['value']===151&&$data['user_data']['ph']===[hash('sha256','212612345678')]&&!isset($data['user_data']['em'])&&!isset($data['user_data']['fn']);});
        $this->assertSame('sent',$event->fresh()->status);$this->assertNull($event->fresh()->payload);
        $this->postJson('/api/v1/orders',$p)->assertOk()->assertJsonPath('tracking.event_id',$id);
        $this->actingAs($this->admin,'web')->postJson('/api/v1/admin/orders/'.$order->id.'/status',['status'=>'confirmed'])->assertOk();
        app(MetaEventDelivery::class)->attempt($id);Http::assertSentCount(1);$this->assertSame(1,MetaConversionEvent::count());
        $second=$this->postJson('/api/v1/orders',$this->payload())->assertCreated();$this->assertNotSame($id,$second->json('tracking.event_id'));$this->assertSame(2,MetaConversionEvent::count());
    }
    public function test_failed_orders_no_consent_or_disabled_purchase_never_create_a_purchase_event(): void
    {
        $s=$this->configure();
        $this->postJson('/api/v1/orders',$this->payload())->assertCreated()->assertJsonPath('tracking',null);$this->assertSame(0,MetaConversionEvent::count());
        $c=$this->consent();
        $this->postJson('/api/v1/orders',array_replace($this->payload(),['quantity'=>0]))->assertUnprocessable();$this->assertSame(0,MetaConversionEvent::count());
        $this->postJson('/api/v1/orders',array_replace($this->payload(),['marketing_consent'=>false]))->assertCreated()->assertJsonPath('tracking',null);
        $s->event_purchase_enabled=false;$s->save();$this->postJson('/api/v1/orders',$this->payload())->assertCreated()->assertJsonPath('tracking',null);
        $s->event_purchase_enabled=true;$s->tracking_enabled=false;$s->save();$this->postJson('/api/v1/orders',$this->payload())->assertCreated()->assertJsonPath('tracking',null);
        $this->assertSame(0,MetaConversionEvent::count());$this->assertSame(0,DB::table('meta_tracking_jobs')->count());Http::assertNothingSent();
    }
    public function test_transient_failure_retries_with_same_event_id_and_never_blocks_order_or_sends_again_after_success(): void
    {
        $this->configure();$this->consent();Http::fakeSequence()->push(['error'=>['code'=>2,'is_transient'=>true]],503)->push(['events_received'=>1],200);
        $r=$this->postJson('/api/v1/orders',$this->payload())->assertCreated();$id=$r->json('tracking.event_id');
        $this->assertTrue(app(MetaEventDelivery::class)->attempt($id));$e=MetaConversionEvent::findOrFail($id);$this->assertSame('retry',$e->status);
        $this->assertSame('new',Order::first()->status);$this->travel(16)->seconds();
        $this->assertFalse(app(MetaEventDelivery::class)->attempt($id));$this->assertSame('sent',$e->fresh()->status);
        app(MetaEventDelivery::class)->attempt($id);Http::assertSentCount(2);
        foreach(Http::recorded() as [$request])$this->assertSame($id,$request['data'][0]['event_id']);
    }
    public function test_withdrawal_cancels_pending_events_erases_matching_data_and_prevents_retroactive_sending(): void
    {
        $this->configure();$c=$this->consent();$p=$this->payload();$r=$this->postJson('/api/v1/orders',$p)->assertCreated();$id=$r->json('tracking.event_id');
        $this->postJson('/api/v1/store/marketing-consent',['granted'=>false])->assertOk()->assertJsonPath('consent','denied');
        $this->assertFalse($c->fresh()->valid());$event=MetaConversionEvent::findOrFail($id);$this->assertSame('cancelled',$event->status);$this->assertNull($event->payload);
        app(MetaEventDelivery::class)->attempt($id);Http::assertNothingSent();
        $this->postJson('/api/v1/orders',$p)->assertOk()->assertJsonPath('tracking',null);
        $this->postJson('/api/v1/store/marketing-consent',['granted'=>true])->assertOk();app(MetaEventDelivery::class)->attempt($id);Http::assertNothingSent();
    }
    public function test_pageview_viewcontent_and_checkout_are_trusted_aggregates_and_purchase_cannot_be_forged(): void
    {
        $this->configure();$this->consent();
        foreach(['PageView','ViewContent','InitiateCheckout'] as $name){
            $id=(string)Str::uuid();$body=['event_name'=>$name,'event_id'=>$id,'source_path'=>'/products/meta-memory','product_id'=>$this->product->id,'quantity'=>2,'value'=>1,'currency'=>'USD'];
            $r=$this->postJson('/api/v1/store/meta-events',$body)->assertAccepted()->assertJsonPath('tracking.event_id',$id);
            if($name!=='PageView')$r->assertJsonPath('tracking.custom_data.value',$name==='ViewContent'?75.5:151)->assertJsonPath('tracking.custom_data.currency','MAD');
            $this->postJson('/api/v1/store/meta-events',$body)->assertAccepted();
        }
        $this->assertSame(3,MetaConversionEvent::count());$this->assertSame(3,DB::table('meta_tracking_jobs')->count());
        $this->postJson('/api/v1/store/meta-events',['event_name'=>'Purchase','event_id'=>(string)Str::uuid(),'source_path'=>'/'])->assertUnprocessable();
        $this->postJson('/api/v1/store/meta-events',['event_name'=>'PageView','event_id'=>(string)Str::uuid(),'source_path'=>'/admin/dashboard'])->assertUnprocessable();
        Http::assertNothingSent();
    }
    public function test_event_switches_and_latest_configuration_are_checked_before_delivery(): void
    {
        $s=$this->configure();$this->consent();$r=$this->postJson('/api/v1/orders',$this->payload())->assertCreated();
        $s->tracking_enabled=false;$s->save();app(MetaEventDelivery::class)->attempt($r->json('tracking.event_id'));
        $this->assertSame('cancelled',MetaConversionEvent::first()->status);Http::assertNothingSent();
        $s->tracking_enabled=true;$s->event_pageview_enabled=false;$s->save();
        $this->postJson('/api/v1/store/meta-events',['event_name'=>'PageView','event_id'=>(string)Str::uuid(),'source_path'=>'/'])->assertAccepted()->assertJsonPath('tracking',null);
        $this->assertSame(1,MetaConversionEvent::count());
    }
    public function test_diagnostic_is_real_read_only_access_check_and_does_not_make_a_fake_conversion(): void
    {
        $this->configure();$this->actingAs($this->admin,'web');
        Http::fakeSequence()->push(['id'=>'123456789012345'],200)->push(['error'=>['code'=>190,'message'=>$this->token]],400);
        $this->postJson('/api/v1/admin/settings/meta/test')->assertAccepted();Http::assertNothingSent();
        $testId=substr(MetaTrackingSetting::current()->last_test_result,8);
        (new \App\Jobs\TestMetaConnection($testId))->handle(app(\App\Services\MetaConversionsApi::class));
        $this->getJson('/api/v1/admin/settings/meta')->assertOk()->assertJsonPath('data.last_test_result','access_verified');
        Http::assertSent(fn($request)=>$request->method()==='GET'&&$request->url()==='https://graph.facebook.com/v26.0/123456789012345?fields=id');
        $this->assertSame(0,MetaConversionEvent::count());$this->assertSame(0,Order::count());
        $this->postJson('/api/v1/admin/settings/meta/test')->assertAccepted();
        $testId=substr(MetaTrackingSetting::current()->last_test_result,8);
        (new \App\Jobs\TestMetaConnection($testId))->handle(app(\App\Services\MetaConversionsApi::class));
        $r=$this->getJson('/api/v1/admin/settings/meta')->assertOk()->assertJsonPath('data.last_test_result','failed');$this->assertStringNotContainsString($this->token,$r->getContent());
    }
    public function test_admin_protection_and_csrf_and_cookie_security(): void
    {
        foreach([['GET','settings/meta'],['PUT','settings/meta'],['POST','settings/meta/test']] as [$method,$path])$this->json($method,'/api/v1/admin/'.$path)->assertUnauthorized();
        $this->admin->role='user';$this->admin->save();$this->actingAs($this->admin,'web')->getJson('/api/v1/admin/settings/meta')->assertForbidden();
        config(['sanctum.middleware.validate_csrf_token'=>StrictMetaCsrf::class]);
        $this->postJson('/api/v1/store/marketing-consent',['granted'=>true])->assertStatus(419);
        $this->postJson('/api/v1/store/meta-events',[])->assertStatus(419);
        $this->admin->role='admin';$this->admin->save();$this->actingAs($this->admin,'web');
        $this->putJson('/api/v1/admin/settings/meta',[])->assertStatus(419);$this->postJson('/api/v1/admin/settings/meta/test')->assertStatus(419);
    }
    public function test_atomicity_no_events_survive_rolled_back_orders_and_payloads_expire(): void
    {
        $this->configure();$this->consent();DB::beginTransaction();
        $this->postJson('/api/v1/orders',$this->payload())->assertCreated();$this->assertSame(1,MetaConversionEvent::count());DB::rollBack();
        $this->assertSame(0,Order::count());$this->assertSame(0,MetaConversionEvent::count());$this->assertSame(0,DB::table('meta_tracking_jobs')->count());
        $r=$this->postJson('/api/v1/orders',$this->payload())->assertCreated();$this->travel(25)->hours();
        app(MetaEventDelivery::class)->attempt($r->json('tracking.event_id'));$this->assertSame('cancelled',MetaConversionEvent::first()->status);$this->assertNull(MetaConversionEvent::first()->payload);Http::assertNothingSent();
    }
    public function test_queue_insert_failure_preserves_order_and_outbox_and_retry_command_recovers(): void
    {
        $this->configure();$this->consent();
        $manager=\Illuminate\Support\Facades\Queue::getFacadeRoot();
        \Illuminate\Support\Facades\Queue::shouldReceive('connection')->with('meta')->once()->andThrow(new \RuntimeException('isolated queue failure'));
        try{$this->postJson('/api/v1/orders',$this->payload())->assertCreated();}
        finally{\Illuminate\Support\Facades\Queue::swap($manager);}
        $this->assertSame(1,Order::count());$this->assertSame('pending',MetaConversionEvent::firstOrFail()->status);$this->assertSame(0,DB::table('meta_tracking_jobs')->count());
        $this->travel(4)->minutes();$this->artisan('meta:retry')->assertSuccessful();$this->assertSame(1,DB::table('meta_tracking_jobs')->count());
        $this->travel(4)->minutes();$this->artisan('meta:retry')->assertSuccessful();$this->assertSame(1,DB::table('meta_tracking_jobs')->count());Http::assertNothingSent();
    }
    public function test_worker_leases_repeated_failures_and_channel_only_modes(): void
    {
        $s=$this->configure();$this->consent();
        $s->capi_enabled=false;$s->save();$this->postJson('/api/v1/orders',$this->payload())->assertCreated()->assertJsonPath('tracking.pixel_enabled',true);
        $this->assertSame('browser_only',MetaConversionEvent::first()->status);$this->assertSame(0,DB::table('meta_tracking_jobs')->count());
        $s->capi_enabled=true;$s->pixel_enabled=false;$s->save();$r=$this->postJson('/api/v1/orders',$this->payload())->assertCreated()->assertJsonPath('tracking.pixel_enabled',false);$id=$r->json('tracking.event_id');
        $e=MetaConversionEvent::findOrFail($id);$e->update(['status'=>'processing','lease_id'=>(string)Str::uuid(),'lease_until'=>now()->addSeconds(30)]);
        $this->assertTrue(app(MetaEventDelivery::class)->attempt($id));Http::assertNothingSent();
        $this->travel(31)->seconds();Http::fake(['https://graph.facebook.com/*'=>Http::response(['error'=>['is_transient'=>true,'code'=>2]],503)]);
        for($i=0;$i<6;$i++){app(MetaEventDelivery::class)->attempt($id);$this->travel(16)->minutes();}
        $this->assertSame('failed',$e->fresh()->status);$this->assertSame(6,$e->fresh()->attempts);$this->assertNull($e->fresh()->payload);Http::assertSentCount(6);
        foreach(Http::recorded() as [$request])$this->assertSame($id,$request['data'][0]['event_id']);
    }
}
class StrictMetaCsrf extends \Illuminate\Foundation\Http\Middleware\ValidateCsrfToken{protected function runningUnitTests(){return false;}}

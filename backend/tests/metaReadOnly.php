<?php
// No live conversion, no live credential configuration, no test purchase in the shop DB.
require __DIR__.'/../vendor/autoload.php';$app=require __DIR__.'/../bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
use Illuminate\Support\Facades\{DB,Auth,Http};
use App\Models\{MetaTrackingSetting,MetaConversionEvent,MarketingConsent,User,Product};

function verifyMeta($ok,$message){if(!$ok)throw new RuntimeException($message);}
verifyMeta(in_array(config('database.default'),['mysql','mariadb'],true),'Expected real MySQL/MariaDB');
$dir=storage_path('framework/testing');if(!is_dir($dir))mkdir($dir,0777,true);
$fingerprints=function(){
    $data=[];
    foreach(['orders'=>['id','status','quantity','unit_price','total','submission_id'],'products'=>['id','name','price','stock'],'users'=>['id','email','password','role'],'store_settings'=>['id','name','orders_enabled','delivery_fee']] as $table=>$fields){$rows=DB::table($table)->select($fields)->orderBy('id')->get();$data[$table]=['count'=>$rows->count(),'hash'=>hash('sha256',$rows->toJson())];}
    return $data;
};
if(in_array('--baseline',$argv,true)){file_put_contents($dir.'/meta-baseline.json',json_encode($fingerprints()));echo 'Business-data fingerprints captured without exporting private rows.'.PHP_EOL;exit;}
$baseline=json_decode(file_get_contents($dir.'/meta-baseline.json'),true);verifyMeta($baseline===$fingerprints(),'Business data changed');
$counts=['settings'=>MetaTrackingSetting::count(),'events'=>MetaConversionEvent::count(),'consents'=>MarketingConsent::count(),'jobs'=>DB::table('meta_tracking_jobs')->count()];
Http::preventStrayRequests();config(['session.driver'=>'array']);
DB::statement('SET TRANSACTION READ ONLY');DB::beginTransaction();
try{
    $kernel=app(Illuminate\Contracts\Http\Kernel::class);$admin=User::where('role','admin')->firstOrFail();
    foreach(['store/meta-config','admin/settings/meta'] as $path){
        if(str_starts_with($path,'admin/'))Auth::guard('web')->setUser($admin);
        $req=Illuminate\Http\Request::create('http://127.0.0.1:8000/api/v1/'.$path,'GET',[],[],[],['HTTP_ORIGIN'=>'http://127.0.0.1:5173','HTTP_ACCEPT'=>'application/json']);
        $res=$kernel->handle($req);verifyMeta($res->getStatusCode()===200,'Meta GET failed');$body=json_decode($res->getContent(),true);
        verifyMeta(!array_key_exists('access_token',$body['data']),'Token exposed');
        if($path==='store/meta-config'){verifyMeta(!array_key_exists('token_present',$body['data']),'Private configuration leaked');file_put_contents($dir.'/meta-public-actual.json',json_encode($body['data']));}
        echo 'HTTP '.$path.': 200; allowlist verified.'.PHP_EOL;
    }
    $products=Product::with(['category','images','descriptionItems','specifications','boxItems'])->get();
    $request=Illuminate\Http\Request::create('/');
    $public=$products->map(fn($p)=>(new App\Http\Resources\ProductResource($p))->toArray($request))->values();
    file_put_contents($dir.'/meta-products-actual.json',json_encode($public,JSON_UNESCAPED_UNICODE));
}finally{DB::rollBack();}
if(!$counts['settings']){
    DB::beginTransaction();
    try{
        $token='rollback-only-'.bin2hex(random_bytes(24));
        $setting=new MetaTrackingSetting(MetaTrackingSetting::defaults());$setting->id=1;$setting->access_token=$token;$setting->save();
        $raw=DB::table('meta_tracking_settings')->value('access_token');verifyMeta($raw!==$token,'Token stored in plaintext');verifyMeta(Illuminate\Support\Facades\Crypt::decryptString($raw)===$token,'Encryption roundtrip failed');
        verifyMeta(!str_contains(json_encode($setting->adminData()),$token),'Token returned to Admin');verifyMeta(!str_contains(json_encode($setting->publicData()),$token),'Token returned publicly');
        echo 'MySQL encrypted token roundtrip verified in rollback-only transaction; no Meta HTTP request.'.PHP_EOL;
    }finally{DB::rollBack();}
}
verifyMeta($counts===['settings'=>MetaTrackingSetting::count(),'events'=>MetaConversionEvent::count(),'consents'=>MarketingConsent::count(),'jobs'=>DB::table('meta_tracking_jobs')->count()],'Tracking state changed');
verifyMeta($baseline===$fingerprints(),'Business data changed');Http::assertNothingSent();
echo 'Orders, products, store settings and Admin credentials unchanged. No conversion or tracking configuration persisted.'.PHP_EOL;

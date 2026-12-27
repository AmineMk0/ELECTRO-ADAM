<?php
// Verifies real DB/settings without changing shop information, credentials or placing orders.
require __DIR__.'/../vendor/autoload.php';$app=require __DIR__.'/../bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
use Illuminate\Support\Facades\{DB,Schema,Auth};
use App\Models\{StoreSetting,User};
use App\Services\StoreSettings;

function verify($ok,$message){if(!$ok)throw new RuntimeException($message);}
verify(in_array(config('database.default'),['mysql','mariadb'],true),'Expected MySQL/MariaDB');
$dir=storage_path('framework/testing');if(!is_dir($dir))mkdir($dir,0777,true);
$fingerprints=function(){
    $result=[];
    foreach(['orders'=>['id','status','quantity','unit_price','total','submission_id'],'products'=>['id','name','price','stock'],'users'=>['id','name','email','password','role']] as $table=>$fields){
        $rows=DB::table($table)->select($fields)->orderBy('id')->get();
        $result[$table]=['count'=>$rows->count(),'hash'=>hash('sha256',$rows->toJson())];
    }
    return $result;
};
if(in_array('--baseline',$argv,true)){file_put_contents($dir.'/settings-baseline.json',json_encode($fingerprints()));echo 'Business-data fingerprints captured (no private row data exported).'.PHP_EOL;exit;}
$baseline=json_decode(file_get_contents($dir.'/settings-baseline.json'),true);
verify($baseline===$fingerprints(),'Business data changed since baseline');
verify(Schema::hasColumns('orders',['subtotal','delivery_fee','confirmation_message']),'Missing order snapshot columns');
$before=StoreSetting::count();verify($before<=1,'Conflicting settings rows');
DB::statement('SET TRANSACTION READ ONLY');DB::beginTransaction();
try{
    $settings=StoreSetting::current()->publicData();
    config(['session.driver'=>'array']);$kernel=app(Illuminate\Contracts\Http\Kernel::class);$admin=User::where('role','admin')->firstOrFail();
    foreach(['store/settings','admin/settings'] as $route){
        if(str_starts_with($route,'admin/'))Auth::guard('web')->setUser($admin);
        $request=Illuminate\Http\Request::create('http://127.0.0.1:8000/api/v1/'.$route,'GET',[],[],[],['HTTP_ORIGIN'=>'http://127.0.0.1:5173','HTTP_ACCEPT'=>'application/json']);
        $response=$kernel->handle($request);verify($response->getStatusCode()===200,'HTTP settings failed');
        $data=json_decode($response->getContent(),true)['data'];verify($settings===$data,'Public/admin settings mismatch');
        foreach(['password','id','logo_path','role'] as $key)verify(!array_key_exists($key,$data),'Private field leaked');
        echo 'HTTP '.$route.': 200; MySQL values match; public allowlist verified.'.PHP_EOL;
    }
    file_put_contents($dir.'/settings-actual.json',json_encode($settings,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT));
}finally{DB::rollBack();}
// A no-op save exercises MySQL types, singleton creation, and is always rolled back.
DB::beginTransaction();
try{
    $values=StoreSetting::current()->only(array_keys(StoreSetting::defaults()));
    $saved=app(StoreSettings::class)->save($values);verify($saved->id===1,'Singleton key mismatch');verify(StoreSetting::count()===1,'Multiple singleton rows');
    verify($saved->only(array_keys(StoreSetting::defaults()))===$values,'Stored MySQL values mismatch');
    echo 'MySQL singleton save/read verified inside a rollback-only transaction.'.PHP_EOL;
}finally{DB::rollBack();}
verify(StoreSetting::count()===$before,'Settings not restored');verify($baseline===$fingerprints(),'Business data changed');
echo 'Original products, orders, amounts and admin credentials unchanged; no persistent settings save.'.PHP_EOL;

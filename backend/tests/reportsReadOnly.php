<?php
// Read-only verification against the configured shop DB. No accounts, fixtures, migrations or writes.
require __DIR__.'/../vendor/autoload.php';
$app=require __DIR__.'/../bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
use Illuminate\Support\Facades\DB;
use App\Services\{ReportAnalytics,ReportPeriod};
use Carbon\CarbonImmutable;

function check($condition,$message){if(!$condition)throw new RuntimeException($message);}
check(in_array(config('database.default'),['mysql','mariadb'],true),'Expected configured MySQL/MariaDB');
DB::statement('SET TRANSACTION READ ONLY');
DB::beginTransaction();
try {
    $raw=DB::table('orders as o')->leftJoin('products as p','p.id','=','o.product_id')->leftJoin('categories as c','c.id','=','p.category_id')
        ->select(['o.id','o.product_id','o.status','o.created_at','o.total','o.quantity','o.city','c.id as category_id'])->get();
    $products=DB::table('products')->get(['stock','low_stock_threshold']);
    $analytics=app(ReportAnalytics::class);
    $first=$raw->min('created_at');
    $from=$first?CarbonImmutable::parse($first,config('app.timezone'))->setTimezone('Africa/Casablanca')->toDateString():CarbonImmutable::now('Africa/Casablanca')->toDateString();
    $queries=[['period'=>'today'],['period'=>'7days'],['period'=>'30days'],['period'=>'month'],['period'=>'custom','from'=>$from,'to'=>CarbonImmutable::now('Africa/Casablanca')->toDateString()]];
    $snapshots=[];
    foreach($queries as $filter){
        $period=new ReportPeriod(new Illuminate\Http\Request($filter));$snapshot=$analytics->snapshot($period);
        $orders=$raw->filter(function($o)use($period){$date=CarbonImmutable::parse($o->created_at,config('app.timezone'));return $date->gte($period->from)&&$date->lt($period->until);});
        $delivered=$orders->where('status','delivered');
        $cents=fn($rows)=>$rows->sum(fn($o)=>(int)round((float)$o->total*100));
        check($orders->count()===$snapshot['overview']['orders'],'Order count mismatch');
        check($delivered->count()===$snapshot['overview']['completed'],'Completed mismatch');
        check($cents($delivered)===(int)round($snapshot['overview']['revenue']*100),'Revenue mismatch');
        check($orders->where('status','cancelled')->count()===$snapshot['overview']['cancelled'],'Cancelled mismatch');
        check((int)round(array_sum(array_column($snapshot['series'],'revenue'))*100)===$cents($delivered),'Sales chart mismatch');
        check(array_sum(array_column($snapshot['series'],'orders'))===$orders->count(),'Orders chart mismatch');
        foreach($snapshot['series'] as $bucket){
            $start=CarbonImmutable::parse($bucket['from'],'Africa/Casablanca');$end=CarbonImmutable::parse($bucket['to'],'Africa/Casablanca')->addDay();
            $expected=$orders->filter(fn($o)=>CarbonImmutable::parse($o->created_at,config('app.timezone'))->gte($start)&&CarbonImmutable::parse($o->created_at,config('app.timezone'))->lt($end));
            check($expected->count()===$bucket['orders'],'Bucket mismatch');
            foreach(array_keys(ReportAnalytics::STATUSES) as $status)check($expected->where('status',$status)->count()===$bucket['statuses'][$status],'Status chart mismatch');
        }
        $rank=$delivered->groupBy('product_id')->map(fn($rows)=>['quantity'=>$rows->sum('quantity'),'cents'=>$cents($rows)])->all();
        $previous=PHP_INT_MAX;
        foreach($snapshot['top-products'] as $r){check((int)$r->quantity===$rank[$r->id]['quantity'],'Product units mismatch');check((int)round($r->revenue*100)===$rank[$r->id]['cents'],'Product revenue mismatch');check($previous>=(int)$r->quantity,'Rank mismatch');$previous=(int)$r->quantity;}
        foreach($snapshot['categories'] as $r){$rows=$delivered->where('category_id',$r->id);check($rows->sum('quantity')==(int)$r->quantity,'Category quantity mismatch');check($cents($rows)===(int)round($r->revenue*100),'Category revenue mismatch');}
        foreach($snapshot['cities'] as $r){$rows=$orders->filter(fn($o)=>trim($o->city)===$r->name);check($rows->count()===(int)$r->orders,'City orders mismatch');check($cents($rows->where('status','delivered'))===(int)round($r->revenue*100),'City revenue mismatch');}
        check($products->sum('stock')==(int)$snapshot['stock']['total_quantity'],'Stock quantity mismatch');
        check($products->where('stock',0)->count()==(int)$snapshot['stock']['out'],'Out stock mismatch');
        check($products->filter(fn($p)=>$p->stock>0&&$p->stock<=$p->low_stock_threshold)->count()==(int)$snapshot['stock']['low'],'Low stock mismatch');
        echo json_encode(['period'=>$filter['period'],'orders'=>$snapshot['overview']['orders'],'completed'=>$snapshot['overview']['completed'],'revenue'=>$snapshot['overview']['revenue'],'result'=>'MATCH'],JSON_UNESCAPED_UNICODE).PHP_EOL;
        $snapshots[$filter['period']]=$snapshot;
    }
    // Aggregated payload only, for the export render/readback checks; no customer identities.
    $path=storage_path('framework/testing');if(!is_dir($path))mkdir($path,0777,true);
    file_put_contents($path.'/reports-actual.json',json_encode($snapshot,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT));
    file_put_contents($path.'/reports-periods.json',json_encode($snapshots,JSON_UNESCAPED_UNICODE));
    // Exercise the actual HTTP middleware/controllers using an existing admin in an array-only test session.
    config(['session.driver'=>'array']);
    $admin=App\Models\User::where('role','admin')->firstOrFail();
    $kernel=app(Illuminate\Contracts\Http\Kernel::class);
    foreach(['overview','top-products','categories','cities','export-data'] as $section){
        Illuminate\Support\Facades\Auth::guard('web')->setUser($admin);
        $request=Illuminate\Http\Request::create('http://127.0.0.1:8000/api/v1/admin/reports/'.$section.'?period=30days','GET',[],[],[],['HTTP_ORIGIN'=>'http://127.0.0.1:5173','HTTP_ACCEPT'=>'application/json']);
        $response=$kernel->handle($request);
        check($response->getStatusCode()===200,'Real MySQL HTTP report failed: '.$section.' '.$response->getContent());
        echo 'HTTP '.$section.': 200 (existing admin, nonpersistent test session)'.PHP_EOL;
    }
    echo 'Read-only MySQL reconciliation passed; storage timezone: '.config('app.timezone').PHP_EOL;
}finally{DB::rollBack();}

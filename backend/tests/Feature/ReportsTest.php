<?php
namespace Tests\Feature;

use App\Models\{Category,Product,Order,User};
use App\Services\{ReportPeriod,ReportAnalytics};
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Tests\TestCase;

class ReportsTest extends TestCase
{
    private Product $first;
    private Product $second;

    protected function setUp(): void
    {
        parent::setUp();
        // Fixtures exist ONLY in disposable SQLite memory. Never seed the shop's MySQL.
        $this->assertSame('sqlite',config('database.default'));
        $this->assertSame(':memory:',config('database.connections.sqlite.database'));
        $this->artisan('migrate',['--force'=>true])->assertSuccessful();
        config(['app.timezone'=>'UTC']);
        $this->withHeader('Origin','http://127.0.0.1:5173');
        $a=Category::create(['name'=>'فئة أ','slug'=>'a','status'=>'active']);
        $b=Category::create(['name'=>'فئة ب','slug'=>'b','status'=>'active']);
        $this->first=Product::create(['category_id'=>$a->id,'name'=>'منتج أ','slug'=>'a','reference'=>'a','price'=>9999,'stock'=>3,'low_stock_threshold'=>5]);
        $this->second=Product::create(['category_id'=>$b->id,'name'=>'منتج ب','slug'=>'b','reference'=>'b','price'=>8888,'stock'=>0,'low_stock_threshold'=>2]);
    }

    private function admin(string $role='admin'): void
    {
        $u=new User(['name'=>'Test','email'=>'test@example.test','password'=>'LongPassword!123']);$u->role=$role;$u->save();$this->actingAs($u,'web');
    }

    private function order(Product $product,string $status,string $created,int $qty=1,string $amount='100.00',string $city='الرباط'): void
    {
        Order::create(['product_id'=>$product->id,'product_name'=>'الاسم عند الطلب','customer_name'=>'Memory only','phone'=>'0612345678','city'=>$city,'neighborhood'=>'Memory',
            'quantity'=>$qty,'unit_price'=>'50.00','total'=>$amount,'status'=>$status,'submission_id'=>(string)\Illuminate\Support\Str::uuid(),'submission_hash'=>str_repeat('a',64),
            'created_at'=>$created,'updated_at'=>$created]);
    }

    public function test_realized_revenue_snapshots_rankings_categories_cities_and_shared_stock(): void
    {
        $this->admin();
        $this->order($this->first,'delivered','2026-11-07 23:00:00',2,'100.00'); // Morocco Nov 8, 00:00
        $this->order($this->second,'delivered','2026-11-08 12:00:00',5,'250.00','فاس');
        foreach(['new','confirmed','shipping','cancelled'] as $s)$this->order($this->first,$s,'2026-11-08 12:00:00',10,'900.00');
        $this->order($this->first,'delivered','2026-11-07 22:59:59',2,'800.00');
        $this->order($this->first,'delivered','2026-11-08 23:00:00',2,'700.00');
        $query='?period=custom&from=2026-11-08&to=2026-11-08';
        $r=$this->getJson('/api/v1/admin/reports/overview'.$query)->assertOk();
        $r->assertJsonPath('data.overview.orders',6)->assertJsonPath('data.overview.completed',2)->assertJsonPath('data.overview.cancelled',1);
        $this->assertEquals(350,$r->json('data.overview.revenue'));
        $this->assertEquals(175,$r->json('data.overview.average_order'));
        $this->assertEquals(33.33,$r->json('data.overview.completion_rate'));
        $r->assertJsonPath('data.series.0.statuses.confirmed',1)->assertJsonPath('data.series.0.statuses.shipping',1);
        $this->assertEquals(350,$r->json('data.series.0.revenue'));
        $this->getJson('/api/v1/admin/reports/top-products'.$query.'&per_page=1')->assertOk()->assertJsonPath('total',2)->assertJsonPath('data.0.id',$this->second->id);
        $this->getJson('/api/v1/admin/reports/top-products'.$query.'&per_page=1&page=2')->assertJsonPath('data.0.id',$this->first->id);
        $cats=$this->getJson('/api/v1/admin/reports/categories'.$query)->assertOk()->json('data');
        $this->assertEquals(5,$cats[0]['quantity']);$this->assertEquals(71.43,$cats[0]['percentage']);
        $cities=$this->getJson('/api/v1/admin/reports/cities'.$query)->assertOk()->json('data');
        $this->assertEquals('الرباط',$cities[0]['name']);$this->assertEquals(5,$cities[0]['orders']);$this->assertEquals(100,$cities[0]['revenue']);
        $stock=$this->getJson('/api/v1/admin/stock/stats')->assertOk()->json('data');
        $this->assertEquals($stock,$r->json('data.stock'));$this->assertEquals(1,$stock['low']);$this->assertEquals(1,$stock['out']);$this->assertEquals(3,$stock['total_quantity']);
        $export=$this->getJson('/api/v1/admin/reports/export-data'.$query.'&per_page=1')->assertOk();
        $export->assertJsonCount(2,'data.top-products')->assertJsonCount(2,'data.categories')->assertJsonCount(2,'data.cities');
        $this->assertEquals($r->json('data.overview'),$export->json('data.overview'));
        \Illuminate\Support\Facades\DB::enableQueryLog();
        try {
            app(ReportAnalytics::class)->snapshot(new ReportPeriod(new Request(['period'=>'custom','from'=>'2026-11-08','to'=>'2026-11-08'])));
            $this->assertLessThanOrEqual(8,count(\Illuminate\Support\Facades\DB::getQueryLog()),'Report aggregation must not load relations per row');
        } finally { \Illuminate\Support\Facades\DB::disableQueryLog(); }
    }

    public function test_empty_period_has_true_zeros_and_every_bucket(): void
    {
        $this->admin();
        $r=$this->getJson('/api/v1/admin/reports/overview?period=custom&from=2026-01-01&to=2026-01-07')->assertOk();
        $r->assertJsonPath('data.overview.orders',0)->assertJsonPath('data.overview.completion_rate',0)->assertJsonCount(7,'data.series');
        foreach($r->json('data.series') as $row){$this->assertEquals(0,$row['revenue']);$this->assertEquals(0,array_sum($row['statuses']));}
        $this->getJson('/api/v1/admin/reports/top-products?period=today')->assertOk()->assertJsonPath('total',0);
    }

    public function test_period_presets_validation_long_ranges_and_morocco_dst(): void
    {
        $this->admin();CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-08 12:00:00','Africa/Casablanca'));
        try {
            foreach(['today'=>'2026-11-08','7days'=>'2026-11-02','30days'=>'2026-10-10','month'=>'2026-11-01'] as $preset=>$date)
                $this->getJson('/api/v1/admin/reports/overview?period='.$preset)->assertOk()->assertJsonPath('data.period.from',$date)->assertJsonPath('data.period.to','2026-11-08');
        }finally{CarbonImmutable::setTestNow();}
        foreach(['period=custom','period=custom&from=2026-11-09&to=2026-11-08','period=invalid','per_page=101','period=custom&from=2000-01-01&to=2026-11-08'] as $q)
            $this->getJson('/api/v1/admin/reports/overview?'.$q)->assertUnprocessable();
        foreach(['2026-01-01&to=2026-04-01'=>'week','2025-01-01&to=2026-11-08'=>'month'] as $dates=>$grain)
            $this->getJson('/api/v1/admin/reports/overview?period=custom&from='.$dates)->assertOk()->assertJsonPath('data.period.granularity',$grain);
        $p=new ReportPeriod(new Request(['period'=>'custom','from'=>'2026-02-15','to'=>'2026-02-15']));
        $this->assertEquals(25,($p->until->utc()->timestamp-$p->from->utc()->timestamp)/3600);
        $p=new ReportPeriod(new Request(['period'=>'custom','from'=>'2026-03-22','to'=>'2026-03-22']));
        $this->assertEquals(23,($p->until->utc()->timestamp-$p->from->utc()->timestamp)/3600);
        config(['app.timezone'=>'Africa/Casablanca']);
        $this->assertSame('2026-03-22 00:00:00',$p->databaseTime($p->from));
        $this->order($this->first,'delivered','2026-03-22 00:00:00',1,'125.00');
        $this->order($this->first,'delivered','2026-03-23 00:00:00',1,'200.00');
        $this->getJson('/api/v1/admin/reports/overview?period=custom&from=2026-03-22&to=2026-03-22')->assertJsonPath('data.overview.orders',1);
    }

    public function test_every_reports_endpoint_requires_an_admin_session(): void
    {
        foreach(['overview','top-products','categories','cities','export-data'] as $section)
            $this->getJson('/api/v1/admin/reports/'.$section)->assertUnauthorized();
        $this->admin('member');
        foreach(['overview','top-products','categories','cities','export-data'] as $section)
            $this->getJson('/api/v1/admin/reports/'.$section)->assertForbidden();
    }

    public function test_product_renames_do_not_split_the_product_ranking(): void
    {
        $this->admin();
        $this->order($this->first,'delivered','2026-11-08 10:00:00',2,'100.00');
        $this->order($this->first,'delivered','2026-11-08 11:00:00',3,'150.00');
        Order::latest('id')->first()->update(['product_name'=>'اسم سابق آخر']);
        $r=$this->getJson('/api/v1/admin/reports/top-products?period=custom&from=2026-11-08&to=2026-11-08')->assertOk()->assertJsonPath('total',1);
        $this->assertEquals(5,$r->json('data.0.quantity'));$this->assertEquals(250,$r->json('data.0.revenue'));
    }
}

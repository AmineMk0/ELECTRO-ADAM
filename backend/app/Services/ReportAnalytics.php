<?php
namespace App\Services;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class ReportAnalytics
{
    public const STATUSES = [
        'new'=>['label'=>'جديدة','color'=>'#0875ed'],
        'confirmed'=>['label'=>'مؤكدة','color'=>'#9144df'],
        'shipping'=>['label'=>'قيد الشحن','color'=>'#ff9424'],
        'delivered'=>['label'=>'تم التسليم','color'=>'#19a56b'],
        'cancelled'=>['label'=>'ملغاة','color'=>'#ed5266'],
    ];

    public function orders(ReportPeriod $period): Builder
    {
        return DB::table('orders as o')->where('o.created_at','>=',$period->databaseTime($period->from))
            ->where('o.created_at','<',$period->databaseTime($period->until));
    }

    public function overview(ReportPeriod $period): array
    {
        $row = $this->orders($period)->selectRaw("COUNT(*) as orders, COALESCE(SUM(CASE WHEN status = 'delivered' THEN total ELSE 0 END),0) as revenue, COALESCE(SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END),0) as completed, COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END),0) as cancelled")->first();
        return ['orders'=>(int)$row->orders, 'completed'=>(int)$row->completed, 'cancelled'=>(int)$row->cancelled,
            'revenue'=>$row->revenue, 'average_order'=>$row->completed ? round($row->revenue / $row->completed,2) : 0,
            'completion_rate'=>$row->orders ? round($row->completed / $row->orders * 100,2) : 0];
    }

    public function series(ReportPeriod $period): array
    {
        // Match Laravel's timestamp storage timezone, including Ramadan clock changes.
        // No dependency on MySQL named timezone tables; no per-day queries or loaded orders.
        $case = 'CASE'; $bindings = [];
        foreach ($period->buckets as $i=>$bucket) {
            $case .= " WHEN o.created_at >= ? AND o.created_at < ? THEN $i";
            array_push($bindings, $period->databaseTime($bucket['from']), $period->databaseTime($bucket['until']));
        }
        $case .= ' END';
        $rows = $this->orders($period)->selectRaw("$case as bucket",$bindings)
            ->selectRaw("o.status, COUNT(*) as count, COALESCE(SUM(CASE WHEN o.status = 'delivered' THEN o.total ELSE 0 END),0) as revenue")
            ->groupBy('bucket','o.status')->get()->groupBy('bucket');
        return array_map(function ($bucket,$index) use ($rows) {
            $items = $rows->get($index,collect());
            return ['from'=>$bucket['from']->toDateString(), 'to'=>$bucket['until']->subDay()->toDateString(),
                'revenue'=>round($items->sum('revenue'),2), 'orders'=>(int)$items->sum('count'),
                'statuses'=>array_map(fn($status)=>(int)($items->firstWhere('status',$status)?->count ?? 0),array_combine(array_keys(self::STATUSES),array_keys(self::STATUSES)))];
        },$period->buckets,array_keys($period->buckets));
    }

    public function products(ReportPeriod $period): Builder
    {
        return $this->orders($period)->where('o.status','delivered')->leftJoin('products as p','p.id','=','o.product_id')
            ->leftJoin('categories as c','c.id','=','p.category_id')
            ->selectRaw('o.product_id as id, COALESCE(p.name, MAX(o.product_name)) as name, c.name as category, SUM(o.quantity) as quantity, SUM(o.total) as revenue')
            ->selectSub(DB::table('product_images as i')->select('path')->whereColumn('i.product_id','o.product_id')->orderByDesc('is_primary')->orderBy('position')->orderBy('id')->limit(1),'image_path')
            ->groupBy('o.product_id','p.name','c.name')->orderByDesc('quantity')->orderByDesc('revenue')->orderBy('o.product_id');
    }

    public function categories(ReportPeriod $period): Builder
    {
        return $this->orders($period)->where('o.status','delivered')->leftJoin('products as p','p.id','=','o.product_id')
            ->leftJoin('categories as c','c.id','=','p.category_id')->selectRaw('c.id, c.name, SUM(o.quantity) as quantity, SUM(o.total) as revenue')
            ->groupBy('c.id','c.name')->orderByDesc('revenue')->orderBy('c.id');
    }

    public function cities(ReportPeriod $period): Builder
    {
        return $this->orders($period)->selectRaw("TRIM(o.city) as name, COUNT(*) as orders, SUM(CASE WHEN o.status = 'delivered' THEN 1 ELSE 0 END) as completed, SUM(CASE WHEN o.status = 'delivered' THEN o.total ELSE 0 END) as revenue")
            ->groupByRaw('TRIM(o.city)')->orderByDesc('orders')->orderBy('name');
    }

    public function decorate(string $section, object $row, float $revenue): object
    {
        if ($section === 'top-products') {
            $row->image_url = $row->image_path ? Storage::disk('public')->url($row->image_path) : null;
            unset($row->image_path);
        }
        if ($section === 'categories') $row->percentage = $revenue ? round($row->revenue / $revenue * 100,2) : 0;
        return $row;
    }

    public function table(string $section, ReportPeriod $period): Builder
    {
        return match ($section) { 'top-products'=>$this->products($period), 'categories'=>$this->categories($period), 'cities'=>$this->cities($period) };
    }

    public function snapshot(ReportPeriod $period): array
    {
        $overview = $this->overview($period);
        $data = ['period'=>$period->metadata(), 'generated_at'=>now()->utc()->toIso8601String(),
            'overview'=>$overview, 'series'=>$this->series($period), 'statuses'=>self::STATUSES,
            'new_order_count'=>DB::table('orders')->where('status','new')->count(),
            'stock'=>app(StockStatistics::class)->get()];
        foreach (['top-products','categories','cities'] as $section) {
            $data[$section] = $this->table($section,$period)->get()->map(fn($row)=>$this->decorate($section,$row,(float)$overview['revenue']));
        }
        return $data;
    }
}

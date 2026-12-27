<?php
namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Services\{ReportAnalytics,ReportPeriod,StockStatistics};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ReportController extends Controller
{
    public function overview(Request $request, ReportAnalytics $reports)
    {
        $period = new ReportPeriod($request);
        return DB::transaction(fn()=>response()->json(['data'=>[
            'period'=>$period->metadata(), 'overview'=>$reports->overview($period),
            'series'=>$reports->series($period), 'statuses'=>ReportAnalytics::STATUSES,
            'stock'=>app(StockStatistics::class)->get(), 'generated_at'=>now()->utc()->toIso8601String(),
            'new_order_count'=>DB::table('orders')->where('status','new')->count(),
        ]]));
    }

    public function table(Request $request, ReportAnalytics $reports, string $section)
    {
        $period = new ReportPeriod($request);
        return DB::transaction(function () use ($request,$reports,$period,$section) {
            $revenue = (float)$reports->overview($period)['revenue'];
            $rows = $reports->table($section,$period)->paginate($request->integer('per_page',10));
            $rows->through(fn($row)=>$reports->decorate($section,$row,$revenue));
            return response()->json($rows);
        });
    }

    public function export(Request $request, ReportAnalytics $reports)
    {
        $period = new ReportPeriod($request);
        // One consistent DB snapshot, all aggregated rows, independent of UI pagination.
        return DB::transaction(fn()=>response()->json(['data'=>$reports->snapshot($period)]));
    }
}

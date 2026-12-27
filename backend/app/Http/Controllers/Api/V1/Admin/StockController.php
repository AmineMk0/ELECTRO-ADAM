<?php
namespace App\Http\Controllers\Api\V1\Admin;

use App\Actions\ChangeStock;
use App\Http\Controllers\Controller;
use App\Http\Resources\ProductResource;
use App\Models\Product;
use App\Models\StockMovement;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class StockController extends Controller
{
    public function index(Request $request)
    {
        $v = $request->validate(['search'=>'nullable|string|max:140', 'category_id'=>'nullable|integer|exists:categories,id',
            'status'=>['nullable',Rule::in(['available','low','out'])], 'sort'=>['nullable',Rule::in(['asc','desc'])],
            'page'=>'sometimes|integer|min:1','per_page'=>'sometimes|integer|min:1|max:100']);
        $q = Product::with(['category','images','descriptionItems','specifications','boxItems']);
        if (!empty($v['search'])) $q->where(fn ($q)=>$q->where('name','like','%'.$v['search'].'%')->orWhere('reference','like','%'.$v['search'].'%'));
        if (!empty($v['category_id'])) $q->where('category_id',$v['category_id']);
        match ($v['status'] ?? null) {
            'available'=>$q->whereColumn('stock','>','low_stock_threshold'),
            'low'=>$q->where('stock','>',0)->whereColumn('stock','<=','low_stock_threshold'),
            'out'=>$q->where('stock',0), default=>null,
        };
        return ProductResource::collection($q->orderBy('stock',$v['sort'] ?? 'asc')->orderBy('id')->paginate($v['per_page'] ?? 10));
    }
    public function stats()
    {
        return response()->json(['data'=>app(\App\Services\StockStatistics::class)->get()]);
    }
    public function adjust(Request $request, Product $product)
    {
        $v = $request->validate(['type'=>['required',Rule::in(['add','remove','correction'])],
            'quantity'=>'required|integer|min:0|max:4294967295', 'reason'=>'nullable|string|max:1000',
            'low_stock_threshold'=>'sometimes|integer|min:0|max:4294967295', 'request_id'=>'required|uuid'],
            ['quantity.*'=>'يرجى إدخال كمية صحيحة غير سالبة.', 'type.*'=>'يرجى اختيار نوع العملية.', 'reason.max'=>'الملاحظة طويلة جداً.']);
        if ($v['type'] !== 'correction' && (int)$v['quantity'] === 0) throw \Illuminate\Validation\ValidationException::withMessages(['quantity'=>'يرجى إدخال كمية أكبر من صفر.']);
        $movement = DB::transaction(function () use ($product,$v,$request) {
            $p = Product::whereKey($product->id)->lockForUpdate()->firstOrFail();
            $existing = StockMovement::where('request_id',$v['request_id'])->first();
            if ($existing) {
                abort_unless($existing->product_id === $p->id && $existing->admin_id === $request->user()->id && $existing->type === $v['type']
                    && ($v['type']==='correction' ? $existing->stock_after === (int)$v['quantity'] : abs($existing->quantity_change) === (int)$v['quantity']),409);
                return $existing;
            }
            $after = match($v['type']) { 'add'=>$p->stock+(int)$v['quantity'], 'remove'=>$p->stock-(int)$v['quantity'], 'correction'=>(int)$v['quantity'] };
            $m = ChangeStock::apply($p,$after,$v['type'],$request->user()->id,$v['reason'] ?? null,null,$v['request_id']);
            if (isset($v['low_stock_threshold'])) $p->update(['low_stock_threshold'=>$v['low_stock_threshold']]);
            return $m;
        }, 3);
        return response()->json(['message'=>'تم تحديث المخزون بنجاح.', 'data'=>$movement]);
    }
    public function movements(Request $request)
    {
        $v = $request->validate(['product_id'=>'nullable|integer|exists:products,id','type'=>['nullable',Rule::in(['add','remove','correction','initial','order_confirm','order_cancel','legacy_release'])],
            'from'=>'nullable|date_format:Y-m-d','to'=>array_filter(['nullable','date_format:Y-m-d',$request->filled('from') ? 'after_or_equal:from' : null]),
            'page'=>'sometimes|integer|min:1','per_page'=>'sometimes|integer|min:1|max:100']);
        $q = StockMovement::with(['product:id,name,reference','admin:id,name']);
        foreach (['product_id','type'] as $key) if (!empty($v[$key])) $q->where($key,$v[$key]);
        // UI dates refer to Morocco; DB timestamps are UTC.
        if (!empty($v['from'])) $q->where('created_at','>=',\Carbon\Carbon::parse($v['from'],'Africa/Casablanca')->utc());
        if (!empty($v['to'])) $q->where('created_at','<',\Carbon\Carbon::parse($v['to'],'Africa/Casablanca')->addDay()->utc());
        return $q->orderByDesc('id')->paginate($v['per_page'] ?? 10);
    }
}

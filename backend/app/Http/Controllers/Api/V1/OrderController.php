<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreOrderRequest;
use App\Http\Resources\OrderResource;
use App\Models\Order;
use App\Models\Product;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class OrderController extends Controller
{
    public function store(StoreOrderRequest $request)
    {
        $v = $request->validated();
        $hash = hash('sha256', json_encode(collect($v)->except(['submission_id','marketing_consent','meta_source_path','meta_fbp','meta_fbc'])->all(), JSON_UNESCAPED_UNICODE));
        $order = DB::transaction(function () use ($v, $hash, $request) {
            // Serialize purchases of this product; prices and stock are server-owned.
            $product = Product::whereKey($v['product_id'])->lockForUpdate()->first();
            $existing = Order::where('submission_id', $v['submission_id'])->first();
            if ($existing) {
                abort_unless(hash_equals($existing->submission_hash, $hash), 409, 'يرجى تحديث الصفحة قبل إرسال طلب مختلف.');
                return $existing;
            }
            if (!$product || !$product->is_active) {
                throw ValidationException::withMessages(['product_id' => 'هذا المنتج غير متاح للطلب حالياً.']);
            }
            if ($product->stock < $v['quantity']) {
                throw ValidationException::withMessages(['quantity' => 'الكمية المطلوبة غير متوفرة حالياً.']);
            }
            $price = $product->promotional_price ?? $product->price;
            $settings = \App\Models\StoreSetting::current();
            $pricing = app(\App\Services\OrderPricing::class)->calculate($price, $v['quantity'], $settings);
            $order = Order::create([
                'product_id' => $product->id, 'product_name' => $product->name,
                'customer_name' => $v['name'], 'phone' => $v['phone'], 'city' => $v['city'],
                'neighborhood' => $v['neighborhood'], 'quantity' => $v['quantity'],
                'unit_price' => $price, ...$pricing, 'confirmation_message' => $settings->confirmation_message,
                'status' => 'new', 'submission_id' => $v['submission_id'], 'submission_hash' => $hash,
                'meta_purchase_event_id' => (string)\Illuminate\Support\Str::uuid(),
            ]);
            app(\App\Services\MetaTracking::class)->purchase($order,$request);
            return $order;
        });
        // Guest responses never expose customer data or the administrative resource.
        return response()->json(['message' => $order->confirmation_message ?? \App\Models\StoreSetting::defaults()['confirmation_message'], 'data' => ['id' => $order->id],
            'tracking'=>app(\App\Services\MetaTracking::class)->purchaseResponse($order,$request)], $order->wasRecentlyCreated ? 201 : 200)
            ->header('Cache-Control', 'no-store, private');
    }

    public function index(Request $request)
    {
        $v = $request->validate(['per_page' => 'sometimes|integer|min:1|max:100', 'page' => 'sometimes|integer|min:1']);
        return OrderResource::collection(Order::orderByDesc('id')->paginate($v['per_page'] ?? 100));
    }

    public function updateStatus(Request $request, Order $order)
    {
        $v = $request->validate(['status' => ['required', Rule::in(['new', 'confirmed', 'shipping', 'delivered', 'cancelled'])]]);
        $order = DB::transaction(function () use ($order, $v) {
            $product = Product::whereKey($order->product_id)->lockForUpdate()->firstOrFail();
            $current = Order::whereKey($order->id)->lockForUpdate()->firstOrFail();
            $target = $v['status'];
            $requiresStock = in_array($target, ['confirmed','shipping','delivered'], true);
            if ($requiresStock && !$current->stock_deducted) {
                \App\Actions\ChangeStock::apply($product, $product->stock-$current->quantity, 'order_confirm', auth()->id(), 'تأكيد الطلب #'.$current->id, $current->id);
                $current->stock_deducted = true;
            } elseif (in_array($target, ['new','cancelled'], true) && $current->stock_deducted) {
                \App\Actions\ChangeStock::apply($product, $product->stock+$current->quantity, 'order_cancel', auth()->id(), 'إلغاء حجز الطلب #'.$current->id, $current->id);
                $current->stock_deducted = false;
            }
            $current->status = $target;
            $current->save();
            return $current;
        });
        return new OrderResource($order);
    }
}

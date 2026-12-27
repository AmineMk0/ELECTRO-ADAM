<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use App\Models\Product;
use App\Models\Order;
use App\Actions\ChangeStock;

return new class extends Migration {
    public function up(): void
    {
        DB::transaction(function () {
            Order::whereIn('status', ['confirmed','shipping','delivered'])->update(['stock_deducted'=>true]);
            foreach (Order::where('status','new')->orderBy('product_id')->orderBy('id')->get() as $order) {
                $product = Product::whereKey($order->product_id)->lockForUpdate()->firstOrFail();
                ChangeStock::apply($product, $product->stock+$order->quantity, 'legacy_release', null,
                    'استرجاع حجز الطلب الجديد السابق عند اعتماد الخصم بعد التأكيد', $order->id);
            }
        });
    }
    public function down(): void { throw new RuntimeException('Order stock reconciliation cannot be reversed without reviewing orders.'); }
};

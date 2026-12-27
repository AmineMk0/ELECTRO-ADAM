<?php
namespace App\Actions;

use App\Models\Product;
use App\Models\StockMovement;
use Illuminate\Validation\ValidationException;

class ChangeStock
{
    // Caller must hold the product row lock inside a transaction.
    public static function apply(Product $product, int $after, string $type, ?int $adminId, ?string $reason = null, ?int $orderId = null, ?string $requestId = null): StockMovement
    {
        if ($after < 0 || $after > 4294967295) {
            throw ValidationException::withMessages(['quantity'=>'الكمية غير صالحة أو المخزون غير كافٍ.']);
        }
        $before = $product->stock;
        $product->update(['stock'=>$after]);
        return StockMovement::create(['product_id'=>$product->id, 'admin_id'=>$adminId, 'order_id'=>$orderId,
            'type'=>$type, 'quantity_change'=>$after-$before, 'stock_before'=>$before, 'stock_after'=>$after,
            'reason'=>$reason, 'request_id'=>$requestId, 'created_at'=>now()]);
    }
}

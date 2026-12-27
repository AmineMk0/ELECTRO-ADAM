<?php
namespace App\Services;

use App\Models\StoreSetting;
use Illuminate\Validation\ValidationException;

class OrderPricing
{
    public static function cents(string $amount): int
    {
        [$whole,$fraction]=array_pad(explode('.',$amount,2),2,'');
        return (int)$whole*100+(int)str_pad($fraction,2,'0');
    }
    public static function decimal(int $cents): string
    {
        return intdiv($cents,100).'.'.str_pad((string)($cents%100),2,'0',STR_PAD_LEFT);
    }
    public function calculate(string $price,int $quantity,StoreSetting $settings): array
    {
        if(!$settings->orders_enabled)throw ValidationException::withMessages(['order'=>'استقبال الطلبات متوقف مؤقتاً. يمكنك تصفح المنتجات والعودة لاحقاً.']);
        if(!$settings->cod_enabled)throw ValidationException::withMessages(['order'=>'الدفع عند الاستلام غير متاح مؤقتاً. لا يمكن إرسال طلب جديد حالياً.']);
        if($quantity>$settings->max_quantity)throw ValidationException::withMessages(['quantity'=>'الحد الأقصى للكمية في الطلب هو '.$settings->max_quantity.'.']);
        $subtotal=self::cents($price)*$quantity;
        $free=$settings->free_shipping || ($settings->free_shipping_threshold!==null && $subtotal>=self::cents($settings->free_shipping_threshold));
        $delivery=$free?0:self::cents($settings->delivery_fee);
        if($subtotal+$delivery>99999999999999)throw ValidationException::withMessages(['quantity'=>'قيمة الطلب تتجاوز الحد المسموح.']);
        return ['subtotal'=>self::decimal($subtotal),'delivery_fee'=>self::decimal($delivery),'total'=>self::decimal($subtotal+$delivery)];
    }
}

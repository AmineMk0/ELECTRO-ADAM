<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Storage;

class StoreSetting extends Model
{
    protected $guarded=['id'];
    protected function casts(): array
    {
        return ['orders_enabled'=>'boolean','cod_enabled'=>'boolean','free_shipping'=>'boolean','max_quantity'=>'integer',
            'delivery_fee'=>'decimal:2','free_shipping_threshold'=>'decimal:2'];
    }
    public static function defaults(): array
    {
        return ['name'=>'إلكترو آدم','logo_path'=>null,'phone'=>'+212703505900','whatsapp'=>'212703505900','email'=>'elhoudjiadam@gmail.com',
            'address'=>null,'facebook_url'=>null,'instagram_url'=>null,'tiktok_url'=>null,
            'orders_enabled'=>true,'max_quantity'=>99,'confirmation_message'=>'تم تسجيل طلبك بنجاح. سنتصل بك لتأكيده.',
            'cod_enabled'=>true,'delivery_fee'=>'0.00','free_shipping'=>true,'free_shipping_threshold'=>null,
            'delivery_estimate'=>'عادة يتم التوصيل خلال 24 إلى 72 ساعة حسب المدينة.'];
    }
    public static function current(): self
    {
        return static::find(1) ?? new static(static::defaults());
    }
    public function publicData(): array
    {
        // Explicit allowlist: no database identifiers, storage paths, user information or secrets.
        return array_merge($this->only(array_diff(array_keys(static::defaults()),['logo_path'])),[
            'logo_url'=>$this->logo_path ? Storage::disk('public')->url($this->logo_path) : null,
            'configured'=>$this->exists,
        ]);
    }
}

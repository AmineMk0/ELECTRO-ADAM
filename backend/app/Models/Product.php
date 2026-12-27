<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class Product extends Model {
    protected $guarded = [];
    protected function casts(): array { return ['price'=>'decimal:2','promotional_price'=>'decimal:2','stock'=>'integer','low_stock_threshold'=>'integer','is_active'=>'boolean']; }
    public function category() { return $this->belongsTo(Category::class); }
    public function images() { return $this->hasMany(ProductImage::class)->orderByDesc('is_primary')->orderBy('position'); }
    public function descriptionItems() { return $this->hasMany(ProductDescriptionItem::class)->orderBy('position'); }
    public function specifications() { return $this->hasMany(ProductSpecification::class)->orderBy('position'); }
    public function boxItems() { return $this->hasMany(ProductBoxItem::class)->orderBy('position'); }
}

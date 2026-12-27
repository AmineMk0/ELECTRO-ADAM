<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class StockMovement extends Model
{
    public $timestamps = false;
    protected $guarded = [];
    protected function casts(): array { return ['created_at'=>'datetime', 'quantity_change'=>'integer', 'stock_before'=>'integer', 'stock_after'=>'integer']; }
    public function product() { return $this->belongsTo(Product::class); }
    public function admin() { return $this->belongsTo(User::class, 'admin_id'); }
}

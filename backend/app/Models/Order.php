<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Order extends Model
{
    protected $guarded = [];
    protected $hidden = ['submission_id', 'submission_hash','meta_purchase_event_id','meta_consent_id'];
    protected function casts(): array
    {
        return ['stock_deducted' => 'boolean', 'quantity' => 'integer', 'unit_price' => 'decimal:2', 'total' => 'decimal:2', 'subtotal'=>'decimal:2', 'delivery_fee'=>'decimal:2'];
    }
    public function product() { return $this->belongsTo(Product::class); }
}

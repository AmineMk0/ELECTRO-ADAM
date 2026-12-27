<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class OrderResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'customer' => ['id' => null, 'name' => $this->customer_name, 'phone' => $this->phone,
                'city' => $this->city, 'neighborhood' => $this->neighborhood, 'address' => $this->neighborhood],
            'amount' => (float) $this->total, 'currency' => 'MAD', 'status' => $this->status,
            'subtotal' => (float) ($this->subtotal ?? $this->total), 'delivery_fee' => (float) $this->delivery_fee,
            'created_at' => $this->created_at->toISOString(), 'payment_method' => 'cod', 'note' => '',
            'items' => [['id' => $this->product_id, 'name' => $this->product_name,
                'quantity' => $this->quantity, 'unit_price' => (float) $this->unit_price]],
        ];
    }
}

<?php
namespace App\Http\Resources;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\Storage;
class ProductResource extends JsonResource {
    public function toArray($request): array {
        return [
            'id'=>$this->id, 'name'=>$this->name, 'reference'=>$this->reference, 'sku'=>$this->reference,
            'brand'=>$this->brand, 'slug'=>$this->slug, 'category_id'=>(string) $this->category_id,
            'category'=>['id'=>(string) $this->category->id,'name'=>$this->category->name,'slug'=>$this->category->slug],
            'price'=>$this->price,'promotional_price'=>$this->promotional_price,'currency'=>'MAD',
            'stock'=>$this->stock,'low_stock_threshold'=>$this->low_stock_threshold,'is_active'=>$this->is_active,
            'images'=>$this->images->map(fn ($i)=>['id'=>(string) $i->id,'kind'=>'remote','url'=>Storage::disk('public')->url($i->path),'is_primary'=>(bool) $i->is_primary,'position'=>$i->position]),
            'description_points'=>$this->descriptionItems->pluck('text'),
            'description'=>$this->descriptionItems->first()?->text ?? '',
            'specifications'=>$this->specifications->map(fn ($s)=>['name'=>$s->name,'value'=>$s->value]),
            'package_contents'=>$this->boxItems->pluck('text'),'created_at'=>$this->created_at,'updated_at'=>$this->updated_at,
        ];
    }
}

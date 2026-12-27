<?php
namespace App\Http\Resources;

use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\Storage;

class CategoryResource extends JsonResource {
    public function toArray($request): array {
        return ['id'=>(string) $this->id, 'display_id'=>$this->id, 'name'=>$this->name, 'slug'=>$this->slug,
            'status'=>$this->status, 'is_active'=>$this->status === 'active', 'image_path'=>$this->image_path,
            'image_url'=>$this->image_path ? Storage::disk('public')->url($this->image_path) : null,
            'parent_id'=>$this->parent_id ? (string) $this->parent_id : null, 'description'=>$this->description ?? '',
            'products_count'=>$this->products_count ?? 0, 'children_count'=>$this->children_count ?? 0,
            'created_at'=>$this->created_at, 'updated_at'=>$this->updated_at];
    }
}

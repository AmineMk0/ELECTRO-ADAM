<?php
namespace App\Http\Requests;

use App\Models\Product;
use Illuminate\Validation\Rule;

class UpdateProductRequest extends StoreProductRequest {
    protected function prepareForValidation(): void {
        parent::prepareForValidation();
        foreach (['image_manifest','description_points','specifications','package_contents'] as $key) {
            if (is_string($this->input($key))) {
                $decoded = json_decode($this->input($key), true);
                if (json_last_error() === JSON_ERROR_NONE && is_array($decoded)) $this->merge([$key=>$decoded]);
            }
        }
    }
    public function rules(): array {
        $rules = parent::rules();
        $rules['reference'] = ['required','string','regex:/^[A-Z0-9][A-Z0-9._-]{1,39}$/',Rule::unique('products','reference')->ignore($this->route('id'))];
        $current = Product::findOrFail($this->route('id'));
        // An existing association may remain unchanged when its category has been disabled.
        $rules['category_id'] = ['required',Rule::exists('categories','id')->where(fn ($q) => $q->where('status','active')->orWhere('id',$current->category_id))];
        $rules['is_active'] = ['sometimes','boolean'];
        $rules['images'] = ['sometimes','array','max:5'];
        $rules['existing_image_ids'] = ['sometimes','array','max:6'];
        $rules['existing_image_ids.*'] = ['required','integer',Rule::exists('product_images','id')->where('product_id',$current->id)];
        $rules['description'] = ['sometimes','nullable','string','max:5000'];
        $rules['image_manifest'] = ['sometimes','array','min:1','max:5'];
        $rules['image_manifest.*'] = ['required','array:id,upload'];
        $rules['image_manifest.*.id'] = ['required_without:image_manifest.*.upload','integer','distinct',Rule::exists('product_images','id')->where('product_id',$current->id)];
        $rules['image_manifest.*.upload'] = ['required_without:image_manifest.*.id','integer','min:0','distinct'];
        return $rules;
    }
}

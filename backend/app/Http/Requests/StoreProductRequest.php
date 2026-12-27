<?php
namespace App\Http\Requests;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
class StoreProductRequest extends FormRequest {
    public function authorize(): bool { return $this->user()?->role === 'admin'; }
    public function messages(): array { return ['category_id.required'=>'يرجى اختيار التصنيف.', 'category_id.exists'=>'التصنيف المحدد غير متاح. يرجى اختيار تصنيف نشط.']; }
    protected function prepareForValidation(): void {
        $this->merge(['reference'=>strtoupper(trim((string) $this->input('reference')))]);
    }
    public function rules(): array {
        return [
            'name'=>['required','string','min:2','max:140'],
            'reference'=>['required','string','regex:/^[A-Z0-9][A-Z0-9._-]{1,39}$/','unique:products,reference'],
            'brand'=>['nullable','string','max:100'],
            'category_id'=>['required',Rule::exists('categories','id')->where('status','active')],
            'price'=>['required','numeric','decimal:0,2','min:0.01','max:1000000000'],
            'promotional_price'=>['nullable','numeric','decimal:0,2','min:0.01','lt:price'],
            'stock'=>['required','integer','min:0','max:1000000'],'is_active'=>['required','boolean'],
            'images'=>['required','array','min:1','max:5'],'images.*'=>['required','file','mimetypes:image/jpeg,image/png,image/webp,image/avif','mimes:jpg,jpeg,png,webp,avif','max:5120'],
            'description_points'=>['sometimes','array','max:100'],'description_points.*'=>['required','string','max:2000'],
            'specifications'=>['sometimes','array','max:100'],'specifications.*.name'=>['required','string','max:120'],'specifications.*.value'=>['required','string','max:500'],
            'package_contents'=>['sometimes','array','max:100'],'package_contents.*'=>['required','string','max:2000'],
        ];
    }
}

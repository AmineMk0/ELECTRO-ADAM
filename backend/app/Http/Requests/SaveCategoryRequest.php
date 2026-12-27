<?php
namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class SaveCategoryRequest extends FormRequest {
    public function authorize(): bool { return $this->user()?->role === 'admin'; }
    public function rules(): array {
        return ['name'=>['required','string','max:100'], 'status'=>['required',Rule::in(['active','inactive'])],
            'image'=>['nullable','file','image','mimes:jpg,jpeg,png,webp,avif','max:5120'],
            'remove_image'=>['sometimes','boolean'], 'description'=>['nullable','string','max:2000'],
            'parent_id'=>['nullable','integer','exists:categories,id']];
    }
    public function messages(): array {
        return ['name.required'=>'يرجى إدخال اسم التصنيف.', 'name.max'=>'الاسم طويل جداً.',
            'status.*'=>'يرجى اختيار حالة صحيحة.', 'image.*'=>'يرجى اختيار صورة JPG أو PNG أو WebP أو AVIF لا تتجاوز 5 ميغابايت.',
            'parent_id.*'=>'يرجى اختيار تصنيف أب صحيح.'];
    }
}

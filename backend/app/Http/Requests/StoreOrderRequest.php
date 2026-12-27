<?php

namespace App\Http\Requests;

use App\Rules\MoroccanMobile;
use Illuminate\Foundation\Http\FormRequest;

class StoreOrderRequest extends FormRequest
{
    public function authorize(): bool { return true; }
    protected function prepareForValidation(): void
    {
        if (is_string($this->phone)) $this->merge(['phone' => MoroccanMobile::normalize($this->phone)]);
    }
    public function rules(): array
    {
        return [
            'product_id' => ['required', 'integer', 'min:1'],
            'name' => ['required', 'string', 'min:3', 'max:100'],
            'phone' => ['required', 'string', new MoroccanMobile],
            'city' => ['required', 'string', 'max:100'],
            'neighborhood' => ['required', 'string', 'max:100'],
            'quantity' => ['required', 'integer', 'min:1', 'max:9999'],
            'submission_id' => ['required', 'uuid'],
            'marketing_consent' => ['sometimes','boolean'],
            'meta_source_path' => ['sometimes','nullable','string','max:500'],
            'meta_fbp' => ['sometimes','nullable','string','max:350'],
            'meta_fbc' => ['sometimes','nullable','string','max:350'],
        ];
    }
    public function messages(): array
    {
        return [
            'required' => 'يرجى ملء جميع معلومات الطلب.',
            'string' => 'يرجى إدخال نص صالح.',
            'max' => 'القيمة المدخلة تتجاوز الحد المسموح.',
            'min' => 'يرجى التحقق من القيمة المدخلة.',
            'integer' => 'يرجى إدخال عدد صحيح.',
            'uuid' => 'تعذر التحقق من الطلب. يرجى تحديث الصفحة.',
        ];
    }
}

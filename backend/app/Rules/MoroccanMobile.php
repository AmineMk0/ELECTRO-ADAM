<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

// Shared validation for guest checkout and customer phone checks.
class MoroccanMobile implements ValidationRule
{
    public static function normalize(string $value): string
    {
        return preg_replace('/\s/u', '', $value) ?? '';
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! is_string($value) || ! preg_match('/^0[67][0-9]{8}$/D', self::normalize($value))) {
            $fail('يرجى إدخال رقم هاتف محمول مغربي من 10 أرقام يبدأ بـ 06 أو 07.');
        }
    }
}

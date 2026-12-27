<?php
namespace App\Rules;

use Illuminate\Validation\Rules\Password;

class AdminPassword
{
    public static function rules(): array
    {
        return ['required','string',Password::min(12)->mixedCase()->numbers()->symbols(),
            function($attribute,$value,$fail){if(is_string($value)&&strlen($value)>72)$fail('كلمة المرور يجب ألا تتجاوز 72 بايت UTF-8.');}];
    }
}

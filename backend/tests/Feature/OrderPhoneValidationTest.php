<?php

namespace Tests\Feature;

use App\Rules\MoroccanMobile;
use Illuminate\Support\Facades\Validator;
use Tests\TestCase;

class OrderPhoneValidationTest extends TestCase
{
    public function test_only_local_moroccan_mobile_numbers_are_accepted_after_removing_spaces(): void
    {
        foreach (['0612345678', '0712345678', '06 12 34 56 78', '07 12 34 56 78', "06\u{00A0}12 34 56 78"] as $phone) {
            $this->assertTrue(Validator::make(['phone' => $phone], ['phone' => ['required', new MoroccanMobile]])->passes());
        }
        foreach (['0512345678', '+212612345678', '00212612345678', '06-12-34-56-78', '061234567', '06123456789', '٠٦١٢٣٤٥٦٧٨', '0612345678x', 612345678] as $phone) {
            $validator = Validator::make(['phone' => $phone], ['phone' => ['required', new MoroccanMobile]]);
            $this->assertTrue($validator->fails());
            $this->assertStringContainsString('06 أو 07', $validator->errors()->first('phone'));
        }
        $this->assertSame('0612345678', MoroccanMobile::normalize('06 12 34 56 78'));
    }
}

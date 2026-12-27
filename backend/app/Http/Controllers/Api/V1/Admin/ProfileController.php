<?php
namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Rules\AdminPassword;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\{DB,Hash};
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ProfileController extends Controller
{
    public function update(Request $request)
    {
        if(is_string($request->email))$request->merge(['email'=>Str::lower(trim($request->email))]);
        $v=$request->validate(['name'=>'required|string|max:100','email'=>['required','email:rfc','max:254',Rule::unique('users','email')->ignore($request->user()->id)]],
            ['name.*'=>'يرجى إدخال اسم صالح (100 حرف كحد أقصى).','email.*'=>'يرجى إدخال بريد إلكتروني صالح وغير مستخدم.']);
        $request->user()->fill($v)->save();
        return response()->json(['message'=>'تم تحديث الحساب بنجاح.','user'=>$request->user()->only(['id','name','email','role'])+['is_admin'=>true]]);
    }
    public function password(Request $request)
    {
        $v=$request->validate(['current_password'=>['required','string','max:72',function($attribute,$value,$fail){if(is_string($value)&&strlen($value)>72)$fail('يرجى التحقق من كلمة المرور الحالية.');}], 'password'=>[...AdminPassword::rules(),'confirmed','different:current_password']],
            ['current_password.*'=>'يرجى إدخال كلمة المرور الحالية.','password.*'=>'كلمة المرور الجديدة يجب أن تتطابق مع التأكيد، وتختلف عن الحالية، وتتكون من 12 حرفاً على الأقل مع حرف كبير وصغير ورقم ورمز.']);
        $user=DB::transaction(function()use($request,$v){
            $user=User::whereKey($request->user()->id)->lockForUpdate()->firstOrFail();
            if(!Hash::check($v['current_password'],$user->password))throw ValidationException::withMessages(['current_password'=>'كلمة المرور الحالية غير صحيحة.']);
            $user->password=$v['password'];$user->setRememberToken(Str::random(60));$user->save();
            return $user;
        });
        // Sanctum's existing AuthenticateSession rejects other sessions carrying the old password hash.
        auth('web')->setUser($user);
        auth('sanctum')->forgetUser();
        $request->session()->put('password_hash_web',$user->getAuthPassword());
        $request->session()->regenerate();$request->session()->regenerateToken();
        return response()->json(['message'=>'تم تغيير كلمة المرور بنجاح.']);
    }
}

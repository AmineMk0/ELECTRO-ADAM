<?php
namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\StoreSetting;
use App\Services\StoreSettings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

class SettingsController extends Controller
{
    public function show(Request $request)
    {
        $result=['data'=>StoreSetting::current()->publicData()];
        if($request->is('api/v1/admin/*'))$result['new_order_count']=\App\Models\Order::where('status','new')->count();
        return response()->json($result)->header('Cache-Control','no-store, private');
    }
    public function update(Request $request,StoreSettings $settings)
    {
        $v=$request->validate([
            'name'=>'sometimes|required|string|max:100',
            'phone'=>['sometimes','nullable','string','max:24','regex:/^\+?[0-9][0-9 ()-]{5,23}$/'],
            'whatsapp'=>['sometimes','nullable','string','regex:/^[1-9][0-9]{9,14}$/'],
            'email'=>'sometimes|nullable|email:rfc|max:254','address'=>'sometimes|nullable|string|max:500',
            'facebook_url'=>'sometimes|nullable|url:https|max:500','instagram_url'=>'sometimes|nullable|url:https|max:500','tiktok_url'=>'sometimes|nullable|url:https|max:500',
            'orders_enabled'=>'sometimes|required|boolean','max_quantity'=>'sometimes|required|integer|min:1|max:9999',
            'confirmation_message'=>'sometimes|required|string|max:1000',
            'cod_enabled'=>'sometimes|required|boolean','delivery_fee'=>'sometimes|required|numeric|min:0|max:999999.99|decimal:0,2',
            'free_shipping'=>'sometimes|required|boolean','free_shipping_threshold'=>'sometimes|nullable|numeric|min:0|max:9999999999.99|decimal:0,2',
            'delivery_estimate'=>'sometimes|required|string|max:300',
        ],['required'=>'هذا الحقل مطلوب.','email'=>'يرجى إدخال بريد إلكتروني صالح.','url'=>'يرجى إدخال رابط HTTPS صالح.',
            'regex'=>'يرجى التحقق من صيغة رقم الهاتف. رقم واتساب بالصيغة الدولية دون مسافات أو علامة +.',
            'max'=>'القيمة تتجاوز الحد المسموح.','min'=>'القيمة أقل من الحد المسموح.','decimal'=>'يرجى إدخال مبلغ لا يتجاوز منزلتين عشريتين.',
            'numeric'=>'يرجى إدخال مبلغ صالح.','integer'=>'يرجى إدخال عدد صحيح.','boolean'=>'يرجى تحديد حالة صالحة.','string'=>'يرجى إدخال نص صالح.']);
        foreach(['facebook_url'=>['facebook.com','www.facebook.com','fb.com'],'instagram_url'=>['instagram.com','www.instagram.com'],'tiktok_url'=>['tiktok.com','www.tiktok.com']] as $field=>$hosts){
            if(!empty($v[$field])&&(!in_array(strtolower(parse_url($v[$field],PHP_URL_HOST)??''),$hosts,true)||parse_url($v[$field],PHP_URL_USER)||parse_url($v[$field],PHP_URL_PASS)))
                throw ValidationException::withMessages([$field=>'يرجى إدخال رابط رسمي صالح لهذه الشبكة الاجتماعية.']);
        }
        return response()->json(['message'=>'تم حفظ الإعدادات بنجاح.','data'=>$settings->save($v)->publicData()]);
    }
    public function logo(Request $request,StoreSettings $settings)
    {
        $request->validate(['logo'=>'required|file|image|mimes:jpg,jpeg,png,webp|max:2048|dimensions:min_width=32,min_height=32,max_width=2400,max_height=2400'],
            ['logo.*'=>'يرجى اختيار صورة PNG أو JPG أو WebP، بحجم لا يتجاوز 2 ميغابايت وأبعاد بين 32 و2400 بكسل.']);
        // Trust inspected raster MIME, never the supplied name/extension. SVG and executable types are excluded.
        $bytes=$request->file('logo')->get();$info=@getimagesizefromstring($bytes);
        $extension=match($info['mime']??''){'image/png'=>'png','image/jpeg'=>'jpg','image/webp'=>'webp',default=>null};
        if(!$extension)throw ValidationException::withMessages(['logo'=>'تعذر قراءة صورة الشعار.']);
        $path='store/logos/'.\Illuminate\Support\Str::uuid().'.'.$extension;
        abort_unless(Storage::disk('public')->put($path,$bytes),503,'تعذر حفظ صورة الشعار.');
        try{$setting=$settings->save(['logo_path'=>$path]);}
        catch(\Throwable $e){Storage::disk('public')->delete($path);throw $e;}
        // Retain previously saved logos; existing links and concurrent requests stay valid.
        return response()->json(['message'=>'تم حفظ الشعار بنجاح.','data'=>$setting->publicData()]);
    }
}

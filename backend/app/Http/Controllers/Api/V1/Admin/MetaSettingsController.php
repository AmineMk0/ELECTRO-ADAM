<?php
namespace App\Http\Controllers\Api\V1\Admin;
use App\Http\Controllers\Controller;
use App\Models\{MetaTrackingSetting,MetaConversionEvent};
use App\Services\MetaConversionsApi;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class MetaSettingsController extends Controller
{
    public function show()
    {
        $data=MetaTrackingSetting::current()->adminData();
        $data['delivery_counts']=MetaConversionEvent::selectRaw('status, COUNT(*) as count')->groupBy('status')->pluck('count','status');
        $data['last_delivery']=MetaConversionEvent::whereNotNull('sent_at')->max('sent_at');
        $data['last_delivery_error']=MetaConversionEvent::whereNotNull('last_error')->latest('updated_at')->value('last_error');
        return response()->json(['data'=>$data]);
    }
    public function update(Request $request)
    {
        $rules=['pixel_id'=>['nullable','string','regex:/^[1-9][0-9]{4,24}$/'],'access_token'=>['sometimes','nullable','string','max:4096','regex:/^[\x21-\x7E]+$/'],
            'remove_token'=>'sometimes|boolean','test_event_code'=>['sometimes','nullable','string','max:100','regex:/^[A-Za-z0-9_-]+$/']];
        foreach(array_keys(MetaTrackingSetting::defaults()) as $f)if(str_ends_with($f,'_enabled'))$rules[$f]='required|boolean';
        $v=$request->validate($rules,['regex'=>'يرجى التحقق من صيغة المعرّف أو الرمز.','required'=>'يرجى تحديد جميع الخيارات.','boolean'=>'يرجى تحديد حالة صالحة.','max'=>'القيمة أطول من الحد المسموح.']);
        if(!empty($v['remove_token'])&&!empty($v['access_token']))throw ValidationException::withMessages(['access_token'=>'اختر استبدال الرمز أو حذفه، وليس الاثنين معاً.']);
        $settings=DB::transaction(function()use($v){
            DB::table('meta_tracking_settings')->insertOrIgnore(['id'=>1]+MetaTrackingSetting::defaults()+['created_at'=>now(),'updated_at'=>now()]);
            $s=MetaTrackingSetting::whereKey(1)->lockForUpdate()->firstOrFail();
            $values=collect($v)->except(['access_token','remove_token'])->all();
            $s->fill($values);
            if(!empty($v['remove_token']))$s->access_token=null;
            elseif(!empty($v['access_token']))$s->access_token=$v['access_token'];
            if(($s->pixel_enabled||$s->capi_enabled||$s->tracking_enabled)&&!$s->configured())throw ValidationException::withMessages(['pixel_id'=>'يرجى إدخال Meta Pixel ID صالح قبل التفعيل.']);
            // getRawOriginal is not updated until save; inspect newly supplied token as well.
            if($s->capi_enabled&&(!empty($v['remove_token'])||(!$s->tokenPresent()&&empty($v['access_token']))))throw ValidationException::withMessages(['access_token'=>'يرجى حفظ رمز CAPI صالح قبل التفعيل.']);
            $s->last_test_at=null;$s->last_test_result=null;$s->last_test_error=null;$s->save();return $s->refresh();
        });
        return response()->json(['message'=>'تم حفظ إعدادات Meta.','data'=>$settings->adminData()]);
    }
    public function test()
    {
        $s=MetaTrackingSetting::current();
        if(!$s->exists||!$s->configured()||!$s->tokenPresent())throw ValidationException::withMessages(['pixel_id'=>'احفظ المعرّف والرمز أولاً.']);
        $id=(string)\Illuminate\Support\Str::uuid();
        DB::transaction(function()use($s,$id){
            $s->last_test_at=now();$s->last_test_result='pending:'.$id;$s->last_test_error=null;$s->save();
            \Illuminate\Support\Facades\Queue::connection('meta')->push(new \App\Jobs\TestMetaConnection($id),'','meta');
        });
        return response()->json(['data'=>$s->adminData(),'message'=>'تم طلب اختبار الوصول. النتيجة تظهر بعد تنفيذ عامل الإرسال. لا يُنشأ أي تحويل تجريبي.'],202);
    }
}

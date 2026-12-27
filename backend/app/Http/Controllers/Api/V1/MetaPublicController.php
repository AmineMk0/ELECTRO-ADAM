<?php
namespace App\Http\Controllers\Api\V1;
use App\Http\Controllers\Controller;
use App\Models\{MarketingConsent,MetaTrackingSetting,MetaConversionEvent,Product};
use App\Services\{MetaConsent,MetaTracking};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\{DB,Cookie};
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class MetaPublicController extends Controller
{
    public function config(Request $request,MetaConsent $consent)
    {
        return response()->json(['data'=>MetaTrackingSetting::current()->publicData()+['consent'=>$consent->state($request)]])->header('Cache-Control','no-store, private');
    }
    public function consent(Request $request,MetaConsent $service)
    {
        $v=$request->validate(['granted'=>'required|boolean']);
        $consent=DB::transaction(function()use($request,$service,$v){
            $c=$service->current($request);
            if($c)$c=MarketingConsent::whereKey($c->id)->lockForUpdate()->first();
            $c??=new MarketingConsent(['id'=>(string)Str::uuid()]);
            $c->fill(['granted'=>$v['granted'],'expires_at'=>now()->addDays(config('meta.consent_days')),'revoked_at'=>$v['granted']?null:now()])->save();
            if(!$v['granted'])MetaConversionEvent::where('consent_id',$c->id)->whereIn('status',['pending','retry','processing'])->update(['status'=>'cancelled','payload'=>null,'lease_id'=>null,'lease_until'=>null,'last_error'=>'consent_withdrawn']);
            return $c;
        });
        return response()->json(['consent'=>$consent->valid()?'granted':'denied'])->cookie(
            config('meta.cookie'),$consent->id,config('meta.consent_days')*24*60,'/',null,(bool)(config('session.secure')??$request->isSecure()),true,false,'lax'
        )->header('Cache-Control','no-store, private');
    }
    public function event(Request $request,MetaConsent $service,MetaTracking $tracking)
    {
        $v=$request->validate(['event_name'=>['required',Rule::in(['PageView','ViewContent','InitiateCheckout'])],'event_id'=>'required|uuid',
            'product_id'=>'required_unless:event_name,PageView|nullable|integer|min:1','quantity'=>'sometimes|integer|min:1|max:9999',
            'source_path'=>['required','string','max:500','regex:~^/(?!admin(?:/|$))[^\s?#]*$~i'],
            'meta_fbp'=>'sometimes|nullable|string|max:350','meta_fbc'=>'sometimes|nullable|string|max:350']);
        $consent=$service->current($request);$settings=MetaTrackingSetting::current();
        if(!$consent?->valid()||!$settings->allows($v['event_name'])||(!$settings->pixel_enabled&&!$settings->capi_enabled))return response()->json(['tracking'=>null],202);
        $custom=[];
        if($v['event_name']!=='PageView'){
            $product=Product::whereKey($v['product_id'])->where('is_active',true)->firstOrFail();
            $quantity=$v['event_name']==='ViewContent'?1:($v['quantity']??1);
            $custom=['content_ids'=>[(string)$product->id],'content_name'=>$product->name,'content_type'=>'product','currency'=>'MAD',
                'value'=>\App\Services\OrderPricing::cents($product->promotional_price??$product->price)*$quantity/100,'num_items'=>$quantity];
        }
        $event=DB::transaction(fn()=>$tracking->record($v['event_id'],$v['event_name'],$custom,$request,$consent,$settings));
        return response()->json(['tracking'=>$tracking->descriptor($event,$request)],202)->header('Cache-Control','no-store, private');
    }
}

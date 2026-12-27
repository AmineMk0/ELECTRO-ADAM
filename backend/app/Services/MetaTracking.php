<?php
namespace App\Services;

use App\Models\{MetaTrackingSetting,MetaConversionEvent,MarketingConsent,Order,Product};
use App\Jobs\SendMetaEvent;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\{DB,Queue};

class MetaTracking
{
    public function source(Request $request): string
    {
        $origins=config('cors.allowed_origins',[]);$origin=$request->header('Origin');
        $base=in_array($origin,$origins,true)?$origin:($origins[0]??config('app.url'));
        $path=$request->input('meta_source_path',$request->input('source_path','/'));
        if(!is_string($path)||!preg_match('~^/(?!admin(?:/|$))[^\s?#]{0,499}$~i',$path)||str_starts_with($path,'//'))$path='/';
        return rtrim($base,'/').$path;
    }
    public function userData(Request $request,?Order $order=null): array
    {
        // No name, address, city or email. Phone is normalized to country-code digits and SHA-256 only after consent.
        $data=['client_ip_address'=>$request->ip(),'client_user_agent'=>mb_substr($request->userAgent()??'',0,500)];
        if($order)$data['ph']=[hash('sha256','212'.substr($order->phone,1))];
        foreach(['fbp','fbc'] as $k){$v=$request->input('meta_'.$k);if(is_string($v)&&preg_match('/^fb\.[0-9]{1,3}\.[0-9]{10,16}\.[A-Za-z0-9_-]{1,300}$/',$v))$data[$k]=$v;}
        return $data;
    }
    public function record(string $id,string $name,array $custom,Request $request,MarketingConsent $consent,MetaTrackingSetting $settings,?Order $order=null): MetaConversionEvent
    {
        $existing=MetaConversionEvent::find($id);
        if($existing){abort_unless($existing->consent_id===$consent->id&&$existing->event_name===$name,409);return $existing;}
        $capi=$settings->capi_enabled&&$settings->tokenPresent();
        $event=MetaConversionEvent::firstOrCreate(['id'=>$id],['order_id'=>$order?->id,'consent_id'=>$consent->id,'pixel_id'=>$settings->pixel_id,
            'event_name'=>$name,'event_time'=>now()->timestamp,'custom_data'=>$custom,
            'payload'=>$capi?['user_data'=>$this->userData($request,$order),'event_source_url'=>$this->source($request),'test_event_code'=>$settings->test_event_code]:null,
            'status'=>$capi?'pending':'browser_only']);
        if(!$event->wasRecentlyCreated){abort_unless($event->consent_id===$consent->id&&$event->event_name===$name,409);return $event;}
        if($capi)$this->enqueue($event);
        return $event;
    }
    public function enqueue(MetaConversionEvent $event): void
    {
        // Database connection is explicit: QUEUE_CONNECTION=sync must never make Meta part of checkout latency.
        try{DB::transaction(function()use($event){Queue::connection('meta')->push(new SendMetaEvent($event->id),'','meta');MetaConversionEvent::whereKey($event->id)->update(['updated_at'=>now()]);});}
        catch(\Throwable){/* Durable event remains pending; meta:retry repairs queue insertion failures. No secrets logged. */}
    }
    public function purchase(Order $order,Request $request): void
    {
        try{DB::transaction(function()use($order,$request){
            if(!$request->boolean('marketing_consent'))return;
            $settings=MetaTrackingSetting::current();$consent=app(MetaConsent::class)->current($request);
            if(!$settings->allows('Purchase')||!$consent?->valid()||(!$settings->pixel_enabled&&!$settings->capi_enabled))return;
            $order->meta_consent_id=$consent->id;$order->save();
            $this->record($order->meta_purchase_event_id,'Purchase',[
                'value'=>(float)$order->total,'currency'=>'MAD','content_ids'=>[(string)$order->product_id],
                'content_type'=>'product','num_items'=>$order->quantity,'contents'=>[['id'=>(string)$order->product_id,'quantity'=>$order->quantity,'item_price'=>(float)$order->unit_price]],
            ],$request,$consent,$settings,$order);
        });}catch(\Throwable){/* A tracking storage/configuration problem cannot roll back an otherwise valid order. */}
    }
    public function descriptor(MetaConversionEvent $event,Request $request): ?array
    {
        $settings=MetaTrackingSetting::current();$consent=app(MetaConsent::class)->current($request);
        if(!$consent?->valid()||$event->consent_id!==$consent->id||!$settings->allows($event->event_name)||$settings->pixel_id!==$event->pixel_id||$event->event_time<now()->subHours(config('meta.event_lifetime_hours'))->timestamp)return null;
        return ['event_name'=>$event->event_name,'event_id'=>$event->id,'pixel_id'=>$event->pixel_id,'pixel_enabled'=>(bool)$settings->pixel_enabled,
            'custom_data'=>$event->custom_data ?: (object)[]];
    }
    public function purchaseResponse(Order $order,Request $request): ?array
    {
        try{
            if(!$request->boolean('marketing_consent')||!$order->meta_purchase_event_id)return null;
            $event=MetaConversionEvent::find($order->meta_purchase_event_id);
            return $event?$this->descriptor($event,$request):null;
        }catch(\Throwable){return null;}
    }
}

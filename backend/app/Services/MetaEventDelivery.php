<?php
namespace App\Services;

use App\Models\{MetaConversionEvent,MetaTrackingSetting,MarketingConsent};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class MetaEventDelivery
{
    public function attempt(string $id): bool
    {
        $claim=DB::transaction(function()use($id){
            $e=MetaConversionEvent::whereKey($id)->lockForUpdate()->first();
            if(!$e||in_array($e->status,['sent','failed','cancelled','browser_only'],true))return null;
            if($e->status==='processing'&&$e->lease_until?->isFuture())return ['busy'=>true];
            if($e->retry_at?->isFuture())return ['busy'=>true];
            $settings=MetaTrackingSetting::current();$consent=MarketingConsent::find($e->consent_id);
            if(!$consent?->valid()||!$settings->allows($e->event_name)||!$settings->capi_enabled||!$settings->tokenPresent()||$settings->pixel_id!==$e->pixel_id||$e->event_time<now()->subHours(config('meta.event_lifetime_hours'))->timestamp){
                $e->update(['status'=>'cancelled','payload'=>null,'last_error'=>'consent_configuration_or_age']);return null;
            }
            if($e->attempts>=6){$e->update(['status'=>'failed','payload'=>null,'last_error'=>'retry_limit']);return null;}
            $e->update(['status'=>'processing','attempts'=>$e->attempts+1,'lease_id'=>(string)Str::uuid(),'lease_until'=>now()->addSeconds(30)]);
            return ['event'=>$e,'settings'=>$settings];
        });
        if(!$claim)return false;if(isset($claim['busy']))return true;
        $e=$claim['event'];
        try{
            $result=DB::transaction(function()use($e){
                // Serialize an in-flight send with withdrawal/settings changes. Once withdrawal acknowledges,
                // no send can still start using a stale consent decision. This lock is never held by checkout.
                $consent=MarketingConsent::whereKey($e->consent_id)->lockForUpdate()->first();
                $settings=MetaTrackingSetting::whereKey(1)->sharedLock()->first();
                $current=MetaConversionEvent::whereKey($e->id)->lockForUpdate()->first();
                if(!$consent?->valid()||!$settings?->allows($e->event_name)||!$settings->capi_enabled||!$settings->tokenPresent()||$settings->pixel_id!==$e->pixel_id||$current?->lease_id!==$e->lease_id||$current->status!=='processing')
                    return ['ok'=>false,'retry'=>false,'error'=>'consent_or_configuration_changed'];
                $payload=$current->payload;
                return app(MetaConversionsApi::class)->send($settings,[
                    'event_name'=>$e->event_name,'event_id'=>$e->id,'event_time'=>$e->event_time,'action_source'=>'website',
                    'event_source_url'=>$payload['event_source_url'],'user_data'=>$payload['user_data'],'custom_data'=>$e->custom_data,
                ],$payload['test_event_code']);
            });
        }catch(\Throwable){$result=['ok'=>false,'retry'=>false,'error'=>'payload_unavailable'];}
        $retry=!$result['ok']&&($result['retry']??false)&&$e->attempts<6;
        MetaConversionEvent::whereKey($id)->where('lease_id',$e->lease_id)->update([
            'status'=>$result['ok']?'sent':($retry?'retry':'failed'),'sent_at'=>$result['ok']?now():null,
            'retry_at'=>$retry?now()->addSeconds(min(900,15*2**($e->attempts-1))):null,
            'last_error'=>$result['ok']?null:$result['error'],'lease_id'=>null,'lease_until'=>null,
        ]);
        if(!$retry)MetaConversionEvent::whereKey($id)->update(['payload'=>null]);
        return $retry;
    }
}

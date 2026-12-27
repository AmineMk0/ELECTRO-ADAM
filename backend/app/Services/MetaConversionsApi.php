<?php
namespace App\Services;

use App\Models\MetaTrackingSetting;
use Illuminate\Support\Facades\Http;

class MetaConversionsApi
{
    private function client(MetaTrackingSetting $settings)
    {
        return Http::withToken($settings->access_token)->acceptJson()->asJson()->connectTimeout(3)->timeout(8)->withoutRedirecting();
    }
    public function send(MetaTrackingSetting $settings,array $event,?string $testCode): array
    {
        try{
            if(empty($event['custom_data']))unset($event['custom_data']);
            $body=['data'=>[$event]];if($testCode)$body['test_event_code']=$testCode;
            $response=$this->client($settings)->post('https://graph.facebook.com/'.config('meta.graph_version').'/'.$settings->pixel_id.'/events',$body);
            if($response->successful()&&(int)$response->json('events_received')===1)return ['ok'=>true];
            $code=(int)$response->json('error.code');
            return ['ok'=>false,'retry'=>$response->status()===429||$response->serverError()||(bool)$response->json('error.is_transient'),
                'error'=>'meta_http_'.$response->status().'_code_'.$code];
        }catch(\Throwable){return ['ok'=>false,'retry'=>true,'error'=>'network_or_encryption_error'];}
    }
    public function test(MetaTrackingSetting $settings): array
    {
        if(!$settings->configured()||!$settings->tokenPresent())return ['ok'=>false,'error'=>'configuration_incomplete'];
        try{
            // Read-only access check. This deliberately does not invent a Purchase or claim Events Manager delivery.
            $response=$this->client($settings)->get('https://graph.facebook.com/'.config('meta.graph_version').'/'.$settings->pixel_id,['fields'=>'id']);
            if($response->successful()&&(string)$response->json('id')===$settings->pixel_id)return ['ok'=>true];
            return ['ok'=>false,'error'=>'meta_http_'.$response->status().'_code_'.(int)$response->json('error.code')];
        }catch(\Throwable){return ['ok'=>false,'error'=>'network_or_encryption_error'];}
    }
}

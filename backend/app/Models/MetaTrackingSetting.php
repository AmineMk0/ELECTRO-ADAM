<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;

class MetaTrackingSetting extends Model
{
    protected $guarded=['id'];
    protected $hidden=['access_token'];
    public const EVENTS=['PageView'=>'pageview','ViewContent'=>'viewcontent','InitiateCheckout'=>'initiatecheckout','Purchase'=>'purchase'];
    public static function defaults(): array
    {
        return ['pixel_id'=>null,'access_token'=>null,'tracking_enabled'=>false,'pixel_enabled'=>false,'capi_enabled'=>false,
            'event_pageview_enabled'=>true,'event_viewcontent_enabled'=>true,'event_initiatecheckout_enabled'=>true,'event_purchase_enabled'=>true,
            'test_event_code'=>null,'last_test_at'=>null,'last_test_result'=>null,'last_test_error'=>null];
    }
    protected function casts(): array
    {
        $casts=['access_token'=>'encrypted','last_test_at'=>'datetime'];
        foreach(array_keys(self::defaults()) as $k)if(str_ends_with($k,'_enabled'))$casts[$k]='boolean';
        return $casts;
    }
    public static function current(): self {return static::find(1)??new static(static::defaults());}
    public function configured(): bool {return (bool)preg_match('/^[1-9][0-9]{4,24}$/',$this->pixel_id??'');}
    public function allows(string $event): bool {return isset(self::EVENTS[$event])&&$this->tracking_enabled&&$this->configured()&&$this->{'event_'.self::EVENTS[$event].'_enabled'};}
    public function tokenPresent(): bool {return !empty($this->getRawOriginal('access_token'));}
    public function publicData(): array
    {
        return $this->only(['pixel_id','tracking_enabled','pixel_enabled','capi_enabled',...array_map(fn($e)=>'event_'.$e.'_enabled',array_values(self::EVENTS))]);
    }
    public function adminData(): array
    {
        return $this->publicData()+['token_present'=>$this->tokenPresent(),'access_token_masked'=>$this->tokenPresent()?'••••••••':null,
            'test_event_code'=>$this->test_event_code,'graph_version'=>config('meta.graph_version'),
            'last_test_at'=>$this->last_test_at?->toISOString(),'last_test_result'=>$this->last_test_result,'last_test_error'=>$this->last_test_error];
    }
}

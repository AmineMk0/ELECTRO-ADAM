<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class MetaConversionEvent extends Model
{
    public $incrementing=false;protected $keyType='string';protected $guarded=[];protected $hidden=['payload','consent_id'];
    protected function casts(): array {return ['payload'=>'encrypted:array','custom_data'=>'array','event_time'=>'integer','attempts'=>'integer','lease_until'=>'datetime','retry_at'=>'datetime','sent_at'=>'datetime'];}
}

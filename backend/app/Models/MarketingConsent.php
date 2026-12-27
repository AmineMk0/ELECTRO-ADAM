<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class MarketingConsent extends Model
{
    public $incrementing=false;protected $keyType='string';protected $guarded=[];
    protected function casts(): array {return ['granted'=>'boolean','expires_at'=>'datetime','revoked_at'=>'datetime'];}
    public function valid(): bool {return $this->granted&&$this->expires_at->isFuture();}
}

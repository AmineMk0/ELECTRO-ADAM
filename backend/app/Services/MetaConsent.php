<?php
namespace App\Services;
use App\Models\MarketingConsent;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class MetaConsent
{
    public function current(Request $request): ?MarketingConsent
    {
        $id=$request->cookie(config('meta.cookie'));
        return is_string($id)&&Str::isUuid($id)?MarketingConsent::find($id):null;
    }
    public function state(Request $request): string
    {
        $c=$this->current($request);
        return !$c||$c->expires_at->isPast()?'unknown':($c->valid()?'granted':'denied');
    }
}

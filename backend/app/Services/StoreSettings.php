<?php
namespace App\Services;

use App\Models\StoreSetting;
use Illuminate\Support\Facades\DB;

class StoreSettings
{
    public function save(array $values): StoreSetting
    {
        return DB::transaction(function()use($values){
            // Unique singleton key serializes simultaneous first saves; a section never overwrites other sections.
            DB::table('store_settings')->insertOrIgnore(['id'=>1]+StoreSetting::defaults()+['created_at'=>now(),'updated_at'=>now()]);
            $setting=StoreSetting::whereKey(1)->lockForUpdate()->firstOrFail();
            $setting->fill($values)->save();
            return $setting->refresh();
        });
    }
}

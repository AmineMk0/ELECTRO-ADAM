<?php
namespace App\Console\Commands;
use Illuminate\Console\Command;
use App\Models\MetaConversionEvent;
use App\Services\MetaTracking;
use Illuminate\Support\Facades\DB;

class RetryMetaEvents extends Command
{
    protected $signature='meta:retry';protected $description='Requeue pending Meta events; no synthetic events are created';
    public function handle(MetaTracking $tracking): int
    {
        MetaConversionEvent::whereIn('status',['pending','retry','processing'])->where('updated_at','<',now()->subMinutes(3))
            ->orderBy('created_at')->chunk(100,function($events)use($tracking){foreach($events as $e){
                // Reserved/released jobs remain in the native queue and recover through retry_after.
                // Recreate only a missing job; an offline worker must not accumulate duplicate queue rows.
                if(!DB::table('meta_tracking_jobs')->where('queue','meta')->where('payload','like','%'.$e->id.'%')->exists())$tracking->enqueue($e);
            }});
        // Matching data is temporary; retain only nonpersonal deduplication audit metadata after the send window.
        MetaConversionEvent::where('event_time','<',now()->subHours(config('meta.event_lifetime_hours'))->timestamp)->whereNotNull('payload')->update(['payload'=>null,'status'=>'cancelled','last_error'=>'expired']);
        $this->info('Meta outbox checked.');return self::SUCCESS;
    }
}

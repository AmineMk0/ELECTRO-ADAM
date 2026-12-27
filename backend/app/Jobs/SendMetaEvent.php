<?php
namespace App\Jobs;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use App\Services\MetaEventDelivery;

class SendMetaEvent implements ShouldQueue
{
    use Queueable;
    public int $tries=100;public int $timeout=20;
    public function __construct(public string $eventId){}
    public function handle(MetaEventDelivery $delivery): void
    {
        if($delivery->attempt($this->eventId))$this->release(15);
    }
    public function failed(?\Throwable $error): void
    {
        \App\Models\MetaConversionEvent::whereKey($this->eventId)->whereIn('status',['pending','retry','processing'])->update(['status'=>'failed','payload'=>null,'last_error'=>'worker_retry_limit']);
    }
}

<?php
namespace App\Jobs;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use App\Models\MetaTrackingSetting;
use App\Services\MetaConversionsApi;

class TestMetaConnection implements ShouldQueue
{
    use Queueable;
    public int $tries=1;public int $timeout=15;
    public function __construct(public string $testId){}
    public function handle(MetaConversionsApi $api): void
    {
        $s=MetaTrackingSetting::whereKey(1)->where('last_test_result','pending:'.$this->testId)->first();
        if(!$s)return;
        $result=$api->test($s);
        MetaTrackingSetting::whereKey(1)->where('last_test_result','pending:'.$this->testId)->update([
            'last_test_at'=>now(),'last_test_result'=>$result['ok']?'access_verified':'failed','last_test_error'=>$result['error']??null,
        ]);
    }
    public function failed(?\Throwable $error): void
    {
        MetaTrackingSetting::whereKey(1)->where('last_test_result','pending:'.$this->testId)->update(['last_test_result'=>'failed','last_test_error'=>'worker_unavailable']);
    }
}

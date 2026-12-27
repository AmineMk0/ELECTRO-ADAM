<?php
namespace App\Services;

use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ReportPeriod
{
    public CarbonImmutable $from;
    public CarbonImmutable $until;
    public string $granularity;
    public array $buckets = [];

    public function __construct(Request $request)
    {
        $v = $request->validate([
            'period' => ['sometimes', Rule::in(['today','7days','30days','month','custom'])],
            'from' => 'required_if:period,custom|nullable|date_format:Y-m-d',
            'to' => 'required_if:period,custom|nullable|date_format:Y-m-d|after_or_equal:from',
            'page' => 'sometimes|integer|min:1', 'per_page' => 'sometimes|integer|min:1|max:100',
        ], ['from.*'=>'يرجى تحديد تاريخ البداية بشكل صحيح.', 'to.*'=>'يرجى تحديد تاريخ نهاية يساوي أو يلي تاريخ البداية.']);
        $today = CarbonImmutable::now('Africa/Casablanca')->startOfDay();
        $this->from = match ($v['period'] ?? '30days') {
            'today' => $today, '7days' => $today->subDays(6), 'month' => $today->startOfMonth(),
            'custom' => CarbonImmutable::parse($v['from'], 'Africa/Casablanca')->startOfDay(),
            default => $today->subDays(29),
        };
        $this->until = ($v['period'] ?? '') === 'custom'
            ? CarbonImmutable::parse($v['to'], 'Africa/Casablanca')->startOfDay()->addDay() : $today->addDay();
        if ($this->until->greaterThan($this->from->addYears(10))) {
            throw ValidationException::withMessages(['to'=>'الفترة القصوى للتقرير عشر سنوات.']);
        }
        $days = $this->from->diffInDays($this->until);
        $this->granularity = $days <= 62 ? 'day' : ($days <= 366 ? 'week' : 'month');
        for ($start = $this->from; $start->lessThan($this->until); $start = $end) {
            $end = match ($this->granularity) {
                'day' => $start->addDay(), 'week' => $start->addWeek(), default => $start->startOfMonth()->addMonth(),
            };
            if ($end->greaterThan($this->until)) $end = $this->until;
            $this->buckets[] = ['from'=>$start, 'until'=>$end];
        }
    }

    public function metadata(): array
    {
        return ['from'=>$this->from->toDateString(), 'to'=>$this->until->subDay()->toDateString(),
            'timezone'=>'Africa/Casablanca', 'date_basis'=>'created_at', 'granularity'=>$this->granularity,
            'revenue_status'=>'delivered', 'currency'=>'MAD'];
    }

    public function databaseTime(CarbonImmutable $date): string
    {
        // Eloquent stores naive SQL timestamps in the application's configured timezone.
        return $date->setTimezone(config('app.timezone', 'UTC'))->toDateTimeString();
    }
}

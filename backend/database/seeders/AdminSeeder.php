<?php

namespace Database\Seeders;

use App\Actions\CreateFirstAdmin;
use Illuminate\Database\Seeder;

class AdminSeeder extends Seeder
{
    public function run(): void
    {
        // No fallback identity or password. Prefer admin:create for interactive use.
        app(CreateFirstAdmin::class)->handle(
            (string) env('ADMIN_INITIAL_NAME', ''),
            (string) env('ADMIN_INITIAL_EMAIL', ''),
            (string) env('ADMIN_INITIAL_PASSWORD', ''),
        );
    }
}

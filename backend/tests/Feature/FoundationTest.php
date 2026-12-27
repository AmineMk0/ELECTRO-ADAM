<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class FoundationTest extends TestCase
{
    public function test_health_and_welcome_boot_without_opening_a_database_connection(): void
    {
        $this->assertSame([], DB::getConnections());

        $this->get('/up')->assertOk();
        $this->get('/')->assertOk();

        $this->assertSame([], DB::getConnections());
    }

    public function test_no_business_api_or_login_is_exposed(): void
    {
        $this->getJson('/api/products')->assertNotFound();
        $this->getJson('/api/orders')->assertNotFound();
        $this->getJson('/login')->assertNotFound();

        $this->assertSame([], DB::getConnections());
    }
}

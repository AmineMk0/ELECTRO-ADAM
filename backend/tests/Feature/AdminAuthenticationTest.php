<?php

namespace Tests\Feature;

use App\Actions\CreateFirstAdmin;
use App\Models\User;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

class StrictTestCsrf extends ValidateCsrfToken
{
    protected function runningUnitTests()
    {
        return false;
    }
}

class AdminAuthenticationTest extends TestCase
{
    private string $password;

    protected function setUp(): void
    {
        parent::setUp();
        // Every test has its own disposable in-memory DB; never the configured MySQL.
        $this->assertSame('sqlite', config('database.default'));
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));
        $this->artisan('migrate', ['--path' => [
            'database/migrations/0001_01_01_000000_create_users_table.php',
            'database/migrations/2026_11_06_000001_add_role_to_users_table.php',
        ], '--force' => true])->assertSuccessful();
        $this->withHeader('Origin', 'http://127.0.0.1:5173');
        $this->password = Str::password(24);
    }

    private function user(string $role = 'admin'): User
    {
        $user = new User(['name' => 'Isolated test', 'email' => 'isolated@example.test', 'password' => $this->password]);
        $user->role = $role;
        $user->save();

        return $user;
    }

    private function login(array $overrides = [])
    {
        return $this->postJson('/api/v1/admin/login', array_merge([
            'email' => 'isolated@example.test', 'password' => $this->password,
        ], $overrides));
    }

    private function useSessionCookie(): void
    {
        $this->withCookie(config('session.cookie'), session()->getId());
        Auth::forgetGuards();
    }

    public function test_admin_login_regenerates_session_and_returns_only_public_identity(): void
    {
        $user = $this->user();
        $this->withSession([]);
        $previous = session()->getId();
        $this->login()->assertOk()->assertJsonPath('user.id', $user->id)
            ->assertJsonPath('user.role', 'admin')->assertJsonPath('user.is_admin', true)
            ->assertJsonMissingPath('user.password')->assertJsonMissingPath('token');
        $this->assertNotSame($previous, session()->getId());
        $this->assertAuthenticatedAs($user, 'web');
        $this->useSessionCookie();
        $this->getJson('/api/v1/admin/me')->assertOk()->assertJsonPath('user.id', $user->id);
    }

    public function test_invalid_credentials_and_non_admin_login_are_rejected_identically(): void
    {
        $this->user('user');
        $wrong = $this->login(['password' => Str::password(24)])->assertUnauthorized()->json('message');
        $this->login()->assertUnauthorized()->assertJsonPath('message', $wrong);
        $this->assertGuest('web');
    }

    public function test_guest_and_authenticated_non_admin_cannot_access_private_routes(): void
    {
        $this->getJson('/api/v1/admin/me')->assertUnauthorized();
        $this->postJson('/api/v1/admin/logout')->assertUnauthorized();
        $this->actingAs($this->user('user'), 'web');
        $this->getJson('/api/v1/admin/me')->assertForbidden();
        $this->postJson('/api/v1/admin/logout')->assertForbidden();
    }

    public function test_logout_invalidates_session_and_replayed_cookie_cannot_authenticate(): void
    {
        $this->user();
        $this->login()->assertOk();
        $oldId = session()->getId();
        $oldToken = session()->token();
        $this->useSessionCookie();
        $this->postJson('/api/v1/admin/logout')->assertNoContent();
        $this->assertNotSame($oldId, session()->getId());
        $this->assertNotSame($oldToken, session()->token());
        $this->assertGuest('web');
        $this->useSessionCookie();
        $this->getJson('/api/v1/admin/me')->assertUnauthorized();
        $this->withCookie(config('session.cookie'), $oldId);
        Auth::forgetGuards();
        $this->getJson('/api/v1/admin/me')->assertUnauthorized();
    }

    public function test_validation_and_account_rate_limit_return_json_errors(): void
    {
        $this->login(['email' => 'invalid', 'password' => ''])->assertUnprocessable()->assertJsonValidationErrors(['email', 'password']);
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->login()->assertUnauthorized();
        }
        $this->login()->assertStatus(429)->assertHeader('Retry-After');
    }

    public function test_csrf_is_enforced_even_during_tests_when_production_middleware_is_enabled(): void
    {
        config(['sanctum.middleware.validate_csrf_token' => StrictTestCsrf::class]);
        $this->user();
        $this->login()->assertStatus(419);
        $token = Str::random(40);
        $this->withSession(['_token' => $token])->withHeader('X-CSRF-TOKEN', $token);
        $this->login()->assertOk();
        $this->useSessionCookie();
        $this->withHeader('X-CSRF-TOKEN', 'wrong');
        $this->postJson('/api/v1/admin/logout')->assertStatus(419);
        $this->withHeader('X-CSRF-TOKEN', session()->token());
        $this->postJson('/api/v1/admin/logout')->assertNoContent();
    }

    public function test_untrusted_origins_and_bearer_tokens_cannot_use_admin_authentication(): void
    {
        $this->withHeader('Origin', 'https://untrusted.example');
        $this->login()->assertUnauthorized();
        $this->withHeader('Origin', 'http://127.0.0.1:5173')->withHeader('Authorization', 'Bearer unsupported');
        $this->getJson('/api/v1/admin/me')->assertUnauthorized();
    }

    public function test_cors_allows_only_explicit_frontend_origin_with_credentials(): void
    {
        $headers = ['Origin' => 'http://127.0.0.1:5173', 'Access-Control-Request-Method' => 'POST', 'Access-Control-Request-Headers' => 'content-type,x-xsrf-token'];
        $this->options('/api/v1/admin/login', [], $headers)->assertNoContent()
            ->assertHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:5173')
            ->assertHeader('Access-Control-Allow-Credentials', 'true');
        $headers['Origin'] = 'http://localhost:5173';
        $this->options('/api/v1/admin/login', [], $headers)->assertNoContent()
            ->assertHeader('Access-Control-Allow-Origin', 'http://localhost:5173')
            ->assertHeader('Access-Control-Allow-Credentials', 'true');
        $headers['Origin'] = 'https://untrusted.example';
        $this->options('/api/v1/admin/login', [], $headers)->assertHeaderMissing('Access-Control-Allow-Origin');
    }

    public function test_session_cookie_is_httponly_and_csrf_cookie_is_available_to_spa(): void
    {
        $response = $this->get('/sanctum/csrf-cookie')->assertNoContent();
        $cookies = collect($response->headers->getCookies());
        $this->assertTrue($cookies->first(fn ($cookie) => $cookie->getName() === config('session.cookie'))->isHttpOnly());
        $this->assertFalse($cookies->first(fn ($cookie) => $cookie->getName() === 'XSRF-TOKEN')->isHttpOnly());
    }

    public function test_first_admin_creation_hashes_password_and_never_overwrites_existing_accounts(): void
    {
        $action = app(CreateFirstAdmin::class);
        $user = $action->handle('Initial administrator', 'INITIAL@example.test', $this->password);
        $this->assertSame('admin', $user->role);
        $this->assertSame('initial@example.test', $user->email);
        $this->assertTrue(Hash::check($this->password, $user->password));
        $original = $user->password;
        try {
            $action->handle('Replacement', 'initial@example.test', Str::password(24));
            $this->fail('Existing admin must not be replaced.');
        } catch (ValidationException) {
            $this->assertSame(1, User::count());
            $this->assertSame($original, $user->fresh()->password);
        }
    }

    public function test_no_default_admin_is_created_and_role_is_not_mass_assignable(): void
    {
        $this->seed(\Database\Seeders\DatabaseSeeder::class);
        $this->assertSame(0, User::count());
        $this->assertFalse((new User)->isFillable('role'));
        $this->expectException(ValidationException::class);
        app(CreateFirstAdmin::class)->handle('Initial admin', 'initial@example.test', '');
    }

    public function test_reexecuting_admin_creation_is_a_successful_no_op(): void
    {
        $user = $this->user();
        $original = $user->fresh()->getRawOriginal();
        $this->artisan('admin:create', ['--no-interaction' => true])->assertSuccessful();
        $this->assertSame(1, User::count());
        $this->assertSame($original, $user->fresh()->getRawOriginal());
    }

    public function test_first_admin_command_refuses_unattended_creation_without_credentials(): void
    {
        $this->artisan('admin:create', ['--no-interaction' => true])->assertFailed();
        $this->assertSame(0, User::count());
    }

    public function test_login_rejects_passwords_exceeding_bcrypt_byte_limit(): void
    {
        $this->password = Str::password(72);
        $this->user();
        $this->login(['password' => $this->password.'x'])->assertUnprocessable();
        $this->login()->assertOk();
    }

    public function test_native_auth_migration_resumes_existing_users_without_replacing_data(): void
    {
        $user = $this->user();
        $original = $user->fresh()->getRawOriginal();
        Schema::table('users', fn (Blueprint $table) => $table->dropUnique(['email']));
        $migration = require database_path('migrations/0001_01_01_000000_create_users_table.php');
        $migration->up();
        $this->assertSame(1, User::count());
        $this->assertSame($original, $user->fresh()->getRawOriginal());
        $this->assertTrue(Schema::hasIndex('users', ['email'], 'unique'));
    }
}

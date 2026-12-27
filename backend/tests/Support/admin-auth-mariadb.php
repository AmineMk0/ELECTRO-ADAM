<?php

// Explicit integration-test helper. Never operates on the application's real database.
require __DIR__.'/../../vendor/autoload.php';
$input = json_decode(stream_get_contents(STDIN), true, flags: JSON_THROW_ON_ERROR);
$database = $input['database'] ?? '';
if (! preg_match('/^electro_adam_auth_test_[a-f0-9]{12}$/D', $database)) {
    throw new RuntimeException('An isolated integration database is required.');
}

$app = require __DIR__.'/../../bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();
$default = config('database.default');
if (! in_array($default, ['mysql', 'mariadb'], true)) {
    throw new RuntimeException('This integration test requires MySQL/MariaDB.');
}
$config = config('database.connections.'.$default);
$config['database'] = $database;

if (($input['action'] ?? '') === 'setup') {
    $serverConfig = $config;
    $serverConfig['database'] = null;
    $server = (new Illuminate\Database\Connectors\ConnectionFactory($app))->make($serverConfig, 'isolated-setup');
    // No IF NOT EXISTS: collision must fail rather than reuse another test's data.
    $server->statement('CREATE DATABASE `'.$database.'` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
}

config(['database.connections.'.$default => $config]);
Illuminate\Support\Facades\DB::purge($default);
if (Illuminate\Support\Facades\DB::connection()->getDatabaseName() !== $database) {
    throw new RuntimeException('Database isolation failed.');
}

if ($input['action'] === 'setup') {
    $exit = $kernel->call('migrate', ['--path' => [
        'database/migrations/0001_01_01_000000_create_users_table.php',
        'database/migrations/2026_11_06_000001_add_role_to_users_table.php',
    ], '--force' => true, '--no-interaction' => true]);
    if ($exit !== 0) {
        throw new RuntimeException('Isolated authentication migrations failed.');
    }
    $admin = app(App\Actions\CreateFirstAdmin::class)->handle('Isolated integration administrator', $input['email'], $input['password']);
    $member = new App\Models\User(['name' => 'Isolated non-admin', 'email' => $input['member_email'], 'password' => $input['member_password']]);
    $member->save();
    $original = $admin->fresh()->getRawOriginal();
    $repeat = $kernel->call('admin:create', ['--no-interaction' => true]);
    $safeRepeat = $repeat === 0 && $original === $admin->fresh()->getRawOriginal() && App\Models\User::where('role', 'admin')->count() === 1;
    echo json_encode(['database' => $database, 'admin_id' => $admin->id, 'member_id' => $member->id, 'hashed_password_verified' => Illuminate\Support\Facades\Hash::check($input['password'], $admin->password), 'repeat_is_no_op' => $safeRepeat]), PHP_EOL;
} elseif ($input['action'] === 'set-test-role') {
    $user = App\Models\User::findOrFail($input['id']);
    if (! str_ends_with($user->email, '@example.test') || ! in_array($input['role'], ['user', 'admin'], true)) {
        throw new RuntimeException('Only isolated fixtures may be changed.');
    }
    $user->role = $input['role'];
    $user->save();
    echo json_encode(['updated' => true]), PHP_EOL;
} else {
    throw new RuntimeException('Unsupported test action.');
}

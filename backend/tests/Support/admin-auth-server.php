<?php

// HTTP entry point for the explicit isolated MariaDB integration test only.
$database = getenv('DB_DATABASE') ?: '';
if (! preg_match('/^electro_adam_auth_test_[a-f0-9]{12}$/D', $database)) {
    http_response_code(503);
    exit('Isolated integration database required.');
}
require __DIR__.'/../../vendor/autoload.php';
$app = require __DIR__.'/../../bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
$kernel->bootstrap();
if (config('database.connections.'.config('database.default').'.database') !== $database) {
    throw new RuntimeException('Database isolation failed.');
}

$directory = storage_path('framework/testing/'.$database);
foreach (['sessions', 'cache'] as $name) {
    if (! is_dir($directory.'/'.$name)) {
        mkdir($directory.'/'.$name, 0700, true);
    }
}
config(['session.files' => $directory.'/sessions', 'cache.stores.file.path' => $directory.'/cache', 'cache.stores.file.lock_path' => $directory.'/cache']);
$request = Illuminate\Http\Request::capture();
$response = $kernel->handle($request);
$response->send();
$kernel->terminate($request, $response);

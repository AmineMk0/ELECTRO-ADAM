<?php
$database=getenv('DB_DATABASE') ?: '';
if (!preg_match('/^electro_adam_auth_test_[a-f0-9]{12}$/D',$database)) { http_response_code(503); exit; }
require __DIR__.'/../../vendor/autoload.php';
$app=require __DIR__.'/../../bootstrap/app.php';
$kernel=$app->make(Illuminate\Contracts\Http\Kernel::class);
$kernel->bootstrap();
if (getenv('PRODUCT_TEST_SQLITE') === '1') {
    config(['database.default'=>'sqlite','database.connections.sqlite.database'=>storage_path('framework/testing/'.$database.'/database.sqlite')]);
    Illuminate\Support\Facades\DB::purge('sqlite');
}
if (getenv('PRODUCT_TEST_SQLITE') !== '1' && config('database.connections.'.config('database.default').'.database')!==$database) throw new RuntimeException('Database isolation failed');
$directory=storage_path('framework/testing/'.$database);
foreach (['sessions','cache','public'] as $name) if (!is_dir($directory.'/'.$name)) mkdir($directory.'/'.$name,0700,true);
config(['session.files'=>$directory.'/sessions','cache.stores.file.path'=>$directory.'/cache','cache.stores.file.lock_path'=>$directory.'/cache',
    'filesystems.disks.public.root'=>$directory.'/public']);
$request=Illuminate\Http\Request::capture();
if (preg_match('~^storage/((?:products|categories)/[a-zA-Z0-9.]+)$~D',$request->path(),$matches)) {
    $path=$directory.'/public/'.$matches[1];
    if (!is_file($path)) { http_response_code(404); exit; }
    header('Content-Type: '.mime_content_type($path)); readfile($path); exit;
}
$response=$kernel->handle($request);
$response->send();
$kernel->terminate($request,$response);

<?php
if (getenv('PRODUCT_TEST_SQLITE') === '1') {
    require __DIR__.'/../../vendor/autoload.php';
    $input=json_decode(stream_get_contents(STDIN),true,flags:JSON_THROW_ON_ERROR);
    $database=$input['database'];
    if (!preg_match('/^electro_adam_auth_test_[a-f0-9]{12}$/D',$database)) throw new RuntimeException('Isolated database required');
    $directory=__DIR__.'/../../storage/framework/testing/'.$database;
    if (!mkdir($directory,0700,true)) throw new RuntimeException('Test directory already exists');
    touch($directory.'/database.sqlite');
    $app=require __DIR__.'/../../bootstrap/app.php';
    $kernel=$app->make(Illuminate\Contracts\Console\Kernel::class); $kernel->bootstrap();
    config(['database.default'=>'sqlite','database.connections.sqlite.database'=>realpath($directory.'/database.sqlite')]);
    Illuminate\Support\Facades\DB::purge('sqlite');
    if ($kernel->call('migrate',['--force'=>true])!==0) throw new RuntimeException('Test migration failed');
    app(App\Actions\CreateFirstAdmin::class)->handle('Isolated administrator',$input['email'],$input['password']);
    echo json_encode(['products'=>App\Models\Product::count()]),PHP_EOL;
    return;
}
// Reuse the guarded isolated database setup; never touches electro_adam data.
ob_start();
require __DIR__.'/admin-auth-mariadb.php';
$result=json_decode(ob_get_clean(),true);
if ($input['action']==='setup') {
    if ($kernel->call('migrate',['--path'=>'database/migrations/2026_11_07_000001_create_product_catalog_tables.php','--force'=>true])!==0) throw new RuntimeException('Catalogue migration failed');
    if ($kernel->call('migrate',['--path'=>'database/migrations/2026_11_07_000003_extend_categories.php','--force'=>true])!==0) throw new RuntimeException('Category migration failed');
    $result['products']=App\Models\Product::count();
}
echo json_encode($result),PHP_EOL;

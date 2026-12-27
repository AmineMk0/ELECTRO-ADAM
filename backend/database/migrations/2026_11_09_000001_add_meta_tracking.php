<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\{Schema,DB};

return new class extends Migration {
    public function up(): void
    {
        Schema::create('meta_tracking_settings',function(Blueprint $t){
            $t->unsignedTinyInteger('id')->primary();$t->string('pixel_id',25)->nullable();$t->text('access_token')->nullable();
            foreach(['tracking_enabled','pixel_enabled','capi_enabled'] as $f)$t->boolean($f)->default(false);
            foreach(['pageview','viewcontent','initiatecheckout','purchase'] as $e)$t->boolean('event_'.$e.'_enabled')->default(true);
            $t->string('test_event_code',100)->nullable();$t->timestamp('last_test_at')->nullable();
            $t->string('last_test_result',50)->nullable();$t->string('last_test_error',200)->nullable();$t->timestamps();
        });
        if(in_array(DB::getDriverName(),['mysql','mariadb'],true))DB::statement('ALTER TABLE meta_tracking_settings ADD CONSTRAINT meta_settings_singleton CHECK (id = 1)');
        Schema::create('marketing_consents',function(Blueprint $t){
            $t->uuid('id')->primary();$t->boolean('granted');$t->timestamp('expires_at');$t->timestamp('revoked_at')->nullable();$t->timestamps();
        });
        Schema::create('meta_conversion_events',function(Blueprint $t){
            $t->uuid('id')->primary();$t->foreignId('order_id')->nullable()->unique()->constrained('orders')->restrictOnDelete();
            $t->uuid('consent_id')->index();$t->string('pixel_id',25);$t->string('event_name',30);$t->unsignedBigInteger('event_time');
            $t->json('custom_data');$t->longText('payload')->nullable();
            $t->string('status',25)->default('pending');$t->unsignedTinyInteger('attempts')->default(0);
            $t->uuid('lease_id')->nullable();$t->timestamp('lease_until')->nullable();$t->timestamp('retry_at')->nullable();
            $t->timestamp('sent_at')->nullable();$t->string('last_error',120)->nullable();$t->timestamps();
            $t->index(['status','retry_at']);
        });
        Schema::create('meta_tracking_jobs',function(Blueprint $t){
            $t->bigIncrements('id');$t->string('queue')->index();$t->longText('payload');$t->unsignedTinyInteger('attempts');
            $t->unsignedInteger('reserved_at')->nullable();$t->unsignedInteger('available_at');$t->unsignedInteger('created_at');
        });
        Schema::table('orders',function(Blueprint $t){$t->uuid('meta_purchase_event_id')->nullable()->unique();$t->uuid('meta_consent_id')->nullable();});
    }
    public function down(): void {throw new RuntimeException('Use an explicit data-preserving migration for tracking.');}
};

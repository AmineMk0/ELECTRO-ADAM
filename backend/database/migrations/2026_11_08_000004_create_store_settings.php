<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('store_settings',function(Blueprint $t){
            $t->unsignedTinyInteger('id')->primary();
            $t->string('name',100);$t->string('logo_path')->nullable();
            $t->string('phone',24)->nullable();$t->string('whatsapp',15)->nullable();$t->string('email',254)->nullable();
            $t->string('address',500)->nullable();
            foreach(['facebook_url','instagram_url','tiktok_url'] as $field)$t->string($field,500)->nullable();
            $t->boolean('orders_enabled')->default(true);$t->unsignedSmallInteger('max_quantity')->default(99);
            $t->string('confirmation_message',1000);
            $t->boolean('cod_enabled')->default(true);$t->decimal('delivery_fee',10,2)->default(0);
            $t->boolean('free_shipping')->default(true);$t->decimal('free_shipping_threshold',12,2)->nullable();
            $t->string('delivery_estimate',300);$t->timestamps();
        });
        if(in_array(DB::getDriverName(),['mysql','mariadb'],true))DB::statement('ALTER TABLE store_settings ADD CONSTRAINT store_settings_singleton CHECK (id = 1)');
        // No seed: reads use the existing shop defaults until an admin explicitly saves.
        Schema::table('orders',function(Blueprint $t){
            $t->decimal('subtotal',14,2)->nullable();
            $t->decimal('delivery_fee',14,2)->default(0);
            $t->string('confirmation_message',1000)->nullable();
        });
    }
    public function down(): void
    {
        throw new RuntimeException('Use an explicit data-preserving migration for settings and order snapshots.');
    }
};

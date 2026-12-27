<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;
return new class extends Migration {
    public function up(): void {
        Schema::create('categories', function (Blueprint $t) {
            $t->id(); $t->string('name'); $t->string('slug')->unique(); $t->timestamps();
        });
        Schema::create('products', function (Blueprint $t) {
            $t->id(); $t->foreignId('category_id')->constrained()->restrictOnDelete();
            $t->string('name', 140); $t->string('reference', 40)->unique(); $t->string('brand', 100)->nullable();
            $t->string('slug')->unique(); $t->decimal('price', 12, 2); $t->decimal('promotional_price', 12, 2)->nullable();
            $t->unsignedInteger('stock')->default(0); $t->boolean('is_active')->default(true)->index(); $t->timestamps();
        });
        Schema::create('product_images', function (Blueprint $t) {
            $t->id(); $t->foreignId('product_id')->constrained()->cascadeOnDelete(); $t->string('path');
            $t->boolean('is_primary')->default(false); $t->unsignedSmallInteger('position'); $t->unique(['product_id', 'position']);
        });
        foreach (['product_description_items', 'product_specifications', 'product_box_items'] as $table) {
            Schema::create($table, function (Blueprint $t) use ($table) {
                $t->id(); $t->foreignId('product_id')->constrained()->cascadeOnDelete();
                if ($table === 'product_specifications') { $t->string('name', 120); $t->string('value', 500); }
                else { $t->text('text'); }
                $t->unsignedSmallInteger('position'); $t->unique(['product_id', 'position']);
            });
        }
        DB::table('categories')->insertOrIgnore(['slug'=>'drones','name'=>'الدرونات — Drones','created_at'=>now(),'updated_at'=>now()]);
    }
    public function down(): void { throw new \RuntimeException('Use an explicit data-preserving migration to roll back the catalogue.'); }
};

<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('products', function (Blueprint $t) { $t->unsignedInteger('low_stock_threshold')->default(5); });
        // Existing non-cancelled orders were already deducted by the old checkout.
        Schema::table('orders', function (Blueprint $t) { $t->boolean('stock_deducted')->default(false); });
        Schema::create('stock_movements', function (Blueprint $t) {
            $t->id();
            $t->foreignId('product_id')->constrained()->restrictOnDelete();
            $t->foreignId('admin_id')->nullable()->constrained('users')->restrictOnDelete();
            $t->foreignId('order_id')->nullable()->constrained()->restrictOnDelete();
            $t->string('type', 32)->index();
            $t->bigInteger('quantity_change'); $t->unsignedInteger('stock_before'); $t->unsignedInteger('stock_after');
            $t->string('reason', 1000)->nullable(); $t->uuid('request_id')->nullable()->unique();
            $t->timestamp('created_at')->index(); $t->index(['product_id','created_at']);
        });
    }
    public function down(): void { throw new RuntimeException('Stock history requires a data-preserving forward migration.'); }
};

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->restrictOnDelete();
            $table->string('product_name');
            $table->string('customer_name', 100);
            $table->string('phone', 10);
            $table->string('city', 100);
            $table->string('neighborhood', 100);
            $table->unsignedSmallInteger('quantity');
            $table->decimal('unit_price', 12, 2);
            $table->decimal('total', 14, 2);
            $table->string('status', 20)->default('new')->index();
            // One browser submission can be retried safely after a lost response.
            $table->uuid('submission_id')->unique();
            $table->char('submission_hash', 64);
            $table->timestamps();
        });
    }

    public function down(): void { Schema::dropIfExists('orders'); }
};

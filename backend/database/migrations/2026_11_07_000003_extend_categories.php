<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void {
        Schema::table('categories', function (Blueprint $table) {
            $table->string('image_path')->nullable();
            $table->string('status', 8)->default('active')->index();
            $table->text('description')->nullable();
            $table->foreignId('parent_id')->nullable()->constrained('categories')->restrictOnDelete();
        });
    }
    public function down(): void { throw new RuntimeException('Category data must be preserved.'); }
};

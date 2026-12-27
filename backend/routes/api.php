<?php

use App\Http\Controllers\Api\V1\Admin\AuthController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1/admin')->middleware('spa.session')->group(function () {
    Route::post('login', [AuthController::class, 'login'])->middleware('throttle:admin-login');
    Route::middleware(['auth:sanctum', 'admin'])->group(function () {
        Route::get('settings/meta', [\App\Http\Controllers\Api\V1\Admin\MetaSettingsController::class, 'show']);
        Route::put('settings/meta', [\App\Http\Controllers\Api\V1\Admin\MetaSettingsController::class, 'update']);
        Route::post('settings/meta/test', [\App\Http\Controllers\Api\V1\Admin\MetaSettingsController::class, 'test'])->middleware('throttle:5,1,admin-meta-test:');
        Route::get('settings', [\App\Http\Controllers\Api\V1\Admin\SettingsController::class, 'show']);
        Route::put('settings', [\App\Http\Controllers\Api\V1\Admin\SettingsController::class, 'update']);
        Route::post('settings/logo', [\App\Http\Controllers\Api\V1\Admin\SettingsController::class, 'logo'])->middleware('throttle:20,1,admin-settings-logo:');
        Route::put('profile', [\App\Http\Controllers\Api\V1\Admin\ProfileController::class, 'update'])->middleware('throttle:20,1,admin-settings-profile:');
        Route::put('profile/password', [\App\Http\Controllers\Api\V1\Admin\ProfileController::class, 'password'])->middleware('throttle:5,1,admin-settings-password:');
        Route::get('reports/overview', [\App\Http\Controllers\Api\V1\Admin\ReportController::class, 'overview']);
        Route::get('reports/export-data', [\App\Http\Controllers\Api\V1\Admin\ReportController::class, 'export'])->middleware('throttle:10,1');
        Route::get('reports/{section}', [\App\Http\Controllers\Api\V1\Admin\ReportController::class, 'table'])->where('section', 'top-products|categories|cities');
        Route::get('stock/stats', [\App\Http\Controllers\Api\V1\Admin\StockController::class, 'stats']);
        Route::get('stock/movements', [\App\Http\Controllers\Api\V1\Admin\StockController::class, 'movements']);
        Route::get('stock', [\App\Http\Controllers\Api\V1\Admin\StockController::class, 'index']);
        Route::post('stock/{product}/adjust', [\App\Http\Controllers\Api\V1\Admin\StockController::class, 'adjust'])->whereNumber('product');
        Route::get('categories', [\App\Http\Controllers\Api\V1\CategoryController::class, 'adminIndex']);
        Route::post('categories', [\App\Http\Controllers\Api\V1\CategoryController::class, 'store']);
        Route::get('categories/{category}', [\App\Http\Controllers\Api\V1\CategoryController::class, 'show'])->whereNumber('category');
        Route::put('categories/{category}', [\App\Http\Controllers\Api\V1\CategoryController::class, 'update'])->whereNumber('category');
        Route::delete('categories/{category}', [\App\Http\Controllers\Api\V1\CategoryController::class, 'destroy'])->whereNumber('category');
        Route::put('products/{id}', [\App\Http\Controllers\Api\V1\ProductController::class, 'update'])->whereNumber('id');
        Route::get('orders', [\App\Http\Controllers\Api\V1\OrderController::class, 'index']);
        Route::post('orders/{order}/status', [\App\Http\Controllers\Api\V1\OrderController::class, 'updateStatus'])->whereNumber('order');
        Route::get('products', [\App\Http\Controllers\Api\V1\ProductController::class, 'adminIndex']);
        Route::post('products', [\App\Http\Controllers\Api\V1\ProductController::class, 'store']);
        Route::get('products/{id}', [\App\Http\Controllers\Api\V1\ProductController::class, 'adminShow'])->whereNumber('id');
        Route::get('me', [AuthController::class, 'me']);
        Route::post('logout', [AuthController::class, 'logout']);
    });
});
Route::prefix('v1')->group(function () {
    Route::get('store/meta-config', [\App\Http\Controllers\Api\V1\MetaPublicController::class, 'config']);
    Route::post('store/marketing-consent', [\App\Http\Controllers\Api\V1\MetaPublicController::class, 'consent'])->middleware('spa.session')->middleware('throttle:30,1,marketing-consent:');
    Route::post('store/meta-events', [\App\Http\Controllers\Api\V1\MetaPublicController::class, 'event'])->middleware('spa.session')->middleware('throttle:90,1,meta-events:');
    Route::get('store/settings', [\App\Http\Controllers\Api\V1\Admin\SettingsController::class, 'show']);
    Route::post('orders', [\App\Http\Controllers\Api\V1\OrderController::class, 'store'])->middleware('throttle:10,1');
    Route::get('categories', [\App\Http\Controllers\Api\V1\CategoryController::class, 'index']);
    Route::get('categories/{slug}/products', [\App\Http\Controllers\Api\V1\ProductController::class, 'categoryProducts']);
    Route::get('products', [\App\Http\Controllers\Api\V1\ProductController::class, 'index']);
    Route::get('products/{slug}', [\App\Http\Controllers\Api\V1\ProductController::class, 'show']);
});

<?php
namespace App\Services;

use App\Models\Product;

class StockStatistics
{
    public function get(): array
    {
        return Product::selectRaw('COUNT(*) as total, COALESCE(SUM(stock > 0),0) as available, COALESCE(SUM(stock > 0 AND stock <= low_stock_threshold),0) as low, COALESCE(SUM(stock = 0),0) as `out`, COALESCE(SUM(stock),0) as total_quantity')
            ->first()->only(['total', 'available', 'low', 'out', 'total_quantity']);
    }
}

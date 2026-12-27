<?php
namespace App\Http\Controllers\Api\V1;
use App\Http\Controllers\Controller;
use App\Http\Requests\StoreProductRequest;
use App\Http\Resources\ProductResource;
use App\Models\Product;
use App\Models\Category;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
class ProductController extends Controller {
    private function query() { return Product::with(['category','images','descriptionItems','specifications','boxItems']); }
    private function listing(Request $r, bool $admin) {
        $v=$r->validate(['search'=>'nullable|string|max:140','category'=>'nullable|string|max:100','per_page'=>'sometimes|integer|min:1|max:100','page'=>'sometimes|integer|min:1','offers'=>'sometimes|boolean']);
        $q=$this->query()->when(!$admin,fn ($q)=>$q->where('is_active',true));
        if (!empty($v['search'])) $q->where(fn ($q)=>$q->where('name','like','%'.$v['search'].'%')->orWhere('reference','like','%'.$v['search'].'%')->orWhere('brand','like','%'.$v['search'].'%'));
        if (!empty($v['category'])) $q->whereHas('category',fn ($q)=>$q->where('slug',$v['category'])->when(!$admin,fn ($q)=>$q->where('status','active')));
        if ($r->boolean('offers')) $q->whereNotNull('promotional_price');
        return ProductResource::collection($q->orderByDesc('id')->paginate($v['per_page'] ?? 24));
    }
    public function index(Request $r) { return $this->listing($r,false); }
    public function adminIndex(Request $r) { return $this->listing($r,true); }
    public function show(string $slug) { return new ProductResource($this->query()->where('is_active',true)->where('slug',$slug)->firstOrFail()); }
    public function adminShow(int $id) { return new ProductResource($this->query()->findOrFail($id)); }
    public function categoryProducts(Request $r, string $slug) {
        Category::where('slug',$slug)->where('status','active')->firstOrFail();
        $r->merge(['category'=>$slug]);
        return $this->listing($r,false);
    }
    public function update(\App\Http\Requests\UpdateProductRequest $r, int $id) {
        $v=$r->validated(); $paths=[];
        try {
            $product=DB::transaction(function () use ($v,$r,$id,&$paths) {
                // Same category lock as deletion protects associations during concurrent edits.
                $category=Category::whereKey($v['category_id'])->lockForUpdate()->firstOrFail();
                $p=Product::whereKey($id)->lockForUpdate()->firstOrFail();
                $manifest=$v['image_manifest'] ?? null;
                $files=$r->file('images',[]);
                if ($manifest !== null) {
                    $uploads=[]; $retained=[];
                    foreach ($manifest as $item) {
                        if (isset($item['id']) === isset($item['upload'])) throw \Illuminate\Validation\ValidationException::withMessages(['images'=>'ترتيب الصور غير صالح.']);
                        if (isset($item['upload'])) $uploads[]=(int)$item['upload'];
                        else $retained[]=(int)$item['id'];
                    }
                    sort($uploads);
                    if ($uploads !== array_keys($files) || count($retained)!==count(array_unique($retained))) throw \Illuminate\Validation\ValidationException::withMessages(['images'=>'ترتيب الصور غير صالح.']);
                    if ($p->images()->whereIn('id',$retained)->count()!==count($retained)) throw \Illuminate\Validation\ValidationException::withMessages(['images'=>'إحدى الصور لم تعد متاحة.']);
                } elseif ($p->images()->count() + count($files) > 6) throw \Illuminate\Validation\ValidationException::withMessages(['images'=>'يمكن إضافة 6 صور كحد أقصى.']);
                if ($category->status!=='active' && $category->id!==$p->category_id) throw \Illuminate\Validation\ValidationException::withMessages(['category_id'=>'يرجى اختيار تصنيف نشط.']);
                if ($p->stock !== (int)$v['stock']) \App\Actions\ChangeStock::apply($p, (int)$v['stock'], 'correction', $r->user()->id, 'تعديل كمية المنتج');
                $p->update(collect($v)->only(['name','reference','brand','category_id','price','promotional_price','is_active'])->all());
                foreach (['description_points'=>'descriptionItems','package_contents'=>'boxItems','specifications'=>'specifications'] as $key=>$relation) {
                    if (!array_key_exists($key,$v)) continue;
                    // Keep unchanged child records, including their IDs.
                    $rows=$p->$relation()->get()->values();
                    foreach ($v[$key] as $position=>$item) {
                        $attributes=($key==='specifications' ? ['name'=>$item['name'],'value'=>$item['value']] : ['text'=>$item])+['position'=>$position];
                        if (isset($rows[$position])) $rows[$position]->update($attributes);
                        else $p->$relation()->create($attributes);
                    }
                    foreach ($rows->slice(count($v[$key])) as $row) $row->delete();
                }
                if (!array_key_exists('description_points',$v) && array_key_exists('description',$v)) {
                    $first = $p->descriptionItems()->first();
                    if ($first) $first->update(['text'=>$v['description'] ?? '']);
                    elseif (!empty($v['description'])) $p->descriptionItems()->create(['text'=>$v['description'],'position'=>0]);
                }
                $position=$p->images()->max('position') ?? -1;
                $newImages=[];
                foreach ($files as $file) {
                    $path=$file->store('products','public');
                    if (!$path) throw new \RuntimeException('Image storage failed.');
                    $paths[]=$path;
                    $newImages[]=$p->images()->create(['path'=>$path,'position'=>++$position,'is_primary'=>false]);
                }
                if ($manifest !== null) {
                    $ids=array_merge($retained,array_map(fn ($image)=>$image->id,$newImages));
                    // Removed files remain stored so historical order image URLs stay valid.
                    $p->images()->whereNotIn('id',$ids)->delete();
                    $p->images()->update(['is_primary'=>false]);
                    // Free final positions before reordering (unique product_id, position).
                    $offset=($p->images()->max('position') ?? 0)+1;
                    $p->images()->update(['position'=>DB::raw('position + '.(int)$offset)]);
                    foreach ($manifest as $position=>$item) {
                        $imageId=$item['id'] ?? $newImages[$item['upload']]->id;
                        $p->images()->whereKey($imageId)->update(['position'=>$position,'is_primary'=>$position===0]);
                    }
                }
                return $p;
            });
        } catch (\Throwable $e) { Storage::disk('public')->delete($paths); throw $e; }
        return new ProductResource($this->query()->findOrFail($product->id));
    }
    public function store(StoreProductRequest $r) {
        $v=$r->validated(); $paths=[];
        try {
            $product=DB::transaction(function () use ($v,$r,&$paths) {
                $category=Category::whereKey($v['category_id'])->lockForUpdate()->firstOrFail();
                if ($category->status!=='active') throw \Illuminate\Validation\ValidationException::withMessages(['category_id'=>'يرجى اختيار تصنيف نشط.']);
                $p=Product::create(collect($v)->only(['name','reference','brand','category_id','price','promotional_price','stock','is_active'])->all()+['slug'=>(Str::slug($v['name']) ?: 'product').'-'.Str::lower((string) Str::uuid())]);
                \App\Models\StockMovement::create(['product_id'=>$p->id,'admin_id'=>$r->user()->id,'type'=>'initial','quantity_change'=>$p->stock,'stock_before'=>0,'stock_after'=>$p->stock,'reason'=>'المخزون الأولي للمنتج','created_at'=>now()]);
                foreach ($r->file('images') as $position=>$file) {
                    $path=$file->store('products','public');
                    if (!$path) throw new \RuntimeException('Image storage failed.');
                    $paths[]=$path;
                    $p->images()->create(['path'=>$path,'position'=>$position,'is_primary'=>$position===0]);
                }
                foreach (['description_points'=>'descriptionItems','package_contents'=>'boxItems','specifications'=>'specifications'] as $key=>$relation) {
                    foreach ($v[$key] ?? [] as $position=>$item) $p->$relation()->create(($key==='specifications' ? ['name'=>$item['name'],'value'=>$item['value']] : ['text'=>$item])+['position'=>$position]);
                }
                return $p;
            });
        } catch (\Throwable $e) { Storage::disk('public')->delete($paths); throw $e; }
        return (new ProductResource($this->query()->findOrFail($product->id)))->response()->setStatusCode(201);
    }
}

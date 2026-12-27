<?php
namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\SaveCategoryRequest;
use App\Http\Resources\CategoryResource;
use App\Models\Category;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class CategoryController extends Controller {
    private function query() { return Category::withCount(['products','children']); }
    public function index() { return CategoryResource::collection(Category::withCount(['products'=>fn ($q)=>$q->where('is_active',true),'children'=>fn ($q)=>$q->where('status','active')])->where('status','active')->orderBy('id')->get()); }
    public function adminIndex() { return CategoryResource::collection($this->query()->orderByDesc('id')->get()); }
    public function show(Category $category) { return new CategoryResource($this->query()->findOrFail($category->id)); }
    public function store(SaveCategoryRequest $request) { return $this->save($request); }
    public function update(SaveCategoryRequest $request, Category $category) { return $this->save($request, $category); }
    private function save(SaveCategoryRequest $request, ?Category $category = null) {
        $v = $request->validated(); $path = null;
        try {
            if ($request->hasFile('image')) {
                $path = $request->file('image')->store('categories', 'public');
                if (!$path) throw new \RuntimeException('Image storage failed.');
            }
            $category = DB::transaction(function () use ($category, $v, $path, $request) {
                // Lock the tree in a stable order so concurrent moves cannot introduce cycles.
                $tree = Category::orderBy('id')->lockForUpdate()->get()->keyBy('id');
                $parent = $v['parent_id'] ?? null; $seen = [];
                for ($cursor = $parent; $cursor; $cursor = $tree->get($cursor)?->parent_id) {
                    if (($category && (int) $cursor === $category->id) || isset($seen[$cursor])) {
                        throw ValidationException::withMessages(['parent_id'=>'لا يمكن وضع التصنيف داخل نفسه أو أحد فروعه.']);
                    }
                    $seen[$cursor] = true;
                }
                $values = ['name'=>$v['name'], 'status'=>$v['status'], 'parent_id'=>$parent, 'description'=>$v['description'] ?? null];
                if ($path) $values['image_path'] = $path;
                elseif ($request->boolean('remove_image')) $values['image_path'] = null;
                if (!$category) {
                    // Preserve Arabic letters, transliterate French accents, and append a UUID for collision safety.
                    $latin = preg_replace_callback('/\p{Latin}+/u', fn ($m) => Str::ascii($m[0], 'fr'), $v['name']);
                    $base = preg_replace('/[^\p{L}\p{N}]+/u', '-', mb_strtolower($latin));
                    $base = trim($base, '-');
                    if (!$base) $base = trim(preg_replace('/[^\p{L}\p{N}]+/u', '-', mb_strtolower($v['name'])), '-');
                    $values['slug'] = ($base ?: 'category').'-'.Str::uuid();
                    $category = Category::create($values);
                } else {
                    $category = $tree->get($category->id);
                    abort_unless($category, 404);
                    // A renamed category keeps its existing URL and product associations.
                    $category->update($values);
                }
                return $category;
            });
        } catch (\Throwable $error) {
            if ($path) Storage::disk('public')->delete($path);
            throw $error;
        }
        // Previous image files are retained; no existing data is physically removed.
        return (new CategoryResource($this->query()->findOrFail($category->id)))->response()->setStatusCode($category->wasRecentlyCreated ? 201 : 200);
    }
    public function destroy(Category $category) {
        DB::transaction(function () use ($category) {
            $current = Category::whereKey($category->id)->lockForUpdate()->firstOrFail();
            if ($current->products()->exists() || $current->children()->exists()) {
                throw ValidationException::withMessages(['form'=>'لا يمكن حذف تصنيف مرتبط بمنتجات أو تصنيفات فرعية. يمكنك تعطيله بدلاً من حذفه.']);
            }
            $current->delete();
        });
        return response()->noContent();
    }
}

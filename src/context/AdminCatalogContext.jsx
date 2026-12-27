import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { productCategoryOptions } from '../data/admin/categoriesDemo';
import { validateImageFiles } from '../utils/adminProducts';
import { CategoryValidationError } from '../utils/adminCategories';
import { buildProductFormData, validateFullProductDraft } from '../utils/adminProductCreate';
import { catalogRequest, fetchCatalog, categoryRecord } from '../services/catalogApi';

const AdminCatalogContext = createContext(null);

// Laravel is the authoritative product catalogue.
export function AdminCatalogProvider({ children }) {
  const [catalog, setCatalog] = useState(() => ({ products: [], categories: [] }));
  const current = useRef(catalog), uploads = useRef(new Set()), sequence = useRef(0);
  const location = useLocation();
  const [revision, setRevision] = useState(0);
  const refreshCatalog = () => setRevision(value => value + 1);
  useEffect(() => {
    const load = () => { if (!document.hidden) setRevision(value => value + 1); };
    window.addEventListener('focus', load);
    window.addEventListener('stock-updated', load);
    const timer = window.setInterval(load, 15000);
    return () => { window.removeEventListener('focus', load); window.removeEventListener('stock-updated', load); window.clearInterval(timer); };
  }, []);
  const [loading, setLoading] = useState(true), [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    Promise.all([fetchCatalog(true, controller.signal), catalogRequest('admin/categories', { admin: true, signal: controller.signal })])
      .then(([products, result]) => { if (!controller.signal.aborted) commit({ products, categories: result.data.map(categoryRecord) }); })
      .catch(e => { if (!controller.signal.aborted) { commit({ products: [], categories: [] }); setError(e.message); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [location.key, revision]);
  function commit(next) { current.current = next; setCatalog(next); }
  function discardUnusedUploads() {
    const used = new Set([
      ...current.current.products.flatMap(product => product.images.filter(image => image.kind === 'upload').map(image => image.url)),
      ...current.current.categories.filter(category => category.image?.kind === 'upload').map(category => category.image.url),
    ]);
    for (const url of uploads.current) if (!used.has(url)) { URL.revokeObjectURL(url); uploads.current.delete(url); }
  }
  useEffect(discardUnusedUploads, [location.pathname]);
  useEffect(() => () => { for (const url of uploads.current) URL.revokeObjectURL(url); uploads.current.clear(); }, []);
  function uploadImages(files, existingCount = 0) {
    validateImageFiles(files, existingCount);
    const created = [];
    try {
      return files.map(file => {
        const url = URL.createObjectURL(file); uploads.current.add(url); created.push(url);
        return { id: `upload-${Date.now()}-${sequence.current++}`, kind: 'upload', url, file };
      });
    } catch {
      for (const url of created) { URL.revokeObjectURL(url); uploads.current.delete(url); }
      throw new Error('تعذر تجهيز الصور. يرجى اختيارها مجدداً.');
    }
  }
  async function saveProduct(draft, id) {
    const body = new FormData(); body.append('_method', 'PUT');
    for (const key of ['name','reference','category_id','price','stock']) body.append(key, String(draft[key]));
    body.append('promotional_price', draft.promotional_price === '' || draft.promotional_price == null ? '' : String(draft.promotional_price));
    const existing = current.current.products.find(product => product.id === id);
    body.append('description', draft.description || '');
    if (draft.images.some(image => !['remote','upload'].includes(image.kind))) throw Object.assign(new Error('يرجى اختيار صور فعلية.'), { errors: { images: 'يرجى اختيار صور فعلية.' } });
    const retained = draft.images.filter(image => image.kind === 'remote');
    if (retained.length !== existing.images.length) throw Object.assign(new Error('يجب الاحتفاظ بصور المنتج الحالية.'), { errors: { images: 'يجب الاحتفاظ بصور المنتج الحالية عند تعديل التصنيف.' } });
    retained.forEach((image, index) => body.append(`existing_image_ids[${index}]`, image.id));
    draft.images.filter(image => image.kind === 'upload').forEach((image,index) => body.append(`images[${index}]`, image.file));
    const result = await catalogRequest(`admin/products/${id}`, { method: 'POST', admin: true, body });
    const product = { ...result.data, price: Number(result.data.price), promotional_price: result.data.promotional_price == null ? null : Number(result.data.promotional_price) };
    const products = current.current.products.map(p => p.id === id ? product : p);
    commit({ ...current.current, products }); releaseUnusedImages(draft.images);
    return { product, products };
  }
  async function saveFullProduct(draft, id = null) {
    const { errors, values } = validateFullProductDraft(draft, current.current.products, current.current.categories, id);
    if (Object.keys(errors).length) { const e = new Error('يرجى التحقق من البيانات.'); e.errors = errors; throw e; }
    const result = await catalogRequest(`admin/products${id === null ? '' : `/${id}`}`, { method: 'POST', admin: true, body: buildProductFormData(values, id !== null) });
    const product = { ...result.data, price: Number(result.data.price), promotional_price: result.data.promotional_price == null ? null : Number(result.data.promotional_price) };
    const products = id === null ? [product, ...current.current.products] : current.current.products.map(p => p.id === id ? product : p);
    commit({ ...current.current, products });
    releaseUnusedImages(draft.images);
    return { product, products };
  }
  function releaseUnusedImages(images) {
    const used = new Set([
      ...current.current.products.flatMap(product => product.images.filter(image => image.kind === 'upload').map(image => image.url)),
      ...current.current.categories.filter(category => category.image?.kind === 'upload').map(category => category.image.url),
    ]);
    for (const image of images) if (image.kind === 'upload' && uploads.current.has(image.url) && !used.has(image.url)) { URL.revokeObjectURL(image.url); uploads.current.delete(image.url); }
  }
  function deleteProduct() { throw new Error('حذف المنتجات غير متاح حالياً.'); }
  async function saveCategory(draft, id = null) {
    const body = new FormData();
    body.append('name', draft.name.trim()); body.append('status', draft.is_active ? 'active' : 'inactive');
    body.append('parent_id', draft.parent_id || ''); body.append('description', draft.description || '');
    if (id) body.append('_method', 'PUT');
    if (draft.image?.kind === 'upload') body.append('image', draft.image.file);
    else if (draft.image && draft.image.kind !== 'remote') throw new CategoryValidationError({ image: 'يرجى اختيار صورة فعلية من جهازك.' });
    if (!draft.image) body.append('remove_image', '1');
    try {
      const result = await catalogRequest(`admin/categories${id ? `/${id}` : ''}`, { method: 'POST', admin: true, body });
      const category = categoryRecord(result.data);
      commit({ ...current.current, categories: id ? current.current.categories.map(c => c.id === id ? category : c) : [category, ...current.current.categories] });
      discardUnusedUploads();
      return { category };
    } catch (error) { throw new CategoryValidationError(error.errors || { form: error.message }); }
  }
  async function deleteCategory(id) {
    try {
      await catalogRequest(`admin/categories/${id}`, { method: 'DELETE', admin: true });
      commit({ ...current.current, categories: current.current.categories.filter(c => c.id !== id) });
    } catch (error) { throw new CategoryValidationError(error.errors || { form: error.message }); }
  }
  return <AdminCatalogContext.Provider value={{ ...catalog, loading, error, refreshCatalog, categoryOptions: productCategoryOptions(catalog.categories.filter(c => c.is_active)), saveProduct, saveFullProduct, deleteProduct, saveCategory, deleteCategory, uploadImages, discardUnusedUploads, releaseUnusedImages }}>{children}</AdminCatalogContext.Provider>;
}

export function useAdminCatalog() {
  const value = useContext(AdminCatalogContext);
  if (!value) throw new Error('Admin catalogue provider is required');
  return value;
}

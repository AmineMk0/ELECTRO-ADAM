import { resolveAdminApiOrigin } from './adminApi';

export async function catalogRequest(path, { method = 'GET', body, signal, admin = false } = {}) {
  const configured = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_ADMIN_API_BASE_URL;
  const base = configured ? resolveAdminApiOrigin(configured.trim()) : window.location.origin;
  const headers = { Accept: 'application/json' };
  if (method !== 'GET') {
    const csrf = await fetch(`${base}/sanctum/csrf-cookie`, { credentials: 'include', signal });
    if (!csrf.ok) throw new Error('تعذر بدء جلسة آمنة.');
    const cookie = document.cookie.split(';').map(s => s.trim()).find(s => s.startsWith('XSRF-TOKEN='));
    if (!cookie) throw new Error('انتهت الجلسة. يرجى تسجيل الدخول مجدداً.');
    headers['X-XSRF-TOKEN'] = decodeURIComponent(cookie.slice(11));
  }
  const response = await fetch(`${base}/api/v1/${path}`, { method, body, signal, headers, credentials: admin ? 'include' : 'omit', cache: 'no-store' });
  if (response.status === 204) return null;
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(response.status === 401 ? 'انتهت الجلسة. يرجى تسجيل الدخول مجدداً.' : 'تعذر تحميل أو حفظ بيانات الكتالوج. يرجى المحاولة مجدداً.');
    error.status = response.status;
    if (result?.errors) error.errors = Object.fromEntries(Object.entries(result.errors).map(([key, value]) => [key.split('.')[0], value[0]]));
    throw error;
  }
  return result;
}

export const categoryRecord = c => ({ ...c, id: String(c.id), parent_id: c.parent_id ? String(c.parent_id) : null,
  image: c.image_url ? { kind: 'remote', url: c.image_url } : null });

export async function fetchCategoryProducts(slug, signal) {
  const products = [];
  for (let page = 1, last = 1; page <= last; page++) {
    const result = await catalogRequest(`categories/${encodeURIComponent(slug)}/products?per_page=100&page=${page}`, { signal });
    products.push(...result.data); last = result.meta.last_page;
  }
  return products.map(publicProduct);
}

// Traverse Laravel pagination so existing client filters and pagination see every row.
export async function fetchCatalog(admin = false, signal) {
  const products = [];
  for (let page = 1, last = 1; page <= last; page++) {
    const result = await catalogRequest(`${admin ? 'admin/' : ''}products?per_page=100&page=${page}`, { admin, signal });
    products.push(...result.data);
    last = result.meta.last_page;
  }
  return products.map(p => ({ ...p, price: Number(p.price), promotional_price: p.promotional_price == null ? null : Number(p.promotional_price) }));
}

export function publicProduct(p) {
  return { ...p, id: String(p.id), category: p.category.slug,
    price: Number(p.promotional_price ?? p.price), originalPrice: Number(p.price),
    image: p.images[0]?.url, images: p.images.map(i => i.url),
    descriptionPoints: p.description_points, specifications: p.specifications.map(s => ({ label: s.name, value: s.value })),
    packageContents: p.package_contents.map(name => ({ name })), reviews: Array.isArray(p.reviews) ? p.reviews.filter(review => review?.isGenuine === true) : [],
  };
}

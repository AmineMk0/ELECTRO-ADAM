import { resolveAdminApiOrigin } from './adminApi.js';

export const ORDER_UNAVAILABLE_MESSAGE = 'خدمة الطلب غير متاحة حالياً. يرجى المحاولة لاحقاً.';

export async function orderRequest(path, { body, signal } = {}) {
  const configured = import.meta.env?.VITE_API_BASE_URL || import.meta.env?.VITE_ADMIN_API_BASE_URL;
  const base = configured ? resolveAdminApiOrigin(configured.trim()) : window.location.origin;
  const headers = { Accept: 'application/json' };
  try {
    if (body) {
      const csrf = await fetch(`${base}/sanctum/csrf-cookie`, { credentials: 'include', signal, headers });
      if (!csrf.ok) throw new Error(ORDER_UNAVAILABLE_MESSAGE);
      const cookie = document.cookie.split(';').map(value => value.trim()).find(value => value.startsWith('XSRF-TOKEN='));
      if (!cookie) throw new Error('تعذر بدء جلسة آمنة. يرجى تحديث الصفحة والمحاولة مجدداً.');
      headers['X-XSRF-TOKEN'] = decodeURIComponent(cookie.slice(11));
      headers['Content-Type'] = 'application/json';
    }
    const response = await fetch(`${base}/api/v1/${path}`, {
      method: body ? 'POST' : 'GET', headers, credentials: 'include', cache: 'no-store', signal,
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      const fields = result?.errors ? Object.fromEntries(Object.entries(result.errors).map(([key, value]) => [key, value[0]])) : {};
      const message = response.status === 422 ? Object.values(fields)[0] || 'يرجى التحقق من معلومات الطلب.'
        : response.status === 419 ? 'انتهت الجلسة. يرجى تحديث الصفحة والمحاولة مجدداً.'
        : response.status === 429 ? 'تم إرسال طلبات كثيرة. يرجى الانتظار دقيقة ثم المحاولة مجدداً.'
        : response.status === 401 || response.status === 403 ? 'لا تملك صلاحية عرض أو تعديل الطلبات.'
        : response.status === 409 ? 'يرجى تحديث الصفحة قبل إرسال طلب مختلف.' : ORDER_UNAVAILABLE_MESSAGE;
      const error = new Error(message);
      error.status = response.status;
      error.fields = fields;
      throw error;
    }
    return result;
  } catch (error) {
    if (error.name === 'AbortError' || error.status || error.message === ORDER_UNAVAILABLE_MESSAGE || error.message.startsWith('تعذر بدء')) throw error;
    throw new Error(ORDER_UNAVAILABLE_MESSAGE);
  }
}

export async function fetchOrders(signal) {
  const orders = [];
  for (let page = 1, last = 1; page <= last; page++) {
    const result = await orderRequest(`admin/orders?per_page=100&page=${page}`, { signal });
    orders.push(...result.data);
    last = result.meta.last_page;
  }
  return orders;
}

export const saveOrderStatus = (id, status) => orderRequest(`admin/orders/${id}/status`, { body: { status } });

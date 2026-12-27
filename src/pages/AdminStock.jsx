import { useEffect, useRef, useState } from 'react';
import { Ban, Check, Layers, Package, RefreshCw } from 'lucide-react';
import AdminLayout from '../components/admin/AdminLayout';
import AdminModal from '../components/admin/AdminModal';
import AdminPagination from '../components/admin/AdminPagination';
import ProductImage from '../components/admin/ProductImage';
import { useAdminCatalog } from '../context/AdminCatalogContext';
import { catalogRequest } from '../services/catalogApi';

const input = 'min-h-11 w-full min-w-0 rounded-xl border border-[#d5dce8] bg-white px-3 py-2 text-xs';
const panel = 'min-w-0 rounded-2xl border border-[#e9edf5] bg-white p-3 shadow-[0_3px_12px_#123a7010] sm:p-4';
const types = { add: 'إضافة للمخزون', remove: 'سحب من المخزون', correction: 'تصحيح المخزون', initial: 'المخزون الأولي', order_confirm: 'تأكيد طلب', order_cancel: 'إلغاء حجز طلب', legacy_release: 'استرجاع حجز سابق' };
const date = value => new Intl.DateTimeFormat('ar-MA', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Casablanca' }).format(new Date(value));
function params(values) { return new URLSearchParams(Object.entries(values).filter(([, value]) => value !== '')).toString(); }
function Pager({ result, onPage, onSize }) {
  const m = result?.meta || result;
  if (!m?.last_page) return null;
  return <AdminPagination pagination={{ page: m.current_page, pages: m.last_page, total: m.total, start: m.from || 0, end: m.to || 0, pageSize: m.per_page }} onPageChange={onPage} onPageSizeChange={onSize} entity="سجل" />;
}
function AdjustForm({ product, onSaved, busyChanged }) {
  const [type, setType] = useState('add'), [quantity, setQuantity] = useState(''), [threshold, setThreshold] = useState(product.low_stock_threshold);
  const [reason, setReason] = useState(''), [saving, setSaving] = useState(false), [error, setError] = useState('');
  const lock = useRef(false), requestId = useRef(null);
  const after = type === 'correction' ? Number(quantity) : product.stock + (type === 'add' ? 1 : -1) * Number(quantity);
  async function submit(event) {
    event.preventDefault(); if (lock.current) return;
    lock.current = true; setSaving(true); busyChanged(true); setError('');
    try {
      requestId.current ||= crypto.randomUUID();
      const body = new FormData();
      Object.entries({ type, quantity, reason, low_stock_threshold: threshold, request_id: requestId.current }).forEach(([key, value]) => body.append(key, value));
      await catalogRequest(`admin/stock/${product.id}/adjust`, { method: 'POST', admin: true, body });
      onSaved();
    } catch (e) { setError(e.errors ? Object.values(e.errors).join(' ') : e.message); }
    finally { lock.current = false; setSaving(false); busyChanged(false); }
  }
  return <form onSubmit={submit} onChange={() => { requestId.current = null; }} className="space-y-4">
    <div className="flex items-center gap-4"><ProductImage image={product.images[0]} alt="" className="size-20 rounded-xl bg-slate-50" /><div><h3 className="font-bold">{product.name}</h3><p className="mt-2 text-sm">المخزون الحالي: <b>{product.stock}</b></p></div></div>
    <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
      <label className="space-y-2 text-sm font-bold">نوع العملية<select className={input} value={type} onChange={e => setType(e.target.value)}>{['add','remove','correction'].map(t => <option key={t} value={t}>{types[t]}</option>)}</select></label>
      <label className="space-y-2 text-sm font-bold">الكمية<input className={input} type="number" required min={type === 'correction' ? 0 : 1} max="4294967295" step="1" value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
      <label className="space-y-2 text-sm font-bold">عتبة التنبيه<input className={input} type="number" required min="0" max="4294967295" step="1" value={threshold} onChange={e => setThreshold(e.target.value)} /></label>
      <label className="space-y-2 text-sm font-bold sm:col-span-2">الملاحظة (اختياري)<textarea className={input} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></label>
    </fieldset>
    <p className="rounded-xl bg-blue-50 p-3 text-sm">المخزون بعد العملية: <b>{Number.isFinite(after) ? after : '—'}</b></p>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <button disabled={saving || after < 0} className="min-h-11 rounded-xl bg-orange px-5 py-2 text-sm font-bold text-white disabled:opacity-50">{saving ? 'جارٍ الحفظ...' : 'حفظ التغييرات'}</button>
  </form>;
}

export default function AdminStock({ preview, user }) {
  const { categories, products } = useAdminCatalog();
  const [filters, setFilters] = useState({ search: '', category_id: '', status: '', sort: 'asc', page: 1, per_page: 10 });
  const [historyFilters, setHistoryFilters] = useState({ product_id: '', type: '', from: '', to: '', page: 1, per_page: 10 });
  const [rows, setRows] = useState(null), [stats, setStats] = useState(null), [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true), [historyLoading, setHistoryLoading] = useState(true), [error, setError] = useState(''), [historyError, setHistoryError] = useState('');
  const [revision, setRevision] = useState(0), [selected, setSelected] = useState(null), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
  useEffect(() => { const title = document.title; document.title = 'المخزون | إلكترو آدم'; return () => { document.title = title; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => { if (!document.hidden) setRevision(r => r + 1); };
    const timer = window.setInterval(refresh, 15000); window.addEventListener('focus', refresh);
    setLoading(true); setError('');
    const delay = window.setTimeout(() => Promise.all([catalogRequest(`admin/stock?${params(filters)}`, { admin: true, signal: controller.signal }), catalogRequest('admin/stock/stats', { admin: true, signal: controller.signal })])
      .then(([rows, stats]) => { if (!controller.signal.aborted) { setRows(rows); setStats(stats.data); } })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); }), 200);
    return () => { controller.abort(); clearTimeout(delay); clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [filters, revision]);
  useEffect(() => {
    const controller = new AbortController(); setHistoryLoading(true); setHistoryError('');
    catalogRequest(`admin/stock/movements?${params(historyFilters)}`, { admin: true, signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setHistory(result); })
      .catch(e => { if (!controller.signal.aborted) setHistoryError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setHistoryLoading(false); });
    return () => controller.abort();
  }, [historyFilters, revision]);
  const change = (key, value) => setFilters(f => ({ ...f, [key]: value, page: 1 }));
  const changeHistory = (key, value) => setHistoryFilters(f => ({ ...f, [key]: value, page: 1 }));
  function saved() { setSelected(null); setNotice('تم تحديث المخزون بنجاح.'); setRevision(r => r + 1); window.dispatchEvent(new Event('stock-updated')); }
  const cards = [
    ['total', 'إجمالي المنتجات', Layers, 'bg-[#e4efff]', 'text-[#0875ed] bg-blue-100'],
    ['available', 'المنتجات المتوفرة', Check, 'bg-[#e9fbf0]', 'text-green-600 bg-green-100'],
    ['low', 'مخزون منخفض', Package, 'bg-[#f2edff]', 'text-purple-700 bg-purple-100'],
    ['out', 'نفاد المخزون', Ban, 'bg-[#fff0f2]', 'text-red-500 bg-red-100'],
  ];
  return <AdminLayout preview={preview} user={user} active="inventory">{({ logoutError }) => <main className="mx-auto max-w-[1500px] space-y-5 p-3 sm:p-5">
    <section className="flex items-center justify-between gap-3"><div><h1 className="flex items-center gap-3 text-xl font-bold leading-9 sm:text-2xl"><Layers size={28} />المخزون</h1><p className="text-xs font-semibold leading-7 text-slate-500 sm:text-sm">متابعة الكميات والتنبيهات وحركات المخزون</p></div><button type="button" aria-label="تحديث المخزون" className="flex size-11 items-center justify-center rounded-xl border border-slate-200 bg-white" onClick={() => setRevision(r => r + 1)}><RefreshCw size={18} className={loading ? 'animate-spin' : ''} /></button></section>
    {(error || logoutError) && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error || logoutError}</p>}
    {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-xs leading-6 text-green-800">{notice}</p>}
    <section aria-label="إحصائيات المخزون" className="grid grid-cols-2 gap-3 xl:grid-cols-4">{cards.map(([key,label,Icon,bg,color]) => <article key={key} className={`flex min-w-0 items-center justify-between gap-2 rounded-2xl border border-white/50 p-3 shadow-[0_3px_12px_#123a7007] ${bg}`}><div><h2 className="text-[11px] font-bold leading-6">{label}</h2><strong className="block text-xl leading-8 sm:text-2xl">{stats?.[key] ?? '—'}</strong></div><span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${color}`}><Icon size={24} /></span></article>)}</section>
    <section className={panel} aria-label="قائمة المخزون">
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-xs font-bold">البحث بالاسم أو SKU<input type="search" className={input} value={filters.search} onChange={e => change('search',e.target.value)} placeholder="اسم المنتج أو المرجع" /></label>
        <label className="text-xs font-bold">التصنيف<select className={input} value={filters.category_id} onChange={e => change('category_id',e.target.value)}><option value="">كل التصنيفات</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="text-xs font-bold">حالة المخزون<select className={input} value={filters.status} onChange={e => change('status',e.target.value)}><option value="">كل الحالات</option><option value="available">متوفر</option><option value="low">مخزون منخفض</option><option value="out">نفد المخزون</option></select></label>
        <label className="text-xs font-bold">ترتيب الكمية<select className={input} value={filters.sort} onChange={e => change('sort',e.target.value)}><option value="asc">من الأقل إلى الأكثر</option><option value="desc">من الأكثر إلى الأقل</option></select></label>
      </div>
      {loading && <p role="status" className="mb-3 text-sm text-slate-500">جارٍ تحميل المخزون...</p>}
      <div className="overflow-x-auto" aria-busy={loading}><table className="w-full min-w-[1000px] text-right text-xs"><thead className="border-y border-slate-100 bg-[#f7f9fd] text-slate-500"><tr>{['الصورة','المنتج','SKU','التصنيف','الكمية','عتبة التنبيه','الحالة','آخر تعديل','الإجراءات'].map(h => <th key={h} className="px-3 py-4 font-semibold">{h}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{rows?.data.map(p => <tr key={p.id} className="hover:bg-slate-50/60"><td className="p-3"><ProductImage image={p.images[0]} alt="" className="size-12 rounded-lg" /></td><td className="max-w-48 px-3 py-4 font-bold">{p.name}</td><td className="px-3 py-4"><bdi>{p.sku}</bdi></td><td className="px-3 py-4">{p.category.name}</td><td className="px-3 py-4 font-bold">{p.stock}</td><td className="px-3 py-4">{p.low_stock_threshold}</td><td className="px-3 py-4"><span className={`whitespace-nowrap rounded-lg px-2 py-1 font-bold ${p.stock === 0 ? 'bg-red-100 text-red-700' : p.stock <= p.low_stock_threshold ? 'bg-orange/15 text-[#c46300]' : 'bg-green-100 text-green-800'}`}>{p.stock === 0 ? 'نفد المخزون' : p.stock <= p.low_stock_threshold ? 'مخزون منخفض' : 'متوفر'}</span></td><td className="whitespace-nowrap px-3 py-4">{date(p.updated_at)}</td><td className="px-3 py-4"><button type="button" onClick={() => setSelected(p)} className="min-h-10 whitespace-nowrap rounded-lg bg-orange/10 px-3 font-bold text-[#c46300]">تعديل المخزون</button></td></tr>)}</tbody></table></div>
      {!loading && !error && rows?.data.length === 0 && <p className="py-12 text-center text-sm text-slate-500">لا توجد منتجات مطابقة.</p>}
      <Pager result={rows} onPage={page => setFilters(f => ({ ...f, page }))} onSize={size => change('per_page',size)} />
    </section>
    <section className={panel} aria-labelledby="movement-title"><h2 id="movement-title" className="mb-4 text-lg font-bold">سجل حركات المخزون</h2>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-xs font-bold">المنتج<select className={input} value={historyFilters.product_id} onChange={e => changeHistory('product_id',e.target.value)}><option value="">كل المنتجات</option>{products.map(p => <option key={p.id} value={p.id}>{p.name} — {p.reference}</option>)}</select></label>
        <label className="text-xs font-bold">نوع العملية<select className={input} value={historyFilters.type} onChange={e => changeHistory('type',e.target.value)}><option value="">كل العمليات</option>{Object.entries(types).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label className="text-xs font-bold">من<input type="date" className={input} value={historyFilters.from} onChange={e => changeHistory('from',e.target.value)} /></label>
        <label className="text-xs font-bold">إلى<input type="date" className={input} min={historyFilters.from || undefined} value={historyFilters.to} onChange={e => changeHistory('to',e.target.value)} /></label>
      </div>
      {historyError && <p role="alert" className="text-sm text-red-700">{historyError}</p>}{historyLoading && <p role="status" className="mb-3 text-sm text-slate-500">جارٍ تحميل الحركات...</p>}
      <div className="overflow-x-auto" aria-busy={historyLoading}><table className="w-full min-w-[950px] text-right text-xs"><thead className="border-y border-slate-100 bg-[#f7f9fd] text-slate-500"><tr>{['التاريخ والوقت','المنتج','العملية','التغيير','قبل','بعد','المسؤول','الملاحظة'].map(h => <th key={h} className="px-3 py-4 font-semibold">{h}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{history?.data.map(m => <tr key={m.id}><td className="whitespace-nowrap px-3 py-4">{date(m.created_at)}</td><td className="max-w-48 px-3 py-4 font-bold">{m.product.name}</td><td className="px-3 py-4">{types[m.type]}{m.order_id && <span className="block text-slate-500">طلب #{m.order_id}</span>}</td><td className={`px-3 py-4 font-bold ${m.quantity_change < 0 ? 'text-red-600' : 'text-green-700'}`}><bdi>{m.quantity_change > 0 ? '+' : ''}{m.quantity_change}</bdi></td><td className="px-3 py-4">{m.stock_before}</td><td className="px-3 py-4">{m.stock_after}</td><td className="px-3 py-4">{m.admin?.name || 'النظام'}</td><td className="max-w-64 break-words px-3 py-4">{m.reason || '—'}</td></tr>)}</tbody></table></div>
      {!historyLoading && !historyError && history?.data.length === 0 && <p className="py-12 text-center text-sm text-slate-500">لا توجد حركات مخزون مطابقة.</p>}
      <Pager result={history} onPage={page => setHistoryFilters(f => ({ ...f, page }))} onSize={size => changeHistory('per_page',size)} />
    </section>
    <AdminModal dismissible={!busy} open={Boolean(selected)} onClose={() => { if (!busy) setSelected(null); }} title="تعديل المخزون">{selected && <AdjustForm key={selected.id} product={selected} onSaved={saved} busyChanged={setBusy} />}</AdminModal>
  </main>}</AdminLayout>;
}

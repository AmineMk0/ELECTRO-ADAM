import { useEffect, useState } from 'react';
import { ChartNoAxesCombined, Download, RefreshCw } from 'lucide-react';
import AdminLayout from '../components/admin/AdminLayout';
import AdminPagination from '../components/admin/AdminPagination';
import ProductImage from '../components/admin/ProductImage';
import { ReportSalesChart, ReportOrdersChart } from '../components/admin/ReportCharts';
import { catalogRequest } from '../services/catalogApi';

const panel='min-w-0 rounded-2xl border border-[#e9edf5] bg-white p-4 shadow-[0_3px_12px_#123a7010]';
const input='min-h-11 w-full min-w-0 rounded-xl border border-[#d5dce8] bg-white px-3 py-2 text-sm';
const money=v=>`${Number(v).toLocaleString('ar-MA',{minimumFractionDigits:2,maximumFractionDigits:2})} DH`;
export const reportCards=[['revenue','إجمالي المبيعات'],['orders','إجمالي الطلبات'],['completed','الطلبات المكتملة'],['cancelled','الطلبات الملغاة'],['average_order','متوسط قيمة الطلب'],['completion_rate','نسبة إتمام الطلبات']];
const tables={
  'top-products':{ title:'المنتجات الأكثر مبيعاً', headers:['الصورة','المنتج','التصنيف','الكمية المباعة','المبيعات'], cells:r=>[<ProductImage image={r.image_url ? {url:r.image_url}:null} alt="" className="size-12 rounded-lg"/>,r.name,r.category || 'غير مصنف',Number(r.quantity),money(r.revenue)] },
  categories:{title:'المبيعات حسب التصنيف', headers:['التصنيف','الكمية المباعة','المبيعات','نسبة المبيعات'], cells:r=>[r.name || 'غير مصنف',Number(r.quantity),money(r.revenue),`${r.percentage}%`]},
  cities:{title:'الطلبات حسب المدينة', headers:['المدينة','الطلبات','تم التسليم','المبيعات المحققة'], cells:r=>[r.name || 'غير محددة',Number(r.orders),Number(r.completed),money(r.revenue)]},
};

function ReportTable({section,query,revision,onFailure}) {
  const [page,setPage]=useState(1), [size,setSize]=useState(10), [result,setResult]=useState(null), [loading,setLoading]=useState(true), [error,setError]=useState('');
  const config=tables[section];
  useEffect(()=>{setPage(1);},[query]);
  useEffect(()=>{
    const controller=new AbortController(); setLoading(true); setResult(null); setError('');
    catalogRequest(`admin/reports/${section}?${query}&page=${page}&per_page=${size}`,{admin:true,signal:controller.signal})
      .then(r=>{if(!controller.signal.aborted)setResult(r);})
      .catch(()=>{if(!controller.signal.aborted){setError('تعذر تحميل هذا التقرير. يرجى إعادة المحاولة.');onFailure?.();}})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[section,query,page,size,revision]);
  return <section className={panel} aria-label={config.title}><h2 className="mb-4 text-base font-bold">{config.title}</h2>
    {loading && <p role="status" className="py-5 text-sm text-slate-500">جارٍ تحميل التقرير...</p>}{error && <p role="alert" className="py-5 text-sm text-red-700">{error}</p>}
    {result && <><div className="overflow-x-auto"><table className="w-full min-w-[500px] text-right text-xs"><thead className="border-y border-slate-100 bg-[#f7f9fd] text-slate-500"><tr>{config.headers.map(h=><th key={h} scope="col" className="px-3 py-4 font-semibold">{h}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{result.data.map((r,i)=><tr key={r.id ?? r.name ?? i} className="hover:bg-slate-50/60">{config.cells(r).map((v,j)=><td key={j} className="px-3 py-4">{v}</td>)}</tr>)}</tbody></table></div>
    {!result.data.length && <p className="py-8 text-center text-sm text-slate-500">لا توجد بيانات لهذه الفترة.</p>}
    <AdminPagination pagination={{page:result.current_page,pages:result.last_page,total:result.total,start:result.from || 0,end:result.to || 0,pageSize:size}} onPageChange={setPage} onPageSizeChange={n=>{setSize(n);setPage(1);}} entity="سجل"/></>}
  </section>;
}

export default function AdminReports({preview,user}) {
  const [period,setPeriod]=useState('30days'),[from,setFrom]=useState(''),[to,setTo]=useState('');
  const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0),[exporting,setExporting]=useState(false),[exportError,setExportError]=useState('');
  const invalid=period==='custom' && (!from || !to || from>to);
  const query=new URLSearchParams(period==='custom'?{period,from,to}:{period}).toString();
  useEffect(()=>{const old=document.title;document.title='التقارير | إلكترو آدم';return()=>{document.title=old;};},[]);
  useEffect(()=>{
    const refresh=()=>{if(!document.hidden)setRevision(r=>r+1);};
    window.addEventListener('focus',refresh);window.addEventListener('stock-updated',refresh);
    const timer=setInterval(refresh,60000);
    return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('stock-updated',refresh);};
  },[]);
  useEffect(()=>{
    const controller=new AbortController();setData(null);setError('');setExportError('');setLoading(true);
    if(invalid){setLoading(false);return()=>controller.abort();}
    catalogRequest(`admin/reports/overview?${query}`,{admin:true,signal:controller.signal})
      .then(r=>{if(!controller.signal.aborted)setData(r.data);})
      .catch(e=>{if(!controller.signal.aborted)setError(e.status===401?'انتهت الجلسة. يرجى تسجيل الدخول مجدداً.':e.errors?Object.values(e.errors).join(' '):'تعذر تحميل التقارير. يرجى المحاولة مجدداً.');})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[query,revision,invalid]);
  async function download(format){
    if(exporting || !data || invalid)return;
    setExporting(true);setExportError('');
    try{
      // Re-fetch all aggregate pages as a single, coherent server snapshot.
      const result=await catalogRequest(`admin/reports/export-data?${query}`,{admin:true});
      const {downloadReport}=await import('../services/reportExport');
      await downloadReport(result.data,format);
    }catch{setExportError('تعذر تصدير التقرير. يرجى المحاولة مجدداً.');}
    finally{setExporting(false);}
  }
  return <AdminLayout preview={preview} user={user} active="reports" newOrderCount={data?.new_order_count ?? '—'}>{({logoutError})=><main className="mx-auto max-w-[1500px] space-y-5 p-3 sm:p-5">
    <section className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="flex items-center gap-3 text-xl font-bold leading-9 sm:text-2xl"><ChartNoAxesCombined size={28}/>التقارير</h1><p className="text-xs font-semibold leading-7 text-slate-500 sm:text-sm">تحليل المبيعات والطلبات والمخزون</p></div><div className="flex flex-wrap gap-2">{['xlsx','pdf'].map((f)=><button key={f} type="button" disabled={loading || !data || invalid || exporting} onClick={()=>download(f)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-orange px-4 py-2 text-xs font-bold text-white disabled:opacity-50"><Download size={17}/>{f==='xlsx'?'تصدير Excel':'تصدير PDF'}</button>)}<button type="button" aria-label="تحديث التقارير" onClick={()=>setRevision(r=>r+1)} className="flex size-11 items-center justify-center rounded-xl border border-slate-200 bg-white"><RefreshCw size={18} className={loading?'animate-spin':''}/></button></div></section>
    <section className={`${panel} grid gap-3 sm:grid-cols-3`} aria-label="فترة التقرير"><label className="text-xs font-bold">الفترة<select aria-label="الفترة" className={input} value={period} onChange={e=>setPeriod(e.target.value)}>{[['today','اليوم'],['7days','آخر 7 أيام'],['30days','آخر 30 يوم'],['month','هذا الشهر'],['custom','فترة مخصصة']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>{period==='custom' && <><label className="text-xs font-bold">من<input type="date" className={input} value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="text-xs font-bold">إلى<input type="date" min={from || undefined} className={input} value={to} onChange={e=>setTo(e.target.value)}/></label></>}</section>
    <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs leading-6 text-slate-600">تعتمد الفترة على تاريخ إنشاء الطلب بتوقيت المغرب وحالته الحالية. المبيعات للطلبات المسلّمة فقط وبأسعارها المسجّلة. متوسط قيمة الطلب = المبيعات ÷ الطلبات المسلّمة. التصنيف هو التصنيف الحالي للمنتج.</p>
    {invalid && <p role="alert" className="text-sm text-red-700">يرجى تحديد تاريخ بداية ونهاية صالحين.</p>}{(error || logoutError || exportError) && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error || logoutError || exportError}</p>}
    {(loading || exporting) && <p role="status" className="text-sm text-slate-500">{exporting?'جارٍ تجهيز الملف...':'جارٍ تحميل التقارير...'}</p>}
    {data && !invalid && <>
    <p className="text-xs text-slate-500"><bdi>{data.period.from} — {data.period.to}</bdi> · توقيت المغرب · {({day:'تجميع يومي',week:'تجميع أسبوعي',month:'تجميع شهري'})[data.period.granularity]}</p>
    <section aria-label="إحصائيات التقارير" className="grid grid-cols-2 gap-3 xl:grid-cols-3">{reportCards.map(([id,label],i)=><article key={id} className={`min-w-0 rounded-2xl border border-white/50 p-4 shadow-[0_3px_12px_#123a7007] ${i%2?'bg-[#fff5eb]':'bg-[#edf6ff]'}`}><h2 className="text-[11px] font-bold leading-6 sm:text-xs">{label}</h2><strong className="mt-1 block break-words text-xl leading-8 sm:text-2xl"><bdi>{['revenue','average_order'].includes(id)?money(data.overview[id]):id==='completion_rate'?`${data.overview[id]}%`:data.overview[id]}</bdi></strong></article>)}</section>
    <div className="grid gap-5 xl:grid-cols-2"><section className={panel}><h2 className="mb-4 text-base font-bold">تطور المبيعات المحققة (DH)</h2><ReportSalesChart series={data.series}/>{!data.overview.completed && <p className="mt-2 text-xs text-slate-500">لا توجد مبيعات محققة لهذه الفترة.</p>}</section><section className={panel}><h2 className="mb-4 text-base font-bold">تطور الطلبات حسب الحالة</h2><ReportOrdersChart series={data.series} statuses={data.statuses}/></section></div>
    {Object.keys(tables).map(section=><ReportTable key={`${section}:${query}`} section={section} query={query} revision={revision}/>)}
    <section className={panel}><h2 className="mb-2 text-base font-bold">ملخص المخزون الحالي</h2><p className="mb-4 text-xs leading-6 text-slate-500">حالة المخزون الآن، مستقلة عن فترة الطلبات. المخزون المنخفض: كمية موجبة لا تتجاوز عتبة التنبيه الخاصة بالمنتج.</p><dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">{[['out','منتجات نفد مخزونها'],['low','منتجات بمخزون منخفض'],['total_quantity','الكمية الإجمالية المتوفرة']].map(([id,label])=><div key={id} className="rounded-xl bg-[#f7f9fd] p-4"><dt className="text-xs">{label}</dt><dd className="mt-2 text-2xl font-bold">{Number(data.stock[id])}</dd></div>)}</dl></section>
    </>}
  </main>}</AdminLayout>;
}

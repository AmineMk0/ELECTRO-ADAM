import { SalesChart } from './DashboardCharts';

export const bucketLabel = row => row.from === row.to ? row.from.slice(5) : `${row.from} — ${row.to}`;
const number = value => Number(value).toLocaleString('ar-MA', { maximumFractionDigits: 2 });

// Reuse the Dashboard chart with explicit API data and a scale derived from that data.
export function ReportSalesChart({ series }) {
  if (!series.length) return <p className="py-12 text-center text-sm text-slate-500">لا توجد بيانات لهذه الفترة.</p>;
  return <SalesChart dynamic label="تطور المبيعات المحققة بالدرهم" data={series.map(row => ({ day: bucketLabel(row), amount: Number(row.revenue) }))}/>;
}
export function ReportOrdersChart({ series, statuses }) {
  const max = Math.max(4, Math.ceil(Math.max(0, ...series.map(p => p.orders)) / 4) * 4), width = Math.max(650, series.length * 24 + 80);
  if (!series.length) return <p className="py-12 text-center text-sm text-slate-500">لا توجد بيانات لهذه الفترة.</p>;
  const bar = (width-80) / series.length, step = Math.max(1,Math.ceil(series.length/8));
  return <figure className="min-w-0"><div className="overflow-x-auto"><svg viewBox={`0 0 ${width} 225`} style={{ minWidth: width > 900 ? width : undefined }} className="block h-auto w-full" role="img" aria-label="عدد الطلبات حسب الفترة والحالة" dir="ltr">
    {[0,1,2,3,4].map(i=><g key={i}><line x1="50" x2={width-15} y1={180-i*38.75} y2={180-i*38.75} stroke="#e7ebf2"/><text x="42" y={184-i*38.75} textAnchor="end" fontSize="11" fill="#596279">{number(max*i/4)}</text></g>)}
    {series.map((p,i) => { let offset=0; return <g key={p.from}>{Object.entries(statuses).map(([id,s]) => { const h=(p.statuses[id] || 0)/max*155, y=180-offset-h; offset+=h; return <rect key={id} x={55+i*bar} y={y} width={Math.max(2,bar-7)} height={h} fill={s.color}><title>{`${bucketLabel(p)}، ${s.label}: ${p.statuses[id] || 0}`}</title></rect>; })}{((i%step===0 && i < series.length-1-Math.floor(step/2)) || i===series.length-1) && <text x={55+i*bar+bar/2} y="207" textAnchor="middle" fontSize="10" fill="#596279">{p.from.slice(5)}</text>}</g>; })}
  </svg></div><figcaption className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs">{Object.entries(statuses).map(([id,s])=><span key={id} className="inline-flex items-center gap-2"><span className="size-3 rounded-full" style={{ background:s.color }}/>{s.label}</span>)}</figcaption><p className="sr-only">{series.map(p=>`${bucketLabel(p)}: ${Object.entries(statuses).map(([id,s])=>`${s.label} ${p.statuses[id] || 0}`).join('، ')}`).join('؛ ')}</p></figure>;
}

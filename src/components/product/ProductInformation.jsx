import { FileText, Settings, Package, Star } from 'lucide-react';

// Vite removes these local layout fixtures from production builds.
const demoReviews = import.meta.env.DEV ? [
  { id: 'demo-1', name: 'يوسف', rating: 5, text: 'الدرون زوين وساهل فالتحكم، والتصميم ديالو عجبني بزاف.' },
  { id: 'demo-2', name: 'أمين', rating: 5, text: 'منتج مزيان، خفيف وساهل فالاستعمال خصوصاً للمبتدئين.' },
  { id: 'demo-3', name: 'حمزة', rating: 5, text: 'الشكل ديالو زوين والتحكم فيه سهل، مناسب للترفيه.' },
] : [];

function reviewDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : {
    iso: date.toISOString(),
    label: new Intl.DateTimeFormat('ar-MA', { dateStyle: 'medium', timeZone: 'UTC' }).format(date),
  };
}

function DetailSection({ title, Icon, children }) {
  return <section className="border-t border-[#edf0f5] py-4" aria-label={title}><h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-brand"><Icon size={19} aria-hidden="true"/>{title}</h2>{children}</section>;
}

export default function ProductInformation({ product }) {
  const points = product.descriptionPoints?.length ? product.descriptionPoints : [product.description].filter(Boolean);
  return (
    <div className="mt-4 text-sm leading-6 text-slate-700 lg:mt-6">
      <DetailSection title="وصف المنتج" Icon={FileText}>
        {points.length ? <ul className="space-y-1 pr-4 marker:text-orange list-disc">{points.map(point => <li key={point}>{point}</li>)}</ul> : <p>لا يتوفر وصف إضافي لهذا المنتج حالياً.</p>}
      </DetailSection>
      <DetailSection title="مواصفات المنتج" Icon={Settings}>
        {product.specifications?.length ? <dl className="grid gap-x-6 lg:grid-cols-2">{product.specifications.map(spec => <div key={spec.label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 border-b border-white bg-[#f5f6f9] px-3 py-1.5 text-xs sm:text-sm"><dt className="font-bold text-brand">{spec.label}</dt><dd className="min-w-0 break-words">{spec.value}</dd></div>)}</dl> : <p>ستُضاف المواصفات المؤكدة عند توفرها.</p>}
      </DetailSection>
      <DetailSection title="محتويات العلبة" Icon={Package}>
        {product.packageContents?.length ? <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4">{product.packageContents.map(item => <li key={item.name} className="flex items-start gap-2 text-xs sm:text-sm lg:flex-col lg:items-center lg:rounded-md lg:bg-[#f5f6f9] lg:p-3">{item.image && <img src={item.image} alt="" loading="lazy" className="hidden h-20 w-20 object-contain lg:block"/>}<span className="text-orange lg:hidden">●</span><span>{item.name}</span></li>)}</ul> : <p>لم تُحدد محتويات العلبة بعد.</p>}
      </DetailSection>
    </div>
  );
}

export function ProductReviews({ product }) {
  // Future Laravel reviews use { id, name, rating, text, date?, isGenuine: true }.
  const genuineReviews = (Array.isArray(product.reviews) ? product.reviews : []).filter(review => review?.isGenuine === true && Number.isFinite(review.rating) && review.rating >= 1 && review.rating <= 5);
  const isDemo = genuineReviews.length === 0 && demoReviews.length > 0;
  const reviews = genuineReviews.length ? genuineReviews.slice(0, 3) : demoReviews;
  return <div className="mt-4 text-sm leading-6 text-slate-700 lg:mt-6">
      <DetailSection title="آراء العملاء" Icon={Star}>
        <div dir="rtl">
          {reviews.length ? <div className="grid min-w-0 grid-cols-1 gap-3 sm:auto-rows-fr sm:grid-cols-2 lg:grid-cols-3">{reviews.map((review, index) => {
            const date = reviewDate(review.date);
            return <article key={review.id || index} className="flex h-full min-w-0 flex-col rounded-xl border border-blue-100 bg-white p-4 shadow-sm">
              <div className="flex items-start gap-3"><span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-blue-50 font-bold text-brand">{isDemo ? '”' : Array.from(review.name || 'عميل')[0]}</span><div className="min-w-0"><h3 className="break-words text-sm font-bold text-brand">{review.name || 'عميل'}</h3><span role="img" className="mt-1 flex gap-0.5 text-orange" aria-label={`${review.rating} من 5`}>{Array.from({ length: 5 }, (_, star) => <Star key={star} size={14} aria-hidden="true" fill={star < Math.round(review.rating) ? 'currentColor' : 'none'}/>)}</span></div></div>
              <p className="my-3 flex-1 break-words text-sm leading-7 text-slate-600">{review.text}</p>
              {(isDemo || date) && <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">{isDemo && <span title="الاسم والتعليق للتوضيح فقط، وليسا شهادة عميل حقيقية." className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-brand">بيانات تجريبية</span>}{date && <time dateTime={date.iso}>{date.label}</time>}</div>}
            </article>;
          })}</div> : <p className="rounded-lg border border-slate-100 bg-slate-50 px-4 py-3 text-sm text-slate-500">لا توجد آراء بعد</p>}
        </div>
      </DetailSection>
    </div>;
}

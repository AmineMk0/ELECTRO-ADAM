import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, RotateCcw, X } from 'lucide-react';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export default function ProductGallery({ product, discount }) {
  const images = (product.images?.length ? product.images : [product.image]).filter(Boolean);
  const [active, setActive] = useState(0);
  const index = images.length ? active % images.length : 0;
  const mainImage = useRef(null), zoom = useRef(null), fullImage = useRef(null), viewport = useRef(null);
  const hoverFrame = useRef(null), fullFrame = useRef(null), hovering = useRef(false);
  const swipe = useRef(null), suppressClick = useRef(false);
  const pointers = useRef(new Map()), gesture = useRef(null);
  const fullTransform = useRef({ scale: 1, x: 0, y: 0 });

  function resetHover() {
    hovering.current = false;
    window.cancelAnimationFrame(hoverFrame.current);
    hoverFrame.current = null;
    if (mainImage.current) mainImage.current.style.transform = 'scale(1)';
  }
  function paintFull() {
    if (fullFrame.current !== null) return;
    fullFrame.current = window.requestAnimationFrame(() => {
      fullFrame.current = null;
      const { scale, x, y } = fullTransform.current;
      if (fullImage.current) fullImage.current.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
    });
  }
  function resetFull() {
    pointers.current.clear(); gesture.current = null;
    fullTransform.current = { scale: 1, x: 0, y: 0 };
    window.cancelAnimationFrame(fullFrame.current); fullFrame.current = null;
    if (fullImage.current) fullImage.current.style.transform = 'translate3d(0, 0, 0) scale(1)';
  }
  function selectImage(next) {
    resetHover(); resetFull();
    if (mainImage.current) mainImage.current.style.transformOrigin = '50% 50%';
    setActive((next + images.length) % images.length);
  }
  useEffect(() => { setActive(0); resetHover(); resetFull(); }, [product.id]);
  useEffect(() => { resetHover(); resetFull(); }, [images[index]]);
  useEffect(() => () => {
    window.cancelAnimationFrame(hoverFrame.current);
    window.cancelAnimationFrame(fullFrame.current);
  }, []);

  function hover(event) {
    if (event.pointerType !== 'mouse' || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const origin = `${clamp((event.clientX - rect.left) / rect.width * 100, 0, 100)}% ${clamp((event.clientY - rect.top) / rect.height * 100, 0, 100)}%`;
    hovering.current = true;
    window.cancelAnimationFrame(hoverFrame.current);
    hoverFrame.current = window.requestAnimationFrame(() => {
      hoverFrame.current = null;
      if (!hovering.current || !mainImage.current) return;
      mainImage.current.style.transformOrigin = origin;
      mainImage.current.style.transform = 'scale(2)';
    });
  }
  function openFull() {
    if (suppressClick.current) { suppressClick.current = false; return; }
    resetHover(); resetFull();
    if (!zoom.current.open) zoom.current.showModal();
  }
  function closeFull() { resetFull(); zoom.current.close(); }

  // Refs and animation frames avoid React renders during zoom/pan.
  function startGesture() {
    const points = [...pointers.current.values()];
    if (!points.length) { gesture.current = null; return; }
    gesture.current = { ...fullTransform.current, point: points[0], midpoint: points[1] ? midpoint(points[0], points[1]) : null, distance: points[1] ? distance(points[0], points[1]) : 0 };
  }
  function fullPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    startGesture();
  }
  function fullPointerMove(event) {
    if (!pointers.current.has(event.pointerId) || !gesture.current) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointers.current.values()], initial = gesture.current;
    const rect = viewport.current.getBoundingClientRect();
    let scale = initial.scale, x = initial.x, y = initial.y;
    if (points.length > 1 && initial.distance > 0) {
      const mid = midpoint(points[0], points[1]);
      scale = clamp(initial.scale * distance(points[0], points[1]) / initial.distance, 1, 4);
      x = mid.x - rect.left - rect.width / 2 - (initial.midpoint.x - rect.left - rect.width / 2 - initial.x) * scale / initial.scale;
      y = mid.y - rect.top - rect.height / 2 - (initial.midpoint.y - rect.top - rect.height / 2 - initial.y) * scale / initial.scale;
    } else if (scale > 1) {
      x += points[0].x - initial.point.x; y += points[0].y - initial.point.y;
    }
    const maxX = Math.max(0, (fullImage.current.offsetWidth * scale - rect.width) / 2);
    const maxY = Math.max(0, (fullImage.current.offsetHeight * scale - rect.height) / 2);
    fullTransform.current = { scale, x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
    paintFull();
  }
  function fullPointerEnd(event) { pointers.current.delete(event.pointerId); startGesture(); }

  if (!images.length) return <p className="text-sm text-slate-500">لا توجد صور للمنتج.</p>;
  return (
    <div className="min-w-0 max-w-full" dir="rtl">
      <button type="button" aria-label="تكبير صورة المنتج" onClick={openFull}
        className="relative block h-[clamp(300px,85vw,380px)] w-full max-w-full touch-pan-y cursor-zoom-in overflow-hidden rounded-lg border-0 bg-white p-0 sm:h-[420px] lg:h-[min(480px,65dvh)]"
        onPointerEnter={hover} onPointerMove={hover} onPointerLeave={resetHover}
        onPointerDown={event => {
          suppressClick.current = false;
          if (event.pointerType === 'touch') swipe.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerUp={event => {
          if (!swipe.current) return;
          const dx = event.clientX - swipe.current.x, dy = event.clientY - swipe.current.y;
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) { suppressClick.current = true; selectImage(index + (dx > 0 ? 1 : -1)); }
          swipe.current = null;
        }}
        onPointerCancel={() => { swipe.current = null; resetHover(); }}>
        {discount > 0 && <span className="pointer-events-none absolute top-3 left-3 z-10 rounded bg-orange px-2 py-1 text-sm font-bold text-white" dir="ltr">−{discount}%</span>}
        <img key={images[index]} ref={mainImage} src={images[index]} alt={`${product.name} — صورة ${index + 1}`} width="600" height="600" fetchPriority="high" draggable={false}
          className="block h-full w-full select-none object-contain transition-transform duration-200 ease-out motion-reduce:transition-none"/>
        <span aria-hidden="true" className="pointer-events-none absolute top-3 right-3 grid h-11 w-11 place-items-center rounded-full bg-white text-brand shadow-sm"><Expand size={17}/></span>
      </button>
      <div className="mt-2 flex max-w-full gap-2 overflow-x-auto pb-1" aria-label="صور المنتج" dir="ltr">
        {images.map((image, i) => <button key={`${image}-${i}`} type="button" onClick={() => selectImage(i)} aria-label={`عرض صورة ${i + 1}`} aria-pressed={index === i} className={`h-14 w-14 shrink-0 overflow-hidden rounded-md border-2 bg-[#f5f6f8] ${index === i ? 'border-orange' : 'border-transparent'}`}><img src={image} alt="" width="64" height="64" loading="lazy" className="h-full w-full object-contain"/></button>)}
      </div>
      <dialog ref={zoom} onClose={resetFull} aria-label="صورة المنتج المكبرة" dir="rtl"
        onKeyDown={event => {
          if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); selectImage(index + (event.key === 'ArrowRight' ? 1 : -1)); }
        }}
        className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden border-0 bg-slate-950 p-0 text-white backdrop:bg-black/80">
        <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 p-3">
          <button type="button" autoFocus onClick={closeFull} aria-label="إغلاق الصورة" className="grid size-11 place-items-center rounded-full bg-white/15"><X/></button>
          <p className="text-xs">باعد بين إصبعين للتكبير، ثم حرّك الصورة</p>
          <button type="button" onClick={resetFull} aria-label="إعادة ضبط التكبير" className="grid size-11 place-items-center rounded-full bg-white/15"><RotateCcw size={20}/></button>
        </div>
        <div ref={viewport} className="absolute inset-x-0 top-16 bottom-20 flex touch-none items-center justify-center overflow-hidden"
          onPointerDown={fullPointerDown} onPointerMove={fullPointerMove} onPointerUp={fullPointerEnd} onPointerCancel={fullPointerEnd}
          onLostPointerCapture={fullPointerEnd} onDoubleClick={() => { fullTransform.current = { scale: fullTransform.current.scale > 1 ? 1 : 2, x: 0, y: 0 }; paintFull(); }}>
          <img key={images[index]} ref={fullImage} src={images[index]} alt={product.name} draggable={false} className="block h-auto max-h-full w-auto max-w-full select-none object-contain"/>
        </div>
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-5 p-3">
          <button type="button" disabled={images.length < 2} onClick={() => selectImage(index - 1)} aria-label="الصورة السابقة" className="grid size-11 place-items-center rounded-full bg-white/15 disabled:opacity-40"><ChevronLeft/></button>
          <span role="status" aria-live="polite" dir="ltr" className="text-sm">{index + 1} / {images.length}</span>
          <button type="button" disabled={images.length < 2} onClick={() => selectImage(index + 1)} aria-label="الصورة التالية" className="grid size-11 place-items-center rounded-full bg-white/15 disabled:opacity-40"><ChevronRight/></button>
        </div>
      </dialog>
    </div>
  );
}

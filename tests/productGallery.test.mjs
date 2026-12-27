import test, { before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import React, { act, Profiler } from 'react';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://127.0.0.1:5173', pretendToBeVisual: true });
globalThis.window = dom.window; globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let finePointer = true, frames = new Map(), nextFrame = 1;
window.matchMedia = () => ({ matches: finePointer });
window.requestAnimationFrame = callback => { const id = nextFrame++; frames.set(id, callback); return id; };
window.cancelAnimationFrame = id => frames.delete(id);
window.HTMLElement.prototype.setPointerCapture = () => {};
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
const { createRoot } = await import('react-dom/client');
let server, Gallery, root, commits;
const product = { id: 7, name: 'منتج اختبار', images: ['/one.png', '/two.png', '/three.png'] };
const button = label => document.querySelector(`button[aria-label="${label}"]`);
const main = () => button('تكبير صورة المنتج');
const image = () => main().querySelector('img');
const fullImage = () => document.querySelector('dialog img');
const viewport = () => document.querySelector('dialog .touch-none');
const flushFrames = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(0)); };
async function pointer(target, type, values = {}) {
  await act(async () => {
    const event = new window.Event(type, { bubbles: true });
    Object.assign(event, { pointerType: 'mouse', pointerId: 1, clientX: 0, clientY: 0, button: 0, ...values });
    target.dispatchEvent(event);
  });
}
async function click(target) { await act(async () => target.click()); }
async function mount(value = product) {
  finePointer = true; commits = 0;
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(React.createElement(Profiler, { id: 'gallery', onRender: () => commits++ }, React.createElement(Gallery, { product: value, discount: 10 }))));
  if (main()) main().getBoundingClientRect = () => ({ left: 100, top: 50, width: 400, height: 200 });
}
before(async () => {
  server = await createServer({ configFile: false, plugins: [(await import('@vitejs/plugin-react')).default()], server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  Gallery = (await server.ssrLoadModule('/src/components/product/ProductGallery.jsx')).default;
});
afterEach(async () => { if (root) await act(async () => root.unmount()); root = null; frames.clear(); });
after(async () => { await server.close(); dom.window.close(); });

test('bounded responsive height, uncropped full-width image, no inner padding, ordered RTL thumbnails', async () => {
  await mount();
  assert(main().classList.contains('p-0')); assert(main().classList.contains('overflow-hidden'));
  assert(image().classList.contains('h-full')); assert(image().classList.contains('w-full'));
  assert(image().classList.contains('object-contain'));
  assert(main().classList.contains('h-[clamp(300px,85vw,380px)]'));
  assert(main().classList.contains('sm:h-[420px]'));
  assert(main().classList.contains('lg:h-[min(480px,65dvh)]'));
  assert(!main().className.includes('aspect-')); assert(!image().className.includes('p-2'));
  assert.equal(main().parentElement.dir, 'rtl');
  assert.deepEqual([...document.querySelectorAll('[aria-label="صور المنتج"] img')].map(img => img.getAttribute('src')), product.images);
  assert.equal(button('عرض صورة 1').getAttribute('aria-pressed'), 'true');
});

test('2x hover uses exact container coordinates, follows cursor, clamps edges and never rerenders', async () => {
  await mount(); const before = commits;
  await pointer(main(), 'pointermove', { clientX: 200, clientY: 100 }); flushFrames();
  assert.equal(image().style.transform, 'scale(2)'); assert.equal(image().style.transformOrigin, '25% 25%');
  await pointer(main(), 'pointermove', { clientX: 400, clientY: 200 }); flushFrames();
  assert.equal(image().style.transformOrigin, '75% 75%');
  await pointer(main(), 'pointermove', { clientX: 999, clientY: -10 }); flushFrames();
  assert.equal(image().style.transformOrigin, '100% 0%'); assert.equal(commits, before);
  await pointer(main(), 'pointerout', { relatedTarget: document.body });
  assert.equal(image().style.transform, 'scale(1)');
});

test('desktop and mobile pointer geometry keeps gallery dimensions unchanged by zoom', async () => {
  await mount();
  for (const { width, height, pointerType } of [{ width: 560, height: 480, pointerType: 'mouse' }, { width: 360, height: 306, pointerType: 'touch' }]) {
    main().getBoundingClientRect = () => ({ left: 20, top: 80, width, height });
    const classes = main().className;
    await pointer(main(), 'pointermove', { pointerType, clientX: 20 + width * 0.3, clientY: 80 + height * 0.6 }); flushFrames();
    assert.equal(main().className, classes);
    assert.equal(main().style.width, ''); assert.equal(main().style.height, '');
    if (pointerType === 'mouse') {
      const origin = image().style.transformOrigin.split(' ').map(parseFloat);
      assert(Math.abs(origin[0] - 30) < 0.001); assert(Math.abs(origin[1] - 60) < 0.001);
    }
    await pointer(main(), 'pointerout', { relatedTarget: document.body });
    assert.equal(image().style.transform, 'scale(1)');
  }
});

test('leaving cancels pending zoom and each thumbnail resets and supports hover', async () => {
  await mount();
  await pointer(main(), 'pointermove', { clientX: 200, clientY: 100 });
  await pointer(main(), 'pointerout', { relatedTarget: document.body }); flushFrames();
  assert.equal(image().style.transform, 'scale(1)');
  for (let i = 0; i < product.images.length; i++) {
    await click(button(`عرض صورة ${i + 1}`));
    assert.equal(image().getAttribute('src'), product.images[i]); assert.equal(image().style.transform, 'scale(1)');
    assert.equal(button(`عرض صورة ${i + 1}`).getAttribute('aria-pressed'), 'true');
    await pointer(main(), 'pointermove', { clientX: 300, clientY: 150 }); flushFrames();
    assert.equal(image().style.transform, 'scale(2)');
  }
});

test('touch and coarse pointers do not trigger hover; tap opens fullscreen and navigation resets zoom', async () => {
  await mount();
  await pointer(main(), 'pointermove', { pointerType: 'touch' }); flushFrames();
  assert.equal(image().style.transform, 'scale(1)');
  finePointer = false; await pointer(main(), 'pointermove'); flushFrames(); assert.equal(image().style.transform, 'scale(1)');
  await click(main()); assert(document.querySelector('dialog').open);
  assert(document.querySelector('dialog').classList.contains('h-dvh'));
  await act(async () => viewport().dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }))); flushFrames();
  assert(fullImage().style.transform.includes('scale(2)'));
  await click(button('الصورة التالية')); assert.equal(fullImage().getAttribute('src'), '/two.png');
  assert(fullImage().style.transform.includes('scale(1)'));
  await click(button('الصورة السابقة')); assert.equal(fullImage().getAttribute('src'), '/one.png');
  await click(button('إغلاق الصورة')); assert(!document.querySelector('dialog').open);
});

test('pinch zoom anchors midpoint, pans within bounds, clamps scale and resets', async () => {
  await mount(); await click(main());
  viewport().getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300 });
  Object.defineProperties(fullImage(), { offsetWidth: { value: 400 }, offsetHeight: { value: 300 } });
  const before = commits;
  await pointer(viewport(), 'pointerdown', { pointerType: 'touch', pointerId: 1, clientX: 100, clientY: 150 });
  await pointer(viewport(), 'pointerdown', { pointerType: 'touch', pointerId: 2, clientX: 200, clientY: 150 });
  await pointer(viewport(), 'pointermove', { pointerType: 'touch', pointerId: 2, clientX: 300, clientY: 150 }); flushFrames();
  assert.equal(fullImage().style.transform, 'translate3d(100px, 0px, 0) scale(2)');
  await pointer(viewport(), 'pointerup', { pointerType: 'touch', pointerId: 2 });
  await pointer(viewport(), 'pointermove', { pointerType: 'touch', pointerId: 1, clientX: 150, clientY: 150 }); flushFrames();
  assert.equal(fullImage().style.transform, 'translate3d(150px, 0px, 0) scale(2)');
  await pointer(viewport(), 'pointermove', { pointerType: 'touch', pointerId: 1, clientX: 5000, clientY: 150 }); flushFrames();
  assert.equal(fullImage().style.transform, 'translate3d(200px, 0px, 0) scale(2)');
  assert.equal(commits, before);
  await click(button('إعادة ضبط التكبير')); assert(fullImage().style.transform.includes('scale(1)'));
  await pointer(viewport(), 'pointerdown', { pointerType: 'touch', pointerId: 1, clientX: 100, clientY: 150 });
  await pointer(viewport(), 'pointerdown', { pointerType: 'touch', pointerId: 2, clientX: 200, clientY: 150 });
  await pointer(viewport(), 'pointermove', { pointerType: 'touch', pointerId: 2, clientX: 1500, clientY: 150 }); flushFrames();
  assert(fullImage().style.transform.includes('scale(4)'));
});

test('horizontal swipe changes image without opening modal; vertical motion preserves selection', async () => {
  await mount();
  await pointer(main(), 'pointerdown', { pointerType: 'touch', clientX: 100, clientY: 100 });
  await pointer(main(), 'pointerup', { pointerType: 'touch', clientX: 200, clientY: 100 });
  await click(main()); assert(!document.querySelector('dialog').open); assert.equal(image().getAttribute('src'), '/two.png');
  await pointer(main(), 'pointerdown', { pointerType: 'touch', clientX: 100, clientY: 100 });
  await pointer(main(), 'pointerup', { pointerType: 'touch', clientX: 110, clientY: 200 });
  assert.equal(image().getAttribute('src'), '/two.png');
});

test('single image, image fallback, and missing images are safe', async () => {
  await mount({ id: 1, name: 'Single', image: '/single.png' });
  assert.equal(image().getAttribute('src'), '/single.png'); assert(button('الصورة التالية').disabled);
  await act(async () => root.render(React.createElement(Gallery, { product: { id: 2, name: 'Empty' } })));
  assert(document.body.textContent.includes('لا توجد صور للمنتج.'));
});

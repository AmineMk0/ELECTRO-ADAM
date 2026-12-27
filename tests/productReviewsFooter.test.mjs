import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

let dev, production, DevInformation, DevReviews, ProductionInformation, Footer, publicProduct, App;
const product = { descriptionPoints: ['Description fixture'], specifications: [{ label: 'Weight', value: '250 g' }], packageContents: [{ name: 'Cable' }], reviews: [] };
const render = (Component, props) => new JSDOM(renderToStaticMarkup(React.createElement(Component, props))).window.document;
const reviewSection = doc => doc.querySelector('section[aria-label="آراء العملاء"]');

before(async () => {
  const options = isDev => ({ configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] }, define: { 'import.meta.env.DEV': String(isDev) } });
  dev = await createServer(options(true)); production = await createServer(options(false));
  DevInformation = (await dev.ssrLoadModule('/src/components/product/ProductInformation.jsx')).default;
  DevReviews = (await dev.ssrLoadModule('/src/components/product/ProductInformation.jsx')).ProductReviews;
  ProductionInformation = (await production.ssrLoadModule('/src/components/product/ProductInformation.jsx')).ProductReviews;
  Footer = (await dev.ssrLoadModule('/src/components/layout/Footer.jsx')).default;
  App = (await dev.ssrLoadModule('/src/App.jsx')).default;
  ({ publicProduct } = await production.ssrLoadModule('/src/services/catalogApi.js'));
});
after(async () => { await Promise.all([dev.close(), production.close()]); });

test('one existing reviews section follows descriptions, specifications and box contents', () => {
  const doc = new JSDOM(renderToStaticMarkup(React.createElement(React.Fragment, null, React.createElement(DevInformation, { product }), React.createElement(DevReviews, { product })))).window.document;
  assert.deepEqual([...doc.querySelectorAll('section')].map(section => section.getAttribute('aria-label')), ['وصف المنتج', 'مواصفات المنتج', 'محتويات العلبة', 'آراء العملاء']);
  assert.equal(doc.querySelectorAll('section[aria-label="آراء العملاء"]').length, 1);
  assert.equal(reviewSection(doc).querySelector('[dir="rtl"]').dir, 'rtl');
});

test('exactly three specified five-star darija examples, no top banner, demo disclosure inside cards', () => {
  const section = reviewSection(render(DevReviews, { product }));
  const content = section.querySelector('[dir="rtl"]');
  assert.equal(content.children.length, 1); assert(content.firstElementChild.classList.contains('grid'));
  const cards = [...section.querySelectorAll('article')];
  assert.equal(cards.length, 3);
  assert.deepEqual(cards.map(card => card.querySelector('h3').textContent), ['يوسف', 'أمين', 'حمزة']);
  assert.deepEqual(cards.map(card => card.querySelector('p').textContent), [
    'الدرون زوين وساهل فالتحكم، والتصميم ديالو عجبني بزاف.',
    'منتج مزيان، خفيف وساهل فالاستعمال خصوصاً للمبتدئين.',
    'الشكل ديالو زوين والتحكم فيه سهل، مناسب للترفيه.',
  ]);
  for (const card of cards) {
    assert(card.textContent.includes('بيانات تجريبية')); assert(card.querySelector('h3'));
    assert.equal(card.querySelector('[role="img"]').getAttribute('aria-label'), '5 من 5');
    assert.equal(card.querySelectorAll('[role="img"] svg[fill="currentColor"]').length, 5);
    assert(card.querySelector('[title]').title.includes('ليسا شهادة عميل حقيقية'));
    assert(card.classList.contains('h-full')); assert(card.classList.contains('flex-col'));
  }
  assert.equal(section.querySelectorAll('time').length, 0);
  assert(!section.textContent.includes('شراء موثق')); assert(!section.textContent.includes('عميل تجريبي'));
  assert(section.querySelector('.grid').classList.contains('grid-cols-1'));
  assert(section.querySelector('.grid').classList.contains('lg:grid-cols-3'));
});

test('production never falls back to demo or unverified reviews and shows exact empty message', () => {
  for (const reviews of [[], [{ name: 'Unverified fixture', rating: 5, text: 'Fictitious text', isGenuine: false }]]) {
    const section = reviewSection(render(ProductionInformation, { product: { ...product, reviews } }));
    assert(section.textContent.includes('لا توجد آراء بعد'));
    assert.equal(section.querySelectorAll('article').length, 0);
    assert(!section.textContent.includes('بيانات تجريبية')); assert(!section.textContent.includes('Fictitious text'));
  }
});

test('authentic reviews replace demo in both modes, escape text and omit invalid dates', () => {
  const reviews = [{ id: 8, name: 'Verified fixture', rating: 4, text: '<script>unsafe()</script>', date: 'invalid', isGenuine: true }];
  for (const Component of [DevReviews, ProductionInformation]) {
    const section = reviewSection(render(Component, { product: { ...product, reviews } }));
    assert.equal(section.querySelectorAll('article').length, 1);
    assert(!section.textContent.includes('بيانات تجريبية'));
    assert.equal(section.querySelector('h3').textContent, 'Verified fixture');
    assert.equal(section.querySelector('script'), null); assert.equal(section.querySelector('time'), null);
  }
});

test('every public route renders the same shared straight footer; Admin remains separate', () => {
  let expected;
  for (const route of ['/', '/products', '/catalogue', '/categories', '/category/drones', '/products/test', '/search?q=drone', '/info/about', '/info/contact', '/info/faq', '/info/shipping', '/info/returns', '/info/privacy', '/info/payment', '/missing-page']) {
    const doc = new JSDOM(renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: [route] }, React.createElement(App)))).window.document;
    const footers = doc.querySelectorAll('footer');
    assert.equal(footers.length, 1, route);
    expected ??= footers[0].outerHTML;
    assert.equal(footers[0].outerHTML, expected, route);
    assert(footers[0].classList.contains('border-t'), route);
    assert.equal(footers[0].querySelector(':scope > svg'), null, route);
  }
  const admin = new JSDOM(renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ['/admin/login'] }, React.createElement(App)))).window.document;
  assert.equal(admin.querySelector('footer'), null);
});

test('public catalogue adapter keeps future authentic API reviews and discards unverified ones', () => {
  const genuine = { id: 8, name: 'API fixture', rating: 5, text: 'Server review', isGenuine: true };
  const row = { id: 1, category: { slug: 'drones' }, price: '100', images: [], specifications: [], package_contents: [], reviews: [genuine, { isGenuine: false }] };
  assert.deepEqual(publicProduct(row).reviews, [genuine]);
  assert.deepEqual(publicProduct({ ...row, reviews: undefined }).reviews, []);
});

test('rectangular RTL footer retains navigation, logo, contact fallbacks, icons and copyright', () => {
  const doc = new JSDOM(renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(Footer)))).window.document;
  const footer = doc.querySelector('footer');
  assert.equal(footer.dir, 'rtl'); assert(footer.classList.contains('bg-brand')); assert(footer.classList.contains('border-t'));
  assert.equal(footer.querySelector(':scope > svg'), null);
  assert.equal(footer.querySelector('svg[viewBox="0 0 1000 120"]'), null);
  assert(!footer.innerHTML.includes('bottom-full')); assert(!footer.innerHTML.includes('preserveAspectRatio'));
  for (const href of ['/', '/info/about', '/info/contact', '/info/faq', '/info/shipping', '/info/returns', '/info/privacy']) assert(footer.querySelector(`a[href="${href}"]`), href);
  for (const label of ['حساب إنستغرام — قريباً', 'حساب فيسبوك — قريباً', 'تواصل معنا']) assert(footer.querySelector(`a[aria-label="${label}"] svg`));
  assert(footer.querySelector('[role="img"]')); assert(footer.textContent.includes('خدمة الزبناء')); assert(footer.textContent.includes('جميع الحقوق محفوظة'));
  assert(footer.querySelector('.grid').classList.contains('grid-cols-1'));
  assert(footer.querySelector('.grid').classList.contains('sm:grid-cols-3'));
});

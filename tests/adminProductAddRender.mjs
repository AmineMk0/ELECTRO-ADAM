import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const { default: App } = await server.ssrLoadModule('/src/App.jsx');
  const { AdminCatalogProvider } = await server.ssrLoadModule('/src/context/AdminCatalogContext.jsx');
  const pages = {};
  for (const [path, file] of Object.entries({ '/admin/dashboard': 'AdminDashboard', '/admin/orders': 'AdminOrders', '/admin/products': 'AdminProducts', '/admin/categories': 'AdminCategories', '/admin/products/add': 'AdminProductAdd' })) {
    pages[path] = (await server.ssrLoadModule(`/src/pages/${file}.jsx`)).default;
  }
  const guarded = renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ['/admin/products/add'] }, React.createElement(App)));
  assert(!guarded.includes('<form'));
  assert(!guarded.includes('id="product-name"'));
  // Test the existing page layout directly; App now requires server session verification.
  const render = path => renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: [path] }, React.createElement(AdminCatalogProvider, null, React.createElement(pages[path], { preview: false, user: { name: 'Isolated Admin' } }))));
  const html = render('/admin/products/add');
  assert.equal((html.match(/<form\b/g) || []).length, 1);
  for (const label of ['المعلومات الأساسية', 'صور المنتج', 'وصف المنتج (قائمة نقاط)', 'مواصفات المنتج', 'محتويات العلبة', 'حفظ المنتج', 'إعادة التعيين', 'إلغاء']) assert(html.includes(label), label);
  for (const name of ['name', 'reference', 'category_id', 'brand', 'price', 'promotional_price', 'stock', 'is_active']) assert(html.includes(`id="product-${name}"`), name);
  assert(html.includes('dir="rtl"')); assert(html.includes('type="file"')); assert(html.includes('multiple=""'));
  assert(html.includes('role="switch"')); assert(!html.includes('role="tab"')); assert(!html.includes('<details')); assert(!html.includes('<footer'));
  assert(!html.includes('aria-label="تواصل عبر واتساب"'));
  const parts = {};
  for (const path of ['/admin/dashboard', '/admin/orders', '/admin/products', '/admin/categories']) {
    const page = render(path);
    parts[path] = Object.fromEntries(['aside', 'header', 'main'].map(tag => [tag, page.match(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}>`))?.[0]]));
  }
  const newAside = html.match(/<aside\b[^>]*>[\s\S]*?<\/aside>/)[0];
  const newHeader = html.match(/<header\b[^>]*>[\s\S]*?<\/header>/)[0];
  assert.equal(newAside, parts['/admin/products'].aside); assert.equal(newHeader, parts['/admin/products'].header);
  const product = { id: 42, name: 'منتج محفوظ', reference: 'EA-42', category_id: '1', category: { name: 'تصنيف محفوظ' }, brand: 'Brand', price: '155.50', promotional_price: null, stock: 18, is_active: false,
    images: [{ id: '12', kind: 'remote', url: '/storage/products/existing.png', is_primary: true }], description_points: ['وصف محفوظ'], specifications: [{ name: 'الوزن', value: '250 g' }], package_contents: ['ملحق محفوظ'] };
  const editHtml = renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ['/admin/products/42/edit'] }, React.createElement(AdminCatalogProvider, null, React.createElement(pages['/admin/products/add'], { product, user: { name: 'Isolated Admin' } }))));
  assert.equal((editHtml.match(/<form\b/g) || []).length, 1);
  assert(editHtml.includes('تعديل المنتج')); assert(editHtml.includes('حفظ التعديلات'));
  for (const text of [product.name, product.reference, product.brand, 'وصف محفوظ', '250 g', 'ملحق محفوظ', product.images[0].url]) assert(editHtml.includes(text), text);
  // The same form, main container and cards retain their exact Tailwind classes.
  const layoutClasses = markup => [...markup.matchAll(/<(?:main|form|section)\b[^>]*class="([^"]*)"/g)].map(match=>match[1]);
  assert.deepEqual(layoutClasses(editHtml), layoutClasses(html));
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(parts));
  console.log('Add Product SSR: one form, all sections/fields, RTL, protected Admin layout; identical Products header/sidebar.');
} finally { await server.close(); }

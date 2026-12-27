import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import React, { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

test('stock page loads API rows, opens existing modal, saves once and refreshes statistics without navigation', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://127.0.0.1:5173/admin/stock' });
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
  const originalFetch = globalThis.fetch;
  document.cookie = 'XSRF-TOKEN=test-token';
  let stock = 10, saves = 0, statsCalls = 0;
  const calls = [];
  const product = () => ({ id: 1, name: 'API stock product', reference: 'STOCK-TEST', sku: 'STOCK-TEST', category_id: '1', category: { id: '1', name: 'Test category', slug: 'test' }, stock, low_stock_threshold: 5, images: [], price: 100, promotional_price: null, updated_at: '2026-11-08T12:00:00Z' });
  const meta = { current_page: 1, last_page: 1, total: 1, from: 1, to: 1, per_page: 10 };
  globalThis.fetch = async (url, options = {}) => {
    calls.push(String(url));
    let result;
    if (String(url).endsWith('/sanctum/csrf-cookie')) return { ok: true };
    if (String(url).includes('/adjust')) { saves++; stock += Number(options.body.get('quantity')); result = { message: 'تم تحديث المخزون بنجاح.' }; }
    else if (String(url).includes('/stock/stats')) { statsCalls++; result = { data: { total: 1, available: 1, low: 0, out: 0 } }; }
    else if (String(url).includes('/stock/movements')) result = { data: [], ...meta, total: 0 };
    else if (String(url).includes('/categories')) result = { data: [{ id: 1, name: 'Test category', slug: 'test', status: 'active' }] };
    else result = { data: [product()], meta };
    return { ok: true, status: 200, json: async () => result };
  };
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  let root;
  try {
    const { createRoot } = await import('react-dom/client');
    const { default: AdminStock } = await server.ssrLoadModule('/src/pages/AdminStock.jsx');
    const { AdminCatalogProvider } = await server.ssrLoadModule('/src/context/AdminCatalogContext.jsx');
    root = createRoot(document.getElementById('root'));
    await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(AdminCatalogProvider, null, React.createElement(AdminStock, { user: { name: 'Test admin' } })))));
    await act(async () => { await new Promise(r => setTimeout(r, 350)); });
    assert(document.body.textContent.includes('API stock product'));
    assert(document.querySelector('[dir="rtl"]'));
    assert(document.querySelector('button[aria-current="page"]').textContent.includes('المخزون'));
    const adjust = [...document.querySelectorAll('button')].find(b => b.textContent === 'تعديل المخزون');
    await act(async () => adjust.click());
    assert(document.querySelector('dialog[open] form'));
    const quantity = document.querySelector('dialog[open] input[type="number"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(quantity, '10');
      quantity.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => {
      const form = document.querySelector('dialog[open] form');
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });
    await act(async () => { await new Promise(r => setTimeout(r, 350)); });
    assert.equal(saves, 1); assert.equal(stock, 20); assert(statsCalls >= 2);
    assert(document.body.textContent.includes('تم تحديث المخزون بنجاح.'));
    assert.equal(document.querySelector('dialog[open] form'), null);
    const sort = [...document.querySelectorAll('select')].find(el => el.value === 'asc');
    await act(async () => { sort.value = 'desc'; sort.dispatchEvent(new window.Event('change', { bubbles: true })); });
    await act(async () => { await new Promise(r => setTimeout(r, 350)); });
    assert(calls.some(url => url.includes('sort=desc')));
  } finally {
    if (root) await act(async () => root.unmount());
    await server.close(); globalThis.fetch = originalFetch; dom.window.close();
  }
});

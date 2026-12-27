import test, { before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import React, { act } from 'react';

const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://127.0.0.1:5173' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import('react-dom/client');
let server, OrderForm, root;
const originalFetch = globalThis.fetch;

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  ({ default: OrderForm } = await server.ssrLoadModule('/src/components/product/OrderForm.jsx'));
});
afterEach(async () => { globalThis.fetch = originalFetch; if (root) { await act(async () => root.unmount()); root = null; } });
after(async () => { await server.close(); dom.window.close(); });

async function render() {
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(React.createElement(OrderForm, { product: { id: '7' } })));
}
async function type(name, value) {
  const input = document.querySelector(`input[name="${name}"]`);
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  return input;
}
async function key(input, value) {
  await act(async () => input.dispatchEvent(new window.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })));
}

test('city combobox supports French search, keyboard selection and Escape', async () => {
  await render();
  const city = await type('city', 'ca');
  assert.equal(city.getAttribute('aria-expanded'), 'true');
  assert(document.querySelector('[role="listbox"]').textContent.includes('Casablanca'));
  await key(city, 'ArrowDown');
  await key(city, 'Enter');
  assert.equal(city.value, 'الدار البيضاء');
  assert.equal(city.getAttribute('aria-expanded'), 'false');
  await type('city', 'fes');
  await key(city, 'Escape');
  assert.equal(city.getAttribute('aria-expanded'), 'false');
  assert.equal(city.value, 'fes');
});

test('city suggestion selection also works by pointer without requiring an exact city match', async () => {
  await render();
  const city = await type('city', 'tétouan');
  const option = document.querySelector('[role="option"]');
  await act(async () => option.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
  assert.equal(city.value, 'تطوان');
  await type('city', 'Casablanka');
  assert.equal(document.querySelector('[role="listbox"]'), null);
  assert.equal(city.value, 'Casablanka');
});

test('a free misspelled city passes validation; failure preserves all fields and never claims success or writes orders', async () => {
  globalThis.fetch = async () => { throw new TypeError('Network unavailable'); };
  await render();
  localStorage.setItem('electro-adam-product-orders', 'prior-local-data');
  await type('name', 'عميل للاختبار');
  await type('phone', '07 12 34 56 78');
  await type('city', 'Casablanka');
  await type('neighborhood', 'حي للاختبار');
  await act(async () => {
    const form = document.querySelector('form');
    // Two submissions in the same event turn exercise the synchronous in-flight guard.
    for (let index = 0; index < 2; index++) form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
  assert.equal(document.getElementById('error-city'), null);
  assert(document.querySelector('[role="alert"]').textContent.includes('غير متاحة'));
  assert.equal(document.querySelector('input[name="city"]').value, 'Casablanka');
  assert.equal(document.querySelector('input[name="phone"]').value, '07 12 34 56 78');
  assert.equal(document.querySelector('input[name="neighborhood"]').value, 'حي للاختبار');
  assert.equal(localStorage.getItem('electro-adam-product-orders'), 'prior-local-data');
  assert(!document.body.textContent.includes('تم حفظ'));
  assert(!document.body.textContent.includes('تم تسجيل'));
  assert.equal(document.querySelector('button[type="submit"]').disabled, false);
});

test('successive orders preserve customer fields, reset quantity and use distinct submission IDs while blocking in-flight double clicks', async () => {
  const payloads = [], orderIds = [];
  let complete;
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/sanctum/csrf-cookie')) {
      document.cookie = 'XSRF-TOKEN=test-token; path=/';
      return new Response(null, { status: 204 });
    }
    payloads.push(JSON.parse(options.body));
    assert.equal(options.credentials, 'include');
    assert.equal(options.headers['X-XSRF-TOKEN'], 'test-token');
    return new Promise(resolve => { complete = () => {
      const id = 41 + payloads.length;
      orderIds.push(id);
      resolve(Response.json({ data: { id } }, { status: 201 }));
    }; });
  };
  await render();
  await type('name', 'عميل للاختبار');
  await type('phone', '07 12 34 56 78');
  await type('city', 'الرباط');
  await type('neighborhood', 'حي الرياض');
  await type('quantity', '3');
  await act(async () => {
    for (let i = 0; i < 2; i++) document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
  assert.equal(payloads.length, 1);
  assert.equal(document.querySelector('fieldset').disabled, true);
  assert.equal(document.querySelector('button[type="submit"]').disabled, true);
  for (const input of document.querySelectorAll('input')) assert(input.matches(':disabled'));
  await act(async () => complete());
  const payload = payloads[0];
  assert.equal(payload.quantity, 3);
  assert.equal(payload.product_id, 7);
  assert.equal(payload.phone, '0712345678');
  assert.match(payload.submission_id, /^[a-f0-9-]{36}$/);
  assert.equal(payload.price, undefined);
  assert.equal(document.querySelectorAll('[role="status"]').length, 1);
  assert.equal(document.querySelector('[role="alert"]'), null);
  assert.equal(document.querySelector('[role="status"]').textContent, 'تم تسجيل طلبك بنجاح، سنتصل بك لتأكيده.');
  assert(!document.body.textContent.includes('غير متاحة'));
  assert.equal(document.querySelector('fieldset').disabled, false);
  assert.equal(document.querySelector('button[type="submit"]').disabled, false);
  for (const input of document.querySelectorAll('input')) assert(!input.matches(':disabled'));
  assert.equal(document.querySelector('input[name="quantity"]').value, '1');
  for (const [name, value] of Object.entries({ name: 'عميل للاختبار', phone: '07 12 34 56 78', city: 'الرباط', neighborhood: 'حي الرياض' })) {
    assert.equal(document.querySelector(`input[name="${name}"]`).value, value);
  }
  await act(async () => {
    for (let i = 0; i < 2; i++) document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
  assert.equal(document.querySelector('[role="status"]'), null);
  assert.equal(payloads.length, 2);
  assert.notEqual(payloads[0].submission_id, payloads[1].submission_id);
  assert.equal(payloads[1].quantity, 1);
  assert.equal(payloads[1].name, payloads[0].name);
  assert.equal(payloads[1].phone, payloads[0].phone);
  assert.equal(payloads[1].city, payloads[0].city);
  assert.equal(payloads[1].neighborhood, payloads[0].neighborhood);
  await act(async () => complete());
  assert.deepEqual(orderIds, [42, 43]);
  assert.equal(document.querySelectorAll('[role="status"]').length, 1);
  assert.equal(document.querySelector('fieldset').disabled, false);
  assert.equal(document.querySelector('button[type="submit"]').disabled, false);
});

test('server rejection is shown once and an unchanged retry reuses the submission ID', async () => {
  const submissions = [];
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/sanctum/csrf-cookie')) {
      document.cookie = 'XSRF-TOKEN=test-token; path=/';
      return new Response(null, { status: 204 });
    }
    submissions.push(JSON.parse(options.body).submission_id);
    return Response.json({ errors: { quantity: ['الكمية المطلوبة غير متوفرة حالياً.'] } }, { status: 422 });
  };
  await render();
  await type('name', 'عميل للاختبار'); await type('phone', '0612345678');
  await type('city', 'الرباط'); await type('neighborhood', 'حي الرياض');
  for (let i = 0; i < 2; i++) await act(async () => document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  assert.equal(submissions.length, 2);
  assert.equal(submissions[0], submissions[1]);
  assert.equal(document.querySelectorAll('[role="alert"]').length, 1);
  assert.equal(document.querySelector('[role="alert"]').textContent, 'الكمية المطلوبة غير متوفرة حالياً.');
  assert.equal(document.querySelector('[role="status"]'), null);
  assert.equal(document.querySelector('fieldset').disabled, false);
  assert.equal(document.querySelector('button[type="submit"]').disabled, false);
});

test('an invalid phone shows an Arabic error and focuses the phone field without submission', async () => {
  await render();
  await type('name', 'عميل للاختبار');
  await type('phone', '0512345678');
  await type('city', 'X');
  await type('neighborhood', 'حي للاختبار');
  await act(async () => document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  assert.equal(document.activeElement.name, 'phone');
  assert(document.getElementById('error-phone').textContent.includes('06 أو 07'));
  assert.equal(document.querySelector('[role="alert"]'), null);
});

test('Admin list and Dashboard render orders returned by Laravel rather than demonstration orders', async () => {
  const { MemoryRouter } = await import('react-router-dom');
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  const order = { id: 12345, customer: { name: 'عميل من قاعدة البيانات', phone: '0612345678', city: 'الرباط', address: 'حي الرياض' },
    amount: 24000, status: 'new', created_at: '2026-11-07T10:00:00Z', payment_method: 'cod',
    items: [{ id: 7, name: 'E88 Drone 4k', quantity: 2, unit_price: 12000 }] };
  globalThis.fetch = async (url, options) => {
    assert(url.includes('/api/v1/admin/orders'));
    assert.equal(options.credentials, 'include');
    return Response.json({ data: [{ ...order, id: 12346 }, order], meta: { last_page: 1 } });
  };
  for (const path of ['/src/pages/AdminOrders.jsx', '/src/pages/AdminDashboard.jsx']) {
    const { default: Page } = await server.ssrLoadModule(path);
    root = createRoot(document.getElementById('root'));
    await act(async () => root.render(React.createElement(MemoryRouter, null,
      React.createElement(Page, { user: { name: 'Admin', email: 'admin@example.test' } }))));
    assert(document.querySelector('table').textContent.includes('عميل من قاعدة البيانات'));
    assert(document.querySelector('table').textContent.includes('12345'));
    assert(document.querySelector('table').textContent.includes('12346'));
    assert(!document.querySelector('table').textContent.includes('أحمد بن علي'));
    if (path.includes('AdminOrders')) {
      const view = document.querySelector('table button[aria-label="عرض تفاصيل الطلب 12345"]');
      await act(async () => view.click());
      assert(document.querySelector('dialog[open]').textContent.includes('E88 Drone 4k'));
      assert(document.querySelector('dialog[open]').textContent.includes('حي الرياض'));
    }
    await act(async () => root.unmount()); root = null;
  }
});

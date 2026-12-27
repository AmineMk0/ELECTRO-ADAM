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
window.scrollTo = () => {};
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.HTMLDialogElement.prototype.close = function () { this.open = false; };
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
const { createRoot } = await import('react-dom/client');
const { MemoryRouter, useLocation } = await import('react-router-dom');
const originalFetch = globalThis.fetch;
let server, App, root, calls, authenticated, rejectLogin, nonAdmin, releaseLogin, delayLogin;
const identity = { id: 1, name: 'Isolated Admin', email: 'isolated@example.test', role: 'admin', is_admin: true };
const password = crypto.randomUUID();

function json(body, status = 200) { return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }); }
function Location() { return React.createElement('output', { id: 'location' }, useLocation().pathname); }

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] }, define: {
    'import.meta.env.VITE_ADMIN_API_BASE_URL': JSON.stringify('http://127.0.0.1:8000'),
    'import.meta.env.VITE_ADMIN_DASHBOARD_PREVIEW': JSON.stringify('true'),
  } });
  ({ default: App } = await server.ssrLoadModule('/src/App.jsx'));
});
afterEach(async () => { if (root) { await act(async () => root.unmount()); root = null; } });
after(async () => { globalThis.fetch = originalFetch; await server.close(); dom.window.close(); });

async function render(path, options = {}) {
  calls = []; authenticated = options.authenticated ?? false; rejectLogin = options.rejectLogin ?? false;
  nonAdmin = options.nonAdmin ?? false; delayLogin = options.delayLogin ?? false;
  localStorage.clear();
  globalThis.fetch = async (url, init = {}) => {
    const path = new URL(url).pathname;
    calls.push({ path, init });
    if (path === '/api/v1/products') {
      assert.equal(init.credentials, 'omit');
      return json({ data: [], meta: { last_page: 1 } });
    }
    if (path === '/api/v1/store/settings') { assert.equal(init.credentials, 'omit'); return json({data:{configured:false,orders_enabled:true,cod_enabled:true,max_quantity:99}}); }
    if (path === '/api/v1/store/meta-config') return json({data:{tracking_enabled:false,pixel_enabled:false,capi_enabled:false,pixel_id:null,consent:'unknown'}});
    if (path === '/api/v1/categories') return json({ data: [] });
    if (path === '/api/v1/admin/products') return authenticated ? json({ data: [], meta: { last_page: 1 } }) : json({}, 401);
    assert.equal(init.credentials, 'include');
    assert.equal(init.redirect, 'error');
    if (path === '/sanctum/csrf-cookie') {
      document.cookie = 'XSRF-TOKEN=isolated-csrf; path=/';
      return new Response(null, { status: 204 });
    }
    if (path === '/api/v1/admin/me') return authenticated ? json({ user: { ...identity, is_admin: !nonAdmin } }) : json({ message: 'Unauthenticated.' }, 401);
    if (path === '/api/v1/admin/login') {
      assert.equal(init.headers['X-XSRF-TOKEN'], 'isolated-csrf');
      assert.equal(init.method, 'POST');
      if (delayLogin) await new Promise(resolve => { releaseLogin = resolve; });
      if (rejectLogin) return json({ message: 'Invalid credentials.' }, 401);
      authenticated = true;
      return json({ user: identity });
    }
    if (path === '/api/v1/admin/logout') {
      assert.equal(init.headers['X-XSRF-TOKEN'], 'isolated-csrf');
      assert.equal(init.method, 'POST');
      authenticated = false;
      return new Response(null, { status: 204 });
    }
    throw new Error(`Unexpected endpoint ${path}`);
  };
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(React.createElement(MemoryRouter, { initialEntries: [path] }, React.createElement(App), React.createElement(Location))));
}

async function submitLogin() {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    for (const [id, value] of [['admin-email', identity.email], ['admin-password', password]]) {
      const input = document.getElementById(id);
      setter.call(input, value);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    }
  });
  await act(async () => document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
}

test('all known and unknown Admin routes deny guests, even with the old preview flag enabled', async () => {
  for (const path of ['/admin/dashboard', '/admin/meta-pixel', '/admin/settings', '/admin/reports', '/admin/orders', '/admin/products', '/admin/products/add', '/admin/categories', '/admin/unknown']) {
    await render(path);
    assert.equal(document.getElementById('location').textContent, '/admin/login', path);
    assert(document.getElementById('admin-email'));
    assert(calls.some(call => call.path === '/api/v1/admin/me'));
    await act(async () => root.unmount()); root = null;
  }
});

test('Login uses CSRF and cookies, shows pending state, then redirects to Dashboard', async () => {
  await render('/admin/login', { delayLogin: true });
  await submitLogin();
  assert.equal(document.querySelector('form').getAttribute('aria-busy'), 'true');
  assert.equal(document.querySelector('button[type="submit"]').disabled, true);
  await act(async () => releaseLogin());
  assert.equal(document.getElementById('location').textContent, '/admin/dashboard');
  assert(document.body.textContent.includes(identity.name));
  assert(calls.some(call => call.path === '/api/v1/admin/login'));
  const storage = JSON.stringify({ ...localStorage });
  assert(!storage.includes(password)); assert(!storage.includes('token'));
});

test('incorrect credentials keep Login visible and display the existing Arabic error', async () => {
  await render('/admin/login', { rejectLogin: true });
  await submitLogin();
  assert.equal(document.getElementById('location').textContent, '/admin/login');
  assert.match(document.querySelector('[role="alert"]').textContent, /غير صحيحة/);
});

test('a non-Admin identity is denied at session verification', async () => {
  await render('/admin/dashboard', { authenticated: true, nonAdmin: true });
  assert.equal(document.getElementById('location').textContent, '/admin/login');
});

test('the existing Logout button calls the versioned API and returns to Login', async () => {
  await render('/admin/dashboard', { authenticated: true });
  const button = [...document.querySelectorAll('button')].find(node => node.textContent === 'تسجيل الخروج');
  assert(button);
  await act(async () => button.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
  assert.equal(authenticated, false);
  assert.equal(document.getElementById('location').textContent, '/admin/login');
  assert(calls.some(call => call.path === '/api/v1/admin/logout'));
});

test('the public storefront renders its header and footer without any Admin Login link or auth call', async () => {
  await render('/');
  assert(document.querySelector('header')); assert(document.querySelector('footer'));
  assert.equal(document.querySelector('a[href="/admin/login"]'), null);
  assert(calls.some(call => call.path === '/api/v1/products'));
  assert(!calls.some(call => /\/admin\/|\/sanctum\//.test(call.path)));
});

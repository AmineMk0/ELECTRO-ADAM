// Explicit opt-in integration test: creates a separate database, never deletes data.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import React, { act } from 'react';

const backend = fileURLToPath(new URL('../backend/', import.meta.url));
const suffix = randomBytes(6).toString('hex');
const database = `electro_adam_auth_test_${suffix}`;
const port = Number(process.env.AUTH_INTEGRATION_PORT || 18080);
const frontendHostname = process.env.AUTH_INTEGRATION_HOST || '127.0.0.1';
assert(['127.0.0.1', 'localhost'].includes(frontendHostname));
const frontendOrigin = `http://${frontendHostname}:5173`;
const base = `http://${frontendHostname}:${port}`;
const email = `admin-${suffix}@example.test`;
const memberEmail = `member-${suffix}@example.test`;
const password = randomBytes(24).toString('base64url') + 'Aa9!';
const memberPassword = randomBytes(24).toString('base64url') + 'Aa9!';
const env = { ...process.env, APP_ENV: 'testing', APP_DEBUG: 'false', DB_DATABASE: database, APP_URL: base,
  BCRYPT_ROUNDS: '4', SESSION_DRIVER: 'file', CACHE_STORE: 'file', LOG_CHANNEL: 'stderr', SESSION_COOKIE: `ea_auth_test_${suffix}` };

function fixture(action, extra = {}) {
  const result = spawnSync('php', [path.join(backend, 'tests/Support/admin-auth-mariadb.php')], {
    cwd: backend, env, input: JSON.stringify({ action, database, ...extra }), encoding: 'utf8', timeout: 180000,
  });
  if (result.status !== 0) throw new Error(`Isolated fixture ${action} failed; no credentials printed. Check the test database ${database}.`);
  return JSON.parse(result.stdout.trim());
}

console.log(`Isolated MariaDB database: ${database}`);
const created = fixture('setup', { email, password, member_email: memberEmail, member_password: memberPassword });
assert(created.hashed_password_verified, 'The first administrator password must be hashed and verified.');
assert(created.repeat_is_no_op, 'Repeating admin:create must preserve the first account.');
console.log('PASS first Admin creation, Laravel hash verification and idempotent command');

const server = spawn('php', ['-S', `127.0.0.1:${port}`, path.join(backend, 'tests/Support/admin-auth-server.php')], { cwd: backend, env, stdio: ['ignore', 'ignore', 'pipe'] });
let serverError = false;
server.on('error', () => { serverError = true; });
// Do not print server traces or request payloads containing isolated credentials.
server.stderr.on('data', () => {});
const nativeFetch = globalThis.fetch;
const jar = new Map();
let root, vite, dom;
async function request(route, options = {}) {
  const headers = new Headers(options.headers);
  headers.set('Origin', frontendOrigin);
  headers.set('Accept', 'application/json');
  if (jar.size) headers.set('Cookie', [...jar].map(([key, value]) => `${key}=${value}`).join('; '));
  const response = await nativeFetch(base + route, { ...options, headers, redirect: 'error', signal: AbortSignal.timeout(10000) });
  for (const cookie of response.headers.getSetCookie()) {
    const pair = cookie.split(';')[0];
    const equal = pair.indexOf('=');
    jar.set(pair.slice(0, equal), pair.slice(equal + 1));
    if (dom && pair.startsWith('XSRF-TOKEN=')) dom.window.document.cookie = pair + '; path=/';
  }
  return response;
}
async function post(route, body = {}, csrf = true) {
  return request(route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-XSRF-TOKEN': decodeURIComponent(jar.get('XSRF-TOKEN') || '') } : {}) }, body: JSON.stringify(body) });
}

try {
  let ready = false;
  for (let attempt = 0; attempt < 50 && !ready; attempt++) {
    if (serverError || server.exitCode !== null) throw new Error('The isolated HTTP server could not start.');
    try { ready = (await request('/up')).status === 200; } catch {}
    if (!ready) await delay(100);
  }
  assert(ready, 'Isolated HTTP server must start.');
  assert.equal((await request('/api/v1/admin/me')).status, 401);
  const csrf = await request('/sanctum/csrf-cookie');
  assert.equal(csrf.status, 204);
  assert.equal(csrf.headers.get('access-control-allow-origin'), frontendOrigin);
  const cookies = csrf.headers.getSetCookie();
  assert(cookies.some(value => value.startsWith(env.SESSION_COOKIE + '=') && /httponly/i.test(value)));
  assert(cookies.some(value => value.startsWith('XSRF-TOKEN=') && !/httponly/i.test(value)));
  assert.equal((await post('/api/v1/admin/login', { email, password }, false)).status, 419);
  assert.equal((await post('/api/v1/admin/login', { email, password: randomBytes(24).toString('hex') })).status, 401);
  assert.equal((await post('/api/v1/admin/login', { email: memberEmail, password: memberPassword })).status, 401);
  assert.equal((await post('/api/v1/admin/login', { email, password })).status, 200);
  const oldCookie = [...jar].map(([key, value]) => `${key}=${value}`).join('; ');
  assert.equal((await request('/api/v1/admin/me')).status, 200);
  assert.equal((await request('/api/v1/admin/me')).status, 200); // new HTTP request, persisted file session
  fixture('set-test-role', { id: created.admin_id, role: 'user' });
  assert.equal((await request('/api/v1/admin/me')).status, 403);
  fixture('set-test-role', { id: created.admin_id, role: 'admin' });
  assert.equal((await post('/api/v1/admin/logout')).status, 204);
  assert.equal((await request('/api/v1/admin/me')).status, 401);
  const replay = await nativeFetch(base + '/api/v1/admin/me', { headers: { Origin: frontendOrigin, Accept: 'application/json', Cookie: oldCookie } });
  assert.equal(replay.status, 401);
  console.log('PASS real HTTP/MySQL: Login, invalid password, non-Admin refusal, session persistence, CSRF, CORS, HttpOnly, Logout and rejected session replay');

  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: frontendOrigin });
  globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.localStorage = dom.window.localStorage;
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = () => {};
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  globalThis.fetch = async (url, options) => {
    assert.equal(new URL(url).origin, base);
    return request(new URL(url).pathname, options);
  };
  const { createRoot } = await import('react-dom/client');
  const { MemoryRouter, useLocation } = await import('react-router-dom');
  vite = await createServer({ root: path.dirname(backend.slice(0, -1)), server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] }, define: { 'import.meta.env.VITE_ADMIN_API_BASE_URL': JSON.stringify(`http://127.0.0.1:${port}`) } });
  const { default: App } = await vite.ssrLoadModule('/src/App.jsx');
  function Location() { return React.createElement('output', { id: 'location' }, useLocation().pathname); }
  async function render(route) {
    if (root) await act(async () => root.unmount());
    root = createRoot(document.getElementById('root'));
    await act(async () => root.render(React.createElement(MemoryRouter, { initialEntries: [route] }, React.createElement(App), React.createElement(Location))));
  }
  async function until(predicate) {
    for (let attempt = 0; attempt < 300; attempt++) {
      await act(async () => delay(25));
      if (predicate()) return;
    }
    throw new Error('React did not reach the expected authentication state.');
  }
  await render('/admin/dashboard');
  await until(() => document.getElementById('admin-email'));
  assert.equal(document.getElementById('location').textContent, '/admin/login');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    for (const [id, value] of [['admin-email', email], ['admin-password', password]]) {
      const input = document.getElementById(id); setter.call(input, value);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    }
  });
  await act(async () => document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  await until(() => document.getElementById('location').textContent === '/admin/dashboard' && document.querySelector('aside'));
  await render('/admin/dashboard');
  await until(() => document.querySelector('aside'));
  assert.equal(document.getElementById('location').textContent, '/admin/dashboard');
  const logout = [...document.querySelectorAll('button')].find(button => button.textContent === 'تسجيل الخروج');
  assert(logout);
  await act(async () => logout.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
  await until(() => document.getElementById('admin-email'));
  assert.equal((await request('/api/v1/admin/me')).status, 401);
  assert(!JSON.stringify({ ...localStorage }).includes(password));
  console.log('PASS real React-to-Laravel-to-MariaDB: guest redirect, Login, Dashboard, reload persistence and Logout');

  let limited = false;
  for (let attempt = 0; attempt < 6; attempt++) {
    const response = await post('/api/v1/admin/login', { email, password: randomBytes(24).toString('hex') });
    if (response.status === 429) { assert(response.headers.has('retry-after')); limited = true; break; }
    assert.equal(response.status, 401);
  }
  assert(limited, 'Login rate limiting must return 429.');
  console.log('PASS real HTTP rate limiting');
  console.log(`PASS integration completed; isolated database retained without deletions: ${database}`);
} finally {
  globalThis.fetch = nativeFetch;
  if (root) await act(async () => root.unmount());
  if (vite) await vite.close();
  if (dom) dom.window.close();
  server.kill();
}

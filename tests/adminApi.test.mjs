import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAdminApiOrigin } from '../src/services/adminApi.js';

test('local SPA and API share the hostname while preserving the configured port', () => {
  assert.equal(resolveAdminApiOrigin('http://127.0.0.1:8000', { development: true, hostname: 'localhost' }), 'http://localhost:8000');
  assert.equal(resolveAdminApiOrigin('http://localhost:8000', { development: true, hostname: '127.0.0.1' }), 'http://127.0.0.1:8000');
  assert.equal(resolveAdminApiOrigin('http://127.0.0.1:8000', { development: true, hostname: '127.0.0.1' }), 'http://127.0.0.1:8000');
});

test('production origins and non-loopback origins are never rewritten', () => {
  assert.equal(resolveAdminApiOrigin('http://127.0.0.1:8000', { development: false, hostname: 'localhost' }), 'http://127.0.0.1:8000');
  assert.equal(resolveAdminApiOrigin('https://api.example.test', { development: true, hostname: 'localhost' }), 'https://api.example.test');
  assert.equal(resolveAdminApiOrigin('http://127.0.0.1:8000', { development: true, hostname: 'untrusted.example' }), 'http://127.0.0.1:8000');
});

test('URLs containing credentials, paths, query parameters, fragments or unsupported protocols remain rejected', () => {
  for (const origin of ['http://user:secret@example.test', 'http://127.0.0.1:8000/path', 'http://127.0.0.1:8000/?key=x', 'http://127.0.0.1:8000/#x', 'file:///tmp', 'invalid']) {
    assert.throws(() => resolveAdminApiOrigin(origin, { development: true, hostname: 'localhost' }));
  }
});

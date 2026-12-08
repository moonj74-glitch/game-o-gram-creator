import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/index.js';
import { loadConfig, checkConfig } from '../server/config.js';
import { clientAddress } from '../server/http-util.js';
import { DETAILS } from './helpers.js';

const CODE = 'pickle-parade-42';
let app;
let base;
before(async () => {
  app = await createApp(loadConfig({ MOCK_DELAY_MS: '0', PLAYTEST_CODE: CODE }), { log: () => {} });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});
after(() => new Promise((r) => app.server.close(r)));

const get = (path, cookie) => fetch(base + path, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const enter = (code, headers = {}) => fetch(base + '/access', {
  method: 'POST', redirect: 'manual',
  headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
  body: new URLSearchParams({ code }).toString()
});

test('without the code, pages send you to the sign-in page and the API is locked', async () => {
  const home = await get('/');
  assert.equal(home.status, 303);
  assert.equal(home.headers.get('location'), '/access.html');
  assert.equal(home.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal((await get('/app.js')).status, 303);
  const api = await fetch(base + '/api/story', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ details: DETAILS }) });
  assert.equal(api.status, 401);
  assert.equal((await api.json()).error.code, 'playtest_locked');
});

test('sign-in page, its stylesheet, privacy page, robots and health stay open', async () => {
  for (const p of ['/access.html', '/styles.css', '/privacy.html', '/robots.txt', '/api/health']) assert.equal((await get(p)).status, 200, p);
});

test('the right code sets an HttpOnly pass cookie that opens the site', async () => {
  const res = await enter(`  ${CODE} `);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/');
  const cookie = res.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.ok(!cookie.includes(CODE), 'cookie never holds the code');
  const pass = cookie.split(';')[0];
  assert.equal((await get('/', pass)).status, 200);
  const story = await fetch(base + '/api/story', { method: 'POST', headers: { 'content-type': 'application/json', cookie: pass }, body: JSON.stringify({ details: DETAILS }) });
  assert.equal(story.status, 200);
});

test('a wrong code or a forged cookie does not get in', async () => {
  const res = await enter('nope');
  assert.equal(res.headers.get('location'), '/access.html?wrong=1');
  assert.equal(res.headers.get('set-cookie'), null);
  assert.equal((await get('/', 'gog_pass=forged')).status, 303);
});

test('a code sent from another site is refused', async () => {
  assert.equal((await enter(CODE, { origin: 'https://evil.example' })).status, 403);
});

test('guessing is limited: after 5 wrong tries even the right code waits', async () => {
  const a = await createApp(loadConfig({ MOCK_DELAY_MS: '0', PLAYTEST_CODE: CODE }), { log: () => {} });
  await new Promise((r) => a.server.listen(0, '127.0.0.1', r));
  const b = `http://127.0.0.1:${a.server.address().port}`;
  const send = (code) => fetch(b + '/access', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `code=${encodeURIComponent(code)}` });
  try {
    for (let i = 0; i < 5; i += 1) assert.equal((await send('wrong' + i)).headers.get('location'), '/access.html?wrong=1');
    assert.equal((await send(CODE)).headers.get('location'), '/access.html?wait=1');
  } finally { await new Promise((r) => a.server.close(r)); }
});

test('the pass cookie is marked Secure when HTTPS is on', async () => {
  const a = await createApp(loadConfig({ MOCK_DELAY_MS: '0', PLAYTEST_CODE: CODE, HSTS: '1' }), { log: () => {} });
  await new Promise((r) => a.server.listen(0, '127.0.0.1', r));
  try {
    const res = await fetch(`http://127.0.0.1:${a.server.address().port}/access`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `code=${CODE}` });
    assert.match(res.headers.get('set-cookie'), /; Secure/);
  } finally { await new Promise((r) => a.server.close(r)); }
});

test('a short playtest code is refused at startup; no code means an open site', () => {
  assert.throws(() => checkConfig(loadConfig({ PLAYTEST_CODE: 'abc' })), /at least 8/);
  assert.equal(checkConfig(loadConfig({})), true);
});

test('behind a proxy, the address the proxy added is used, not one the visitor typed', () => {
  const req = (xff) => ({ headers: { 'x-forwarded-for': xff }, socket: { remoteAddress: '10.0.0.1' } });
  assert.equal(clientAddress(req('6.6.6.6, 203.0.113.5'), true, 1), '203.0.113.5');
  assert.equal(clientAddress(req('6.6.6.6, 203.0.113.5, 198.51.100.2'), true, 2), '203.0.113.5');
  assert.equal(clientAddress(req('6.6.6.6'), false), '10.0.0.1');
});

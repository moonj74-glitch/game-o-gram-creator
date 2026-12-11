import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/index.js';
import { loadConfig } from '../server/config.js';
import { createClientKeyer } from '../server/limits/rate-limit.js';
import { addressKind, proxyReport } from '../server/proxy-check.js';

test('address kinds', () => {
  const cases = {
    '203.0.113.9': 'public', '8.8.8.8': 'public', '10.1.2.3': 'private', '172.16.0.1': 'private',
    '172.32.0.1': 'public', '192.168.1.5': 'private', '100.64.0.1': 'shared', '127.0.0.1': 'loopback',
    '169.254.1.1': 'link-local', '0.0.0.0': 'reserved', '::1': 'loopback', '::ffff:10.0.0.1': 'private',
    '::ffff:203.0.113.9': 'public', 'fd00::1': 'private', 'fe80::1%eth0': 'link-local',
    '2001:db8::1': 'public', 'ff02::1': 'reserved', 'hello': 'not an address', '': 'not an address'
  };
  for (const [ip, kind] of Object.entries(cases)) assert.equal(addressKind(ip), kind, ip);
});

const fakeReq = (xff, remote = '10.0.0.7') => ({ headers: xff === undefined ? {} : { 'x-forwarded-for': xff }, socket: { remoteAddress: remote } });
const key = createClientKeyer(() => Date.UTC(2026, 11, 11));

test('report picks the proxy-added entry and never shows an address', () => {
  const r = proxyReport(fakeReq('198.51.100.1, 203.0.113.9'), { trustProxy: true, hops: 1 }, key);
  assert.equal(r.forwardedEntries, 2);
  assert.deepEqual(r.forwardedKinds, ['public', 'public']);
  assert.equal(r.usedKind, 'public');
  assert.match(r.verdict, /^Looks right/);
  assert.equal(r.visitorTag.length, 6);
  const text = JSON.stringify(r);
  for (const ip of ['198.51.100.1', '203.0.113.9', '10.0.0.7']) assert.ok(!text.includes(ip), ip);
  // A fake entry typed by the visitor on the left doesn't change their tag.
  const spoofed = proxyReport(fakeReq('1.2.3.4, 198.51.100.1, 203.0.113.9'), { trustProxy: true, hops: 1 }, key);
  assert.equal(spoofed.visitorTag, r.visitorTag);
});

test('report explains the common mistakes', () => {
  assert.match(proxyReport(fakeReq('203.0.113.9'), { trustProxy: false, hops: 1 }, key).verdict, /TRUST_PROXY is off/);
  assert.match(proxyReport(fakeReq(undefined), { trustProxy: true, hops: 1 }, key).verdict, /no forwarded address arrived/);
  assert.match(proxyReport(fakeReq('203.0.113.9'), { trustProxy: true, hops: 2 }, key).verdict, /Lower TRUST_PROXY_HOPS/);
  assert.match(proxyReport(fakeReq('203.0.113.9, 10.4.4.4'), { trustProxy: true, hops: 1 }, key).verdict, /TRUST_PROXY_HOPS=2/);
  assert.match(proxyReport(fakeReq(undefined, '127.0.0.1'), { trustProxy: false, hops: 1 }, key).verdict, /own computer/);
});

async function start(env) {
  const app = await createApp(loadConfig({ MOCK_DELAY_MS: '0', ...env }), { log: () => {} });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${app.server.address().port}`, close: () => new Promise((r) => app.server.close(r)) };
}

test('GET /api/proxy-check works, stays behind the playtest code and is rate limited', async () => {
  const open = await start({ TRUST_PROXY: '1' });
  try {
    const res = await fetch(open.base + '/api/proxy-check', { headers: { 'x-forwarded-for': '203.0.113.50' } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = await res.json();
    assert.equal(body.usedKind, 'public');
    assert.ok(!JSON.stringify(body).includes('203.0.113.50'));
    let last;
    for (let i = 0; i < 21; i++) last = await fetch(open.base + '/api/proxy-check', { headers: { 'x-forwarded-for': '203.0.113.51' } });
    assert.equal(last.status, 429);
    assert.equal((await fetch(open.base + '/api/proxy-check', { method: 'POST' })).status, 404);
  } finally { await open.close(); }

  const locked = await start({ PLAYTEST_CODE: 'pickle-parade-42' });
  try {
    const res = await fetch(locked.base + '/api/proxy-check');
    assert.equal(res.status, 401);
  } finally { await locked.close(); }
});

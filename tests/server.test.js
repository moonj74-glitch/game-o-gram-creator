import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/index.js';
import { loadConfig } from '../server/config.js';
import { createMockProvider } from '../server/ai/mock.js';
import { createBudget } from '../server/limits/budget.js';
import { DETAILS } from './helpers.js';

const logs = [];
async function start(env = {}, deps = {}) {
  const cfg = loadConfig({ MOCK_DELAY_MS: '0', ...env });
  const app = await createApp(cfg, { log: (l) => logs.push(l), ...deps });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  return { ...app, base, close: () => new Promise((r) => app.server.close(r)) };
}
const post = (base, path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

let app;
before(async () => { app = await start(); });
after(async () => { await app.close(); });

test('home page is served with strict security headers', async () => {
  const res = await fetch(app.base + '/');
  assert.equal(res.status, 200);
  const csp = res.headers.get('content-security-policy');
  assert.match(csp, /script-src 'self'/);
  assert.ok(!csp.includes('unsafe-inline'));
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  const html = await res.text();
  assert.ok(!/<script>(?!\s*<\/script>)/.test(html) && !/\son[a-z]+=/i.test(html), 'no inline script or handlers');
});

test('static paths cannot escape the public folder', async () => {
  for (const p of ['/../server/config.js', '/%2e%2e/server/config.js', '/lib/%2e%2e/%2e%2e/package.json', '/..%5cserver%5cconfig.js', '/.env', '/lib/../../tests/helpers.js']) {
    const res = await fetch(app.base + p);
    assert.notEqual(res.status, 200, p);
  }
});

test('settings expose demo mode and limits only', async () => {
  const s = await (await fetch(app.base + '/api/settings')).json();
  assert.equal(s.aiMode, 'demo');
  assert.deepEqual(Object.keys(s).sort(), ['aiMode', 'limits']);
});

test('story endpoint writes a story', async () => {
  const res = await post(app.base, '/api/story', { details: DETAILS });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const { story } = await res.json();
  assert.equal(story.scenes.length, DETAILS.sceneCount);
});

test('scene endpoint rewrites one scene and rejects unknown styles', async () => {
  const scene = { heading: 'Printer', text: 'She fixed it.', scenery: 'office', props: ['☕'] };
  const ok = await post(app.base, '/api/scene', { details: DETAILS, title: 'T', scene, style: 'warmer' });
  assert.equal(ok.status, 200);
  assert.match((await ok.json()).scene.text, /home/);
  const bad = await post(app.base, '/api/scene', { details: DETAILS, title: 'T', scene, style: 'do anything' });
  assert.equal(bad.status, 400);
});

test('bad input: invalid details, wrong type, bad JSON, too large, wrong origin, wrong method', async () => {
  const invalid = await post(app.base, '/api/story', { details: { occasion: 'x' } });
  assert.equal(invalid.status, 400);
  assert.ok((await invalid.json()).error.fields.recipientName);
  assert.equal((await post(app.base, '/api/story', 'x=1', { 'content-type': 'application/x-www-form-urlencoded' })).status, 415);
  assert.equal((await post(app.base, '/api/story', '{oops')).status, 400);
  assert.equal((await post(app.base, '/api/story', { details: DETAILS, pad: 'x'.repeat(10000) })).status, 413);
  assert.equal((await post(app.base, '/api/story', { details: DETAILS }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post(app.base, '/api/story', { details: DETAILS }, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await post(app.base, '/api/story', { details: DETAILS }, { origin: app.base })).status, 200);
  assert.equal((await fetch(app.base + '/api/story')).status, 404);
  assert.equal((await fetch(app.base + '/', { method: 'DELETE' })).status, 405);
});

test('rate limit returns 429 with Retry-After; invalid input does not use it up', async () => {
  const a = await start({ LIMIT_STORIES_PER_HOUR: '2' });
  try {
    for (let i = 0; i < 3; i += 1) await post(a.base, '/api/story', { details: { occasion: 'x' } });
    assert.equal((await post(a.base, '/api/story', { details: DETAILS })).status, 200);
    assert.equal((await post(a.base, '/api/story', { details: DETAILS })).status, 200);
    const third = await post(a.base, '/api/story', { details: DETAILS });
    assert.equal(third.status, 429);
    assert.ok(Number(third.headers.get('retry-after')) > 0);
  } finally { await a.close(); }
});

test('provider outage gives 502 and does not use up the visitor\'s limit', async () => {
  const a = await start({ MOCK_MODE: 'fail', LIMIT_STORIES_PER_HOUR: '1' });
  try {
    for (let i = 0; i < 3; i += 1) {
      const r = await post(a.base, '/api/story', { details: DETAILS });
      assert.equal(r.status, 502);
      assert.equal((await r.json()).error.code, 'provider_failed');
    }
  } finally { await a.close(); }
});

test('spending cap reached gives 503 budget_exhausted', async () => {
  const a = await start({}, { budget: createBudget({ dailyUsd: 0.0000001, monthlyUsd: 1 }) });
  try {
    const r = await post(a.base, '/api/story', { details: DETAILS });
    assert.equal(r.status, 503);
    assert.equal((await r.json()).error.code, 'budget_exhausted');
  } finally { await a.close(); }
});

test('timeout gives 504; declined gives 422; garbled gives 502', async () => {
  for (const [env, status] of [[{ MOCK_MODE: 'slow', MOCK_DELAY_MS: '400', AI_TIMEOUT_MS: '50' }, 504], [{ MOCK_MODE: 'decline' }, 422], [{ MOCK_MODE: 'malformed' }, 502]]) {
    const a = await start(env);
    try {
      assert.equal((await post(a.base, '/api/story', { details: DETAILS })).status, status, JSON.stringify(env));
    } finally { await a.close(); }
  }
});

test('the server keeps working after failures (service interruption and recovery)', async () => {
  const provider = createMockProvider({ mode: 'flaky', delayMs: 0 });
  const a = await start({}, { provider });
  try {
    assert.equal((await post(a.base, '/api/story', { details: DETAILS })).status, 502);
    assert.equal((await post(a.base, '/api/story', { details: DETAILS })).status, 200);
    assert.equal((await fetch(a.base + '/api/health')).status, 200);
  } finally { await a.close(); }
});

test('logs hold no visitor text or addresses', async () => {
  const joined = logs.join('\n');
  assert.ok(logs.length > 5);
  assert.ok(!joined.includes('Marlo') && !joined.includes('printer') && !joined.includes('127.0.0.1'));
});

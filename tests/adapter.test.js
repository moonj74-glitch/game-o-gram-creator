import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAiService, createProvider, AiError } from '../server/ai/adapter.js';
import { createMockProvider } from '../server/ai/mock.js';
import { createAnthropicProvider } from '../server/ai/anthropic.js';
import { createBudget } from '../server/limits/budget.js';
import { validateDetails } from '../public/lib/rules.js';
import { DETAILS, mockCfg } from './helpers.js';

const details = validateDetails(DETAILS).value;
const budget = () => createBudget({ dailyUsd: 1, monthlyUsd: 10 });
const service = (mode, extra = {}) => {
  const aiCfg = mockCfg({ mockMode: mode, ...extra });
  return createAiService({ provider: createMockProvider({ mode, delayMs: aiCfg.mockDelayMs }), aiCfg, budget: extra.budget || budget() });
};

test('simulated writer returns a valid story with the requested scene count', async () => {
  const story = await service('ok').writeStory(details);
  assert.equal(story.scenes.length, details.sceneCount);
  assert.match(story.title, /Marlo/);
  assert.ok(story.finale.message);
});

test('scene rewrite returns one checked scene', async () => {
  const s = await service('ok').rewriteScene(details, 'T', { heading: 'Printer', text: 'She fixed it.', scenery: 'office', props: [] }, 'bigger');
  assert.match(s.text, /Fireworks/);
});

for (const [mode, code] of [['fail', 'provider_failed'], ['malformed', 'bad_output'], ['bad-shape', 'bad_output'], ['decline', 'declined']]) {
  test(`mode ${mode} gives ${code}`, async () => {
    await assert.rejects(service(mode).writeStory(details), (e) => e instanceof AiError && e.code === code);
  });
}

test('flaky provider: a retry after an outage succeeds', async () => {
  const s = service('flaky');
  await assert.rejects(s.writeStory(details), { code: 'provider_failed' });
  const story = await s.writeStory(details);
  assert.ok(story.title);
});

test('a slow provider is cut off by the timeout and the reservation is charged', async () => {
  const b = budget();
  const s = service('slow', { mockDelayMs: 500, timeoutMs: 60, budget: b });
  await assert.rejects(s.writeStory(details), { code: 'timeout' });
  assert.ok(b.snapshot().dayUsd > 0, 'timeout counts against the cap');
  assert.equal(b.snapshot().reservedUsd, 0);
});

test('an outage costs nothing against the cap', async () => {
  const b = budget();
  await assert.rejects(service('fail', { budget: b }).writeStory(details));
  assert.equal(b.snapshot().dayUsd, 0);
});

test('spending cap stops calls before they reach the provider', async () => {
  const b = createBudget({ dailyUsd: 0.000001, monthlyUsd: 10 });
  const provider = createMockProvider({ mode: 'ok', delayMs: 0 });
  const s = createAiService({ provider, aiCfg: mockCfg(), budget: b });
  await assert.rejects(s.writeStory(details), { code: 'budget_exhausted' });
  assert.equal(provider.calls(), 0);
});

test('concurrency cap answers busy instead of queueing', async () => {
  const s = service('slow', { mockDelayMs: 100, maxConcurrent: 1 });
  const first = s.writeStory(details);
  await assert.rejects(s.writeStory(details), { code: 'busy' });
  await first;
});

test('real cost is settled from the usage report', async () => {
  const b = budget();
  await service('ok', { budget: b }).writeStory(details);
  const spent = b.snapshot().dayUsd;
  assert.ok(spent > 0 && spent < 0.01, `spent ${spent}`);
});

test('createProvider picks the simulated writer by default', async () => {
  const p = await createProvider(mockCfg());
  assert.equal(p.name, 'mock');
});

// ---- live provider, against a fake client (no network, no key) ----
function fakeClient(reply) {
  const calls = [];
  return {
    calls,
    messages: { create: async (params, opts) => { calls.push({ params, opts }); if (reply instanceof Error) throw reply; return reply; } }
  };
}

test('live provider sends no tools, a fixed system prompt and a JSON schema', async () => {
  const story = JSON.stringify({ declined: false, title: 'T', scenes: [1, 2, 3].map((n) => ({ heading: 'h' + n, text: 't' + n, scenery: 'park', props: [] })), finale: { buttonLabel: 'Go', message: 'Yay' } });
  const client = fakeClient({ stop_reason: 'end_turn', content: [{ type: 'text', text: story }], usage: { input_tokens: 900, output_tokens: 400 } });
  const provider = await createAnthropicProvider({ apiKey: 'unused', model: 'test-model', client });
  const b = budget();
  const s = createAiService({ provider, aiCfg: mockCfg({ provider: 'anthropic', priceInPerMTok: 1, priceOutPerMTok: 5 }), budget: b });
  const out = await s.writeStory(details);
  assert.equal(out.title, 'T');
  const { params, opts } = client.calls[0];
  assert.equal(params.tools, undefined);
  assert.equal(params.model, 'test-model');
  assert.equal(params.output_config.format.type, 'json_schema');
  assert.ok(opts.signal, 'request can be cancelled');
  assert.ok(Math.abs(b.snapshot().dayUsd - (900 * 1 + 400 * 5) / 1e6) < 1e-12);
});

test('live provider: refusal becomes declined, max_tokens becomes bad_output, errors are classified', async () => {
  const mk = async (reply) => createAiService({ provider: await createAnthropicProvider({ client: fakeClient(reply), model: 'm' }), aiCfg: mockCfg(), budget: budget() });
  await assert.rejects((await mk({ stop_reason: 'refusal', content: [], usage: { input_tokens: 1, output_tokens: 1 } })).writeStory(details), { code: 'declined' });
  await assert.rejects((await mk({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"title":' }], usage: { input_tokens: 1, output_tokens: 1400 } })).writeStory(details), { code: 'bad_output' });
  await assert.rejects((await mk(Object.assign(new Error('x'), { code: 'provider_config' }))).writeStory(details), { code: 'provider_config' });
  await assert.rejects((await mk(new Error('network'))).writeStory(details), { code: 'provider_failed' });
});

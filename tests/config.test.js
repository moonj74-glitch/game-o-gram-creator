import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, checkConfig, publicSettings } from '../server/config.js';

test('defaults are the free simulated writer, bound to localhost', () => {
  const cfg = loadConfig({});
  assert.equal(cfg.ai.provider, 'mock');
  assert.equal(cfg.host, '127.0.0.1');
  assert.equal(checkConfig(cfg), true);
});

test('a paid provider is refused until every guard is set', () => {
  const cfg = loadConfig({ AI_PROVIDER: 'anthropic' });
  assert.throws(() => checkConfig(cfg), (e) => e.problems.length >= 5 && /ALLOW_LIVE_AI/.test(e.message) && /AI_MODEL/.test(e.message));
  const full = loadConfig({
    AI_PROVIDER: 'anthropic', ALLOW_LIVE_AI: 'yes', AI_API_KEY: 'test-key', AI_MODEL: 'some-model',
    AI_PRICE_IN_PER_MTOK: '1', AI_PRICE_OUT_PER_MTOK: '5', BUDGET_DAILY_USD: '1', BUDGET_MONTHLY_USD: '10', BUDGET_FILE: '/tmp/x.json'
  });
  assert.equal(checkConfig(full), true);
});

test('a zero budget is refused for a paid provider', () => {
  const cfg = loadConfig({ AI_PROVIDER: 'anthropic', ALLOW_LIVE_AI: 'yes', AI_API_KEY: 'k', AI_MODEL: 'm', AI_PRICE_IN_PER_MTOK: '1', AI_PRICE_OUT_PER_MTOK: '5', BUDGET_DAILY_USD: '0', BUDGET_FILE: '/tmp/x' });
  assert.throws(() => checkConfig(cfg), /above zero/);
});

test('settings sent to the browser hold no key, model or price', () => {
  const cfg = loadConfig({ AI_PROVIDER: 'anthropic', AI_API_KEY: 'secret-value', AI_MODEL: 'some-model' });
  const s = JSON.stringify(publicSettings(cfg));
  assert.ok(!s.includes('secret-value') && !s.includes('some-model') && !/price/i.test(s));
});

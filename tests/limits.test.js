import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRateLimiter, createClientKeyer, HOUR, DAY } from '../server/limits/rate-limit.js';
import { createBudget, costUsd, estimateTokens } from '../server/limits/budget.js';

test('rate limiter blocks past the limit and says when to retry', () => {
  let t = 0;
  const rl = createRateLimiter(() => t);
  const rules = [{ name: 'hour', windowMs: HOUR, max: 2 }];
  assert.equal(rl.take('a', rules).ok, true);
  assert.equal(rl.take('a', rules).ok, true);
  const no = rl.take('a', rules);
  assert.equal(no.ok, false);
  assert.equal(no.rule, 'hour');
  assert.equal(no.retryAfterSec, 3600);
  assert.equal(rl.take('b', rules).ok, true, 'other visitors are unaffected');
  t = HOUR + 1;
  assert.equal(rl.take('a', rules).ok, true, 'window slides');
});

test('a blocked request does not use up the other rules', () => {
  const rl = createRateLimiter(() => 0);
  const rules = [{ name: 'min', windowMs: 60000, max: 10 }, { name: 'day', windowMs: DAY, max: 1 }];
  rl.take('a', rules);
  rl.take('a', rules);
  rl.take('a', rules);
  rl.refund('a', ['day']);
  assert.equal(rl.take('a', rules).ok, true);
});

test('refund gives back a hit; sweep forgets idle visitors', () => {
  let t = 0;
  const rl = createRateLimiter(() => t);
  const rules = [{ name: 'd', windowMs: DAY, max: 1 }];
  rl.take('a', rules);
  rl.refund('a', ['d']);
  assert.equal(rl.take('a', rules).ok, true);
  t = 2 * DAY;
  assert.equal(rl.sweep(), 0);
});

test('client keys are hashed, stable within a day and change the next day', () => {
  let t = Date.UTC(2026, 0, 1, 12);
  const key = createClientKeyer(() => t);
  const a = key('203.0.113.9');
  assert.equal(a, key('203.0.113.9'));
  assert.notEqual(a, key('203.0.113.10'));
  assert.ok(!a.includes('203'));
  t += DAY;
  assert.notEqual(a, key('203.0.113.9'));
});

test('cost math', () => {
  assert.equal(costUsd(1_000_000, 1_000_000, { inPerMTok: 0.1, outPerMTok: 0.5 }), 0.6);
  assert.ok(estimateTokens('abc') >= 1);
});

test('budget refuses past the daily cap and counts reservations in flight', () => {
  const b = createBudget({ dailyUsd: 1, monthlyUsd: 10, now: () => Date.UTC(2026, 0, 5) });
  const r1 = b.reserve(0.6);
  assert.equal(r1.ok, true);
  assert.equal(b.reserve(0.6).reason, 'daily_cap', 'in-flight reservation counts');
  b.settle(r1.reservation, 0.2);
  assert.equal(b.reserve(0.6).ok, true, 'settling to the real cost frees the rest');
});

test('budget monthly cap and day rollover', () => {
  let t = Date.UTC(2026, 0, 5);
  const b = createBudget({ dailyUsd: 5, monthlyUsd: 6, now: () => t });
  b.settle(b.reserve(4).reservation, 4);
  t += DAY;
  assert.equal(b.reserve(1).ok, true, 'new day');
  assert.equal(b.reserve(3).reason, 'monthly_cap');
  t = Date.UTC(2026, 1, 1);
  assert.equal(b.snapshot().monthUsd, 0, 'new month');
});

test('a failed call that never charged costs nothing; unknown cost charges the reservation', () => {
  const b = createBudget({ dailyUsd: 1, monthlyUsd: 10 });
  b.settle(b.reserve(0.5).reservation, 0);
  assert.equal(b.snapshot().dayUsd, 0);
  b.settle(b.reserve(0.5).reservation, NaN);
  assert.equal(b.snapshot().dayUsd, 0.5);
});

test('budget survives a restart through its ledger file, and a corrupt ledger is not fatal', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gog-'));
  const file = join(dir, 'ledger.json');
  const now = () => Date.UTC(2026, 0, 5);
  const b1 = createBudget({ dailyUsd: 1, monthlyUsd: 10, file, now });
  b1.settle(b1.reserve(0.9).reservation, 0.9);
  assert.ok(existsSync(file));
  assert.ok(!readFileSync(file, 'utf8').includes('203.'), 'ledger holds totals only');
  const b2 = createBudget({ dailyUsd: 1, monthlyUsd: 10, file, now });
  assert.equal(b2.reserve(0.2).reason, 'daily_cap');
  writeFileSync(file, '{not json');
  const b3 = createBudget({ dailyUsd: 1, monthlyUsd: 10, file, now });
  assert.equal(b3.reserve(0.2).ok, true);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBudget, estimateTokens, FRAMING_TOKENS } from '../server/limits/budget.js';

test('input estimate never falls below the UTF-8 byte count', () => {
  assert.equal(estimateTokens(''), FRAMING_TOKENS);
  assert.equal(estimateTokens('abc'), 3 + FRAMING_TOKENS);
  // Emoji and non-English text: 4 and 3 bytes a character.
  const emoji = '\u{1F382}'.repeat(50);
  assert.ok(estimateTokens(emoji) >= 200 + FRAMING_TOKENS);
  const kanji = '誕生日'.repeat(20);
  assert.ok(estimateTokens(kanji) >= 180 + FRAMING_TOKENS);
});

test('a reservation still running at a restart is counted as spent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gog-budget-'));
  const file = join(dir, 'ledger.json');
  const now = () => Date.UTC(2026, 11, 11, 2);
  const a = createBudget({ dailyUsd: 1, monthlyUsd: 10, file, now });
  const r = a.reserve(0.4);
  assert.equal(r.ok, true);
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(saved.pendingUsd, 0.4, 'the reservation is written down before the call runs');
  // The server dies before settling. A new server must not hand out that $0.40 again.
  const b = createBudget({ dailyUsd: 1, monthlyUsd: 10, file, now });
  assert.equal(b.snapshot().dayUsd, 0.4);
  assert.equal(b.snapshot().monthUsd, 0.4);
  assert.equal(b.reserve(0.7).ok, false, 'only $0.60 is left today');
  assert.equal(b.reserve(0.6).ok, true);
  // And it is counted once, not again on the next restart.
  const after = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(after.dayUsd, 0.4);
  assert.equal(after.pendingUsd, 0.6);
});

test('a settled call leaves nothing pending in the ledger', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gog-budget-'));
  const file = join(dir, 'ledger.json');
  const b = createBudget({ dailyUsd: 1, monthlyUsd: 10, file, now: () => Date.UTC(2026, 11, 11) });
  const r = b.reserve(0.2);
  b.settle(r.reservation, 0.05);
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(saved.pendingUsd, 0);
  assert.equal(saved.dayUsd, 0.05);
  const again = createBudget({ dailyUsd: 1, monthlyUsd: 10, file, now: () => Date.UTC(2026, 11, 11) });
  assert.equal(again.snapshot().dayUsd, 0.05);
});

test('an older ledger without pending money still loads', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gog-budget-'));
  const file = join(dir, 'ledger.json');
  writeFileSync(file, JSON.stringify({ day: '2026-12-11', month: '2026-12', dayUsd: 0.25, monthUsd: 3, calls: 9 }));
  const b = createBudget({ dailyUsd: 1, monthlyUsd: 10, file, now: () => Date.UTC(2026, 11, 11, 5) });
  assert.equal(b.snapshot().dayUsd, 0.25);
  assert.equal(b.snapshot().monthUsd, 3);
  assert.equal(b.snapshot().reservedUsd, 0);
});

test('negative or broken pending money is ignored', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gog-budget-'));
  const file = join(dir, 'ledger.json');
  writeFileSync(file, JSON.stringify({ day: '2026-12-11', month: '2026-12', dayUsd: 0.1, monthUsd: 0.1, calls: 1, pendingUsd: -5 }));
  const b = createBudget({ dailyUsd: 1, monthlyUsd: 10, file, now: () => Date.UTC(2026, 11, 11, 5) });
  assert.equal(b.snapshot().dayUsd, 0.1);
});

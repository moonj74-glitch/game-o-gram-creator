import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// Whole-site spending guard.
//
// Before each AI call we reserve the worst case (estimated input tokens plus
// the full max_tokens of output). If that would cross the daily or monthly
// cap, the call is refused. After the call we settle to the real usage the
// provider reported. The ledger holds totals and dates only: no visitor data.

// Upper bound on the input tokens a prompt can use. Tokenizers spend at least
// one byte of UTF-8 per token, so the byte count can't be beaten, even for
// emoji or non-English text (where the old 3-characters-a-token guess fell
// short). The extra covers the provider's own framing around the messages
// and the output format. Real usage is settled after each call, so this only
// decides how much is held back while a call runs.
export const FRAMING_TOKENS = 300;
export function estimateTokens(text) {
  return Buffer.byteLength(String(text || ''), 'utf8') + FRAMING_TOKENS;
}

export function costUsd(inputTokens, outputTokens, prices) {
  return (inputTokens * prices.inPerMTok + outputTokens * prices.outPerMTok) / 1e6;
}

export function createBudget({ dailyUsd, monthlyUsd, file = '', now = () => Date.now() }) {
  const empty = () => ({ day: '', month: '', dayUsd: 0, monthUsd: 0, reservedUsd: 0, calls: 0 });
  let state = empty();
  let persistLater = false;

  if (file) {
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8'));
      if (saved && typeof saved === 'object') {
        const loaded = pick(saved);
        // Calls that were still running when the server stopped may have been
        // billed. Count what they had reserved as spent, so a crash or restart
        // can't hand that money out a second time.
        const unsettled = loaded.pendingUsd;
        state = { ...empty(), ...loaded, reservedUsd: 0 };
        state.dayUsd += unsettled;
        state.monthUsd += unsettled;
        delete state.pendingUsd;
        if (unsettled > 0) persistLater = true;
      }
    } catch {
      // Missing or unreadable ledger: start from zero, but never crash.
    }
  }

  function pick(o) {
    const out = {};
    for (const k of ['day', 'month', 'dayUsd', 'monthUsd', 'calls', 'pendingUsd']) {
      if (k === 'day' || k === 'month') out[k] = typeof o[k] === 'string' ? o[k] : '';
      else out[k] = Number.isFinite(o[k]) && o[k] >= 0 ? o[k] : 0;
    }
    return out;
  }

  function roll() {
    const iso = new Date(now()).toISOString();
    const day = iso.slice(0, 10);
    const month = iso.slice(0, 7);
    if (state.month !== month) { state.month = month; state.monthUsd = 0; }
    if (state.day !== day) { state.day = day; state.dayUsd = 0; }
  }

  function persist() {
    if (!file) return;
    try {
      mkdirSync(dirname(file), { recursive: true });
      const tmp = file + '.tmp';
      writeFileSync(tmp, JSON.stringify(pick({ ...state, pendingUsd: state.reservedUsd })));
      renameSync(tmp, file);
    } catch {
      // A failed write must not take the site down; the in-memory cap still holds.
    }
  }

  // Returns { ok, reservation } or { ok:false, reason }.
  function reserve(usd) {
    roll();
    const pending = state.reservedUsd + usd;
    if (state.dayUsd + pending > dailyUsd) return { ok: false, reason: 'daily_cap' };
    if (state.monthUsd + pending > monthlyUsd) return { ok: false, reason: 'monthly_cap' };
    state.reservedUsd += usd;
    persist();
    return { ok: true, reservation: { usd } };
  }

  // actualUsd: what the provider's usage says the call cost. If the call
  // failed before the provider charged anything, pass 0.
  function settle(reservation, actualUsd) {
    roll();
    state.reservedUsd = Math.max(0, state.reservedUsd - reservation.usd);
    const spent = Math.max(0, Number.isFinite(actualUsd) ? actualUsd : reservation.usd);
    state.dayUsd += spent;
    state.monthUsd += spent;
    state.calls += 1;
    persist();
  }

  if (persistLater) persist();

  function snapshot() {
    roll();
    return { ...state, dailyUsd, monthlyUsd };
  }

  return { reserve, settle, snapshot };
}

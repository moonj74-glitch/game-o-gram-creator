import { createHmac, randomBytes } from 'node:crypto';

// Turns an IP address into an opaque key. The secret rotates every UTC day and
// lives only in memory, so keys can't be linked across days or reversed into
// an IP after a restart. Nothing here is written to disk.
export function createClientKeyer(now = () => Date.now()) {
  let day = '';
  let secret = null;
  return function keyFor(ip) {
    const d = new Date(now()).toISOString().slice(0, 10);
    if (d !== day || !secret) {
      day = d;
      secret = randomBytes(32);
    }
    return createHmac('sha256', secret).update(String(ip || 'unknown')).digest('base64url').slice(0, 22);
  };
}

// Sliding-window counters, in memory. Each rule: { name, windowMs, max }.
export function createRateLimiter(now = () => Date.now()) {
  const hits = new Map(); // `${rule}:${key}` -> number[] (timestamps)

  function prune(list, windowMs, t) {
    while (list.length && list[0] <= t - windowMs) list.shift();
  }

  // Check every rule; only record the hit if all pass.
  function take(key, rules) {
    const t = now();
    for (const r of rules) {
      const id = `${r.name}:${key}`;
      const list = hits.get(id) || [];
      prune(list, r.windowMs, t);
      if (list.length >= r.max) {
        const retryAfterMs = Math.max(1000, list[0] + r.windowMs - t);
        return { ok: false, rule: r.name, retryAfterSec: Math.ceil(retryAfterMs / 1000) };
      }
    }
    for (const r of rules) {
      const id = `${r.name}:${key}`;
      const list = hits.get(id) || [];
      list.push(t);
      hits.set(id, list);
    }
    return { ok: true };
  }

  // Give back a hit (used when the AI call failed through no fault of the visitor).
  function refund(key, ruleNames) {
    for (const name of ruleNames) {
      const list = hits.get(`${name}:${key}`);
      if (list && list.length) list.pop();
    }
  }

  // Periodic cleanup so memory can't grow without bound.
  function sweep(maxWindowMs = 24 * 3600 * 1000) {
    const t = now();
    for (const [id, list] of hits) {
      prune(list, maxWindowMs, t);
      if (!list.length) hits.delete(id);
    }
    return hits.size;
  }

  return { take, refund, sweep, size: () => hits.size };
}

export const HOUR = 3600 * 1000;
export const DAY = 24 * HOUR;

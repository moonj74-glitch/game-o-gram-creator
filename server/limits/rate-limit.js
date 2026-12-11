import { createHmac, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';

// Groups addresses the way one visitor holds them before hashing.
// - IPv4-mapped IPv6 (::ffff:203.0.113.9) becomes plain IPv4.
// - IPv6 is cut to its /64 network: a home or phone connection usually gets a
//   whole /64, so counting single IPv6 addresses would let one visitor dodge
//   the limits by changing the last part of their address.
export function addressGroup(ip) {
  let a = String(ip || '').trim();
  if (a.startsWith('[') && a.endsWith(']')) a = a.slice(1, -1);
  const zone = a.indexOf('%');
  if (zone >= 0) a = a.slice(0, zone);
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(a);
  if (mapped && isIP(mapped[1]) === 4) return mapped[1];
  const kind = isIP(a);
  if (kind === 4) return a;
  if (kind !== 6) return a || 'unknown';
  return expandIpv6(a).slice(0, 4).join(':') + '::/64';
}

function expandIpv6(a) {
  let s = a.toLowerCase();
  // An embedded IPv4 tail (::1.2.3.4) becomes two hex groups.
  const v4 = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (v4) {
    const n = v4.slice(1).map(Number);
    s = s.slice(0, v4.index) + ((n[0] << 8) | n[1]).toString(16) + ':' + ((n[2] << 8) | n[3]).toString(16);
  }
  const [head, tail] = s.includes('::') ? s.split('::') : [s, null];
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const fill = tail === null ? [] : new Array(8 - h.length - t.length).fill('0');
  return [...h, ...fill, ...t].map((g) => (parseInt(g, 16) || 0).toString(16));
}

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
    return createHmac('sha256', secret).update(addressGroup(ip)).digest('base64url').slice(0, 22);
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
    return { ok: true, at: t };
  }

  // Give back a hit (used when the AI call failed through no fault of the
  // visitor). With `at` (from take), the hit made at that moment is removed,
  // so a refund for one request can't erase a later request's hit.
  function refund(key, ruleNames, at) {
    for (const name of ruleNames) {
      const list = hits.get(`${name}:${key}`);
      if (!list || !list.length) continue;
      if (at === undefined) { list.pop(); continue; }
      const i = list.lastIndexOf(at);
      if (i >= 0) list.splice(i, 1);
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

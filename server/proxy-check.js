// A privacy-safe check of how the server sees visitors behind a proxy.
//
// Before a paid AI is connected, someone has to confirm that the address the
// rate limits use is the visitor's own and not the proxy's (otherwise every
// visitor shares one limit) and that a visitor can't type a fake one.
// GET /api/proxy-check answers that without showing or logging any address:
// it reports how many forwarded entries arrived, what kind each one is
// (public, private, and so on), which one the server picked, and a short tag
// made from the visitor's rotating hashed key. Two devices on different
// networks should get different tags; adding a fake X-Forwarded-For header
// should not change a tag.

import { isIP } from 'node:net';
import { addressGroup } from './limits/rate-limit.js';

export function addressKind(ip) {
  let a = String(ip || '').trim();
  if (a.startsWith('[') && a.endsWith(']')) a = a.slice(1, -1);
  const zone = a.indexOf('%');
  if (zone >= 0) a = a.slice(0, zone);
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(a);
  if (mapped) a = mapped[1];
  const v = isIP(a);
  if (v === 4) {
    const [p, q] = a.split('.').map(Number);
    if (p === 127) return 'loopback';
    if (p === 10 || (p === 172 && q >= 16 && q <= 31) || (p === 192 && q === 168)) return 'private';
    if (p === 100 && q >= 64 && q <= 127) return 'shared';
    if (p === 169 && q === 254) return 'link-local';
    if (p === 0 || p >= 224) return 'reserved';
    return 'public';
  }
  if (v === 6) {
    const g = addressGroup(a).split(':');
    const first = parseInt(g[0], 16) || 0;
    if (a === '::1' || /^(0:){7}1$/.test(a)) return 'loopback';
    if (a === '::') return 'reserved';
    if ((first & 0xfe00) === 0xfc00) return 'private';
    if ((first & 0xffc0) === 0xfe80) return 'link-local';
    if ((first & 0xff00) === 0xff00) return 'reserved';
    return 'public';
  }
  return 'not an address';
}

// keyFor: the same rotating keyer the rate limits use.
export function proxyReport(req, { trustProxy, hops = 1 }, keyFor) {
  const list = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  const kinds = list.map(addressKind);
  const direct = req.socket.remoteAddress || '';
  let used;
  let usedAddress;
  if (trustProxy && list[list.length - hops]) {
    used = `forwarded entry ${hops} from the right`;
    usedAddress = list[list.length - hops];
  } else {
    used = 'direct connection';
    usedAddress = direct;
  }
  const usedKind = addressKind(usedAddress);

  let verdict;
  if (!trustProxy && list.length) {
    verdict = 'Forwarded addresses arrived but TRUST_PROXY is off, so every visitor counts as the proxy. Set TRUST_PROXY=1 on a host with a proxy in front.';
  } else if (trustProxy && !list.length) {
    verdict = 'TRUST_PROXY is on but no forwarded address arrived. Only turn it on behind a proxy.';
  } else if (trustProxy && list.length < hops) {
    verdict = `TRUST_PROXY_HOPS is ${hops} but only ${list.length} forwarded entr${list.length === 1 ? 'y' : 'ies'} arrived, so the direct connection is used. Lower TRUST_PROXY_HOPS.`;
  } else if (usedKind === 'public') {
    verdict = 'Looks right: the address used is a public one. Check that a second device on another network gets a different tag, and that a fake X-Forwarded-For header does not change your tag.';
  } else if (trustProxy) {
    verdict = `The forwarded entry used is a ${usedKind} address, which is probably the host's own network. Try TRUST_PROXY_HOPS=${hops + 1} and check again.`;
  } else {
    verdict = `Direct connection from a ${usedKind} address. Fine for running on your own computer.`;
  }

  return {
    trustProxy: !!trustProxy,
    hops,
    forwardedEntries: list.length,
    forwardedKinds: kinds,
    directKind: addressKind(direct),
    used,
    usedKind,
    visitorTag: keyFor(usedAddress).slice(0, 6),
    verdict
  };
}

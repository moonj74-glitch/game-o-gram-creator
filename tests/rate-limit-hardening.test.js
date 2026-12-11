import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter, createClientKeyer, addressGroup, DAY } from '../server/limits/rate-limit.js';

test('IPv6 addresses are grouped by their /64 network', () => {
  assert.equal(addressGroup('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), '2001:db8:1:2::/64');
  assert.equal(addressGroup('2001:db8:1:2::9'), '2001:db8:1:2::/64');
  assert.equal(addressGroup('2001:0DB8:0001:0002:0:0:0:1'), '2001:db8:1:2::/64');
  assert.equal(addressGroup('[2001:db8:1:2::1]'), '2001:db8:1:2::/64');
  assert.equal(addressGroup('fe80::1%eth0'), 'fe80:0:0:0::/64');
  assert.equal(addressGroup('::1'), '0:0:0:0::/64');
  assert.notEqual(addressGroup('2001:db8:1:3::1'), addressGroup('2001:db8:1:2::1'));
});

test('IPv4 and IPv4-mapped IPv6 count as the same visitor', () => {
  assert.equal(addressGroup('203.0.113.9'), '203.0.113.9');
  assert.equal(addressGroup('::ffff:203.0.113.9'), '203.0.113.9');
  assert.equal(addressGroup('::FFFF:203.0.113.9'), '203.0.113.9');
  assert.equal(addressGroup(''), 'unknown');
  assert.equal(addressGroup(undefined), 'unknown');
  assert.equal(addressGroup('not an address'), 'not an address');
});

test('a visitor changing the end of an IPv6 address keeps the same limit', () => {
  const t = Date.UTC(2026, 0, 1, 12);
  const key = createClientKeyer(() => t);
  const rl = createRateLimiter(() => t);
  const rules = [{ name: 'day', windowMs: DAY, max: 2 }];
  assert.equal(rl.take(key('2001:db8:5:6::1'), rules).ok, true);
  assert.equal(rl.take(key('2001:db8:5:6::2'), rules).ok, true);
  assert.equal(rl.take(key('2001:db8:5:6:ffff::3'), rules).ok, false);
  assert.equal(rl.take(key('2001:db8:5:7::1'), rules).ok, true, 'a different network is a different visitor');
  assert.equal(key('::ffff:198.51.100.4'), key('198.51.100.4'));
});

test('a refund removes only the hit from its own request', () => {
  let t = 1000;
  const rl = createRateLimiter(() => t);
  const rules = [{ name: 'day', windowMs: DAY, max: 2 }];
  const first = rl.take('a', rules);
  t = 2000;
  const second = rl.take('a', rules);
  assert.equal(second.ok, true);
  // The first request fails late; its refund must not erase the second hit.
  rl.refund('a', ['day'], first.at);
  rl.refund('a', ['day'], first.at); // a double refund does nothing more
  assert.equal(rl.take('a', rules).ok, true);
  assert.equal(rl.take('a', rules).ok, false);
});

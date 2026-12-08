// Private playtest gate. When PLAYTEST_CODE is set, visitors must enter the
// shared code once; the server then sets a cookie and lets them in. Without
// the code nothing but the sign-in page, its stylesheet, the privacy page
// and the health check is served.
//
// The cookie holds an HMAC of the code, never the code itself, so changing
// PLAYTEST_CODE locks everyone out again.

import { createHmac, timingSafeEqual } from 'node:crypto';

export const COOKIE = 'gog_pass';
const OPEN_PATHS = new Set(['/access.html', '/styles.css', '/privacy.html', '/robots.txt', '/api/health']);

export function createAccessGate({ code = '', secureCookie = false } = {}) {
  const enabled = !!code;
  const token = enabled ? createHmac('sha256', code).update('gog-playtest-v1').digest('base64url') : '';

  function sameText(a, b) {
    const x = Buffer.from(String(a));
    const y = Buffer.from(String(b));
    return x.length === y.length && timingSafeEqual(x, y);
  }

  function hasPass(req) {
    if (!enabled) return true;
    const header = String(req.headers.cookie || '');
    for (const part of header.split(';')) {
      const [k, ...rest] = part.trim().split('=');
      if (k === COOKIE && sameText(rest.join('='), token)) return true;
    }
    return false;
  }

  function isOpen(method, pathname) {
    return OPEN_PATHS.has(pathname) || (method === 'POST' && pathname === '/access');
  }

  function codeMatches(attempt) {
    return enabled && typeof attempt === 'string' && sameText(attempt.trim(), code);
  }

  function passCookie() {
    return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 3600}${secureCookie ? '; Secure' : ''}`;
  }

  return { enabled, hasPass, isOpen, codeMatches, passCookie };
}

// Reads a small urlencoded form body.
export function readFormBody(req, limit = 1024) {
  return new Promise((resolve, reject) => {
    const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/x-www-form-urlencoded') { req.resume(); return reject(Object.assign(new Error('form only'), { status: 415 })); }
    let size = 0;
    const chunks = [];
    let done = false;
    req.on('data', (c) => {
      if (done) return;
      size += c.length;
      if (size > limit) { done = true; req.resume(); reject(Object.assign(new Error('too large'), { status: 413 })); return; }
      chunks.push(c);
    });
    req.on('end', () => { if (!done) { done = true; resolve(new URLSearchParams(Buffer.concat(chunks).toString('utf8'))); } });
    req.on('error', () => { if (!done) { done = true; reject(Object.assign(new Error('read'), { status: 400 })); } });
  });
}

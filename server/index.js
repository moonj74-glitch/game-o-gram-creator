// Game O'Gram Creator web server. No dependencies beyond Node itself.
//
//   GET  /api/health    liveness check
//   GET  /api/settings  non-secret settings for the browser
//   POST /api/story     { details } -> { story }
//   POST /api/scene     { details, title, scene, style } -> { scene }
//   GET  /api/proxy-check  how the server sees this visitor behind a proxy (no addresses shown)
//   everything else     static files from public/
//
// The server keeps no visitor content: it doesn't log bodies or addresses,
// and stories live in the visitor's own browser.

import { createServer as createHttpServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, normalize, extname, sep } from 'node:path';

import { loadConfig, checkConfig, publicSettings } from './config.js';
import { createRateLimiter, createClientKeyer, HOUR, DAY } from './limits/rate-limit.js';
import { createBudget } from './limits/budget.js';
import { createProvider, createAiService, AiError } from './ai/adapter.js';
import { createAccessGate, readFormBody } from './access.js';
import { proxyReport } from './proxy-check.js';
import { securityHeaders, sendJson, sendError, readJsonBody, clientAddress } from './http-util.js';
import { validateDetails, normalizeScene, cleanText, REWRITE_STYLES, LIMITS } from '../public/lib/rules.js';

const here = dirname(fileURLToPath(import.meta.url));
export const PUBLIC_DIR = join(here, '..', 'public');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8'
};

const ERROR_STATUS = {
  busy: [503, 'Lots of stories are being written right now. Try again in a moment.'],
  budget_exhausted: [503, "The story writer is resting until tomorrow. You can still write the story yourself."],
  timeout: [504, 'The story writer took too long. Try again, or write it yourself.'],
  provider_failed: [502, "The story writer isn't answering right now. Try again, or write it yourself."],
  provider_config: [503, "The story writer isn't set up on this server. You can still write the story yourself."],
  bad_output: [502, 'That story came back garbled. Try again.'],
  declined: [422, "The story writer couldn't write that one. Try different details."]
};

export async function createApp(cfg, deps = {}) {
  const now = deps.now || (() => Date.now());
  const limiter = deps.limiter || createRateLimiter(now);
  const keyer = deps.keyer || createClientKeyer(now);
  const budget = deps.budget || createBudget({ dailyUsd: cfg.limits.dailyBudgetUsd, monthlyUsd: cfg.limits.monthlyBudgetUsd, file: cfg.limits.budgetFile, now });
  const provider = deps.provider || await createProvider(cfg.ai, { client: deps.client || null });
  const ai = createAiService({ provider, aiCfg: cfg.ai, budget });
  const log = deps.log || ((line) => console.log(line));
  const publicDir = deps.publicDir || PUBLIC_DIR;
  const gate = createAccessGate({ code: cfg.playtestCode, secureCookie: cfg.hsts });
  const accessRules = [{ name: 'access', windowMs: 15 * 60 * 1000, max: 5 }];
  const checkRules = [{ name: 'proxy-check', windowMs: 60 * 1000, max: 20 }];

  const storyRules = [
    { name: 'burst', windowMs: 60 * 1000, max: cfg.limits.burstPerMinute },
    { name: 'story-hour', windowMs: HOUR, max: cfg.limits.storiesPerHour },
    { name: 'story-day', windowMs: DAY, max: cfg.limits.storiesPerDay }
  ];
  const sceneRules = [
    { name: 'burst', windowMs: 60 * 1000, max: cfg.limits.burstPerMinute },
    { name: 'scene-day', windowMs: DAY, max: cfg.limits.rewritesPerDay }
  ];

  function originAllowed(req) {
    const origin = req.headers.origin;
    if (!origin) {
      // Browsers always send Origin on a cross-site POST; a same-site fetch may
      // omit it. Fall back to Sec-Fetch-Site where the browser sends it.
      const site = req.headers['sec-fetch-site'];
      return !site || site === 'same-origin' || site === 'none';
    }
    if (cfg.allowedOrigins.length) return cfg.allowedOrigins.includes(origin);
    const host = req.headers.host;
    return origin === `http://${host}` || origin === `https://${host}`;
  }

  async function handleAi(req, res, rules, work) {
    if (!originAllowed(req)) return sendError(res, 403, 'bad_origin', 'Requests must come from this site.');
    let body;
    try {
      body = await readJsonBody(req, cfg.bodyLimitBytes);
    } catch (e) {
      return sendError(res, e.status || 400, e.code || 'bad_request', 'That request could not be read.');
    }
    const key = keyer(clientAddress(req, cfg.trustProxy, cfg.proxyHops));
    const taken = limiter.take(key, rules);
    if (!taken.ok) {
      return sendError(res, 429, 'rate_limited', 'You have made a lot of stories. Take a breather and try again later.', { 'Retry-After': String(taken.retryAfterSec) });
    }
    try {
      const out = await work(body);
      if (out && out.invalid) {
        limiter.refund(key, rules.map((r) => r.name), taken.at);
        return sendJson(res, 400, { error: { code: 'invalid', message: 'Some details need fixing.', fields: out.invalid } });
      }
      return sendJson(res, 200, out);
    } catch (err) {
      if (!(err instanceof AiError)) {
        limiter.refund(key, rules.map((r) => r.name), taken.at);
        log(`error ${err && err.name}`);
        return sendError(res, 500, 'server_error', 'Something went wrong on our side.');
      }
      if (!err.charged) limiter.refund(key, rules.map((r) => r.name), taken.at);
      const [status, message] = ERROR_STATUS[err.code] || [502, 'The story writer had a problem.'];
      const headers = err.code === 'busy' ? { 'Retry-After': '10' } : {};
      return sendError(res, status, err.code, message, headers);
    }
  }

  async function story(body) {
    const v = validateDetails(body && body.details);
    if (!v.ok) return { invalid: v.errors };
    return { story: await ai.writeStory(v.value) };
  }

  async function scene(body) {
    const b = body && typeof body === 'object' ? body : {};
    const v = validateDetails(b.details);
    if (!v.ok) return { invalid: v.errors };
    const s = normalizeScene(b.scene);
    if (!s) return { invalid: { scene: 'That scene is empty.' } };
    if (!REWRITE_STYLES.some((x) => x.id === b.style)) return { invalid: { style: 'Pick a rewrite style.' } };
    const title = cleanText(b.title, LIMITS.titleMax);
    return { scene: await ai.rewriteScene(v.value, title, s, b.style) };
  }

  // POST /access: check the playtest code, set the pass cookie, go home.
  async function handleAccess(req, res) {
    const back = (where, extra = {}) => { res.writeHead(303, { Location: where, 'Cache-Control': 'no-store', ...extra }); res.end(); };
    if (!gate.enabled) return back('/');
    if (!originAllowed(req)) return sendError(res, 403, 'bad_origin', 'Requests must come from this site.');
    let form;
    try { form = await readFormBody(req); } catch (e) { return sendError(res, e.status || 400, 'bad_request', 'That request could not be read.'); }
    const key = keyer(clientAddress(req, cfg.trustProxy, cfg.proxyHops));
    const taken = limiter.take(key, accessRules);
    if (!taken.ok) return back('/access.html?wait=1');
    if (!gate.codeMatches(form.get('code'))) return back('/access.html?wrong=1');
    limiter.refund(key, ['access'], taken.at);
    return back('/', { 'Set-Cookie': gate.passCookie() });
  }

  async function serveStatic(req, res, pathname) {
    let rel;
    try {
      rel = decodeURIComponent(pathname);
    } catch {
      return sendError(res, 400, 'bad_path', 'Bad path.');
    }
    if (rel.includes('\0') || rel.includes('\\')) return sendError(res, 400, 'bad_path', 'Bad path.');
    if (rel === '/' || rel === '') rel = '/index.html';
    const full = normalize(join(publicDir, rel));
    if (full !== publicDir && !full.startsWith(publicDir + sep)) return sendError(res, 404, 'not_found', 'Not found.');
    const base = full.slice(publicDir.length + 1);
    if (base.split(sep).some((part) => part.startsWith('.'))) return sendError(res, 404, 'not_found', 'Not found.');
    const type = TYPES[extname(full).toLowerCase()];
    if (!type) return sendError(res, 404, 'not_found', 'Not found.');
    try {
      const st = await stat(full);
      if (!st.isFile()) return sendError(res, 404, 'not_found', 'Not found.');
      const data = await readFile(full);
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': data.length,
        'Cache-Control': type.startsWith('text/html') ? 'no-cache' : 'public, max-age=300'
      });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch {
      sendError(res, 404, 'not_found', 'Not found.');
    }
  }

  async function handle(req, res) {
    const started = now();
    securityHeaders(res, { hsts: cfg.hsts });
    let pathname = '/';
    try {
      pathname = new URL(req.url, 'http://localhost').pathname;
    } catch {
      sendError(res, 400, 'bad_request', 'Bad request.');
      return;
    }
    try {
      if (gate.enabled) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      if (!gate.isOpen(req.method, pathname) && !gate.hasPass(req)) {
        if (pathname.startsWith('/api/')) sendError(res, 401, 'playtest_locked', 'Enter the playtest code first.');
        else { res.writeHead(303, { Location: '/access.html', 'Cache-Control': 'no-store' }); res.end(); }
        return;
      }
      if (pathname === '/access' && req.method === 'POST') await handleAccess(req, res);
      else if (pathname.startsWith('/api/')) {
        if (pathname === '/api/health' && req.method === 'GET') sendJson(res, 200, { ok: true });
        else if (pathname === '/api/settings' && req.method === 'GET') sendJson(res, 200, publicSettings(cfg));
        else if (pathname === '/api/proxy-check' && req.method === 'GET') {
          const taken = limiter.take(keyer(clientAddress(req, cfg.trustProxy, cfg.proxyHops)), checkRules);
          if (!taken.ok) sendError(res, 429, 'rate_limited', 'Too many checks. Try again in a minute.', { 'Retry-After': String(taken.retryAfterSec) });
          else sendJson(res, 200, proxyReport(req, { trustProxy: cfg.trustProxy, hops: cfg.proxyHops }, keyer));
        }
        else if (pathname === '/api/story' && req.method === 'POST') await handleAi(req, res, storyRules, story);
        else if (pathname === '/api/scene' && req.method === 'POST') await handleAi(req, res, sceneRules, scene);
        else sendError(res, 404, 'not_found', 'Not found.');
      } else if (req.method === 'GET' || req.method === 'HEAD') {
        await serveStatic(req, res, pathname);
      } else {
        sendError(res, 405, 'method_not_allowed', 'Method not allowed.', { Allow: 'GET, HEAD' });
      }
    } catch (err) {
      if (!res.headersSent) sendError(res, 500, 'server_error', 'Something went wrong on our side.');
      log(`error ${err && err.name}`);
    } finally {
      // Route and status only: no addresses, no bodies, no query strings.
      const route = pathname.startsWith('/api/') || pathname === '/access' ? pathname : 'static';
      log(`${req.method} ${route} ${res.statusCode} ${now() - started}ms`);
    }
  }

  const server = createHttpServer((req, res) => { handle(req, res); });
  server.requestTimeout = 30000;
  server.headersTimeout = 10000;
  const sweeper = setInterval(() => limiter.sweep(), 10 * 60 * 1000);
  sweeper.unref();
  server.on('close', () => clearInterval(sweeper));

  return { server, budget, limiter, ai, provider };
}

async function main() {
  const cfg = loadConfig();
  try {
    checkConfig(cfg);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
  const { server } = await createApp(cfg);
  server.listen(cfg.port, cfg.host, () => {
    console.log(`Game O'Gram Creator on http://${cfg.host}:${cfg.port} (AI: ${cfg.ai.provider === 'mock' ? 'simulated demo' : 'live'}; ${cfg.playtestCode ? 'private playtest, code required' : 'open to anyone'})`);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();

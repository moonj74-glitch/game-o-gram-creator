// Headless walk-through of the real page with jsdom, against the real server
// running the simulated writer. Skipped if jsdom isn't installed: it's a
// dev-only tool and the repo has no dependencies. To run it:
//   npm install --no-save jsdom   (or set JSDOM_DIR to a folder that has it)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createApp } from '../server/index.js';
import { loadConfig } from '../server/config.js';

let JSDOM = null;
for (const base of [process.env.JSDOM_DIR, process.cwd()].filter(Boolean)) {
  try { ({ JSDOM } = createRequire(join(base, 'noop.js'))('jsdom')); break; } catch { /* try next */ }
}
const skip = JSDOM ? false : 'jsdom not installed (dev-only); see the note at the top of this file';

const HTML = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const realFetch = globalThis.fetch;
const realCreate = globalThis.URL.createObjectURL;
const realRevoke = globalThis.URL.revokeObjectURL;
const servers = [];
let run = 0;

async function server(env = {}) {
  const app = await createApp(loadConfig({ MOCK_DELAY_MS: '0', ...env }), { log: () => {} });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  servers.push(app.server);
  return `http://127.0.0.1:${app.server.address().port}`;
}

// Loads a fresh copy of the page and app.js. `stored` seeds localStorage.
async function openPage(base, stored = {}) {
  const dom = new JSDOM(HTML.replace(/<script[^>]*><\/script>/, ''), { url: base + '/', pretendToBeVisual: true });
  const w = dom.window;
  for (const [k, v] of Object.entries(stored)) w.localStorage.setItem(k, v);
  w.matchMedia = () => ({ matches: true }); // reduced motion: no confetti timers
  w.confirm = () => true;
  // app.js runs in Node's module scope here, so its URL is Node's.
  globalThis.URL.createObjectURL = () => 'blob:test';
  globalThis.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () { w.__downloads = (w.__downloads || 0) + 1; };
  Object.assign(globalThis, { window: w, document: w.document, matchMedia: w.matchMedia, Blob: w.Blob });
  globalThis.fetch = (p, o) => realFetch(new URL(p, base), o);
  run += 1;
  await import(`../public/app.js?run=${run}`);
  await waitFor(() => w.document.querySelector('#occasions button'));
  return w;
}

async function waitFor(fn, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('timed out waiting for ' + fn);
}

const visible = (w, step) => !w.document.querySelector(`section[data-step="${step}"]`).hidden;
const click = (w, el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const type = (w, el, value) => { el.value = value; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
const byText = (w, sel, text) => [...w.document.querySelectorAll(sel)].find((b) => b.textContent.trim() === text);

after(async () => {
  globalThis.fetch = realFetch;
  globalThis.URL.createObjectURL = realCreate;
  globalThis.URL.revokeObjectURL = realRevoke;
  await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
});

let saved = null;

test('full flow: occasion, details, story, edit, preview, finale', { skip }, async () => {
  const base = await server();
  const w = await openPage(base);
  const $ = (id) => w.document.getElementById(id);
  await waitFor(() => !$('mode-note').hidden);
  assert.match($('mode-note').textContent, /practice writer/);

  click(w, byText(w, '[data-step="occasion"] [data-go]', 'Next: the details'));
  assert.ok(visible(w, 'occasion'), 'cannot skip without an occasion');
  assert.ok($('err-occasion').textContent);
  click(w, byText(w, '#occasions button', 'Retirement'));
  click(w, byText(w, '[data-step="occasion"] [data-go]', 'Next: the details'));
  assert.ok(visible(w, 'details'));

  click(w, byText(w, '[data-step="details"] [data-go]', 'Next: the story'));
  assert.ok(visible(w, 'details'), 'cannot continue without a name');
  assert.ok($('err-recipientName').textContent);

  type(w, $('f-recipientName'), 'Marlo');
  type(w, $('moments').querySelector('input'), 'She fixed the printer with a paperclip');
  click(w, $('add-moment'));
  type(w, $('moments').querySelectorAll('input')[1], 'see www.spam.com');
  click(w, byText(w, '[data-step="details"] [data-go]', 'Next: the story'));
  assert.ok($('err-links').textContent, 'web addresses refused in the browser too');
  type(w, $('moments').querySelectorAll('input')[1], 'Her chili won three years running');
  click(w, byText(w, '[data-step="details"] [data-go]', 'Next: the story'));
  assert.ok(visible(w, 'story'));

  click(w, $('generate'));
  await waitFor(() => visible(w, 'edit'));
  assert.equal($('scenes').children.length, 6);
  assert.match($('e-title').value, /Marlo/);

  type(w, $('e-title'), 'Marlo Clocks Out');
  click(w, byText(w, '#scenes button', 'Move down'));
  const rewrite = byText(w, '#scenes button', 'Rewrite');
  click(w, rewrite);
  await waitFor(() => !w.document.querySelector('#scenes .scene-error')?.textContent.startsWith('Rewriting'));

  click(w, byText(w, '[data-step="edit"] [data-go]', 'Preview'));
  assert.ok(visible(w, 'preview'));
  const player = $('player');
  assert.equal(player.querySelector('.gog-heading').textContent, 'Marlo Clocks Out');
  for (let i = 0; i < 10 && player.querySelector('.gog-finale').hidden; i += 1) click(w, byText(w, '#player button', 'Next'));
  assert.equal(player.querySelector('.gog-finale').hidden, false);
  click(w, player.querySelector('.gog-finale-btn'));
  assert.equal(player.querySelector('.gog-message').hidden, false);

  click(w, $('download'));
  await waitFor(() => w.__downloads === 1);

  await new Promise((r) => setTimeout(r, 400));
  saved = w.localStorage.getItem('gog-draft-v1');
  assert.ok(saved && JSON.parse(saved).story.title === 'Marlo Clocks Out', 'autosaved');
  assert.ok(!w.document.body.innerHTML.includes('<script'), 'no scripts injected into the page');
});

test('resume: reopening the page offers the saved draft and restores it', { skip }, async () => {
  assert.ok(saved, 'needs the first test');
  const base = await server();
  const w = await openPage(base, { 'gog-draft-v1': saved });
  const $ = (id) => w.document.getElementById(id);
  await waitFor(() => !$('resume').hidden);
  assert.match($('resume-text').textContent, /Marlo/);
  type(w, $('f-recipientName'), 'typed before answering');
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(JSON.parse(w.localStorage.getItem('gog-draft-v1')).story.title, 'Marlo Clocks Out', 'typing before answering cannot overwrite the saved draft');
  click(w, $('resume-yes'));
  assert.ok(visible(w, 'preview'));
  click(w, byText(w, '[data-step="preview"] [data-go]', 'Edit more'));
  assert.equal($('e-title').value, 'Marlo Clocks Out');
});

test('an unreadable saved draft is reported and kept aside', { skip }, async () => {
  const base = await server();
  const w = await openPage(base, { 'gog-draft-v1': '{broken' });
  await waitFor(() => !w.document.getElementById('notice').hidden);
  assert.equal(w.localStorage.getItem('gog-draft-v1-unreadable'), '{broken');
});

test('AI outage: the error shows and "write it myself" still gets to a story', { skip }, async () => {
  const base = await server({ MOCK_MODE: 'fail' });
  const w = await openPage(base);
  const $ = (id) => w.document.getElementById(id);
  click(w, byText(w, '#occasions button', 'Birthday'));
  click(w, byText(w, '[data-step="occasion"] [data-go]', 'Next: the details'));
  type(w, $('f-recipientName'), 'Pip');
  type(w, $('moments').querySelector('input'), 'Pip learned to whistle');
  click(w, byText(w, '[data-step="details"] [data-go]', 'Next: the story'));
  click(w, $('generate'));
  await waitFor(() => !$('story-error').hidden);
  assert.match($('story-error-text').textContent, /write it yourself/i);
  assert.equal($('retry').hidden, false);
  click(w, $('fallback'));
  assert.ok(visible(w, 'edit'));
  assert.ok($('scenes').children.length >= 3);
});

test('the example loads and can be undone', { skip }, async () => {
  const base = await server();
  const w = await openPage(base);
  const $ = (id) => w.document.getElementById(id);
  click(w, $('demo'));
  assert.ok(visible(w, 'preview'));
  assert.match($('player').textContent, /Grandpa Gus/);
  click(w, $('notice-undo'));
  assert.ok(visible(w, 'occasion'));
});

test('the downloaded file plays on its own, with no server', { skip }, async () => {
  const { buildStandaloneHtml } = await import('../public/lib/export.js');
  const { DEMO_DRAFT } = await import('../public/lib/demo.js');
  const js = readFileSync(new URL('../public/lib/player.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../public/player.css', import.meta.url), 'utf8');
  const story = { ...DEMO_DRAFT.story, title: 'Gus </script><img src=x onerror="window.pwned=1">' };
  const dom = new JSDOM(buildStandaloneHtml(story, js, css), { runScripts: 'dangerously', pretendToBeVisual: true });
  const d = dom.window.document;
  await waitFor(() => d.querySelector('.gog-heading'));
  assert.equal(d.querySelector('.gog-heading').textContent, story.title, 'title shown as plain text');
  assert.equal(dom.window.pwned, undefined);
  assert.equal(d.querySelectorAll('img').length, 0);
  dom.window.close();
});

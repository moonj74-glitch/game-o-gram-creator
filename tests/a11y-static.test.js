// Accessibility checks that read the page's HTML directly, so they run
// without a browser or jsdom. They don't replace a screen-reader test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));

test('the page has a language, a title, one h1 and a skip link', () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.match(html, /<a class="skip" href="#main">/);
  assert.ok(ids.has('main'));
});

test('every form control has a label', () => {
  // Strip each <label>...</label>; controls left over must carry aria-label.
  const outside = html.replace(/<label[\s\S]*?<\/label>/g, '');
  const loose = [...outside.matchAll(/<(input|textarea|select)\b[^>]*>/g)].map((m) => m[0]);
  for (const tag of loose) assert.match(tag, /aria-label(ledby)?=/, tag);
});

test('error messages are tied to the fields they describe', () => {
  const errors = [...html.matchAll(/class="field-error" id="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(errors.length >= 7);
  const described = new Set([...html.matchAll(/aria-describedby="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)));
  for (const id of errors) assert.ok(described.has(id), `${id} is read out with its field`);
  for (const id of described) assert.ok(ids.has(id), `aria-describedby points at a real id: ${id}`);
});

test('every section is labelled by its heading and every button says what it does', () => {
  for (const m of html.matchAll(/<section[^>]*aria-labelledby="([^"]+)"/g)) assert.ok(ids.has(m[1]), m[1]);
  for (const m of html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)) {
    assert.ok(m[1].trim() || /aria-label=/.test(m[0]), m[0]);
    assert.match(m[0], /type="button"/, 'no button submits a form by accident');
  }
});

test('the app marks invalid detail fields for assistive technology', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /setAttribute\('aria-invalid', 'true'\)/);
  assert.match(app, /removeAttribute\('aria-invalid'\)/);
});

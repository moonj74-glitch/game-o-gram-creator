import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildStandaloneHtml, DOWNLOAD_CSP } from '../public/lib/export.js';
import { DEMO_DRAFT } from '../public/lib/demo.js';

const js = readFileSync(new URL('../public/lib/player.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/player.css', import.meta.url), 'utf8');

test('the downloaded story carries a no-network content policy', () => {
  for (const rule of ["default-src 'none'", "connect-src 'none'", "form-action 'none'", "base-uri 'none'", "object-src 'none'", "frame-src 'none'", 'img-src data:']) {
    assert.ok(DOWNLOAD_CSP.includes(rule), rule);
  }
  assert.ok(!/https?:|\*|'self'/.test(DOWNLOAD_CSP), 'no outside or wildcard sources');
});

test('the policy comes before any script or style in the file', () => {
  const story = { ...DEMO_DRAFT.story, title: '"><meta http-equiv="refresh" content="0;url=x">' };
  const html = buildStandaloneHtml(story, js, css);
  const meta = html.indexOf('<meta http-equiv="Content-Security-Policy"');
  assert.ok(meta > 0);
  assert.ok(meta < html.indexOf('<style>'));
  assert.ok(meta < html.indexOf('<script'));
  assert.ok(meta < html.indexOf('<title>'));
  assert.equal((html.match(/<meta http-equiv/gi) || []).length, 1, 'a hostile title cannot add a second meta tag');
  assert.ok(html.includes('<meta name="referrer" content="no-referrer">'));
});

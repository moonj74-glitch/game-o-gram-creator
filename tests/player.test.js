import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTimeline, sceneDurationMs } from '../public/lib/player.js';
import { buildStandaloneHtml, safeJson, escapeHtml } from '../public/lib/export.js';
import { DEMO_DRAFT } from '../public/lib/demo.js';

test('timeline is title, every scene, then finale', () => {
  const t = buildTimeline(DEMO_DRAFT.story);
  assert.equal(t.length, DEMO_DRAFT.story.scenes.length + 2);
  assert.equal(t[0].type, 'title');
  assert.equal(t.at(-1).type, 'finale');
  assert.ok(t.slice(1, -1).every((s, i) => s.type === 'scene' && s.index === i));
});

test('scene timing stays readable: between 3.5 and 8 seconds', () => {
  assert.equal(sceneDurationMs({ heading: '', text: 'Hi' }), 3500);
  assert.equal(sceneDurationMs({ heading: 'x', text: 'y'.repeat(500) }), 8000);
});

test('JSON embedded in the download cannot break out of its script tag', () => {
  const s = safeJson({ t: '</script><script>alert(1)</script>', u: ' ' });
  assert.ok(!s.includes('<') && !s.includes('>') && !s.includes(' '));
  assert.deepEqual(JSON.parse(s), { t: '</script><script>alert(1)</script>', u: ' ' });
  assert.equal(escapeHtml('<a href="x">&'), '&lt;a href=&quot;x&quot;&gt;&amp;');
});

test('standalone download contains the story and player and no live links', () => {
  const js = readFileSync(new URL('../public/lib/player.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../public/player.css', import.meta.url), 'utf8');
  const story = { ...DEMO_DRAFT.story, title: 'Bad </script> <b>title</b>' };
  const html = buildStandaloneHtml(story, js, css);
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(html.includes('<title>Bad &lt;/script&gt; &lt;b&gt;title&lt;/b&gt;</title>'));
  assert.equal((html.match(/<\/script>/gi) || []).length, 2, 'only our two script tags close');
  assert.ok(!/export\s+function/.test(html));
  assert.ok(!/https?:\/\//.test(html), 'plays offline with no outside requests');
});

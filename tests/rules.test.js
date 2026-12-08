import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateDetails, normalizeStory, normalizeScene, cleanText, LIMITS } from '../public/lib/rules.js';
import { DETAILS } from './helpers.js';

test('valid details pass and come back cleaned', () => {
  const r = validateDetails({ ...DETAILS, recipientName: '  Marlo  ', junk: 'x' });
  assert.equal(r.ok, true);
  assert.equal(r.value.recipientName, 'Marlo');
  assert.equal('junk' in r.value, false);
});

test('missing occasion, name and memories are reported', () => {
  const r = validateDetails({ occasion: 'nope', recipientName: '', moments: [] });
  assert.equal(r.ok, false);
  assert.ok(r.errors.occasion && r.errors.recipientName && r.errors.moments);
});

test('over-long fields and too many memories are rejected', () => {
  assert.ok(validateDetails({ ...DETAILS, recipientName: 'x'.repeat(LIMITS.nameMax + 5) }).errors.recipientName);
  assert.ok(validateDetails({ ...DETAILS, moments: Array(8).fill('fun') }).errors.moments);
  assert.ok(validateDetails({ ...DETAILS, moments: ['y'.repeat(LIMITS.momentMax + 5)] }).errors.moments);
  assert.ok(validateDetails({ ...DETAILS, sceneCount: 40 }).errors.sceneCount);
});

test('web addresses are refused', () => {
  assert.ok(validateDetails({ ...DETAILS, extra: 'see https://example.test' }).errors.links);
  assert.ok(validateDetails({ ...DETAILS, moments: ['visit spam.com now'] }).errors.links);
});

test('cleanText strips markup brackets, control and direction-override characters', () => {
  assert.equal(cleanText('<b>hi</b>‮evil\u0000', 100), 'bhi/b evil');
  assert.equal(cleanText(42, 10), '');
});

test('normalizeScene keeps only allowed scenery and props', () => {
  const s = normalizeScene({ heading: 'H', text: 'T', scenery: 'javascript:alert(1)', props: ['🎂', '<img>', '🎈', '🎉', '⭐'] });
  assert.equal(s.scenery, 'cozy-home');
  assert.deepEqual(s.props, ['🎂', '🎈', '🎉']);
  assert.equal(normalizeScene({ heading: 'x', text: '   ' }), null);
});

test('normalizeStory enforces title, minimum scenes and finale', () => {
  const scenes = [1, 2, 3].map((n) => ({ heading: `S${n}`, text: `Text ${n}`, scenery: 'park', props: [] }));
  assert.equal(normalizeStory({ title: 'T', scenes, finale: { message: 'Yay' } }, 'birthday').ok, true);
  assert.equal(normalizeStory({ title: '', scenes, finale: { message: 'Yay' } }, 'birthday').error, 'missing_title');
  assert.equal(normalizeStory({ title: 'T', scenes: scenes.slice(0, 2), finale: { message: 'Yay' } }, 'birthday').error, 'too_few_scenes');
  assert.equal(normalizeStory({ title: 'T', scenes, finale: {} }, 'birthday').error, 'missing_finale');
  const filled = normalizeStory({ title: 'T', scenes, finale: { message: 'Yay' } }, 'graduation').value;
  assert.equal(filled.finale.buttonLabel, 'Toss the cap');
});

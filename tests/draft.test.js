import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyDraft, checkDraft, createDraftStore, parseDraft, serializeDraft, DRAFT_KEY, UNREADABLE_KEY, IMPORT_MAX_BYTES } from '../public/lib/draft.js';
import { templateStory } from '../public/lib/templates.js';
import { DEMO_DRAFT } from '../public/lib/demo.js';
import { normalizeStory } from '../public/lib/rules.js';
import { DETAILS, fakeStorage } from './helpers.js';

const withStory = () => ({ ...emptyDraft(), step: 'edit', details: { ...DETAILS }, story: templateStory(DETAILS) });

test('a half-filled draft saves and resumes exactly', () => {
  const s = fakeStorage();
  const store = createDraftStore(s);
  const d = emptyDraft();
  d.step = 'details';
  d.details.occasion = 'birthday';
  d.details.recipientName = 'Pip';
  assert.equal(store.save(d).ok, true);
  const back = createDraftStore(s).load();
  assert.equal(back.ok, true);
  assert.equal(back.value.step, 'details');
  assert.equal(back.value.details.recipientName, 'Pip');
  assert.ok(back.value.updatedAt);
});

test('a draft with a story resumes on the edit step with the story intact', () => {
  const s = fakeStorage();
  createDraftStore(s).save(withStory());
  const back = createDraftStore(s).load().value;
  assert.equal(back.step, 'edit');
  assert.equal(back.story.scenes.length, withStory().story.scenes.length);
});

test('no saved draft reads as none', () => {
  assert.equal(createDraftStore(fakeStorage()).load().error, 'none');
});

test('an unreadable saved draft is kept aside, not lost', () => {
  const s = fakeStorage();
  s.setItem(DRAFT_KEY, '{"version":1,"details":');
  const r = createDraftStore(s).load();
  assert.equal(r.ok, false);
  assert.equal(s.getItem(UNREADABLE_KEY), '{"version":1,"details":');
  assert.equal(s.getItem(DRAFT_KEY), '{"version":1,"details":', 'original left in place');
});

test('a full browser storage reports storage_full instead of throwing', () => {
  const s = fakeStorage();
  s.setItem = () => { throw new Error('QuotaExceededError'); };
  assert.equal(createDraftStore(s).save(emptyDraft()).error, 'storage_full');
});

test('storage that cannot be read at all is reported, not thrown', () => {
  const s = { getItem() { throw new Error('denied'); }, setItem() {}, removeItem() {} };
  assert.equal(createDraftStore(s).load().error, 'storage_unavailable');
});

test('export then import round-trips', () => {
  const text = serializeDraft(withStory());
  const r = parseDraft(text);
  assert.equal(r.ok, true);
  assert.equal(r.value.details.recipientName, 'Marlo');
});

test('invalid imports are rejected', () => {
  assert.equal(parseDraft('not json').error, 'not_json');
  assert.equal(parseDraft(JSON.stringify({ version: 99, details: {} })).error, 'wrong_version');
  assert.equal(parseDraft(JSON.stringify([1, 2])).error, 'not_a_draft');
  assert.equal(parseDraft(JSON.stringify({ version: 1 })).error, 'missing_details');
  assert.equal(parseDraft(JSON.stringify({ version: 1, details: {}, story: { title: 'x', scenes: [] } })).error, 'bad_story');
  assert.equal(parseDraft('x'.repeat(IMPORT_MAX_BYTES + 1)).error, 'too_large');
  assert.equal(parseDraft(null).error, 'empty');
});

test('imported text is cleaned: no markup, unknown fields dropped, bad step corrected', () => {
  const r = checkDraft({ version: 1, step: 'preview', evil: '<script>', details: { recipientName: '<img src=x onerror=alert(1)>Pip', occasion: 'hack' }, story: null });
  assert.equal(r.ok, true);
  assert.ok(!r.value.details.recipientName.includes('<'));
  assert.equal(r.value.details.occasion, '');
  assert.equal(r.value.step, 'story', 'cannot jump to preview without a story');
  assert.equal('evil' in r.value, false);
});

test('write-it-yourself starter is a valid story for every occasion, even with no memories', () => {
  for (const occasion of ['birthday', 'promotion', 'retirement', 'graduation', 'anniversary', 'thank-you', 'new-baby', 'holiday', 'just-because']) {
    assert.equal(normalizeStory(templateStory({ ...DETAILS, occasion }), occasion).ok, true, occasion);
  }
  assert.equal(normalizeStory(templateStory({ occasion: 'birthday', recipientName: '', moments: [] }), 'birthday').ok, true);
});

test('the demo draft is valid and fictional', () => {
  const r = checkDraft(DEMO_DRAFT);
  assert.equal(r.ok, true);
  assert.equal(r.value.step, 'preview');
});

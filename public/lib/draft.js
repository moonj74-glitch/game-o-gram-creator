// Draft save, resume, export and import. Pure functions plus a storage
// wrapper, so the same code runs in the browser and in Node tests.
//
// Drafts live only in the visitor's own browser (localStorage) or in a file
// they download. The server never stores them.

import { OCCASIONS, TONES, LIMITS, cleanText, normalizeStory } from './rules.js';

export const DRAFT_KEY = 'gog-draft-v1';
export const UNREADABLE_KEY = 'gog-draft-v1-unreadable';
export const DRAFT_VERSION = 1;
export const STEPS = ['occasion', 'details', 'story', 'edit', 'preview'];
export const IMPORT_MAX_BYTES = 64 * 1024;

export function emptyDraft() {
  return {
    version: DRAFT_VERSION,
    step: 'occasion',
    details: { occasion: '', tone: 'heartfelt', recipientName: '', fromName: '', relationship: '', moments: [''], extra: '', sceneCount: 6 },
    story: null,
    updatedAt: ''
  };
}

// Cleans a draft without requiring it to be complete (a half-filled form is
// a fine draft). Returns { ok, value } or { ok:false, error }.
export function checkDraft(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'not_a_draft' };
  if (input.version !== DRAFT_VERSION) return { ok: false, error: 'wrong_version' };
  const d = input.details && typeof input.details === 'object' ? input.details : null;
  if (!d) return { ok: false, error: 'missing_details' };
  const base = emptyDraft();
  const details = {
    occasion: OCCASIONS.some((o) => o.id === d.occasion) ? d.occasion : '',
    tone: TONES.some((t) => t.id === d.tone) ? d.tone : 'heartfelt',
    recipientName: cleanText(d.recipientName, LIMITS.nameMax),
    fromName: cleanText(d.fromName, LIMITS.nameMax),
    relationship: cleanText(d.relationship, LIMITS.relationshipMax),
    moments: Array.isArray(d.moments) ? d.moments.slice(0, LIMITS.momentsMax).map((m) => cleanText(m, LIMITS.momentMax)) : [''],
    extra: cleanText(d.extra, LIMITS.extraMax),
    sceneCount: Number.isInteger(d.sceneCount) && d.sceneCount >= LIMITS.scenesMin && d.sceneCount <= LIMITS.scenesMax ? d.sceneCount : 6
  };
  if (!details.moments.length) details.moments = [''];
  let story = null;
  if (input.story !== null && input.story !== undefined) {
    const n = normalizeStory(input.story, details.occasion);
    if (!n.ok) return { ok: false, error: 'bad_story' };
    story = n.value;
  }
  let step = STEPS.includes(input.step) ? input.step : base.step;
  if (!story && (step === 'edit' || step === 'preview')) step = 'story';
  return { ok: true, value: { version: DRAFT_VERSION, step, details, story, updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt.slice(0, 40) : '' } };
}

export function serializeDraft(draft) {
  return JSON.stringify({ ...draft, updatedAt: new Date().toISOString() });
}

export function parseDraft(text) {
  if (typeof text !== 'string') return { ok: false, error: 'empty' };
  if (text.length > IMPORT_MAX_BYTES) return { ok: false, error: 'too_large' };
  let obj;
  try { obj = JSON.parse(text); } catch { return { ok: false, error: 'not_json' }; }
  return checkDraft(obj);
}

// storage: anything with getItem/setItem/removeItem (localStorage or a fake).
export function createDraftStore(storage) {
  function load() {
    let raw = null;
    try { raw = storage.getItem(DRAFT_KEY); } catch { return { ok: false, error: 'storage_unavailable' }; }
    if (raw === null) return { ok: false, error: 'none' };
    const r = parseDraft(raw);
    if (!r.ok) {
      // Keep the unreadable copy aside instead of losing it.
      try { storage.setItem(UNREADABLE_KEY, raw); } catch { /* ignore */ }
    }
    return r;
  }
  function save(draft) {
    const checked = checkDraft(draft);
    if (!checked.ok) return { ok: false, error: checked.error };
    try {
      storage.setItem(DRAFT_KEY, serializeDraft(checked.value));
      return { ok: true };
    } catch {
      return { ok: false, error: 'storage_full' };
    }
  }
  function clear() {
    try { storage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
  }
  return { load, save, clear };
}

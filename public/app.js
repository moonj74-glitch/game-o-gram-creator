// Game O'Gram Creator: the step-by-step flow in the browser.
// occasion -> details -> story -> edit -> preview, with the draft saved in
// this browser after every change. Everything shown on the page is set with
// textContent or form values, never as HTML.

import { OCCASIONS, TONES, SCENERY, PROPS, REWRITE_STYLES, LIMITS, validateDetails, normalizeStory, normalizeScene } from './lib/rules.js';
import { emptyDraft, checkDraft, createDraftStore, serializeDraft, parseDraft, STEPS } from './lib/draft.js';
import { postJson, getJson, ApiError } from './lib/api.js';
import { templateStory } from './lib/templates.js';
import { DEMO_DRAFT } from './lib/demo.js';
import { createPlayer } from './lib/player.js';
import { buildStandaloneHtml } from './lib/export.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, text) => {
  const n = document.createElement(tag);
  Object.assign(n, props);
  if (text !== undefined) n.textContent = text;
  return n;
};

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
let storage;
try { storage = window.localStorage; storage.getItem('x'); } catch { storage = memoryStorage(); }
const store = createDraftStore(storage);

let draft = emptyDraft();
let player = null;
let undoDraft = null;
let busy = false;
let saveTimer = null;
let settings = { aiMode: 'demo', limits: {} };
// While the "pick up where you left off" question is open, nothing is saved,
// so typing before answering can never overwrite the saved draft.
let holdSaving = false;
let pendingSaved = null;

// ---------- saving ----------
function persistSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistNow, 300);
}
function persistNow() {
  clearTimeout(saveTimer);
  if (holdSaving) return;
  const r = store.save(draft);
  if (!r.ok && r.error === 'storage_full') notify("Couldn't save your draft in this browser. Use \"Save draft to a file\" to keep it.");
}
window.addEventListener('pagehide', persistNow);

function notify(text, { undo = false } = {}) {
  $('notice-text').textContent = text;
  $('notice-undo').hidden = !undo;
  $('notice').hidden = false;
}
$('notice-close').addEventListener('click', () => { $('notice').hidden = true; undoDraft = null; });
$('notice-undo').addEventListener('click', () => {
  if (undoDraft) { draft = undoDraft; undoDraft = null; persistNow(); renderAll(); go(draft.step, false); }
  $('notice').hidden = true;
});

function replaceDraft(next, message) {
  if (holdSaving) { holdSaving = false; $('resume').hidden = true; undoDraft = pendingSaved; } else undoDraft = draft;
  draft = next;
  persistNow();
  renderAll();
  go(draft.step, true);
  notify(message, { undo: true });
}

// ---------- step navigation ----------
function go(step, focus = true) {
  if (!STEPS.includes(step)) step = 'occasion';
  if ((step === 'edit' || step === 'preview') && !draft.story) step = 'story';
  if (player && step !== 'preview') { player.destroy(); player = null; }
  draft.step = step;
  document.querySelectorAll('section[data-step]').forEach((s) => { s.hidden = s.dataset.step !== step; });
  document.querySelectorAll('#steps li').forEach((li) => {
    if (li.dataset.for === step) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
  });
  if (step === 'story') renderStoryStep();
  if (step === 'edit') renderEdit();
  if (step === 'preview') startPreview();
  if (focus) { const h = document.querySelector(`section[data-step="${step}"] h2`); if (h) h.focus(); }
  persistSoon();
}

function canLeave(from, to) {
  const order = STEPS.indexOf(to) - STEPS.indexOf(from);
  if (order <= 0) return true;
  if (from === 'occasion') {
    const ok = !!draft.details.occasion;
    $('err-occasion').textContent = ok ? '' : 'Pick an occasion.';
    return ok;
  }
  if (from === 'details') return showDetailErrors();
  if (from === 'edit') return checkEdit();
  return true;
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-go]');
  if (!btn) return;
  if (canLeave(draft.step, btn.dataset.go)) go(btn.dataset.go);
});

// ---------- step 1: occasion ----------
function renderOccasion() {
  const grid = $('occasions');
  grid.textContent = '';
  OCCASIONS.forEach((o) => {
    const b = make('button', { type: 'button', className: 'choice' }, o.label);
    b.setAttribute('aria-pressed', String(draft.details.occasion === o.id));
    b.addEventListener('click', () => { draft.details.occasion = o.id; $('err-occasion').textContent = ''; renderOccasion(); persistSoon(); });
    grid.append(b);
  });
  const tones = $('tones');
  tones.textContent = '';
  TONES.forEach((t) => {
    const b = make('button', { type: 'button', className: 'choice' }, t.label);
    b.setAttribute('aria-pressed', String(draft.details.tone === t.id));
    b.addEventListener('click', () => { draft.details.tone = t.id; renderOccasion(); persistSoon(); });
    tones.append(b);
  });
}

// ---------- step 2: details ----------
const FIELDS = ['recipientName', 'fromName', 'relationship', 'extra'];
FIELDS.forEach((f) => $('f-' + f).addEventListener('input', (e) => { draft.details[f] = e.target.value; persistSoon(); }));
for (let n = LIMITS.scenesMin; n <= LIMITS.scenesMax; n += 1) $('f-sceneCount').append(make('option', { value: String(n) }, String(n)));
$('f-sceneCount').addEventListener('change', (e) => { draft.details.sceneCount = Number(e.target.value); persistSoon(); });
$('add-moment').addEventListener('click', () => {
  if (draft.details.moments.length >= LIMITS.momentsMax) return;
  draft.details.moments.push('');
  renderMoments();
  const inputs = $('moments').querySelectorAll('input');
  inputs[inputs.length - 1].focus();
  persistSoon();
});

function renderMoments() {
  const list = $('moments');
  list.textContent = '';
  draft.details.moments.forEach((m, i) => {
    const li = make('li');
    const input = make('input', { value: m, maxLength: LIMITS.momentMax, autocomplete: 'off' });
    input.setAttribute('aria-label', `Memory ${i + 1}`);
    input.addEventListener('input', (e) => { draft.details.moments[i] = e.target.value; persistSoon(); });
    li.append(input);
    if (draft.details.moments.length > 1) {
      const rm = make('button', { type: 'button' }, 'Remove');
      rm.setAttribute('aria-label', `Remove memory ${i + 1}`);
      rm.addEventListener('click', () => { draft.details.moments.splice(i, 1); renderMoments(); persistSoon(); });
      li.append(rm);
    }
    list.append(li);
  });
  $('add-moment').disabled = draft.details.moments.length >= LIMITS.momentsMax;
}

function renderDetails() {
  FIELDS.forEach((f) => { $('f-' + f).value = draft.details[f] || ''; });
  $('f-sceneCount').value = String(draft.details.sceneCount);
  renderMoments();
}

function showDetailErrors() {
  const v = validateDetails(draft.details);
  ['recipientName', 'fromName', 'relationship', 'moments', 'extra', 'links'].forEach((k) => { $('err-' + k).textContent = v.errors[k] || ''; });
  ['recipientName', 'fromName', 'relationship', 'extra'].forEach((k) => {
    if (v.errors[k]) $('f-' + k).setAttribute('aria-invalid', 'true'); else $('f-' + k).removeAttribute('aria-invalid');
  });
  if (!v.ok) {
    const first = ['recipientName', 'fromName', 'relationship', 'extra'].find((k) => v.errors[k]);
    if (first) $('f-' + first).focus();
    else if (v.errors.moments || v.errors.links) {
      // The memories have no single box of their own; move to the first one
      // so a screen reader reads the group's error with it.
      const firstMemory = $('moments').querySelector('input');
      if (firstMemory) firstMemory.focus();
    }
  }
  return v.ok;
}

// ---------- step 3: story ----------
function renderStoryStep() {
  const d = draft.details;
  const occ = OCCASIONS.find((o) => o.id === d.occasion);
  $('story-summary').textContent = `${occ ? occ.label : 'A celebration'} for ${d.recipientName || 'someone special'}, ${d.sceneCount} scenes.` +
    (settings.aiMode === 'demo' ? ' This test site uses a practice story writer, so the stories are simple.' : '');
  $('to-edit').hidden = !draft.story;
  $('generate').textContent = draft.story ? 'Write a new story' : 'Write my story';
  $('story-error').hidden = true;
  $('story-status').textContent = '';
}

async function generate() {
  if (busy) return;
  if (!showDetailErrors()) { go('details'); return; }
  busy = true;
  $('generate').disabled = true;
  $('story-error').hidden = true;
  $('story-status').textContent = 'Writing your story…';
  try {
    const v = validateDetails(draft.details);
    const { story } = await postJson('/api/story', { details: v.value });
    const n = normalizeStory(story, draft.details.occasion);
    if (!n.ok) throw new ApiError('bad_output', 'That story came back garbled. Try again.');
    draft.story = n.value;
    $('story-status').textContent = 'Done.';
    persistNow();
    go('edit');
  } catch (err) {
    showStoryError(err);
  } finally {
    busy = false;
    $('generate').disabled = false;
  }
}

function showStoryError(err) {
  $('story-status').textContent = '';
  let msg = err instanceof ApiError ? err.message : 'Something went wrong.';
  if (err.code === 'rate_limited' && err.retryAfterSec) msg += ` You can try again in about ${Math.ceil(err.retryAfterSec / 60)} minutes.`;
  $('story-error-text').textContent = msg;
  $('retry').hidden = ['rate_limited', 'budget_exhausted', 'provider_config', 'invalid'].includes(err.code);
  $('story-error').hidden = false;
  $('fallback').focus();
}

function writeMyself() {
  draft.story = normalizeStory(templateStory(draft.details), draft.details.occasion).value;
  persistNow();
  go('edit');
}
$('generate').addEventListener('click', generate);
$('retry').addEventListener('click', generate);
$('self-write').addEventListener('click', () => { if (!draft.story || window.confirm('Replace your current story with a blank starter?')) writeMyself(); });
$('fallback').addEventListener('click', writeMyself);

// ---------- step 4: edit ----------
$('e-title').addEventListener('input', (e) => { draft.story.title = e.target.value; persistSoon(); });
$('e-button').addEventListener('input', (e) => { draft.story.finale.buttonLabel = e.target.value; persistSoon(); });
$('e-message').addEventListener('input', (e) => { draft.story.finale.message = e.target.value; persistSoon(); });
$('add-scene').addEventListener('click', () => {
  if (draft.story.scenes.length >= LIMITS.scenesMax) return;
  draft.story.scenes.push({ heading: 'New scene', text: '', scenery: 'park', props: [] });
  renderScenes();
  const cards = $('scenes').querySelectorAll('textarea');
  cards[cards.length - 1].focus();
  persistSoon();
});

function renderEdit() {
  $('e-title').value = draft.story.title;
  $('e-button').value = draft.story.finale.buttonLabel;
  $('e-message').value = draft.story.finale.message;
  $('err-edit').textContent = '';
  renderScenes();
}

function sceneCard(scene, i, total) {
  const li = make('li');
  const h = make('input', { value: scene.heading, maxLength: LIMITS.headingMax });
  h.setAttribute('aria-label', `Scene ${i + 1} heading`);
  h.addEventListener('input', (e) => { scene.heading = e.target.value; persistSoon(); });
  const t = make('textarea', { value: scene.text, maxLength: LIMITS.sceneTextMax, rows: 2 });
  t.setAttribute('aria-label', `Scene ${i + 1} words`);
  t.addEventListener('input', (e) => { scene.text = e.target.value; persistSoon(); });
  const label = make('p', { className: 'hint' }, `Scene ${i + 1}`);

  const sc = make('select');
  sc.setAttribute('aria-label', `Scene ${i + 1} backdrop`);
  SCENERY.forEach((s) => sc.append(make('option', { value: s, selected: s === scene.scenery }, s.replace(/-/g, ' '))));
  sc.addEventListener('change', (e) => { scene.scenery = e.target.value; persistSoon(); });

  const props = make('div', { className: 'props' });
  props.setAttribute('role', 'group');
  props.setAttribute('aria-label', `Scene ${i + 1} props, up to ${LIMITS.propsPerScene}`);
  PROPS.forEach((p) => {
    const on = scene.props.includes(p);
    const b = make('button', { type: 'button' }, p);
    b.setAttribute('aria-pressed', String(on));
    b.addEventListener('click', () => {
      if (scene.props.includes(p)) scene.props = scene.props.filter((x) => x !== p);
      else if (scene.props.length < LIMITS.propsPerScene) scene.props.push(p);
      renderScenes();
      persistSoon();
    });
    props.append(b);
  });
  const propsBox = make('details');
  propsBox.append(make('summary', {}, `Props: ${scene.props.join(' ') || 'none'}`), props);

  const tools = make('div', { className: 'scene-tools' });
  const style = make('select');
  style.setAttribute('aria-label', `Rewrite style for scene ${i + 1}`);
  REWRITE_STYLES.forEach((s) => style.append(make('option', { value: s.id }, s.label)));
  const rewrite = make('button', { type: 'button' }, 'Rewrite');
  const err = make('p', { className: 'scene-error', role: 'status' });
  rewrite.addEventListener('click', () => rewriteScene(i, style.value, rewrite, err));
  const up = make('button', { type: 'button', disabled: i === 0 }, 'Move up');
  up.addEventListener('click', () => moveScene(i, -1));
  const down = make('button', { type: 'button', disabled: i === total - 1 }, 'Move down');
  down.addEventListener('click', () => moveScene(i, 1));
  const del = make('button', { type: 'button', disabled: total <= LIMITS.scenesMin }, 'Delete');
  del.addEventListener('click', () => { draft.story.scenes.splice(i, 1); renderScenes(); persistSoon(); });
  tools.append(sc, style, rewrite, up, down, del);
  li.append(label, h, t, propsBox, tools, err);
  return li;
}

function renderScenes() {
  const list = $('scenes');
  const open = [...list.querySelectorAll('details')].map((d) => d.open);
  list.textContent = '';
  draft.story.scenes.forEach((s, i) => {
    const card = sceneCard(s, i, draft.story.scenes.length);
    if (open[i]) card.querySelector('details').open = true;
    list.append(card);
  });
  $('add-scene').disabled = draft.story.scenes.length >= LIMITS.scenesMax;
}

function moveScene(i, dir) {
  const s = draft.story.scenes;
  const j = i + dir;
  if (j < 0 || j >= s.length) return;
  [s[i], s[j]] = [s[j], s[i]];
  renderScenes();
  persistSoon();
}

async function rewriteScene(i, styleId, btn, errEl) {
  const scene = normalizeScene(draft.story.scenes[i]);
  if (!scene) { errEl.textContent = 'Write something in this scene first.'; return; }
  const v = validateDetails(draft.details);
  if (!v.ok) { errEl.textContent = 'Some details need fixing first.'; return; }
  btn.disabled = true;
  errEl.textContent = 'Rewriting…';
  try {
    const out = await postJson('/api/scene', { details: v.value, title: draft.story.title, scene, style: styleId });
    const fresh = normalizeScene(out.scene);
    if (!fresh) throw new ApiError('bad_output', 'That rewrite came back garbled.');
    draft.story.scenes[i] = fresh;
    persistNow();
    renderScenes();
  } catch (e) {
    errEl.textContent = (e instanceof ApiError ? e.message : 'Something went wrong.') + ' Your scene is unchanged.';
    btn.disabled = false;
  }
}

function checkEdit() {
  const n = normalizeStory(draft.story, draft.details.occasion);
  if (!n.ok) {
    const why = { missing_title: 'Give it a title.', too_few_scenes: `Keep at least ${LIMITS.scenesMin} scenes with words in them.`, missing_finale: 'Write a closing message.' };
    $('err-edit').textContent = why[n.error] || 'Something needs fixing.';
    return false;
  }
  $('err-edit').textContent = '';
  return true;
}

// ---------- step 5: preview ----------
function startPreview() {
  const n = normalizeStory(draft.story, draft.details.occasion);
  if (!n.ok) { go('edit'); return; }
  if (player) player.destroy();
  player = createPlayer($('player'), n.value);
  player.play();
}

async function download() {
  const n = normalizeStory(draft.story, draft.details.occasion);
  if (!n.ok) return;
  try {
    const [js, css] = await Promise.all([fetch('/lib/player.js').then((r) => r.text()), fetch('/player.css').then((r) => r.text())]);
    const html = buildStandaloneHtml(n.value, js, css);
    saveBlob(html, 'text/html', fileName(n.value.title) + '.html');
  } catch {
    notify("Couldn't build the download. Check your connection and try again.");
  }
}
$('download').addEventListener('click', download);

function fileName(title) {
  return (title || 'game-o-gram').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'game-o-gram';
}
function saveBlob(text, type, name) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = make('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- footer tools ----------
$('save-file').addEventListener('click', () => {
  const c = checkDraft(draft);
  if (c.ok) saveBlob(serializeDraft(c.value), 'application/json', 'game-o-gram-draft.json');
});
$('open-file').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const text = await file.text().catch(() => null);
  const r = parseDraft(text);
  if (!r.ok) { notify("That file isn't a Game O'Gram draft we can open. Your current draft is unchanged."); return; }
  replaceDraft(r.value, 'Opened your draft file.');
});
$('demo').addEventListener('click', () => replaceDraft(checkDraft(DEMO_DRAFT).value, 'Showing the example. Your own draft is one tap away.'));
$('start-over').addEventListener('click', () => replaceDraft(emptyDraft(), 'Started fresh.'));

// ---------- start up ----------
function renderAll() {
  renderOccasion();
  renderDetails();
}

async function boot() {
  try {
    settings = await getJson('/api/settings');
  } catch { /* keep defaults */ }
  if (settings.aiMode === 'demo') {
    $('mode-note').textContent = 'Test site: stories come from a simple practice writer, not a live AI.';
    $('mode-note').hidden = false;
  }
  const saved = store.load();
  renderAll();
  go('occasion', false);
  if (saved.ok) {
    const when = saved.value.updatedAt ? new Date(saved.value.updatedAt) : null;
    $('resume-text').textContent = `You have a saved draft${saved.value.details.recipientName ? ' for ' + saved.value.details.recipientName : ''}${when && !isNaN(when) ? ' from ' + when.toLocaleString() : ''}.`;
    $('resume').hidden = false;
    holdSaving = true;
    pendingSaved = saved.value;
    $('resume-yes').onclick = () => { holdSaving = false; draft = saved.value; $('resume').hidden = true; renderAll(); go(draft.step); };
    $('resume-no').onclick = () => { holdSaving = false; $('resume').hidden = true; undoDraft = saved.value; draft = emptyDraft(); persistNow(); notify('Started fresh.', { undo: true }); };
  } else if (saved.error !== 'none' && saved.error !== 'storage_unavailable') {
    notify("We found a saved draft but couldn't read it. A copy was kept aside in this browser, and you're starting fresh.");
  }
}
boot();

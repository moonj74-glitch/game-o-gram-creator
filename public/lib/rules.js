// Shared content rules for Game O'Gram Creator.
// Loaded by the browser (for friendly form hints) and by the server (as the
// authority). The server never trusts the browser's checks.

export const OCCASIONS = [
  { id: 'birthday', label: 'Birthday', finaleLabel: 'Open your birthday surprise' },
  { id: 'promotion', label: 'New job or promotion', finaleLabel: 'Open the door to the new office' },
  { id: 'retirement', label: 'Retirement', finaleLabel: 'Start the retirement party' },
  { id: 'graduation', label: 'Graduation', finaleLabel: 'Toss the cap' },
  { id: 'anniversary', label: 'Anniversary', finaleLabel: 'Open the anniversary surprise' },
  { id: 'thank-you', label: 'Thank you', finaleLabel: 'Open your thank-you' },
  { id: 'new-baby', label: 'New baby', finaleLabel: 'Welcome the new arrival' },
  { id: 'holiday', label: 'Holiday greeting', finaleLabel: 'Open the holiday surprise' },
  { id: 'just-because', label: 'Just because', finaleLabel: 'Open the surprise' }
];

export const TONES = [
  { id: 'heartfelt', label: 'Heartfelt' },
  { id: 'funny', label: 'Funny' },
  { id: 'campy', label: 'Big and campy' },
  { id: 'adventure', label: 'Adventure' }
];

export const SCENERY = [
  'cozy-home', 'park', 'stage', 'office', 'beach', 'city', 'night-sky', 'space',
  'kitchen', 'classroom', 'mountains', 'party', 'garden', 'ocean', 'forest', 'road-trip'
];

// Props are drawn from a fixed list so the AI can never inject markup or links.
export const PROPS = [
  '🎂', '🎈', '🎉', '🎁', '🎓', '💼', '☕', '🎸', '🎭', '📚', '🏆', '⭐', '🌟', '❤️',
  '🌻', '🌊', '🏔️', '🚗', '✈️', '🚀', '🐶', '🐱', '🍕', '🍰', '🎤', '🎨', '⚽',
  '🏀', '🎮', '🌙', '☀️', '🌈', '🍀', '👶', '🍼', '🎄', '🕯️', '🧁', '🥂', '💐'
];

export const REWRITE_STYLES = [
  { id: 'funnier', label: 'Make it funnier' },
  { id: 'warmer', label: 'Make it warmer' },
  { id: 'shorter', label: 'Make it shorter' },
  { id: 'bigger', label: 'Make it bigger and sillier' }
];

export const LIMITS = {
  nameMax: 40,
  relationshipMax: 60,
  momentMax: 160,
  momentsMin: 1,
  momentsMax: 5,
  extraMax: 300,
  scenesMin: 3,
  scenesMax: 8,
  titleMax: 80,
  headingMax: 60,
  sceneTextMax: 280,
  finaleMessageMax: 400,
  buttonLabelMax: 40,
  propsPerScene: 3
};

const ids = (list) => list.map((x) => x.id);

// Look-alikes of < and > (full-width, small, angle quotes, math brackets)
// that a model might read as the end of the <details> fence.
const BRACKETS = /[<>\uFF1C\uFF1E\uFE64\uFE65\u2039\u203A\u2329\u232A\u27E8\u27E9\u3008\u3009\u276C\u276D\u2770\u2771]/g;

// Remove control characters and angle brackets, collapse whitespace.
// Invisible format characters (Unicode category Cf) are dropped: they include
// direction overrides and the "tag" characters that can hide instructions a
// person can't see but a model can read.
export function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  let s = value.normalize('NFC');
  // eslint-disable-next-line no-control-regex
  s = s.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\u2028\u2029]/g, ' ');
  s = s.replace(/\p{Cf}/gu, '');
  s = s.replace(BRACKETS, '');
  s = s.replace(/\s+/g, ' ').trim();
  if (max && s.length > max) s = s.slice(0, max).trim();
  return s;
}

// Web and IP addresses. The list covers the endings people actually type;
// it's a courtesy check (everything is shown as plain text anyway), not a wall.
const URLISH = new RegExp([
  'https?:\\/\\/',
  'www\\.',
  '\\b[a-z0-9-]+\\.(?:com|net|org|io|ly|co|app|xyz|info|biz|me|us|uk|ca|de|dev|site|online|shop|store|tv|gg|ai|link|click|top|club|live|page|gl|to)\\b',
  '\\b\\d{1,3}(?:\\.\\d{1,3}){3}\\b'
].join('|'), 'i');

// Validate the "details" a visitor typed. Returns { ok, value, errors }.
// value is a cleaned copy holding only known fields.
export function validateDetails(input) {
  const errors = {};
  const d = input && typeof input === 'object' ? input : {};
  const value = {
    occasion: typeof d.occasion === 'string' ? d.occasion : '',
    tone: typeof d.tone === 'string' ? d.tone : 'heartfelt',
    recipientName: cleanText(d.recipientName, LIMITS.nameMax + 1),
    fromName: cleanText(d.fromName, LIMITS.nameMax + 1),
    relationship: cleanText(d.relationship, LIMITS.relationshipMax + 1),
    moments: Array.isArray(d.moments)
      ? d.moments.slice(0, LIMITS.momentsMax + 1).map((m) => cleanText(m, LIMITS.momentMax + 1)).filter(Boolean)
      : [],
    extra: cleanText(d.extra, LIMITS.extraMax + 1),
    sceneCount: Number.isInteger(d.sceneCount) ? d.sceneCount : 6
  };
  if (!ids(OCCASIONS).includes(value.occasion)) errors.occasion = 'Pick an occasion.';
  if (!ids(TONES).includes(value.tone)) errors.tone = 'Pick a tone.';
  if (!value.recipientName) errors.recipientName = 'Who is this for?';
  else if (value.recipientName.length > LIMITS.nameMax) errors.recipientName = `Keep the name under ${LIMITS.nameMax} characters.`;
  if (value.fromName.length > LIMITS.nameMax) errors.fromName = `Keep the name under ${LIMITS.nameMax} characters.`;
  if (value.relationship.length > LIMITS.relationshipMax) errors.relationship = `Keep this under ${LIMITS.relationshipMax} characters.`;
  if (value.moments.length < LIMITS.momentsMin) errors.moments = 'Add at least one memory or fun fact.';
  else if (value.moments.length > LIMITS.momentsMax) errors.moments = `Use up to ${LIMITS.momentsMax} memories.`;
  else if (value.moments.some((m) => m.length > LIMITS.momentMax)) errors.moments = `Keep each memory under ${LIMITS.momentMax} characters.`;
  if (value.extra.length > LIMITS.extraMax) errors.extra = `Keep this under ${LIMITS.extraMax} characters.`;
  if (value.sceneCount < LIMITS.scenesMin || value.sceneCount > LIMITS.scenesMax) errors.sceneCount = `Choose ${LIMITS.scenesMin} to ${LIMITS.scenesMax} scenes.`;
  const all = [value.recipientName, value.fromName, value.relationship, value.extra, ...value.moments].join(' ');
  if (URLISH.test(all)) errors.links = 'Please leave out web addresses.';
  return { ok: Object.keys(errors).length === 0, value, errors };
}

function cleanProps(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((p) => PROPS.includes(p)).slice(0, LIMITS.propsPerScene);
}

// Validate one scene from the AI or from the editor. Returns null if unusable.
export function normalizeScene(scene) {
  if (!scene || typeof scene !== 'object') return null;
  const heading = cleanText(scene.heading, LIMITS.headingMax);
  const text = cleanText(scene.text, LIMITS.sceneTextMax);
  if (!text) return null;
  const scenery = SCENERY.includes(scene.scenery) ? scene.scenery : 'cozy-home';
  return { heading, text, scenery, props: cleanProps(scene.props) };
}

// Validate a whole story. Returns { ok, value, error }.
export function normalizeStory(story, occasionId) {
  if (!story || typeof story !== 'object') return { ok: false, error: 'not_an_object' };
  const title = cleanText(story.title, LIMITS.titleMax);
  const scenes = Array.isArray(story.scenes)
    ? story.scenes.slice(0, LIMITS.scenesMax).map(normalizeScene).filter(Boolean)
    : [];
  const occasion = OCCASIONS.find((o) => o.id === occasionId) || OCCASIONS[OCCASIONS.length - 1];
  const f = story.finale && typeof story.finale === 'object' ? story.finale : {};
  const finale = {
    buttonLabel: cleanText(f.buttonLabel, LIMITS.buttonLabelMax) || occasion.finaleLabel,
    message: cleanText(f.message, LIMITS.finaleMessageMax)
  };
  if (!title) return { ok: false, error: 'missing_title' };
  if (scenes.length < LIMITS.scenesMin) return { ok: false, error: 'too_few_scenes' };
  if (!finale.message) return { ok: false, error: 'missing_finale' };
  return { ok: true, value: { title, scenes, finale } };
}

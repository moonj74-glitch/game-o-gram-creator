import { OCCASIONS } from '../../public/lib/rules.js';

// A simulated AI provider for development, tests and the public demo.
// It costs nothing and makes no network calls. MOCK_MODE switches it into
// failure modes so the app's error handling can be tested on purpose:
//   ok         normal stories
//   fail       every call errors (like a provider outage)
//   flaky      every other call errors
//   slow       answers after mockDelayMs (use with a short AI_TIMEOUT_MS)
//   malformed  returns text that isn't valid JSON
//   bad-shape  returns JSON with no scenes
//   decline    the model declines the request

const SCENERY_BY_OCCASION = {
  birthday: ['cozy-home', 'park', 'party'],
  promotion: ['classroom', 'city', 'office'],
  retirement: ['office', 'road-trip', 'beach'],
  graduation: ['classroom', 'stage', 'park'],
  anniversary: ['city', 'cozy-home', 'night-sky'],
  'thank-you': ['garden', 'kitchen', 'cozy-home'],
  'new-baby': ['cozy-home', 'garden', 'night-sky'],
  holiday: ['cozy-home', 'kitchen', 'night-sky'],
  'just-because': ['park', 'city', 'garden']
};
const PROPS_BY_OCCASION = {
  birthday: ['🎂', '🎈', '🎉'],
  promotion: ['💼', '☕', '🏆'],
  retirement: ['🚗', '☀️', '🥂'],
  graduation: ['🎓', '📚', '⭐'],
  anniversary: ['❤️', '💐', '🌙'],
  'thank-you': ['💐', '🌻', '⭐'],
  'new-baby': ['👶', '🍼', '🌙'],
  holiday: ['🎄', '🕯️', '🎁'],
  'just-because': ['🌈', '⭐', '🍀']
};

const TONE_LINES = {
  heartfelt: 'and everyone who loves them felt it.',
  funny: 'and somehow nobody was surprised.',
  campy: 'and a marching band appeared out of nowhere.',
  adventure: 'and the next quest was already waiting.'
};

export function createMockProvider({ mode = 'ok', delayMs = 300 } = {}) {
  let calls = 0;

  function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      if (signal) {
        signal.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); }, { once: true });
      }
    });
  }

  function storyFor(d) {
    const name = d.recipientName;
    const scenery = SCENERY_BY_OCCASION[d.occasion] || SCENERY_BY_OCCASION['just-because'];
    const props = PROPS_BY_OCCASION[d.occasion] || PROPS_BY_OCCASION['just-because'];
    const occasion = OCCASIONS.find((o) => o.id === d.occasion);
    const tail = TONE_LINES[d.tone] || TONE_LINES.heartfelt;
    const scenes = [];
    scenes.push({ heading: `Once upon a time`, text: `This is the story of ${name}, ${tail}`, scenery: scenery[0], props: [props[2]] });
    d.moments.forEach((m, i) => {
      scenes.push({
        heading: `Chapter ${i + 1}`,
        text: `Remember when ${m.replace(/[.!?]+$/, '')}? Classic ${name}.`,
        scenery: scenery[(i + 1) % scenery.length],
        props: [props[i % props.length]]
      });
    });
    while (scenes.length < d.sceneCount - 1) {
      scenes.push({ heading: 'Meanwhile', text: `The world kept turning, and ${name} kept making it better.`, scenery: scenery[1], props: ['⭐'] });
    }
    scenes.splice(d.sceneCount - 1);
    scenes.push({ heading: 'And now', text: `Which brings us to today: ${occasion ? occasion.label.toLowerCase() : 'a big day'} for ${name}.`, scenery: scenery[2], props: props.slice(0, 2) });
    return {
      declined: false,
      title: `${name}'s Big Day`,
      scenes,
      finale: {
        buttonLabel: occasion ? occasion.finaleLabel : 'Open the surprise',
        message: d.fromName ? `With love from ${d.fromName}. You deserve every bit of this, ${name}!` : `You deserve every bit of this, ${name}!`
      }
    };
  }

  async function generate({ kind, meta, user, maxTokens, signal }) {
    calls += 1;
    if (mode === 'slow') await sleep(delayMs, signal);
    else if (delayMs) await sleep(Math.min(delayMs, 50), signal);

    const usage = { inputTokens: Math.ceil(user.length / 3) + 300, outputTokens: Math.min(maxTokens, 500) };
    if (mode === 'fail' || (mode === 'flaky' && calls % 2 === 1)) {
      const e = new Error('Simulated provider outage');
      e.code = 'provider_unreachable';
      throw e;
    }
    if (mode === 'malformed') return { text: '{"title": "Half a story", "scenes": [', usage };
    if (mode === 'bad-shape') return { text: JSON.stringify({ declined: false, title: 'Empty', scenes: [], finale: { buttonLabel: 'x', message: 'y' } }), usage };
    if (mode === 'decline') return { text: JSON.stringify({ declined: true, title: '-', scenes: [], finale: { buttonLabel: '-', message: '-' } }), usage };

    if (kind === 'story') return { text: JSON.stringify(storyFor(meta.details)), usage };

    const s = meta.scene;
    const styled = {
      funnier: `${s.text.replace(/[.!?]+$/, '')}, and the cat filed a formal complaint.`,
      warmer: `${s.text.replace(/[.!?]+$/, '')}, and it felt like home.`,
      shorter: s.text.split(/(?<=[.!?])\s/)[0],
      bigger: `${s.text.replace(/[.!?]+$/, '')}! Fireworks! A parade! Possibly a llama!`
    }[meta.style] || s.text;
    return { text: JSON.stringify({ declined: false, scene: { heading: s.heading, text: styled, scenery: s.scenery, props: s.props || [] } }), usage };
  }

  return { name: 'mock', generate, calls: () => calls };
}

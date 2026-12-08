// Shared test fixtures. All names here are made up.
export const DETAILS = {
  occasion: 'retirement',
  tone: 'funny',
  recipientName: 'Marlo',
  fromName: 'The Tuesday crew',
  relationship: 'coworker',
  moments: ['She fixed the printer with a paperclip', 'Her chili won the office cook-off three years running'],
  extra: '',
  sceneCount: 5
};

export function fakeStorage() {
  const m = new Map();
  return {
    map: m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); }
  };
}

export function mockCfg(overrides = {}) {
  return {
    provider: 'mock', model: '', apiKey: '', allowLive: false, timeoutMs: 2000, maxConcurrent: 4,
    storyMaxTokens: 1400, sceneMaxTokens: 400, priceInPerMTok: 0.1, priceOutPerMTok: 0.5,
    mockMode: 'ok', mockDelayMs: 0, effort: '', ...overrides
  };
}

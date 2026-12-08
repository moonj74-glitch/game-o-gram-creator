// Server configuration. Everything comes from environment variables so that
// keys and private settings stay on the server and never reach browser code.
//
// Safe by default: with nothing set, the app runs on the mock AI (no cost,
// no network) and refuses to start a paid provider unless every guard below
// is set on purpose.

const num = (v, fallback) => {
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

export function loadConfig(env = process.env) {
  const provider = (env.AI_PROVIDER || 'mock').toLowerCase();
  const cfg = {
    port: num(env.PORT, 8787),
    host: env.HOST || '127.0.0.1',
    trustProxy: env.TRUST_PROXY === '1',
    // How many proxies sit in front of the app and add to X-Forwarded-For.
    proxyHops: num(env.TRUST_PROXY_HOPS, 1),
    // Private playtest: a shared code visitors enter once. Empty = open site.
    playtestCode: env.PLAYTEST_CODE || '',
    allowedOrigins: (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
    hsts: env.HSTS === '1',
    bodyLimitBytes: num(env.BODY_LIMIT_BYTES, 8192),

    ai: {
      provider,
      model: env.AI_MODEL || '',
      apiKey: env.AI_API_KEY || '',
      allowLive: env.ALLOW_LIVE_AI === 'yes',
      timeoutMs: num(env.AI_TIMEOUT_MS, 25000),
      maxConcurrent: num(env.AI_MAX_CONCURRENT, 4),
      storyMaxTokens: num(env.AI_STORY_MAX_TOKENS, 1400),
      sceneMaxTokens: num(env.AI_SCENE_MAX_TOKENS, 400),
      // Dollars per million tokens. Required for a live provider, so the
      // spending cap is always computed from real prices.
      priceInPerMTok: num(env.AI_PRICE_IN_PER_MTOK, provider === 'mock' ? 0.1 : NaN),
      priceOutPerMTok: num(env.AI_PRICE_OUT_PER_MTOK, provider === 'mock' ? 0.5 : NaN),
      effort: env.AI_EFFORT || '',
      mockMode: env.MOCK_MODE || 'ok',
      mockDelayMs: num(env.MOCK_DELAY_MS, 300)
    },

    limits: {
      // Per visitor (keyed by a daily-rotating hash of their IP, held in memory only).
      storiesPerHour: num(env.LIMIT_STORIES_PER_HOUR, 6),
      storiesPerDay: num(env.LIMIT_STORIES_PER_DAY, 15),
      rewritesPerDay: num(env.LIMIT_REWRITES_PER_DAY, 40),
      burstPerMinute: num(env.LIMIT_REQUESTS_PER_MINUTE, 10),
      // Whole-site spending caps in US dollars.
      dailyBudgetUsd: num(env.BUDGET_DAILY_USD, 1),
      monthlyBudgetUsd: num(env.BUDGET_MONTHLY_USD, 10),
      budgetFile: env.BUDGET_FILE || ''
    }
  };
  return cfg;
}

// Throws with a plain-language reason if the config is unsafe to run.
export function checkConfig(cfg) {
  const problems = [];
  const { ai, limits } = cfg;
  if (cfg.playtestCode && cfg.playtestCode.trim().length < 8) problems.push('PLAYTEST_CODE must be at least 8 characters.');
  if (!Number.isInteger(cfg.proxyHops) || cfg.proxyHops < 1) problems.push('TRUST_PROXY_HOPS must be a whole number, 1 or more.');
  if (!['mock', 'anthropic'].includes(ai.provider)) problems.push(`Unknown AI_PROVIDER "${ai.provider}". Use mock or anthropic.`);
  for (const [k, v] of Object.entries({ ...limits, port: cfg.port, bodyLimitBytes: cfg.bodyLimitBytes })) {
    if (k === 'budgetFile') continue;
    if (!Number.isFinite(v) || v < 0) problems.push(`${k} must be a non-negative number.`);
  }
  if (ai.provider !== 'mock') {
    if (!ai.allowLive) problems.push('A paid AI provider needs ALLOW_LIVE_AI=yes (set only after the project owner approves hosting and budget).');
    if (!ai.apiKey) problems.push('AI_API_KEY is missing.');
    if (!ai.model) problems.push('AI_MODEL is missing. Choose the model on purpose; there is no default.');
    if (!Number.isFinite(ai.priceInPerMTok) || !Number.isFinite(ai.priceOutPerMTok)) {
      problems.push('AI_PRICE_IN_PER_MTOK and AI_PRICE_OUT_PER_MTOK are required so the spending cap uses real prices.');
    }
    if (!(limits.dailyBudgetUsd > 0) || !(limits.monthlyBudgetUsd > 0)) problems.push('Set BUDGET_DAILY_USD and BUDGET_MONTHLY_USD above zero.');
    if (!limits.budgetFile) problems.push('BUDGET_FILE is required for a live provider so a restart cannot reset the spending cap.');
  }
  if (problems.length) {
    const err = new Error('Unsafe configuration:\n- ' + problems.join('\n- '));
    err.problems = problems;
    throw err;
  }
  return true;
}

// The non-secret settings the browser may see.
export function publicSettings(cfg) {
  return {
    aiMode: cfg.ai.provider === 'mock' ? 'demo' : 'live',
    limits: {
      storiesPerHour: cfg.limits.storiesPerHour,
      storiesPerDay: cfg.limits.storiesPerDay,
      rewritesPerDay: cfg.limits.rewritesPerDay
    }
  };
}

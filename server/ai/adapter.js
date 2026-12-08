// The one doorway between the web routes and any AI provider.
//
// Every call goes through the same checks, whichever provider is behind it:
//   1. a concurrency cap (extra requests get "busy", never a queue)
//   2. a spending reservation for the worst case, before the call
//   3. a hard timeout
//   4. settling the real cost from the provider's usage report
//   5. parsing and re-validating the answer with the shared content rules
// The provider only ever gets a fixed system prompt, the visitor's text fenced
// as data, and a JSON schema. It gets no tools.

import { buildStoryRequest, buildSceneRequest } from '../prompt.js';
import { normalizeStory, normalizeScene } from '../../public/lib/rules.js';
import { estimateTokens, costUsd } from '../limits/budget.js';
import { createMockProvider } from './mock.js';

export class AiError extends Error {
  constructor(code, message, { retryable = false, charged = false } = {}) {
    super(message || code);
    this.code = code;
    this.retryable = retryable;
    this.charged = charged;
  }
}

export async function createProvider(aiCfg, { client = null } = {}) {
  if (aiCfg.provider === 'mock') return createMockProvider({ mode: aiCfg.mockMode, delayMs: aiCfg.mockDelayMs });
  if (aiCfg.provider === 'anthropic') {
    const { createAnthropicProvider } = await import('./anthropic.js');
    return createAnthropicProvider({ apiKey: aiCfg.apiKey, model: aiCfg.model, effort: aiCfg.effort || '', client });
  }
  throw new Error(`Unknown provider ${aiCfg.provider}`);
}

function parseJson(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    // Some models wrap JSON in a code fence; take the outermost object.
    const a = text.indexOf('{');
    const b = text.lastIndexOf('}');
    if (a >= 0 && b > a) {
      try { return JSON.parse(text.slice(a, b + 1)); } catch { return null; }
    }
    return null;
  }
}

export function createAiService({ provider, aiCfg, budget }) {
  let inFlight = 0;
  const prices = { inPerMTok: aiCfg.priceInPerMTok, outPerMTok: aiCfg.priceOutPerMTok };

  async function call(kind, req, maxTokens, meta) {
    if (inFlight >= aiCfg.maxConcurrent) throw new AiError('busy', 'Too many stories are being written right now.', { retryable: true });

    const worst = costUsd(estimateTokens(req.system + req.user + JSON.stringify(req.schema)), maxTokens, prices);
    const r = budget.reserve(worst);
    if (!r.ok) throw new AiError('budget_exhausted', r.reason);

    inFlight += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), aiCfg.timeoutMs);
    let result;
    try {
      result = await provider.generate({ kind, meta, system: req.system, user: req.user, schema: req.schema, maxTokens, signal: controller.signal });
    } catch (err) {
      // A failed call is assumed to cost nothing, except a timeout, where the
      // provider may still have billed; charge the reservation to stay safe.
      const timedOut = controller.signal.aborted;
      budget.settle(r.reservation, timedOut ? NaN : 0);
      if (timedOut) throw new AiError('timeout', 'The story writer took too long.', { retryable: true, charged: true });
      const code = err && err.code === 'provider_config' ? 'provider_config' : 'provider_failed';
      throw new AiError(code, 'The story writer is unavailable.', { retryable: code !== 'provider_config' });
    } finally {
      clearTimeout(timer);
      inFlight -= 1;
    }

    const u = result.usage || {};
    const actual = Number.isFinite(u.inputTokens) && Number.isFinite(u.outputTokens) ? costUsd(u.inputTokens, u.outputTokens, prices) : NaN;
    budget.settle(r.reservation, actual);

    if (result.truncated) throw new AiError('bad_output', 'The story came back cut short.', { retryable: true, charged: true });
    const parsed = parseJson(result.text);
    if (!parsed) throw new AiError('bad_output', 'The story came back garbled.', { retryable: true, charged: true });
    if (parsed.declined === true) throw new AiError('declined', 'The story writer declined this request.', { charged: true });
    return parsed;
  }

  async function writeStory(details) {
    const req = buildStoryRequest(details);
    const parsed = await call('story', req, aiCfg.storyMaxTokens, { details });
    const n = normalizeStory(parsed, details.occasion);
    if (!n.ok) throw new AiError('bad_output', `Story failed checks: ${n.error}`, { retryable: true, charged: true });
    return n.value;
  }

  async function rewriteScene(details, title, scene, style) {
    const req = buildSceneRequest(details, title, scene, style);
    const parsed = await call('scene', req, aiCfg.sceneMaxTokens, { details, title, scene, style });
    const s = normalizeScene(parsed.scene);
    if (!s) throw new AiError('bad_output', 'Scene failed checks.', { retryable: true, charged: true });
    return s;
  }

  return { writeStory, rewriteScene, inFlight: () => inFlight, providerName: provider.name };
}

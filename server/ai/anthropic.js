// Live provider: Anthropic's Messages API through the official SDK.
//
// NOT ENABLED. It only loads when AI_PROVIDER=anthropic and every guard in
// config.js is set (ALLOW_LIVE_AI=yes, AI_API_KEY, AI_MODEL, prices, caps,
// BUDGET_FILE). The SDK is not installed in this repo yet; when the owner
// approves going live, run `npm install @anthropic-ai/sdk` and commit the
// lockfile. Tests run this file against a fake client, never the real API.
//
// The request carries no tools, so the model can't browse, run code or touch
// files. Output is constrained to a JSON schema and checked again by the
// server.

export async function createAnthropicProvider({ apiKey, model, effort = '', client = null }) {
  let Anthropic = null;
  if (!client) {
    const mod = await import('@anthropic-ai/sdk');
    Anthropic = mod.default;
    client = new Anthropic({ apiKey, maxRetries: 1 });
  }

  function classify(err) {
    if (err && err.name === 'AbortError') return 'provider_timeout';
    if (Anthropic) {
      if (err instanceof Anthropic.RateLimitError) return 'provider_busy';
      if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return 'provider_config';
      if (err instanceof Anthropic.BadRequestError) return 'provider_rejected';
      if (err instanceof Anthropic.APIConnectionError) return 'provider_unreachable';
      if (err instanceof Anthropic.APIError) return 'provider_error';
    }
    return (err && err.code) || 'provider_error';
  }

  async function generate({ system, user, schema, maxTokens, signal }) {
    const params = {
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: user }],
      output_config: { format: { type: 'json_schema', schema } }
    };
    if (effort) params.output_config.effort = effort;
    let response;
    try {
      response = await client.messages.create(params, { signal });
    } catch (err) {
      const e = new Error('AI provider call failed');
      e.code = classify(err);
      e.status = err && err.status;
      throw e;
    }
    const usage = {
      inputTokens: response.usage ? response.usage.input_tokens : NaN,
      outputTokens: response.usage ? response.usage.output_tokens : NaN
    };
    if (response.stop_reason === 'refusal') {
      return { text: JSON.stringify({ declined: true }), usage };
    }
    if (response.stop_reason === 'max_tokens') {
      return { text: '', usage, truncated: true };
    }
    const text = (response.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    return { text, usage };
  }

  return { name: 'anthropic', generate };
}

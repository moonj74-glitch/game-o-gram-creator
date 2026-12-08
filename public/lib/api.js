// Browser calls to the server. No keys or secrets here: the browser only ever
// talks to this site's own /api routes.

export class ApiError extends Error {
  constructor(code, message, { status = 0, retryAfterSec = 0, fields = null } = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.retryAfterSec = retryAfterSec;
    this.fields = fields;
  }
}

export async function postJson(path, body, { timeoutMs = 40000, fetchImpl = globalThis.fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetchImpl(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
      credentials: 'same-origin'
    });
  } catch (err) {
    throw new ApiError(controller.signal.aborted ? 'timeout' : 'offline',
      controller.signal.aborted ? 'That took too long. Try again, or write it yourself.' : "Can't reach the server. Check your connection, or write it yourself.");
  } finally {
    clearTimeout(timer);
  }
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) {
    const e = (data && data.error) || {};
    throw new ApiError(e.code || 'http_' + res.status, e.message || 'Something went wrong.', {
      status: res.status,
      retryAfterSec: Number(res.headers.get('Retry-After')) || 0,
      fields: e.fields || null
    });
  }
  return data;
}

export async function getJson(path, { fetchImpl = globalThis.fetch } = {}) {
  const res = await fetchImpl(path, { credentials: 'same-origin' });
  if (!res.ok) throw new ApiError('http_' + res.status, 'Could not load settings.', { status: res.status });
  return res.json();
}

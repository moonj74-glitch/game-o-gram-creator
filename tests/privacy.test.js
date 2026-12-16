// The public app must never carry the private family projects' details.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BLOCKED = [/\bpenny\b/i, /\bsarah\b/i, /\bdylan\b/i, /\bdolens\b/i, /\bjason\b/i, /\bmoon\b/i];

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

test('no private names in anything the public site serves or runs', () => {
  for (const f of [...files(join(ROOT, 'public')), ...files(join(ROOT, 'server'))]) {
    const text = readFileSync(f, 'utf8');
    for (const re of BLOCKED) assert.ok(!re.test(text), `${f} matches ${re}`);
  }
});

test('no API keys or secrets in browser code', () => {
  for (const f of files(join(ROOT, 'public'))) {
    const text = readFileSync(f, 'utf8');
    assert.ok(!/sk-ant-|AI_API_KEY|apiKey|x-api-key|anthropic\.com/i.test(text), f);
  }
});

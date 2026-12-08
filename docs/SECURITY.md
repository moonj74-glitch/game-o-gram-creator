# Security

## Keys and settings

- All keys and private settings are server environment variables. The
  browser gets only `/api/settings` (demo or live, and the visitor limits).
- A live AI provider won't start unless `ALLOW_LIVE_AI=yes`, a key, a model
  chosen on purpose, real prices, spending caps above zero and a ledger file
  are all set.
- `.env` is git-ignored.

## The AI can only do two things

- Write a story from the form, or rewrite one scene in one of four fixed
  styles. Visitors can't send it free-form instructions.
- Fixed system prompt. Visitor text is cleaned (no angle brackets, control or
  direction-override characters, no web addresses) and fenced as data.
- No tools: no browsing, code, files, computer or repositories.
- Output must match a JSON schema, then the server checks it again: lengths,
  scenery and props from fixed lists, at least three scenes, a finale.
- The browser shows all text with `textContent`, never as HTML.
- A "declined" answer from the AI is shown as a polite refusal.

## Web protections

- Strict Content-Security-Policy: scripts and styles from this site only, no
  inline script, no framing.
- nosniff, no-referrer, same-origin opener and resource policies, a
  Permissions-Policy that turns off camera, mic, location and payment;
  HSTS when `HSTS=1`.
- POSTs must be JSON, under 8 KB, from this site's own origin.
- Static files are served only from `public/`; path tricks and dotfiles get 404.
- Per-visitor rate limits, a site-wide concurrency cap and daily and monthly
  spending caps.
- Request and header timeouts on the server.

## Private playtest gate

- With `PLAYTEST_CODE` set, every page except the code page, its stylesheet,
  the privacy page, robots.txt and the health check sends visitors to the
  code page, and the API answers 401.
- The right code sets a 30-day HttpOnly, SameSite=Lax cookie (Secure when
  `HSTS=1`) holding an HMAC of the code, never the code. Changing the code
  locks everyone out.
- Five wrong tries per visitor per 15 minutes, then a wait. The code is
  compared in constant time. Pages say noindex, and robots.txt disallows all.

## Known gaps before a wide launch

- No bot check yet (Cloudflare Turnstile is the suggested free option).
- Limits are per instance and in memory: run one instance.
- `TRUST_PROXY=1` must only be set behind a proxy. The app takes the address
  the proxy added, counted from the right (`TRUST_PROXY_HOPS`, default 1).
  On Render this hasn't been checked yet. If it's wrong, every visitor could
  share one limit, so check it before connecting a paid AI. The playtest
  settings use generous limits because the practice writer is free.
- No content moderation beyond the AI's own refusal and the form rules.

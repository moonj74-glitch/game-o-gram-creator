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
- Invisible format characters (including Unicode "tag" characters that can
  hide text a person can't see) and look-alike angle brackets (full-width,
  angle quotes, math brackets) are removed, so typed text can't fake the end
  of the data fence. IP addresses and more web-address endings are refused.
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
  spending caps. IPv6 visitors are counted by their /64 network (one home or
  phone connection), and IPv4-mapped IPv6 counts as plain IPv4, so changing
  the end of an address doesn't reset the limits. A refund for a failed call
  gives back only that call's own hit.
- Spending cap: the input reservation uses the UTF-8 byte count (a true upper
  bound on tokens), and money reserved for calls still running is written to
  the ledger first, so a crash or restart counts it as spent rather than
  handing it out again.
- The downloaded story file carries its own Content-Security-Policy:
  `default-src 'none'`, its own inline script and styles only, `data:`
  pictures only, no connections, forms, frames or base URL.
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
- Limits restart at midnight UTC, when the hashing secret changes. At worst a
  visitor gets one extra hour's worth of stories around midnight; the
  site-wide spending cap still holds. Carrying limits across midnight would
  mean keeping the secret longer than the privacy page promises, so it's left
  as is unless the owner decides otherwise.
- `TRUST_PROXY=1` must only be set behind a proxy. The app takes the address
  the proxy added, counted from the right (`TRUST_PROXY_HOPS`, default 1).
  On Render this hasn't been checked yet; `/api/proxy-check` (see
  `docs/HOSTING.md`) checks it without showing any address. If it's wrong, every visitor could
  share one limit, so check it before connecting a paid AI. The playtest
  settings use generous limits because the practice writer is free.
- No content moderation beyond the AI's own refusal and the form rules.

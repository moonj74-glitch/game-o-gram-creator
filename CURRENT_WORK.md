# Current work

**Branch:** `claude/game-o-gram-creator-dec8` (not merged, not deployed)
**Build:** 0.1.0, code at commit `0a7cba2`
**Owner decision (Dec 8):** approved a free practice-writer playtest first, then
Claude Haiku 5.5 capped at $1 a day and $10 a month. Hosting: Render free plan
for the playtest (`render.yaml`). Waiting on the owner to create the Render
service (accounts are his to open).

## Done (Dec 8, 2026)

- Step-by-step creator: occasion and tone, details (name, from, relationship,
  1 to 5 memories, note, 3 to 8 scenes), story, edit, preview.
- Editing: title, each scene's heading, words, backdrop and up to 3 props;
  rewrite one scene (funnier, warmer, shorter, bigger); reorder, add, delete;
  finale button and message.
- Player: title card, scenes, finale button, confetti, message; pause, next,
  replay; respects reduced motion.
- Drafts: autosaved in the browser; "pick up where you left off" on return
  (typing before answering can't overwrite the saved draft); unreadable
  drafts kept aside; save to and open from a file, with undo; start over.
- Download: one HTML file that plays offline.
- Fictional example ("Grandpa Gus turns 80").
- "Write it myself" starter whenever the AI is off, capped or failing.
- Server: simulated writer by default; live Anthropic adapter behind six
  required guards; input checks; per-visitor limits; concurrency cap;
  daily and monthly spending caps with a ledger file; timeouts; strict
  security headers; no content or address logging.

## Added after approval (Dec 8)

- Private playtest gate: a shared code (`PLAYTEST_CODE`), 30-day pass
  cookie, guessing limits, noindex.
- Privacy page (`/privacy.html`), linked from the creator and the code page.
- `render.yaml` for a free Render playtest with the practice writer.
- The proxy address is now taken from the right of X-Forwarded-For.
- 9 more tests: 83 of 83 pass with jsdom.

## Tests at 0a7cba2

Command: `JSDOM_DIR=<folder with jsdom 31.0.1> node --test "tests/*.test.js"` on
Node 22.23.5, Linux cloud container.

- 74 run, 74 pass, 0 fail, 0 skipped.
- Without jsdom (plain `npm test`): 68 pass, 6 skipped (the browser walk-through).

Covered: form rules, story and scene checks, prompt fencing, config guards,
rate limits, spending cap (caps, rollover, restart, corrupt ledger),
simulated outages, flaky recovery, timeouts, garbled and declined answers,
busy, the live adapter against a fake client, every API error code, path
tricks, security headers, draft save, resume and import rejection, the
player timeline, the offline download (including a hostile title), a
privacy scan, and a full jsdom walk-through of the page.

## Not tested

- A real browser (Playwright couldn't download one in the cloud container),
  phones, screen readers, and how it looks. jsdom doesn't draw anything.
- The live AI: no key, by design. Structured output and the effort setting
  need a first check with the approved model.
- Any host. Nothing is deployed.
- Fun. That's the owner's playtest.

## Next

1. Owner creates the Render service from `render.yaml` (steps in `docs/HOSTING.md`).
2. Check the playtest site works on a laptop and a phone, and check which
   X-Forwarded-For entry Render adds.
3. After the playtest: Turnstile, default limits, the owner creates the AI
   key and sets the provider console limit, then Haiku 5.5 goes live with
   the $1 a day and $10 a month caps.

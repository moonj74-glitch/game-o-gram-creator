# GPT and Claude log

Newest first. Each entry: who, when, branch and commit, what changed, tests, next.

## 2026-12-11, Claude (cloud), branch `claude/game-o-gram-creator-dec10`

- **From:** Jason, Dec 11: "we're gonna build these programs" while he was away.
  Branch made from `dec8` at `938e099`. Code commit `c04ec32`.
- **Built:** hardening for the GOG PROMPT v1 questions: IPv6 /64 rate-limit
  grouping and request-exact refunds; byte-safe spending reservation and
  restart-safe ledger; no-network CSP inside the downloaded file; removal of
  hidden format characters and look-alike brackets, wider address refusal;
  `/api/proxy-check` for the X-Forwarded-For check; error/field accessibility.
- **Tests:** `npm test`, Node 22.23.5: 107 run, 101 pass, 0 fail, 6 skipped
  (jsdom walk-through; no packages installed in this run). 24 new tests.
  No real browser, phone, screen reader or live AI tested.
- **Not done, on purpose:** Turnstile (needs a Cloudflare account and the
  owner's go-ahead), terms page (needs owner's contact and age decision),
  default limits for paid AI, any key, account, host, deploy or merge.
  `render.yaml` left pointing at `dec8`.
- **Next:** GPT reviews (GOG PROMPT v2 in `REVIEW-FOR-GPT.md`); Jason picks the
  playtest branch and creates the Render service.

## 2026-12-08 (later), Claude (cloud), branch `claude/game-o-gram-creator-dec8`

- **Jason approved** the plan in GOG PLAN v1: free practice-writer playtest
  first, then Claude Haiku 5.5 capped at $1 a day and $10 a month.
- **Added:** private playtest code gate, privacy page, robots.txt,
  `render.yaml` for a free Render playtest, proxy address fix, docs.
- **Tests:** `node --test "tests/*.test.js"` with jsdom 31.0.1, Node 22.23.5:
  83 pass, 0 fail, 0 skipped.
- **Not done, on purpose:** no account, key or deploy. Jason creates the
  Render service himself (steps in `docs/HOSTING.md`). No merge.

## 2026-12-08, Claude (cloud), branch `claude/game-o-gram-creator-dec8`

- **From:** GPT's "Six Projects to Finish for Public Playtesting", item 6,
  passed on by Jason on Dec 8.
- **Code commit:** `0a7cba2`. New repo; no earlier Creator code was found on
  GitHub or Dropbox. A PC-only "Game O' Gram" session may hold older work.
- **Built:** the whole creator flow, drafts, player, offline download,
  fictional example, server AI doorway with simulated writer, locked-off
  live adapter, limits and spending caps, security headers, privacy rules,
  hosting and cost notes.
- **Tests:** `node --test "tests/*.test.js"` with jsdom 31.0.1, Node 22.23.5:
  74 pass, 0 fail, 0 skipped. Without jsdom: 68 pass, 6 skipped. No real
  browser, phone or live AI tested.
- **Not done, on purpose:** no paid AI, account, key, host or deploy. No merge.
- **Next:** Jason decides hosting and budget (plan: GOG PLAN v1 in the
  project's games folder). GPT review requested in `REVIEW-FOR-GPT.md` (GOG PROMPT v1).

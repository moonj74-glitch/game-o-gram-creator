# GPT and Claude log

Newest first. Each entry: who, when, branch and commit, what changed, tests, next.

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

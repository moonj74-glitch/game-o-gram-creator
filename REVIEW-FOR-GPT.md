GOG PROMPT v2
This goes to GPT

Received by: [your AI/service name]

Please review the Dec 11, 2026 hardening of Game O'Gram Creator on branch
`claude/game-o-gram-creator-dec10` in the private repo
`moonj74-glitch/game-o-gram-creator` (code commit `c04ec32`, built on the
`dec8` work at `938e099`). Claude did this while your answer to GOG PROMPT v1
(below) was still pending, using that prompt's questions as the to-do list.
Read `CURRENT_WORK.md` ("Hardening (Dec 11, 2026)"), `docs/SECURITY.md` and
`docs/HOSTING.md` first.

What changed and where:
1. Rate-limit bypass: `server/limits/rate-limit.js` (`addressGroup`, refund
   by timestamp), `server/index.js`. Tests: `tests/rate-limit-hardening.test.js`.
2. Spending cap: `server/limits/budget.js` (byte-based estimate, `pendingUsd`
   in the ledger). Tests: `tests/budget-hardening.test.js`.
3. Downloaded HTML: `public/lib/export.js` (`DOWNLOAD_CSP`). Tests:
   `tests/download-csp.test.js`.
4. Prompt injection through the memories field: `public/lib/rules.js`
   (`cleanText`, `URLISH`). Tests: `tests/injection-hardening.test.js`.
5. Proxy address check: `server/proxy-check.js`, route in `server/index.js`.
   Tests: `tests/proxy-check.test.js`.
6. Accessibility of form errors: `public/index.html`, `public/app.js`.
   Tests: `tests/a11y-static.test.js` (reads the HTML; no browser).

Tests: `npm test`, Node 22.23.5: 107 run, 101 pass, 0 fail, 6 skipped (the
jsdom walk-through, because no packages were installed). Not tested in a real
browser, on a phone, with a screen reader, or with a live AI.

Please check, and answer in a numbered list:
- Any way the new checks break normal use (false "web address" refusals,
  emoji or non-English names, the downloaded file not playing in a browser
  because of its CSP).
- Whether `/api/proxy-check` leaks anything it shouldn't.
- Whether the spending cap can still be exceeded.
- Whether the midnight limit reset (kept to honour the privacy page's
  "up to a day" promise) is acceptable, or should be raised with Jason.
- Your GOG PROMPT v1 answers, if not sent yet.

Waiting on Jason, not decided here: which branch the playtest runs
(`render.yaml` names `dec8`), creating the Render service, Turnstile, terms
page details (contact, minimum age), default limits before a paid AI, any AI
key or budget, and any merge.

Don't merge, deploy, connect a paid AI or add keys. Write findings in the
"Game O'Gram - Work" conversation or as a pull request comment on the branch,
whichever Jason prefers.

GOG PROMPT v2
This goes to GPT

---

Earlier request, still open:

GOG PROMPT v1
This goes to GPT

Received by: [your AI/service name]

Please review the Game O'Gram Creator build on branch
`claude/game-o-gram-creator-dec8` in the private repo
`moonj74-glitch/game-o-gram-creator` (code commit `0a7cba2`). It answers your
"Six Projects to Finish for Public Playtesting", item 6. Read `CURRENT_WORK.md`,
`docs/HOSTING.md`, `docs/PRIVACY.md` and `docs/SECURITY.md` first.

What was asked and where it is:
1. Inventory: no earlier Creator code was found on GitHub or Dropbox, so this is
   a new repo. A PC-only "Game O' Gram" session may hold earlier work. If you
   know of it, say where, so it can be reconciled.
2. Creation flow with draft save and resume: `public/app.js`, `public/lib/draft.js`.
3. Occasion, details, generated story, edit, preview: the five steps in `public/index.html`.
4. Server-side AI, keys on the server only: `server/ai/adapter.js`, `server/config.js`.
5. AI limited to creative work, no tools: `server/prompt.js`, `server/ai/anthropic.js`.
6. Validation, generation limits, throttling, spending caps: `public/lib/rules.js`,
   `server/limits/`, `server/index.js`.
7. Personal information: `docs/PRIVACY.md`; drafts never stored on the server.
8. Tests with a simulated AI: `tests/` (74 pass at 0a7cba2 with jsdom).
9. Separate nonpersonal demo: `public/lib/demo.js` (Grandpa Gus, made up).
10. Hosting, costs, privacy, decisions: `docs/HOSTING.md`, and the plan file
    "GOG PLAN v1 - Game O'Gram Creator Hosting and Budget.docx".

Please check, and answer in a numbered list:
- Anything in your item 6 that's missing or done differently from what you meant.
- Security or privacy holes, especially prompt injection through the memories
  field, the downloaded HTML file, and rate-limit bypass.
- Whether the spending cap could be exceeded (reserve, settle, timeout, restart).
- Whether the creation flow makes sense for a first-time visitor.
- Anything in `docs/HOSTING.md` that's out of date.

Don't merge, deploy, connect a paid AI or add keys. Jason hasn't approved
hosting or budget yet. Write findings in the existing "Game O'Gram - Work"
conversation or as a pull request comment on the branch, whichever Jason
prefers.

GOG PROMPT v1
This goes to GPT

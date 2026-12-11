# Game O'Gram Creator: working rules

- This repo is the source of truth for the public creator.
- Public and private stay apart: never copy names, photos, stories or details
  from Penny's World, Sarah's Next Act or any real family into this repo.
  `tests/privacy.test.js` scans for that.
- Use made-up people in all tests and examples.
- No paid AI, accounts, API keys or deployment without the owner's written
  approval of hosting and budget. The code refuses to start a live provider
  unless every guard in `server/config.js` is set.
- Keys and private settings live only in server environment variables.
- The AI does two jobs only (write a story, rewrite a scene). No tools, no
  free-form instructions from visitors, schema-checked output.
- Don't log visitor text or addresses. Don't store drafts on the server.
- Run `npm test` before every push. Report pass, fail, skipped and untested
  honestly, with the commit and command.
- Never merge to main or deploy from a Claude branch without the owner's go-ahead.
- Current Claude branch: `claude/game-o-gram-creator-dec10` (Dec 11, 2026),
  built on `dec8`. `render.yaml` still names `dec8`; which branch the
  playtest runs is the owner's call.
- `npm test` runs without jsdom (the walk-through skips). Don't install
  packages to run it unless the owner has approved that.
- `/api/proxy-check` must never show or log an address; keep it behind the
  playtest code.

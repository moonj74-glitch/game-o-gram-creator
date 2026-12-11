# Game O'Gram Creator

A small web app that turns a few details about someone into a tiny animated
story for their big day: pick the occasion, add a few memories, get a story,
edit it, preview it, and download a single file to share.

This is the **public** creator. The private family projects (Penny's World,
Sarah's Next Act) live in their own repositories and nothing from them is used
here. Every example and test uses made-up people.

## Status

Ready for a **private test run** with the free simulated story writer.
Not deployed, and no paid AI is connected. Going live needs the owner's
approval of hosting and budget (see `docs/HOSTING.md`).

## Run it

Needs Node 20 or newer. No packages to install.

```
npm start            # http://127.0.0.1:8787, simulated writer
npm test             # unit + server tests
```

The browser walk-through tests use jsdom, which isn't a dependency. To run them:

```
npm install --no-save jsdom && npm test
```

Set `PLAYTEST_CODE=some-long-code` to require a code before anyone can use it.
The private playtest setup for Render is in `render.yaml` and `docs/HOSTING.md`.

Try failure modes on purpose with `MOCK_MODE=fail`, `flaky`, `slow`,
`malformed`, `bad-shape` or `decline`.

## How it fits together

- `public/` the browser app (no build step, no inline scripts)
  - `lib/rules.js` shared content rules, used by browser and server
  - `lib/draft.js` save, resume, export and import of drafts (browser only)
  - `lib/player.js`, `player.css` the story player, also packed into downloads
  - `lib/templates.js` "write it myself" starter, no AI needed
  - `lib/demo.js` the fictional public example
- `server/` the Node server
  - `ai/adapter.js` the single doorway to any AI: budget, timeout, concurrency, output checks
  - `ai/mock.js` simulated writer (default)
  - `ai/anthropic.js` live provider, locked off until approved
  - `limits/` rate limits and spending cap
  - `prompt.js` fixed instructions and output schema
  - `proxy-check.js` `/api/proxy-check`, a no-address check of the proxy setup
- `docs/` hosting and cost, privacy, security

See `CURRENT_WORK.md` for what's done and what's next.

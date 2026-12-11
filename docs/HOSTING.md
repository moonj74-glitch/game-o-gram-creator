# Hosting and AI operating costs

Prices were read on the dates shown. Check them again before signing up for
anything; nothing here has been bought or connected.

## What the app needs

- One small always-on Node 20+ server (about 60 MB of memory in use).
- HTTPS in front of it (every option below includes this).
- A small persistent disk or volume for the spending ledger (`BUDGET_FILE`),
  so a restart can't reset the spending cap. It holds totals only.
- **One instance only.** Rate limits and the concurrency cap live in memory.
  Running several copies would multiply the limits.

## Hosting options

| Option | Monthly | Notes | Source (read) |
|---|---|---|---|
| Fly.io shared-cpu-1x, 256 MB | about $2.19 + small volume | Card required. Cheapest always-on. | fly.io/docs/about/pricing (copy dated Oct 27, 2026) |
| DigitalOcean App Platform, 512 MiB | $5 | Simple. Check disk options for the ledger. | digitalocean.com/pricing/app-platform (Dec 8, 2026) |
| Railway Hobby | $5 minimum, includes $5 usage | Pay for what you use above $5. | railway.com/pricing (Dec 8, 2026) |
| Render Starter, 512 MB | $7 + disk | Easiest setup. The free tier sleeps after 15 minutes idle, fine for a short simulated-writer playtest only. | render.com/pricing (Dec 8, 2026) |
| Cloudflare Workers | $0 (100k requests/day) or $5 | Would need the server rewritten for Workers. | developers.cloudflare.com/workers/platform/pricing (Dec 8, 2026) |
| Vercel Hobby / Pro | $0 / $20 | Would need a serverless rewrite. Whether Hobby allows this use wasn't confirmed. | vercel.com/pricing (Dec 8, 2026) |

Optional extras:

- **Bot check:** Cloudflare Turnstile is free. Not built in yet. Worth adding
  before a wide public launch. (cloudflare.com/application-services/products/turnstile, Dec 8, 2026)
- **Domain:** a .com is about $11/year at Cloudflare Registrar (Porkbun's price
  comparison, Dec 8, 2026). Optional; every host gives a free subdomain.

## AI options

Prices in US dollars per million tokens, input / output.

| Model | Price | Source (read) |
|---|---|---|
| Claude Haiku 5.5 | $0.10 / $0.50 (prompts up to 100K tokens) | claude.com/pricing (Dec 8, 2026) |
| Claude Sonnet 5.5 | $2 / $10 | claude.com/pricing (Dec 8, 2026) |
| OpenAI gpt-6-luna | $0.10 / $0.50 | developers.openai.com model page (Dec 7, 2026) |
| Gemini 2.5 Flash-Lite | $0.10 / $0.40, free tier available | ai.google.dev/gemini-api/docs/pricing (Dec 8, 2026) |
| Gemini 3.1 Flash-Lite | $0.25 / $1.50, free tier available | ai.google.dev/gemini-api/docs/pricing (Dec 8, 2026) |

Only the Anthropic adapter is written. An OpenAI or Gemini adapter is a small
new file in `server/ai/` behind the same doorway; nothing else changes.
Free tiers usually allow the provider to use the prompts for training, which
matters because visitors type personal memories. Check the terms first.

### Cost per finished story

Assumed use per finished story: one story plus two scene rewrites, about
1,700 input and 1,300 output tokens in total. Real numbers come from the
first test with the approved key; the server logs no content, so measure with
the provider's usage dashboard.

| Model | Per story | 100 / month | 500 / month | 5,000 / month |
|---|---|---|---|---|
| Claude Haiku 5.5 | $0.0008 | $0.08 | $0.41 | $4.10 |
| OpenAI gpt-6-luna | $0.0008 | $0.08 | $0.41 | $4.10 |
| Gemini 2.5 Flash-Lite | $0.0007 | $0.07 | $0.35 | $3.45 |
| Gemini 3.1 Flash-Lite | $0.0024 | $0.24 | $1.19 | $11.88 |
| Claude Sonnet 5.5 | $0.0164 | $1.64 | $8.20 | $82 |

Models that think before answering can use more output tokens than this.
The server caps output at 1,400 tokens per story and 400 per rewrite, and the
spending cap counts the real usage the provider reports, so a surprise shows
up as the cap being reached, not as a surprise bill. If stories come back cut
short at go-live, lower the effort setting before raising the token caps.

## Spending controls built in

- Daily cap (`BUDGET_DAILY_USD`, default $1) and monthly cap
  (`BUDGET_MONTHLY_USD`, default $10) for the whole site.
- Each call reserves its worst-case cost before it runs and settles to the
  real cost after. A timeout is charged in full to stay safe.
- Per visitor: 6 stories an hour, 15 a day, 40 rewrites a day, 10 requests a
  minute. A failed AI call doesn't use up the visitor's allowance.
- When a cap is reached, visitors get "The story writer is resting until
  tomorrow" and can still write the story themselves.
- **Also set a hard spending limit in the AI provider's own console.** The
  app's cap is the first fence; the provider's limit is the second.

## Approved plan (Dec 8, 2026)

The owner approved: a free practice-writer playtest first, then Claude Haiku
5.5 with caps of $1 a day and $10 a month.

The playtest runs on Render's free plan from `render.yaml`: practice writer
only, no AI key, a playtest code required, generous limits. It sleeps after
15 idle minutes, so the first visit after a quiet spell takes a little while.

To put it online, the owner (account holders only) does this once:

1. Sign in to render.com with GitHub and let Render see the
   `game-o-gram-creator` repo.
2. New, then Blueprint, pick the repo and the branch
   `claude/game-o-gram-creator-dec8`, and type a playtest code (8+ characters)
   when Render asks for `PLAYTEST_CODE`.
3. Create. Render shows the web address. Send testers the address and the code.

Deploys are manual (`autoDeploy: false`), so later pushes don't reach testers
until someone presses Deploy.

`render.yaml` still names the branch `claude/game-o-gram-creator-dec8`. The
Dec 11 hardening is on `claude/game-o-gram-creator-dec10`; which branch the
playtest runs is the owner's choice (pick it in step 2, or change `branch:`).

### Checking the proxy address (before any paid AI)

Once the playtest is up, open `/api/proxy-check` on the playtest address
(after entering the code). It shows no addresses, only kinds and a short tag:

1. On a laptop, the verdict should start "Looks right" and `usedKind` should be
   `public`. If it says the entry used is `private`, set `TRUST_PROXY_HOPS=2`
   and check again.
2. On a phone using mobile data (Wi-Fi off), the `visitorTag` should differ
   from the laptop's. Same tag on both means every visitor shares one limit.
3. From a terminal: `curl -H "X-Forwarded-For: 1.2.3.4" -b "gog_pass=..." https://ADDRESS/api/proxy-check`
   should show the same tag as the same computer without the header.
   (Optional; steps 1 and 2 are the important ones.)

The tag changes every day, so compare devices on the same day.

## Suggested path

1. **Private playtest, $0 AI:** run the simulated writer on a host for a
   week or two with a short list of testers. Learn whether the flow is fun.
2. **Live AI, small cap:** Claude Haiku 5.5 (or Gemini 2.5 Flash-Lite) with a
   $1/day and $5–10/month cap, plus the same cap in the provider console.
   Hosting about $2–7/month. Expected total under $15/month at playtest size.
3. **Wider launch:** add Turnstile, a terms and privacy page, and decide on
   moderation before posting the link publicly.

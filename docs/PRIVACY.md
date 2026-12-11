# Privacy

## What the app collects

Only what a visitor types into the form: an occasion, a first name or
nickname, optional "from" name and relationship, up to five short memories,
and an optional note. The form asks people not to include addresses, phone
numbers, links or private information, and refuses web addresses.

## Where it goes

- **Drafts** stay in the visitor's own browser (localStorage), or in a file
  they choose to download. The server never stores them.
- **When a visitor asks for a story or rewrite,** the details are sent to the
  server, which passes them to the AI provider to write the story, then
  returns it. The server keeps nothing from the request.
- **Logs** record only the route, status and timing. No names, memories or
  IP addresses.
- **Rate limits** use a one-way hash of the visitor's IP address with a secret
  that lives only in memory and changes every day. Hashes are forgotten
  within a day. For IPv6, only the network part (the first half) is hashed.
- **The proxy check** (`/api/proxy-check`, behind the playtest code) shows the
  visitor only kinds of address (public, private) and a six-character piece
  of their own rotating hash. It never shows or logs an address.
- **Spending ledger** holds dollar totals and a call count only.
- **The downloaded story** is a single file that plays offline and makes no
  network requests.

## The AI provider

With a live provider, the visitor's details leave our server for the
provider's. Before going live:

- Pick a paid API tier whose terms say inputs aren't used for training.
  (Free tiers often allow training on inputs.)
- Check the provider's retention period and say it in the privacy page.
- Name the provider in the privacy page.

## Private projects stay private

Penny's World and Sarah's Next Act are separate private experiences. Nothing
from them is in this repo. All tests and the public example use made-up
people, and `tests/privacy.test.js` fails the build if their names appear in
anything the site serves or runs.

## Needed before a public launch

- A short privacy page and terms (who runs it, what's sent to the AI, no
  storage, contact address, age guidance).
- A decision on minimum age. The app is all-ages content, but visitors type
  details about other people; a "13 or older, or with a parent" line is common.

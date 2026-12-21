# Biopunk News + Bioface

Two surfaces, one handle.

**Biopunk News** (`/`) is a Hacker News style link aggregator, reskinned and rebuilt for biotech:
preprints, protocols, open hardware, community labs, biosecurity, policy and funding — submitted,
threaded and ranked by the people doing the work.

**Bioface** (`/bioface`) is the members-only network behind it — a reskin of YC's Bookface for the
biopunk community: forum, member directory, lab directory, deals, funder reviews, fundraising
pipeline, office hours, jobs, events, library, intros and messaging. Logged-out visitors see a
gate, and no crawler indexes anything inside it.

Part of [biopunk.community](https://biopunk.community). Acid green on near-black, scanlines,
and a type system of Instrument Serif, Instrument Sans, and IBM Plex Mono.

```
  ▲  BIO PUNK // NEWS        the revolution will not be peer reviewed
```

## Running it

Node 22.5 or newer. **No npm dependencies** — the database is Node's built-in `node:sqlite`,
the HTTP server is `node:http`, the templating uses tagged template literals, the password hashing uses
`node:crypto` scrypt.

```bash
npm run seed     # optional: fictional sample feed and network to look at
npm start        # http://localhost:8787  (Bioface at /bioface)
npm test         # 90 tests, no network
```

| Command | What it does |
| --- | --- |
| `npm start` | Serve on `$PORT` (default 8787) |
| `npm run dev` | Same, with `--watch` reload |
| `npm run seed` | Seed sample content if the database is empty |
| `npm run reset` | Wipe and re-seed |
| `npm test` | Unit + HTTP integration tests |

Environment:

| Variable | Default | Notes |
| --- | --- | --- |
| `PORT` / `HOST` | `8787` / `0.0.0.0` | |
| `BIOPUNK_DB` | `./data/biopunk-news.db` | `:memory:` works for throwaway runs |
| `BIOPUNK_SECRET` | random per boot, outside production | Required when `NODE_ENV` is `production`. The process exits on a missing, short, or placeholder value. CSRF tokens are an HMAC of the session. See `.env.example`. |
| `BIOPUNK_URL` | the request host | Public origin for canonical and social URLs, for example `https://news.example.com` |
| `NODE_ENV` | — | `production` adds `Secure` to the session cookie and requires `BIOPUNK_SECRET` |
| `BIOPUNK_DEMO` | — | Adds a footer notice that the data is sample content and resets |

Seed logins are `<handle>` / `<handle>-demo-pass`, e.g. `helix_witch` / `helix_witch-demo-pass`
(the quiet vote-only accounts share `lurker-demo-pass`). All seeded stories, comments, members,
labs, deals, funders and reviews are **fictional sample data** written for local development —
it names no real vendor, fund or person, and the discount codes are nonsense.

## What it does

**Feed** — front page (ranked), new, best, Ask BN, Show BN, threads, per-channel feeds,
per-domain feeds, search, and an RSS feed of the front page.

**Voting** — one upvote per user per item, on stories *and* comments. The site refuses a self-vote,
un-voting gives the point and the karma back. Every point on the site is a real row in `votes`,
so counts cannot drift from reality. Votes go through `fetch` when JavaScript is on and through
an ordinary form POST when it is not.

**Discussion** — arbitrarily deep comment trees, ordered by score then time, with collapsing,
inline replies, permalinks, editing and soft delete (deleted comments keep their slot so the
tree does not lose its shape).

**Accounts** — handle + passphrase, scrypt-hashed. Sessions are opaque random tokens in an
`HttpOnly; SameSite=Lax` cookie. Every mutation carries a CSRF token derived from the session
through HMAC, so nothing extra needs storage. Profiles carry karma, an about box, and links to
submissions, comments and favorites.

**Moderation** — flagging, an auto-kill threshold, favorites, a two-hour edit/delete window,
an admin flag on users, and per-IP and per-user rate limits on signup, login, submissions,
comments and votes.

### Ranking

`src/rank.js`, deliberately small and unit-tested:

```
score = (points - 1 + 0.25 × comments) / (age_hours + 2) ^ 1.8
        × 0.5 ^ flags
        × 0.65 ^ (earlier stories from the same domain on the page)
```

The classic gravity curve, plus two changes that suit a biotech feed: discussion counts for
something (a preprint with a real methods argument under it beats a silent one), and repeats
from one outlet drop down the page, so a press-release factory cannot own it. Ranking runs in JS
over a recent candidate pool rather than in SQL, which keeps the formula readable and testable.

## Bioface — the members-only network

Bookface is YC's internal platform: part Facebook, part Quora, part LinkedIn, closed to everyone
outside the batch. It is a forum where founders ask questions and get answers from people who
already solved that exact problem, a searchable directory of every person who ever went through
the programme tagged by what they are expert in, a company directory, a deals catalogue of
negotiated vendor discounts, an investor database where founders leave five-star reviews of every
investor they dealt with, a fundraising CRM, office-hours booking, jobs, events and a library.
The whole thing works because it is closed: people will say what a thing actually cost, and which
investor wasted three months of their life, only when you know the room.

Bioface is that, for biopunks. Same architecture, same feature set, different domain — reagents
instead of AWS, grants and prizes alongside funds, containment level instead of headcount,
community labs and biofoundries alongside startups.

| Bookface | Bioface | What it does here |
| --- | --- | --- |
| Forum | `/bioface/forum` | Twelve channels (wet lab, dry lab, biosafety, regulatory, funding, legal, hiring, space, intros, founder life…), seven post types (question, discussion, intro request, show, announcement, poll, launch), threaded replies, per-comment voting, **accepted answers**, free tags, follow, save, anonymous posting, pin and lock for stewards |
| Founder directory | `/bioface/people` | Profiles with headline, lab, role, cohort, location, containment level, "working on", "ask me about", expertise tags, and four *open to* flags (intros, office hours, collaboration, hiring). Compose any of them: "protein-design people in Berlin who give office hours" is one query |
| Company directory | `/bioface/labs` | Startups, community labs, academic labs, biofoundries, nonprofits, collectives and one-person garages. Team membership, admin rights, and **lab updates** with metrics and asks — the weekly-update surface |
| Deals | `/bioface/deals` | Vendor discounts by category (reagents, sequencing, synthesis, cloud lab, compute, equipment, software, services). Codes stay hidden until you claim one, and the site counts claims so the community can renegotiate with real numbers |
| Investor database | `/bioface/funders` | Funds, angels, grants, foundations, prizes, accelerators and DAOs. **Five-star reviews** with separate speed and value-add scores, whether they actually invested, and anonymity on by default — the mechanic that makes Bookface's investor reviews honest |
| Fundraising CRM | `/bioface/pipeline` | A seven-column board (researching → intro → pitched → diligence → committed/passed/closed) with amounts and private notes. Visible only to you |
| Office hours | `/bioface/hours` | Offer 1:1 or group sessions, capacity-checked booking with a question attached, cancellation that notifies everyone who booked |
| Work at a Startup | `/bioface/jobs` | Roles hang off a lab. An application goes to the poster with the applicant's profile |
| Events | `/bioface/events` | Meetups, talks, workshops, demo days, open labs, with capacity-checked RSVPs |
| Library | `/bioface/library` | Guides, protocols, essays and templates — the answers worth writing down once |
| Intros | `/bioface/intros` | Request an intro with a reason. Accepting it **opens a message thread with both members in it**, so the request ends in a conversation rather than a maybe |
| Messaging | `/bioface/messages` | Direct and group threads, per-member unread counts, DMs reused rather than duplicated |
| Search | `/bioface/search` | One box across threads, people, labs, funders, deals and the library |

Cross-cutting: notifications (thread replies, accepted answers, bookings, applications, intros,
messages) with unread badges in the masthead, and a home dashboard that pulls the forum, your labs,
your next office hours, upcoming events, fresh deals and who answers the most.

**Ranking.** `postScore()` in `src/bioface/models.js` is the news gravity curve with two changes
that suit a forum: discussion is worth much more than a vote (`0.75 × replies`), and a question
with no replies in its first 48 hours gets a 1.6× lift so it does not die unseen. Pinned threads
sort above everything.

**Access.** Every Bioface path requires a session. Logged-out GETs render a gate page, logged-out
API calls get `401`, and every page carries `noindex`. Your handle and karma carry over to the
news side. Your Bioface profile does not. Anonymous posts hide the handle in the HTML and in the API,
though stewards can still see who posted.

**Its own rules** live at `/bioface/about` — including the same hard line as the public side:
nothing that helps anyone hurt people.

### Bioface API

Members only: every endpoint needs a session cookie, and writes need `X-CSRF-Token`.

```
GET  /bioface/api/feed?sort=hot|new|active|top|discussed&category=&kind=&tag=&limit=&p=
GET  /bioface/api/post/:id        post plus its comment tree
GET  /bioface/api/members?q=&tag=&cohort=
GET  /bioface/api/member/:handle
GET  /bioface/api/labs?q=&kind=
GET  /bioface/api/deals?category=
GET  /bioface/api/funders?q=
GET  /bioface/api/search?q=
POST /bioface/api/vote            { kind: "post" | "comment", id, dir: "up" | "down" }
```

## Layout

```
.
├── server.js              HTTP bootstrap, graceful shutdown, session sweep
├── src/
│   ├── app.js             routing, page handlers, JSON API, RSS
│   ├── models.js          data layer: items, votes, comments, feeds, search
│   ├── db.js              SQLite schema + migrations + transactions
│   ├── rank.js            the ranking formula
│   ├── auth.js            scrypt hashing, sessions, CSRF
│   ├── http.js            send/redirect/body/static/rate-limit helpers
│   ├── util.js            escaping, html`` templating, time, URL handling
│   ├── seed.js            fictional sample content
│   ├── views/             layout, components, pages (server-rendered)
│   └── bioface/           the members-only network, mounted at /bioface
│       ├── schema.js      its 30 `bf_` tables, hung off the shared users table
│       ├── models.js      members, labs, forum, deals, funders, hours, jobs, events…
│       ├── routes.js      pattern router, membership gate, JSON API
│       ├── seed.js        fictional sample network
│       └── views/         its own chrome, components and pages
├── public/                style.css, fonts, app.js, bioface.css, bioface.js, favicons, social cards
├── netlify/functions/     serverless adapter for review deploys
└── test/                  unit + integration tests
```

Pages are server-rendered strings. `public/app.js` is progressive enhancement only — async
voting, comment collapsing, inline reply boxes, live-updating timestamps. Everything works
with JavaScript disabled.

## API

Read endpoints are open and CORS-enabled. Writes need a session cookie plus `X-CSRF-Token`.

```
GET  /api/stories?sort=top|new|best|ask|show&topic=&page=&limit=
GET  /api/item/:id          story (with its comment tree) or comment
GET  /api/user/:id          public profile
GET  /api/search?q=
GET  /api/topics
POST /api/vote              { id, dir: "up" | "down" }
POST /api/submit            { title, url?, text?, topic? }
POST /api/comment           { parent, text }
GET  /rss                   RSS 2.0 of the front page
GET  /health                liveness + counts
```

## Deploying

### One process, one file (the real thing)

Anything that runs Node works — Fly, Railway, Render, a $5 VPS:

```bash
NODE_ENV=production BIOPUNK_SECRET="$(openssl rand -hex 32)" \
BIOPUNK_DB=/data/biopunk-news.db PORT=8080 npm start
```

Put a TLS terminator in front of it, mount `/data` on a real volume (SQLite in WAL mode wants a
durable disk, not a container layer), and back the file up with `sqlite3 .backup`.

`docker build -t biopunk-news . && docker run -p 8080:8080 -e BIOPUNK_SECRET="$(openssl rand -hex 32)" -v bpnews:/data biopunk-news`
also works. See the `Dockerfile`. Pass `BIOPUNK_SECRET` at runtime. The image does not contain one.

### Netlify (review deploys)

`netlify.toml` and `netlify/functions/server.mjs` adapt the app to Netlify: the `node:http`
handler sits behind a web-standard Request/Response shim, the CDN serves the static assets,
and the function renders everything else. Connect this repo to a Netlify project.
no base directory or build command to set, the config is at the root — or deploy from a
checkout with `npx netlify deploy --prod`.

Set `BIOPUNK_SECRET` in the project's environment variables. A production boot exits without it, so CSRF tokens are not signed with a placeholder or a value that changes on every restart. Copy `.env.example` for the full list. The faces in `public/fonts/` ship under the SIL Open Font License.

**Serverless caveat:** function containers have an ephemeral filesystem, so the database lives
in `/tmp` and is re-seeded (about 2 seconds) whenever a cold container starts. Submissions and
a vote cast on a review deploy disappears when that container recycles, and two concurrent
containers do not share state. Pages served this way show a footer notice saying so. It is fine
to review the design and the flows. For anything real, use the single-process deployment
above against a durable disk.

## Guidelines

Site rules live at `/guidelines`, and Bioface's at `/bioface/about`. The one with no discussion
attached, and it applies on both sides: no protocols, sequences or acquisition routes for agents
that could cause mass harm.

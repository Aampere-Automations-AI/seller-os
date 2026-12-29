# Seller OS

Seller OS is Aampere's seller journey dashboard: one always-on view of how sellers arrive, move through the Seller Funnel, get to a sale, and come back. It is meant to run on an office wall screen and on laptops, and to be shared across Marketing, Product, Sales Ops and Dealer Partnerships.

**Goal:** increase conversion rate across all sellers, wherever they come from and however they come back. That is the single growth lever Seller OS serves. The scope reaches well past the two Seller Funnel forms (M1, M2): acquisition channels, retention, Sales Ops and every other point where we interact with sellers are all in.

Owner: Alex Bansleben (Product Manager, Seller Funnel).
Status: all four build steps are done. PostHog numbers are live; the daily Pipedrive join and Notion sync, insight logging and the Claude search bar go live once their credentials are in Vercel. Until then each part shows labelled sample data. Next.js app in this repo (`Aampere-Automations-AI/seller-os`), deployed with Vercel.

Read these before working on anything here:

- `docs/BUSINESS_CONTEXT.md`: why this exists, the growth lever, the key metrics, who it is for.
- `docs/METRICS.md`: the metric dictionary. Every number on the dashboard must have an entry there.
- `docs/PRIORITIZATION.md`: how feature requests and incidents from Notion are prioritized with Seller OS data (draft).

## Rules

1. **Keep the docs current.** Any key change (a metric definition, a data source, a stage, a decision, the dashboard's structure) must be written into the matching markdown file in the same change. Code and docs never drift apart. Add a line to the decision log in `docs/BUSINESS_CONTEXT.md` for every decision.
2. **Everything ladders up to the key metrics.** A project, view or chart only belongs here if it shows a measurable improvement in Key Metric 1, Key Metric 2, or both. If it cannot be tied to one of them, it does not go on the dashboard.
3. **Definitions live in one place.** Never redefine a metric in code or in a chart label. Use the name and definition from `docs/METRICS.md`, and update that file first if a definition changes.
4. **Pipedrive API quota.** Aampere has a limited daily Pipedrive API quota. Any job or query that would read or update more than 1,000 Pipedrive records (deals, activities, notes, persons, and so on) must be flagged first and checked with Lukas or Marco. The planned daily join stays under 1,000 records a day.
5. **Prefer cached snapshots over live polling.** The wall screen refreshes all day. The PostHog side can be near-live; the Pipedrive side runs on cached daily (or webhook-driven) snapshots, never a poll on every refresh.
6. **No personal data on screen.** The wall display is visible to anyone walking past. Show aggregates only: no names, emails, phone numbers, plates, VINs or exact individual offer prices.
7. **Sample data is labelled.** Until a number comes from a live source, the screen shows a "Sample data" marker.
8. **Never change a Notion priority without the PM's OK.** Seller OS may suggest raising or lowering a ticket's priority, but writes the Priority field only after an explicit confirmation, and then changes nothing else on the ticket except adding a comment with the evidence.

## Codebase

- Next.js (App Router, plain JavaScript). Routes: `/` (Home) and `/wall` (wall display). See `README.md` for layout and commands.
- `components/Home.jsx` and `components/Wall.jsx` are generated from `design/Home.dc.html` and `design/Main.dc.html` by `npm run gen` (`scripts/dc_to_jsx.py`). Edit the design file and regenerate, or edit the component directly and stop regenerating it. Say which in the PR.
- Before opening a PR: `npm run build` must pass, and check both routes in a browser.
- Workflow: branch, pull request, merge to `main` to ship. Alex has approved Claude merging its own pull requests once `npm run build` passes and both routes were checked in a browser. Never push straight to `main`.
- Commit author email: `alex.bansleben@gmail.com`.
- Credentials only as Vercel environment variables (see `.env.example` and the table in `README.md`). Never commit secrets. Snapshots from the daily jobs are stored in Vercel Blob.

## Live data

- `/api/data` (`app/api/data/route.js`) builds one snapshot from the PostHog Endpoints (`lib/posthog.js`, `lib/snapshot.js`). No personal data leaves the server: only counts, rates and labels.
- The screens read it as `globalThis.__SOS_LIVE` (loaded by `components/LiveData.js` before the screen). The design files fall back to their sample constants when it is absent, so the Claude Design canvas still shows sample data.
- Without `POSTHOG_PERSONAL_API_KEY` the app runs on sample data. For local work with real numbers, set `SOS_FIXTURES_DIR` to a folder of saved endpoint results (`<endpoint name>.json` with `columns` and `results`).
- Queries live in `posthog/*.sql`. Change the SQL there and in PostHog together, then bump the pinned version in `lib/posthog.js`.

## Search bar (`/api/ask`)

- The Home search sends the question to `/api/ask`, which calls the Claude API (`ANTHROPIC_MODEL`, default `claude-sonnet-5-5`) with the same snapshot the screens read: aggregates, ticket fields and insight texts, no personal data. Read-only: it cannot change anything.
- Claude answers through a fixed tool schema (lead, a small figure, bullets, the dashboard view, sources) and is told to answer only from that data and to say when the data can't answer.
- Limits: 300 characters a question, 8 questions a minute per visitor (per server instance), `SOS_ASK_DAILY_LIMIT` a day (default 200, counted in the Blob store). Question texts are not stored, only the daily count.
- Without `ANTHROPIC_API_KEY` the route returns 503 and the page falls back to the sample answers, labelled as such.

## Daily jobs

- `vercel.json` schedules `/api/cron/daily` at 04:30 UTC. Vercel calls it with `Authorization: Bearer <CRON_SECRET>`; anything else gets 401.
- `lib/sync.js` runs the Pipedrive join, then the Notion sync; then `lib/insights.js` logs insights to the Insights Repository from the fresh snapshot. State and snapshots go to a private Vercel Blob store under `seller-os/` (`lib/store.js`): `pipedrive-state.json` (listing → deal, private), `pipedrive.json` and `notion.json` (aggregates and ticket fields only).
- Pipedrive join, per run: stage counts from the deal summary (no records), new M2 listings from the PostHog endpoint `seller_os_listing_conversions`, one search per new listing by the "Listing ID" field, then the matched deals read by ID (only those changed since the last run). Every read counts against a 900-record budget (`PIPEDRIVE_DAILY_RECORD_BUDGET`, capped at 950).
- Logging: every step logs one JSON line to Vercel's runtime logs, prefixed `seller-os` (`lib/log.js`), with counts, stage IDs and status codes only, never tokens, listing IDs, deal IDs or personal data. Each run is saved as `last-run.json`; `/api/status` shows it with the settings check (yes/no only) and a list of problems. `/api/data` adds `sourceNotes`: why a source is still sample.
- Robustness: Pipedrive calls retry a 429 or 5xx up to 3 times (honouring Retry-After); one failed listing search no longer stops the run (five in a row do); the state is saved even when a step fails, so the next run carries on instead of starting over; without a Blob store (`BLOB_STORE_ID` from an OIDC connection, Vercel's default, or `BLOB_READ_WRITE_TOKEN`) the job stops before reading any Pipedrive record. `PIPEDRIVE_COMPANY_DOMAIN` may be `xyz`, `xyz.pipedrive.com` or the full URL.
- `/api/data` adds the two snapshots to what the screens read. Locally, set `SOS_STATE_DIR`, `PIPEDRIVE_FIXTURES_FILE` and `NOTION_FIXTURES_FILE` to run the job without credentials.

## Data sources

| Source | What it holds | Notes |
| --- | --- | --- |
| PostHog | Website and Seller Funnel events: landing pages, M1, M2, valuation, remind-later | Project "Website + Funnel", ID 160477, EU cloud, timezone Europe/Berlin |
| Pipedrive | Deals and their stages after the forms: Seller Info Needed, auction, offer, contract, payout | Joined to PostHog by `listingId` |
| Email tool (to confirm) | Retention email opens and clicks | Planned move of seller comms to Braze in 2027 |
| Notion: Aampere Work Items | Feature requests and incidents (views "All Feature Requests (Table)" and "Incidents"; a third view to come) | `collection://867a712c-bbd7-4b58-ac74-ba810928ddbd`; Seller Funnel scope = `Product Area` contains "Seller Funnel". Used for prioritization, see `docs/PRIORITIZATION.md`. Synced once a day |
| Notion: 💡 Insights Repository | Where Seller OS writes its insights, once a day, without duplicates (see "Insight logging" below) | `collection://c812ca02-35b4-47e0-b87f-b258ac5708f7`, under Product / ProductOS. Cleared on 2026-12-17. Status: New, Acting, Watching, Dismissed |
| WhatsApp tool (to confirm) | Conversations started from advertorial campaigns | Needs a campaign tag passed on to Pipedrive |

**The join:** the `listingId` on the PostHog `full_conversion` event is matched to the Pipedrive deal once a day. This is under 1,000 records a day, so it fits the quota.

## Refresh schedule

| Source | Refresh |
| --- | --- |
| PostHog | Endpoints refresh every 1 hour (funnel, form steps) or 6 hours (cohorts, SIF dates); the app caches `/api/data` for 15 minutes; the wall screen reloads every 30 minutes |
| Pipedrive | Once a day at 04:30 UTC (`/api/cron/daily`), joined by Listing ID. Record budget 900 a run, at most 400 listing searches a run, so the first backfill of 63 days spreads over about 4 days |
| Notion Work Items | Once a day, same job (open Seller Funnel feature requests and incidents) |
| Insight logging to Notion | Once a day, after the syncs above |

## Insight logging (built, `lib/insights.js`)

Once a day, Seller OS writes the insights it found into the Notion Insights Repository, and never files the same insight twice.

1. **Every insight has a fingerprint.** A stable key that says what the insight is about, not what the number is today: branch, step or stage, metric and segment, e.g. `2b|exterior_photos|loss|device=mobile`. It is stored on the Notion row.
2. **Look before writing.** Each run reads the existing Seller OS rows (filtered to `Generated By = Seller OS`, so the read stays small) and matches candidates by fingerprint.
3. **No match:** create a new row with Status New.
4. **Match, still open (New, Acting, Watching):** update the same row: latest evidence, last seen date, times seen. The status and PM Notes are never changed by Seller OS.
5. **Match, Dismissed:** leave it alone. Only if it has got clearly worse since it was dismissed (threshold to set) does Seller OS reopen it as New, with a note saying why.
6. **No longer detected:** Seller OS adds a "no longer detected since <date>" note after 14 days and does not change the status.
7. **Cap:** at most 5 new insights a day, highest impact on the key metrics first, so the table never floods.

How it is built:
- The rules (`detectInsights`) read the same snapshot as the screens: the tracking alert, the biggest step loss in M1 and in M2, a device or browser losing at least 1.3× the step average (50+ sellers), an M2 CR drop of 3+ points, an LP → SF drop of 2+ points, WhatsApp still untagged, SIF sellers returning 1.2× more than the pool, 5+ deals waiting 7+ days in a Seller Info Needed stage, and a Key Metric 1 drop of 1+ point.
- On a match Seller OS refreshes title, Details, Evidence, Recommendation, Detected On, Last Seen and Times Seen. It never touches Status, PM Notes, Owner or Work Item.
- Dismissed: the value on the first run after the dismissal is kept as a baseline (`insights-state.json`). The insight reopens as New only once its value is 25% worse than that baseline, with a note in Details.
- After the run, `insights.json` holds every New and Watching row (any generator) for the Home page, plus today's chart data for Seller OS's own rows and the priority suggestions.
- Locally, with `NOTION_FIXTURES_FILE` set, the job writes to a file stand-in (`SOS_STATE_DIR/fake-insights.json`) instead of Notion.


## Dashboard structure (concept)

**Home (the entry page, laptop, 1440×900):** kept deliberately simple; details open on click.
- **Left nav (app-wide):** in the app the nav is part of the app frame (`components/AppShell.js`, `components/AppNav.js`), not of the scaled screens, so it is on every page and always sits flush against the left edge. Seller OS logo (back to Home), Home, the six dashboard views (each opens the wall display pinned on that tab, `/wall?tab=m2`; on the wall it switches the tab in place and highlights the tab currently showing; an amber dot marks a view worth a look), and at the bottom the data status (updated time, which sources are still sample). It collapses to a 72 px icon rail, remembered per browser. `?kiosk=1` hides it, for the office TV. The design files keep their own copy of the nav for the design canvas; the app renders them with `embedded`, which hides it.
- **Main area:** a short heading, the search bar ("Ask anything about your sellers…") with three suggested questions, then Key Metric 1 and Key Metric 2 as two compact cards with an **All numbers** button (a modal with every branch number, each linking to its view).
- **Two cards below:** **Top insights** (4 New or Watching rows from the Insights Repository, one line each plus branch and status; a click opens the detail modal) and **Top priorities** (the top 4 open Seller Funnel tickets from Notion with priority, ID and status; a click opens the ticket in Notion). Priority suggestions sit behind a small "priority change suggested" pill on the priorities card and open one by one in a modal.
- A question replaces the cards with the answer and an "Ask next" panel; Home in the nav, the logo or "Back to home" returns.
- Ordering rules stay as before: priorities by Notion priority, then RICE (Reach × Impact × Confidence ÷ Effort from the ticket's own 1–5 fields; "no RICE" when one is empty), then most recently updated. Seller OS does not re-rank them, and writes a suggested priority only after the PM confirms (see `docs/PRIORITIZATION.md`).

**Wall display:** the tabs follow the growth-lever mind map one to one. The header is kept calm: the Seller OS logo and the clock only. Key Metric 1 and 2 show in the Overview side panel and in each tab's spotlight panel. The data status (last update, what is still sample or pending) sits as one quiet line in the bottom-right corner, so sample data stays labelled.

- **Overview:** a left-to-right river (Sankey) of all sellers, no splits. LP Visits → SF Visits → Valuation shown → M2 completed → Seller Info Needed → Auktion finished · bids → Offer accepted → Contract signed → Paid out (the last three dimmed until their Pipedrive view is defined). Two arrival tributaries (Advertorial → WhatsApp, Direct and referral) join at SF Visits. Drop-offs peel away as labelled streams. Valuation-only sellers split into two pools with their own return streams: Sell-In-Future (SIF) and Abandoned (24-hour pool → 7-day pool). It follows one weekly cohort by `valuation_shown` week, for 7 days after. The side panel shows both key metrics, the rule, an AI insight and the biggest leak.
- **1 · Arrival:** one lane per arrival path (1a landing page → Seller Funnel, 1b advertorial → WhatsApp, 1c direct and referral), each with its step chain and 9 weekly bars. Split by channel, device or browser.
- **2a · M1 and 2b · M2:** every form step as a row with sellers reaching it, a bar split by device, browser or campaign, the share lost there and the loss per segment. The worst step is highlighted.
- **3 · Bring back:** 3a SIF (count, share back near their planned date, histogram of planned sell dates) and 3b Abandoned (24-hour pool → 7-day pool, and a cohort mosaic of returns at 30 days, 90 days, 6 months and 12 months).
- **4 · To the sale:** weekly bars for each Pipedrive stage, with the Seller Info Needed waiting time broken down by its five stages.
- **Spotlight panel (all tabs but Overview):** the key metric the tab serves, one big number, an AI insight, a weekly trend line (current week dashed) and what it is tracked with.
- **Navigation:** in the app, the persistent left nav does this (Home, views, data status), and the wall header shows the current tab's name instead of the logo. On the design canvas, and with `?kiosk=1`, a Home button before the tabs and the Seller OS logo in the header go back to the Home page (`/`). `/wall?tab=<overview|arrival|m1|m2|back|sale>` opens a tab pinned, with rotation paused.
- **Behaviour:** tabs rotate automatically (Overview 30 s, others 15 s). Tabs with something worth a look carry a pulsing amber dot (rules in `docs/METRICS.md`, "Worth a look" flags, computed once in `lib/snapshot.js` for the wall and the nav), the problem step or stage gets a soft orange box and orange loss figure, and the problem step or segment pulses gently. Rotation can be paused, and a tab can be pinned by clicking it. The split chips (channel, device, browser, campaign) can be clicked on a laptop.
- **Look (light, calm glass, since 2026-12-23):** a near-white page (Gray 25 `#fcfcfd`) with soft Aampere colour shapes kept to the edges (on the app frame, `.sos-shell-bg` in `app/globals.css`). Panels are white glass: `rgb(255 255 255 / 0.74)`, `blur(24px) saturate(140%)`, a visible 1 px Gray 300 `#d0d5dd` border and a soft shadow. Text Gray 900 / 700 / 600 / 500. Aampere Green `#3ec099` marks what is active or clickable. Data colours are brand shades only: Green, Green 300 `#a3e1ce`, Green 900 `#236c56` (Key Metric 2 and returns), Gray 400 `#98a2b3` (drop-offs). Warnings use dark orange `#b54708` (dots `#f79009`) and bad deltas red `#d92d20`. These two are outside the brand palette, so the brand team still has to OK them. Inter for all type; MSCHN is not used until its licence is cleared. The left nav is solid Gray 800 `#1d2939` with the original white Aampere logo (`public/brand/`) above the product name. Tokens live in the `<helmet>` of each design file (`.sos-light`). This is a toned-down version of the Featherless glass prompt: whiter, less see-through, less blur, no colour shapes behind the data.

## Working artifacts

- Design canvas (wall display and Home entry page): https://claude.ai/artifact/RWsjCqCGwYAGVsgzt4QV1z
- Code: https://github.com/Aampere-Automations-AI/seller-os
- Seller OS whiteboard (question tree and growth-lever mind map): https://claude.ai/artifact/JJnQ3AU2SRikpgS3R36SWh

## Verified connections (2026-12-17)

| Source | Status | What was checked |
| --- | --- | --- |
| PostHog (project 160477) | Connected | All Seller OS events exist and fired in the last 30 days: `$pageview`, `country_view`, M1 and M2 step events, `valuation_shown`, `full_conversion`, `valuation_remind_later`, `step_view`, `$exception`, `submit_error`, `vin_lookup_failed`, `contact_information_failed`, `referral_signup`. `valuation_shown` carries `listingId` and `utm_*`. |
| PostHog → Pipedrive join | Works, with a caveat | `full_conversion` has no `listingId` property. The listing ID is the `id` query parameter of its `page_location` (`/continue/auction_ready?id=<listingId>`), and it matches the Pipedrive deal field "Listing ID" (`a0da0d7e07b8d466c2c98bb1e108ab3364ba194f`). Better: ask dev to add `listingId` to `full_conversion`. |
| Pipedrive | Connected | Seller Info Needed = Preparation Pipeline (22) stages 358 reg doc missing, 380 individual contacted, 355 carvertical entry > 2500€, 378 serviceheft missing, 379 photos missing (confirmed by Alex 23 Dec 2026, set in `lib/pipedrive.js` `STAGES.sin`). Bids = Closing Pipeline (18) stage 199 "Auction finished - bids". UTMs reach deals (`utm_*`, `first_touch_utm_*`). SIF = Verkäufer Pipeline (5) stage 221 "Sell in Future" plus the "Verkaufszeitpunkt" date field. Leads Pipeline (34) has stages "Advertorials" (375) and "Classifieds" (374). |
| Notion Work Items | Connected | Reach, Impact, Confidence, Effort, Priority, Status readable. The RICE Score formula result is not. |
| Notion Insights Repository | Connected, schema ready | Status: New, Acting, Watching, Dismissed. Added for Seller OS: Fingerprint, Last Seen, Times Seen, Branch, Key Metric, Work Item (one-way relation), and "Seller OS" in Generated By. |
| GitHub (Aampere-Automations-AI) | Connected, push access | Repo `seller-os`, Claude merges its own PRs (approved). |
| Vercel | Not connected | No connector in this workspace. Set up once in the Vercel dashboard by importing the GitHub repo. |
| WhatsApp click tracking | Missing | No WhatsApp click event in PostHog yet. |

Credentials: the connectors above only work inside Claude chats. The deployed app needs its own server-side credentials as Vercel environment variables (PostHog personal API key, Pipedrive API token, Notion integration token, Anthropic API key).

## Open items

- Confirm the proposed stage definitions (docs/METRICS.md): sold = deal won; offer accepted = 248/291/292; bids = Closing 198/199/312/357/248/291/292. Payout: After Sales 186 "C-Geldeingang festgestellt"?
- Seller Info Needed: whether deals that never needed seller info count as passing that stage.
- Classifieds (Leads Pipeline 374) looks like a fourth arrival path (listing-sourced leads): add it as 1d?
- WhatsApp: which tool runs the conversations, and add a click event on the WhatsApp button.
- Which tool sends the retention emails today.
- The ProductOS agents (Delivery, Mein Auto, Dealer Platform, Market Research, Competitor, Funnel Analyst) may still file into the Insights Repository every Monday: pause or keep. Their New and Watching rows show on Home too, below Seller OS's own.
- Access control on the app, so that confirming a priority suggestion can write to Notion.
- The 2027 company roadmap and its growth levers, once shared.
- Search bar: set a monthly spend limit on the Anthropic workspace; decide whether answers should be logged somewhere (today only a daily count is kept).
- Deployment: Vercel project import and access control (Alex). Credentials to create: PostHog personal API key, Pipedrive API token (dedicated user?), Notion integration "Seller OS" shared with both databases, Anthropic API key, CRON_SECRET, and a Vercel Blob store.

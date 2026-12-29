# Seller OS: business context

## Aampere in one paragraph

Aampere is a Munich-based EV selling platform. It buys used electric cars from private owners, mostly in Germany, and sells them on to a network of European dealers through an auction. Sellers get a valuation in about two minutes, complete their details, dealers can bid, and the seller gets an offer from Aampere based on the highest bid. The seller journey runs across several teams: Marketing/Growth, Product (the Seller Funnel and Mein Auto), Sales Ops and Dealer Partnerships.

## The problem

Each team sees its own slice of the seller journey: Marketing sees traffic and leads, Product sees the forms, Sales Ops sees deals in Pipedrive. Nobody sees one seller from first visit to payout, so leaks at the handovers between teams go unowned, and it is hard to tell whether a project actually moved the business.

## What Seller OS is for

1. Show the whole seller journey in one picture, live, on a wall screen and on laptops.
2. Show where sellers drop off and why, at each step and at each handover between teams.
3. Judge every project against the same two key metrics.
4. Give the teams a shared language and a shared weekly review of the seller journey.

## Scope: the whole seller journey, not just the forms

The Seller Funnel itself is two forms (M1 and M2), but Seller OS deliberately looks far past them. Research and analysis cover:

- **How sellers get to us:** marketing, growth and acquisition channels (landing pages, paid and organic, advertorials and WhatsApp, referrals, direct).
- **The forms:** M1 and M2.
- **How we engage sellers once they're here:** retention and re-engagement, Sales Ops, and every other point where Aampere interacts with a seller (calls, emails, WhatsApp, Mein Auto, auction and offer communication).

The ambition is for the Seller Funnel owner to act as connective tissue between departments, tracking and improving seller journeys end to end rather than owning only the two forms.

## The growth lever: increase conversion rate

Aampere's 2027 plan simplifies the OKRs into a few company growth levers (the "O" in OKR). Seller OS serves exactly one of them: **increase conversion rate.**

This is the primary business goal and the main driver behind everything in Seller OS: raise conversion across all sellers, wherever they come from and however they come back. Supply (bringing in more sellers) is not a goal of Seller OS. Acquisition channels are still analysed, but only for how well the sellers they bring convert.

### Increase conversion rate, broken down

1. **How sellers arrive**
   - 1a. Landing page → Seller Funnel
   - 1b. Advertorial → WhatsApp (informal start via WhatsApp conversations)
   - 1c. Direct and referral
2. **Form conversion**
   - 2a. M1 (up to the valuation)
   - 2b. M2 (completing the details)
3. **Bring sellers back**
   - 3a. Sell-In-Future (SIF): sellers who chose to sell later and gave a planned date
   - 3b. Abandoned: the general retention pool (a 24-hour pool created in Pipedrive, and a longer-term 7-day pool), with generic reminder emails for now
4. **After the forms, to the sale** (Seller Info Needed, auction bids, offer, contract, payout)

Each branch's metrics, tools and data needs are in `METRICS.md`.

## Key metrics

The two key metrics match two seller personas.

- **Key Metric 1, ready-to-sell sellers:** the share of sellers who saw a valuation (`valuation_shown`) and reach a sale within 14 days. Guardrail: price drift from the first valuation range to the final price.
- **Key Metric 2, valuation-only sellers:** sellers with no M2 within 7 days of their valuation enter the retention pool. The metric is the share of that pool who come back as the same PostHog user within 6 to 12 months, with early signals at 30 and 90 days.

**The rule:** a project only counts as valid work if it shows a measurable improvement in Key Metric 1, Key Metric 2, or both.

Rates are always shown next to a count (for example, paid-out sellers per week), so a rate cannot improve just because volume fell.

## Who it is for

- **Seller Funnel PM:** daily steering and project validation.
- **Marketing/Growth:** channel quality all the way to payout, not just to lead.
- **Sales Ops:** where deals wait and why, especially in Seller Info Needed.
- **Dealer Partnerships:** how much supply reaches the auction.
- **Leadership:** a single picture of the seller journey against the growth lever.

## Non-goals (for now)

- Replacing Marketing's own acquisition dashboards.
- Dealer-side (buyer) analytics.
- Showing individual sellers' personal data on the wall screen.

## Decision log

Newest first. Add a line for every decision.

- 2026-12-23: Seller OS moves from the dark wall look to a light, calm glass design (Alex approved the mockups). It is based on the Featherless glass prompt but toned down for readability: whiter panels with visible borders, less blur, colour shapes only at the edges. Brand data shades replace blue. The left nav is dark Gray 800 with the original white Aampere logo. MSCHN is held back until brand@aampere.io confirms the licence covers a web app.

- 2026-12-23: The left nav is now part of the app frame, so it shows on Home and on every wall view and sits flush left. It collapses to an icon rail; `/wall?kiosk=1` hides it for the office TV.

- 2026-12-23: Wall header simplified to the logo and the clock. The key metric pills, the live/updated line and the data pill are gone from the top; the key metrics stay in the side panels, and the data status moved to one quiet line in the bottom-right corner.

- 2026-12-23: "Worth a look" flags are computed once on the server, so the wall tabs and the left nav always agree. A flagged tab shows an amber dot, an orange box around the problem step or stage and an orange loss figure; a tab without a flag shows no orange. The To the sale flag now needs 5+ deals waiting 7+ days (was any deal), matching the insight rule. Rules in docs/METRICS.md.

- 2026-12-23: The daily job logs every step to Vercel (search "seller-os"), keeps a run report, and /api/status shows the setup check and the last run, so a source stuck on sample data can be explained without reading code. The Pipedrive job now retries rate limits, survives single failed searches, saves its progress even when a step fails, and stops before using any quota when no Blob store is connected.

- 2026-12-29: The app accepts a Blob store connected either way: through OIDC (`BLOB_STORE_ID`, now Vercel's default for new connections) or a read-write token (`BLOB_READ_WRITE_TOKEN`). Before, it only recognised the token, so a store connected the default way was treated as missing.

- 2026-12-23: Seller Info Needed is 5 Preparation pipeline stages, confirmed by Alex: 358 reg doc missing, 380 individual contacted, 355 carvertical entry > 2500€ (new), 378 serviceheft missing, 379 photos missing. Labels now use the Pipedrive names.

- 2026-12-17: Home redesigned for laptops (1440×900): a left nav replaces the top bar, the wordmark intro is gone, and the page shows only the search, the two key metrics and the top 4 insights and priorities. Branch numbers, insight details and priority suggestions open on click. Nav links open the wall pinned on the chosen tab.

- 2026-12-17: Home navigation: a Home button and a clickable logo on the wall display, and a Home tab on the Home page to get back from an answer.

- 2026-12-17: Search bar built (step 4): Claude answers from the dashboard's own snapshot (no personal data, read-only), max 200 questions a day by default; question texts are not stored.

- 2026-12-17: Insight logging built (step 3): rule-based insights written daily to the Insights Repository by fingerprint, max 5 new a day; a Dismissed insight reopens only once 25% worse than when it was dismissed. Home Top insights now reads New and Watching rows from Notion.
- 2026-12-17: Priority suggestions v1: only raises, from insights seen on two runs that match a low-ranked ticket. Confirming does not write to Notion until the app has access control.

- 2026-12-17: Daily Pipedrive join and Notion sync built (step 2): one Vercel Cron job at 04:30 UTC, snapshots in a private Vercel Blob store. The join follows M2 listings only (only they can reach a sale), reads at most 900 records a run and backfills 63 days over the first few runs.
- 2026-12-17: Proposed until Alex confirms: a sale is a won deal (`won_time`), so Key Metric 1 = valuations whose deal is won within 14 days. "Contract signed" shows as "Sold (won)"; payout stays pending.

- 2026-12-17: PostHog data is live on both screens through four PostHog Endpoints (`posthog/*.sql`). Pipedrive stages, Notion items and insights stay labelled as sample until their steps ship.
- 2026-12-17: "Came back" (Key Metric 2) means re-entering the funnel (`country_view`, `valuation_shown`, `car_ownership_view`) after day 7, not any page view: page views counted reminder-email clicks and link scanners and made ~95% look returned. SIF sellers are kept out of the 7-day pool.
- 2026-12-17: Key Metric 2's 12-month figure is measurable from April 2027, because PostHog data starts April 2026. Until then the dashboard shows the 90-day signal, labelled as such.
- 2026-12-17: Campaign splits group `utm_campaign` by type (Google Ads, Meta ads, Email, Other, No campaign), because raw values are mostly unreadable Google Ads IDs. Form step order follows the real data, not the old design.
- 2026-12-17: Claude may merge its own Seller OS pull requests once the build passes and both screens were checked (approved by Alex).

- 2026-12-17: Live data runs on the app's own credentials as Vercel environment variables (PostHog personal API key, Pipedrive API token, Notion integration "Seller OS", Anthropic API key, cron secret), with daily snapshots stored in Vercel Blob.

- 2026-12-17: Seller OS moves into the private GitHub repo Aampere-Automations-AI/seller-os as a Next.js app (Home at `/`, wall display at `/wall`, still on sample data), deployed with Vercel. Changes go through pull requests with Vercel previews.

- 2026-12-17: Connections verified (PostHog, Pipedrive, Notion, GitHub). Pipedrive stages for Seller Info Needed, bids and SIF confirmed by ID. The PostHog → Pipedrive join uses the listing ID in the `full_conversion` page URL until dev adds a `listingId` property. Insights Repository got the properties needed for daily, duplicate-free insight logging.

- 2026-12-17: Insights Repository Status simplified to New, Acting, Watching and Dismissed (Assessing, Accepted, Done and Deferred removed). The Home page shows only New and Watching insights. Top priorities ranks by Notion priority, then a RICE score Seller OS computes from the ticket's Reach, Impact, Confidence and Effort fields.

- 2026-12-17: Top priorities on the Home page show Notion Work Items exactly as they are (no Seller OS rescoring). Seller OS suggests priority changes from recent PostHog and Pipedrive data, and only writes a priority to Notion after the PM confirms it.

- 2026-12-17: Notion Work Items sync once a day. Seller OS logs its insights to the Notion Insights Repository once a day and checks for earlier insights first (matching on a fingerprint), so the same insight is updated rather than filed twice.

- 2026-12-17: Seller OS will write its insights into the Notion Insights Repository (logic not built yet). The repository's 86 old insights were moved to Trash to start clean, and its statuses are being simplified.

- 2026-12-16: Every insight on the Home page opens a detail modal showing the data behind it, and every priority links directly to its Notion ticket.

- 2026-12-16: Seller OS gets a simple Home entry page: animated wordmark, a chat-style search bar answered by Claude (PostHog, Pipedrive, Notion, read-only), and three equal columns: Top insights, Top priorities (Notion work items ranked by extra sales per person-week) and Key numbers. The full dashboard views stay one click away.

- 2026-12-16: The wall display's tabs now follow the mind map: Overview, 1 · Arrival, 2a · M1, 2b · M2, 3 · Bring back, 4 · To the sale. The Country, Brand, Form status and Time in stage tabs are dropped; channel, device, browser and campaign become splits inside the branch tabs (country and brand are not shown for now). The Overview river shows the arrival paths and the SIF and Abandoned pools.

- 2026-12-16: The whiteboard mind map shows only the lever, branches and sub-branches. Metrics, tools and data needs live only in `METRICS.md`.

- 2026-12-16: Bring sellers back splits into 3a Sell-In-Future (SIF, intentional, with a planned sell date) and 3b Abandoned (general retention pool). The pool has two windows: a 24-hour pool created in Pipedrive when there's no `full_conversion` 24 hours after `valuation_shown`, and a longer-term 7-day pool.
- 2026-12-16: 1a, M1 and M2 are also split by device type and browser; M1 and M2 also by campaign.

- 2026-12-16: Connected the Notion "Aampere Work Items" database (Feature Requests and Incidents views, filtered to the Seller Funnel) as a Seller OS source for prioritization. Not on the wall display yet. Draft framework in `PRIORITIZATION.md`.

- 2026-12-16: Seller OS focuses only on the growth lever "increase conversion rate", across all sellers, however they arrive or return. Supply is dropped as a lever. The scope explicitly includes acquisition channels, retention, Sales Ops and all customer interaction points, not just the two forms.

- 2026-12-16: Projects are out of the mind map for now; only metrics are tracked. Mein Auto will come back later as a supporting platform.
- 2026-12-16: "North stars" renamed "Key Metrics". A project must improve Key Metric 1, Key Metric 2, or both to be valid.
- 2026-12-16: Branch order: 1 How sellers arrive, 2 Form conversion, 3 Bring sellers back, 4 After the forms, to the sale.
- 2026-12-16: Form conversion is split into 2a (M1) and 2b (M2).
- 2026-12-16: Arrival is split into 1a landing page, 1b advertorial → WhatsApp, and 1c direct and referral, attributed with UTMs where possible.
- 2026-12-16: One growth lever for Seller OS: increase conversion rate. Supply stays Marketing's lever.
- 2026-12-16: The Overview river follows one weekly cohort by `valuation_shown` week, for 7 days after.
- 2026-12-16: "Auktion finished - bids" is the bids stage. Offer, contract and payout wait for a Pipedrive view.
- 2026-12-16: Retention pool cutoff: no M2 within 7 days of the valuation. Returns are counted as the same PostHog user.
- 2026-12-16: Key Metric 1 counts out of `valuation_shown`, not all visitors.
- 2026-12-16: The PostHog → Pipedrive join uses the `listingId` on `full_conversion`, once a day (under 1,000 records a day).
- 2026-12-16: The moving ticker was removed from the wall display.

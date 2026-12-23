# Seller OS: metric dictionary

Every number on the dashboard has an entry here. Change a definition here first, then in code, and log it in the decision log in `BUSINESS_CONTEXT.md`.

"Unique" always means unique PostHog persons. Status: **confirmed** (agreed definition), **proposed** (a working definition still to confirm), **pending** (not defined yet).

## Key metrics

| Metric | Definition | Tracked in | Data needed | Status |
| --- | --- | --- | --- | --- |
| Key Metric 1 | Share of sellers with `valuation_shown` in a week whose deal is won within 14 days of their valuation | PostHog, Pipedrive | Valuation time; the deal's `won_time`, matched by Listing ID | Live (step 2). "Sale" = deal status won (proposed, to confirm). A week shows once 14 days have passed for its last valuation and at least 95% of its M2 listings were matched |
| Key Metric 2 | Share of the 7-day pool who come back as the same PostHog person within 12 months (early signals at 30 days, 90 days and 6 months). "Come back" = re-enter the funnel after day 7: `country_view`, `valuation_shown` or `car_ownership_view` | PostHog | Person ID; funnel events after day 7 | Confirmed. The 12-month figure is measurable from April 2027 (PostHog data starts April 2026); until then the dashboard shows the 90-day signal |

## Overview river stages

| Stage | Definition | Tracked in | Status |
| --- | --- | --- | --- |
| LP Visits | Unique persons with a `$pageview` on aampere.com | PostHog | Confirmed |
| SF Visits | Unique persons with `country_view` | PostHog | Confirmed |
| Valuation shown | Unique persons with `valuation_shown` | PostHog | Confirmed |
| M2 completed | Unique persons with `full_conversion` | PostHog | Confirmed |
| In preparation · SIN | Deals of the cohort that reached the Preparation pipeline (22), or any later stage. Seller Info Needed is 5 of its stages (confirmed 23 Dec 2026): 358 reg doc missing, 380 individual contacted, 355 carvertical entry > 2500€, 378 serviceheft missing, 379 photos missing | Pipedrive | Seller Info Needed stages confirmed; the rest proposed |
| Auktion finished · bids | Deals of the cohort seen in a Closing (18) stage with bids: 198, 199, 312, 357, 248, 291, 292, or won | Pipedrive | Proposed |
| Offer accepted | Deals seen at 248 "mündliche Einigung", 291/292 "Vertrag erstellen", or won | Pipedrive | Proposed |
| Sold (won) | Deals with status won (`won_time`). Shown in place of "Contract signed" | Pipedrive | Proposed |
| Paid out | To come from a Pipedrive view | Pipedrive | Pending |

The river follows one cohort: sellers whose `valuation_shown` falls in a given week, followed for 7 days after.

## 1 · How sellers arrive

### 1a · Landing page → Seller Funnel

| Metric | Tracked in | Data needed | Status |
| --- | --- | --- | --- |
| LP Visits | PostHog | Unique persons with `$pageview` on aampere.com | Confirmed |
| SF Visits | PostHog | Unique persons with `country_view` | Confirmed |
| LP → SF rate | PostHog | The same person ID on both events in the same week | Confirmed |
| Split by channel | PostHog | `utm_source`, `utm_medium`, `utm_campaign` (first and last touch) on the events | Proposed |
| Split by device and browser | PostHog | `$device_type`, `$browser` | Confirmed |
| Share with no channel data | PostHog | Visits with no UTM and no referrer; cookie-consent declines | Proposed |

### 1b · Advertorial → WhatsApp

| Metric | Tracked in | Data needed | Status |
| --- | --- | --- | --- |
| Advertorial visits | PostHog | `$pageview` on advertorial pages, tagged by `utm_campaign` | Proposed |
| WhatsApp clicks | PostHog | A click event on the WhatsApp button (needs adding) | Proposed |
| Conversations started | WhatsApp tool (to confirm) | Conversations per campaign; a campaign tag on each contact | Pending |
| Started the SF or a deal | PostHog, Pipedrive | SF link with `utm_source=whatsapp`, or a lead source field on the deal | Proposed |

### 1c · Direct and referral

| Metric | Tracked in | Data needed | Status |
| --- | --- | --- | --- |
| Direct SF visits | PostHog | `country_view` with no UTM and no referrer | Proposed |
| Referrals | PostHog | `referral_signup`, `referral_sale` | Proposed |

## 2 · Form conversion

### 2a · M1

| Metric | Tracked in | Data needed | Status |
| --- | --- | --- | --- |
| M1 starters | PostHog | Unique persons with `registration_date_view` | Confirmed |
| M1 CR | PostHog | `registration_date_view` → `valuation_shown`, same person in the same week | Confirmed |
| Drop-off per M1 step | PostHog | Each M1 step's `_view` and `_complete` events; relative drop-off matters more than volume | Confirmed |
| Split by device, browser and campaign | PostHog | `$device_type`, `$browser` (Chrome, Safari, Samsung Internet, Other), campaign type from `utm_campaign` / `utm_source` / `utm_medium` (Google Ads = numeric campaign IDs, Meta ads, Email, No campaign, Other) | Confirmed |
| Tracking coverage | PostHog | Share of sessions whose first event comes after the country step (tracking can start mid-funnel before cookie consent) | Proposed |

### 2b · M2

M2 was called M1.5 until 2026.

| Metric | Tracked in | Data needed | Status |
| --- | --- | --- | --- |
| M2 starters | PostHog | Unique persons with `car_ownership_view` | Confirmed |
| M2 CR | PostHog | `car_ownership_view` → `full_conversion`, same person in the same week | Confirmed |
| Drop-off per M2 step | PostHog | Each M2 step's `_view` events (photos, documents, equipment, defects) | Proposed |
| Split by device, browser and campaign | PostHog | `$device_type`, `$browser`, `utm_source`, `utm_medium`, `utm_campaign` on the M2 events | Confirmed |
| Cross-device journeys | PostHog | `listingId` in the `/continue?id=` URL keeps one journey across devices and attempts | Proposed |

## 3 · Bring sellers back

Sellers who don't finish M2 split into two groups by intent.

### 3a · Sell-In-Future (SIF)

Sellers who chose to sell later and gave a planned sell date.

| Metric | Tracked in | Data needed | Status |
| --- | --- | --- | --- |
| SIF sellers | PostHog, Pipedrive | `valuation_remind_later` with `sell_when_date`; the matching SIF marker and date in Pipedrive (to define) | Proposed |
| Planned sell date spread | PostHog | `sell_when_date`, grouped by month | Confirmed |
| Back around the planned date (Key Metric 2) | PostHog | The same person re-entering the funnel after day 7, within 30 days either side of `sell_when_date`; rate over SIF sellers whose date + 30 days has passed | Confirmed |
| SIF sellers who sell | PostHog, Pipedrive | SIF sellers whose deal reaches a sale, matched by `listingId` | Pending (sale definition) |

### 3b · Abandoned (general retention pool)

Sellers who leave without a plan. For now they get generic reminder emails.

| Metric | Tracked in | Data needed | Status |
| --- | --- | --- | --- |
| 24-hour pool | Pipedrive | Deals Pipedrive creates when there is no `full_conversion` within 24 hours of `valuation_shown` | Confirmed |
| 7-day pool (longer-term) | PostHog | First `valuation_shown` with no `full_conversion` and no remind-later within 7 days (SIF sellers are kept apart); the base for Key Metric 2 | Confirmed |
| Back at 30 and 90 days, 6 and 12 months (Key Metric 2) | PostHog | The same person re-entering the funnel after day 7 (`country_view`, `valuation_shown`, `car_ownership_view`). Plain page views don't count: reminder-email clicks and link scanners made almost everyone look "back" | Confirmed |
| Reminder email engagement | Email tool (to confirm) | Opens and clicks on the generic reminder emails, matched by email | Pending |

SIF sellers are kept apart from the 7-day pool. Pipedrive marks them with stage 221 "Sell in Future" and the "Verkaufszeitpunkt" date field. Until the Pipedrive sync, the 24-hour pool on the dashboard is computed in PostHog (no `full_conversion` within 24 hours of the first valuation).

## 4 · After the forms, to the sale

| Metric | Tracked in | Data needed | Status |
| --- | --- | --- | --- |
| In Seller Info Needed now | Pipedrive | Open deals per Seller Info Needed stage, from Pipedrive's deal summary (counts only, no records read) | Live |
| Stages reached, by valuation week | Pipedrive | M2 listings matched daily to their deal by Listing ID, then re-read when they change. A stage counts once the deal is seen there (daily), so a stage passed within one day can be missed | Live |
| Payout | Pipedrive | Candidate: After Sales 186 "C-Geldeingang festgestellt" | Pending |
| Sold within 14 days (Key Metric 1) | PostHog, Pipedrive | Valuation time plus the deal's `won_time`, by Listing ID | Live, sale = won (proposed) |
| Time in stage | Pipedrive | Median days since `stage_change_time`, for followed deals sitting in each Seller Info Needed stage now | Live |

## How the numbers are computed

Live numbers come from four PostHog Endpoints (saved, materialized HogQL queries, tagged `seller-os`). Their SQL is in `posthog/`, and the app calls them server-side, pinned to a version.

| Endpoint | What it returns | Refresh |
| --- | --- | --- |
| `seller_os_weekly_funnel` | Per week, last 9 weeks: LP and SF visits, arrival paths, M1 and M2 starters and conversions, valuations, remind-later, referrals | 1 hour |
| `seller_os_form_steps` | Last 7 days: persons per M1 and M2 step, by device, browser, campaign type and channel; arrival path splits on `country_view` | 1 hour |
| `seller_os_valuation_cohorts` | Weekly cohorts by first `valuation_shown`: M2 within 24 hours and 7 days, SIF, 7-day pool, returns at 30/90/182/365 days, SIF returns | 6 hours |
| `seller_os_sif_planned_dates` | SIF sellers by planned sell month, next 12 months | 6 hours |
| `seller_os_listing_conversions` | M2-completed listing IDs with M2 and valuation time, last 63 days. Server-side only, for the Pipedrive join; never shown | 6 hours |

All queries exclude the test-account cohort (106614), the office IP host and dev, staging and localhost hosts.

Form step order (checked against real data on 17 Dec 2026): M1 = Country → Registration date → VIN → Confirm vehicle → Mileage → Seller type → Contact details → Valuation shown. M2 = Car ownership → Documents → Equipment → Photo instructions → Exterior photos → Interior photos → Registration document photos → Vehicle defects → Confirmation → M2 completed. Some sellers skip steps (for example FIN-less paths), so a step can show 0% lost.

## "Worth a look" flags

One set of rules, computed on the server in `lib/snapshot.js` (`flagsFor`), drives the amber dot on the wall tabs and in the left nav, the orange box around the problem step or stage, and the orange big number in the spotlight panel. A tab without a flag shows no orange at all.

| View | Flagged when |
| --- | --- |
| 1 · Arrival | LP → SF rate this week is 2+ points below its average |
| 2a · M1 | a tracking alert is open, or one M1 step loses 30%+ of the sellers who reach it (30+ sellers) |
| 2b · M2 | one M2 step loses 30%+ (30+ sellers), or M2 CR this week is 3+ points below its average |
| 3 · Bring back | not flagged yet (rule to set once returns have a few months of history) |
| 4 · To the sale | 5+ deals have waited 7+ days in one Seller Info Needed stage |
| Overview | any of the above |

## Known data caveats

- `valuation_shown` stopped firing almost completely from 15 Dec 2026 (0 on 16 Dec) while valuations still happened (`valuation_accepted` and `contact_information_complete` were normal). M1 CR, Key Metric 1 and the retention pool read low for that period. The dashboard flags it automatically when M1 CR falls below 60% of its 8-week average.
- Tracking can start after the country screen when a seller gets past it before accepting cookies, so early funnel counts run low.
- Returns on another device or after cleared cookies only count if the seller is identified again (email in a form, Mein Auto login). Key Metric 2 is a floor, not the full figure.
- `sell_when_date` only exists for sellers who click "remind me later", not for everyone who sees a valuation.
- Each Pipedrive sync must stay under 1,000 records a day; anything larger is checked with Lukas or Marco first.

# Seller OS: metric dictionary

Every number on the dashboard has an entry here. Change a definition here first, then in code, and log it in the decision log in `BUSINESS_CONTEXT.md`.

"Unique" always means unique PostHog persons. Status: **confirmed** (agreed definition), **proposed** (a working definition still to confirm), **pending** (not defined yet).

## Key metrics

| Metric | Definition | Tracked in | Data needed | Status |
| --- | --- | --- | --- | --- |
| Key Metric 1 | Share of sellers with `valuation_shown` in a week who reach a sale within 14 days | PostHog, Pipedrive | `valuation_shown` date; the deal's sale date, matched by `listingId` | Confirmed, but "sale" is pending the Pipedrive view |
| Key Metric 2 | Share of the retention pool who come back as the same PostHog user within 6 to 12 months (early signals at 30 and 90 days) | PostHog | Person ID; a later visit or new valuation by the same person | Confirmed |

## Overview river stages

| Stage | Definition | Tracked in | Status |
| --- | --- | --- | --- |
| LP Visits | Unique persons with a `$pageview` on aampere.com | PostHog | Confirmed |
| SF Visits | Unique persons with `country_view` | PostHog | Confirmed |
| Valuation shown | Unique persons with `valuation_shown` | PostHog | Confirmed |
| M2 completed | Unique persons with `full_conversion` | PostHog | Confirmed |
| Seller Info Needed | Deals entering 4 Pipedrive stages (likely Reg Doc missing, Servieheft missing, Bilder missing, Seller contacted) | Pipedrive | Proposed |
| Auktion finished · bids | Deals entering the Pipedrive stage "Auktion finished - bids" | Pipedrive | Confirmed |
| Offer accepted | To come from a Pipedrive view | Pipedrive | Pending |
| Contract signed | To come from a Pipedrive view | Pipedrive | Pending |
| Paid out | To come from a Pipedrive view | Pipedrive | Pending |

The river follows one cohort: sellers whose `valuation_shown` falls in a given week, followed for 7 days after.

## 1 · How sellers arrive

### 1a · Landing page → Seller Funnel

| Metric | Tracked in | Data needed | Status |
| --- | --- | --- | --- |
| LP Visits | PostHog | Unique persons with `$pageview` on aampere.com | Confirmed |
| SF Visits | PostHog | Unique persons with `country_view` | Confirmed |
| LP → SF rate | PostHog | The same person ID on both events | Confirmed |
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
| M1 CR | PostHog | `registration_date_view` → `valuation_shown` | Confirmed |
| Drop-off per M1 step | PostHog | Each M1 step's `_view` and `_complete` events; relative drop-off matters more than volume | Confirmed |
| Split by device, browser and campaign | PostHog | `$device_type`, `$browser`, `utm_source`, `utm_medium`, `utm_campaign` on the M1 events | Confirmed |
| Tracking coverage | PostHog | Share of sessions whose first event comes after the country step (tracking can start mid-funnel before cookie consent) | Proposed |

### 2b · M2

M2 was called M1.5 until 2026.

| Metric | Tracked in | Data needed | Status |
| --- | --- | --- | --- |
| M2 starters | PostHog | Unique persons with `car_ownership_view` | Confirmed |
| M2 CR | PostHog | `car_ownership_view` → `full_conversion` | Confirmed |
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
| Back around the planned date (Key Metric 2) | PostHog | The same person ID returning before or near `sell_when_date` | Proposed |
| SIF sellers who sell | PostHog, Pipedrive | SIF sellers whose deal reaches a sale, matched by `listingId` | Pending (sale definition) |

### 3b · Abandoned (general retention pool)

Sellers who leave without a plan. For now they get generic reminder emails.

| Metric | Tracked in | Data needed | Status |
| --- | --- | --- | --- |
| 24-hour pool | Pipedrive | Deals Pipedrive creates when there is no `full_conversion` within 24 hours of `valuation_shown` | Confirmed |
| 7-day pool (longer-term) | PostHog | `valuation_shown` with no `full_conversion` within 7 days; the base for Key Metric 2 | Confirmed |
| Back at 30 and 90 days, 6 and 12 months (Key Metric 2) | PostHog | The same person ID returning: a new valuation or a visit | Confirmed |
| Reminder email engagement | Email tool (to confirm) | Opens and clicks on the generic reminder emails, matched by email | Pending |

Open: whether SIF sellers also enter the 24-hour and 7-day pools or are kept apart, and which Pipedrive stage or field marks SIF sellers and their planned date.

## 4 · After the forms, to the sale

| Metric | Tracked in | Data needed | Status |
| --- | --- | --- | --- |
| Seller Info Needed | Pipedrive | Deals entering the 4 Seller Info Needed stages, matched daily by `listingId` from `full_conversion` (under 1,000 records a day) | Proposed |
| Auktion finished · bids | Pipedrive | Stage "Auktion finished - bids" and the date it was entered | Confirmed |
| Offer, contract, payout | Pipedrive | Pipedrive view to come | Pending |
| Sold within 14 days (Key Metric 1) | PostHog, Pipedrive | `valuation_shown` date plus the deal's sale date, by `listingId` | Pending (sale definition) |
| Time in stage | Pipedrive | Stage change dates per deal | Proposed |

## Known data caveats

- Tracking can start after the country screen when a seller gets past it before accepting cookies, so early funnel counts run low.
- Returns on another device or after cleared cookies only count if the seller is identified again (email in a form, Mein Auto login). Key Metric 2 is a floor, not the full figure.
- `sell_when_date` only exists for sellers who click "remind me later", not for everyone who sees a valuation.
- Each Pipedrive sync must stay under 1,000 records a day; anything larger is checked with Lukas or Marco first.

# Seller OS: prioritization (draft)

How Seller Funnel work items get prioritized using Seller OS data. This is a working draft and nothing here has been applied to Notion yet.

## Source

- Notion database **Aampere Work Items** (`collection://867a712c-bbd7-4b58-ac74-ba810928ddbd`).
- Views in use: **All Feature Requests (Table)** and **Incidents**. A third view will follow.
- Seller Funnel scope: `Product Area` contains "Seller Funnel", `Work Type` is Feature Request or Incident, and the status is still open.
- As of 16 Dec 2026 that is 21 open feature requests and 22 incidents (7 of them in Resolved - Monitoring).

## The gate (applies to everything)

An item is tagged with the journey branch it touches (1a, 1b, 1c, 2a, 2b, 3, 4) and the key metric it moves (Key Metric 1, Key Metric 2, or both). An item that can't name a key metric is not a valid project; it goes to a separate hygiene bucket and doesn't compete on score.

## Feature requests: data-driven RICE

The table already has Reach, Impact, Confidence and Effort, but on 1–5 gut-feel scales. The proposal keeps RICE and grounds each factor in funnel data:

| Factor | Today | Proposed |
| --- | --- | --- |
| Reach | 1–5 | Sellers per month who reach the step the item changes (PostHog for 1a–3, Pipedrive for 4) |
| Impact | 1–5 | Expected relative lift on that step. The step's current drop-off sets the ceiling. |
| Confidence | 1–5 | Evidence level: 100% = tested (A/B or pilot), 80% = funnel data plus research, 50% = funnel data only, 30% = stakeholder ask, 10% = hunch |
| Effort | 1–5 | Person-weeks, estimated by engineering |

**Score:** expected extra sales per month per person-week =
Reach × Impact × P(sale after this step) × Confidence ÷ Effort.

P(sale after this step) comes from the Overview river, which puts every step in the same currency, sales. This means a fix at the start of the forms and a fix in M2 can be compared fairly. Items that move Key Metric 2 use returning sellers in place of sales.

Proposed new Notion properties, so the old 1–5 values stay intact: Journey Branch (select), Key Metric (multi-select), Reach (sellers/month), Baseline Drop-off (%), Expected Lift (%), Evidence (link).

## Incidents: seller impact score

RICE fits incidents badly: they are about damage happening now, not upside. The proposal:

| Factor | What it measures | Data |
| --- | --- | --- |
| Blast radius | Sellers or deals hit per week | PostHog error events (`$exception`, `submit_error`, `vin_lookup_failed`, `contact_information_failed`), linked Pipedrive deals |
| Severity | 3 = blocks the seller (crash, failed valuation, failed upload) · 2 = wrong price or specs (anchors the seller wrongly, fewer or lower bids) · 1 = internal data or cosmetic | Incident Classification plus a new severity field |
| Stage value | P(sale after the broken step), from the river | Seller OS |
| Workaround cost | Hours of manual Sales Ops fixing per week | Estimate from Sales |

**Score:** blast radius × severity × stage value, plus workaround cost as a tiebreaker. A system outage stays an automatic P0 whatever the score. `Days Old` is shown next to the score to catch items that are ageing.

"Resolved - Monitoring" becomes data-based: an item closes once its error event rate has stayed at baseline for a set period.

## Open questions

- What formula does the RICE Score property use today?
- Who estimates effort, and in what unit?
- Is there a set monitoring period before "Resolved - Monitoring" counts as done?
- What will the third view be?

## Priority suggestions (decided 2026-12-17)

The Top priorities list on the Home page shows the tickets exactly as Notion has them: title, ID, status and priority, ordered by Notion priority, then RICE, then most recently updated. RICE = Reach × Impact × Confidence ÷ Effort, computed from the ticket's own 1–5 fields, since Notion's RICE Score formula result can't be read through the connector. Most incidents have no RICE fields; they rank by recency within their priority. Seller OS does not re-rank or rescore that list.

Separately, Seller OS suggests priority changes:

1. **Score each open ticket** with the data-driven model above (extra sales a month per person-week for feature requests, the seller impact score for incidents), using the latest PostHog and Pipedrive data from the daily sync.
2. **Map the score to a priority band** (P0 to P3; band thresholds still to set) and compare it with the ticket's Notion priority.
3. **Suggest a change** when the band differs by at least one level, and the signal behind it has held for at least two runs, so a one-day spike never triggers a suggestion.
4. **Show it with its evidence** on the Home page: current and suggested priority, the key numbers, why, and the estimated impact.
5. **Write only after confirmation.** Confirm sets the Priority field in Notion and adds a comment with the evidence. Nothing else on the ticket changes. Keep records the decision, and Seller OS does not suggest the same change again unless the signal gets clearly stronger.
6. **Show at most three suggestions at a time**, biggest expected impact on the key metrics first.

Open: the band thresholds, the "clearly stronger" threshold for re-suggesting, and which tickets have no journey step mapped yet (they cannot be scored).

### What is built (v1, 2026-12-17)

The full scoring model above needs the new Notion properties first. Until then the daily job uses a simpler rule (`suggestPriorities` in `lib/insights.js`):

- A ticket is linked to an insight when its title matches the insight's step (for example "photo" for the M2 photo steps, "registration date" for that M1 step, "seller info" or "reg doc" for Seller Info Needed).
- A High-priority insight suggests P1, a Medium one P2. Seller OS only suggests raises, and only when the ticket currently sits lower.
- The insight must have been detected on at least two daily runs (step 3 above).
- At most three suggestions, biggest insight first.
- **Confirm does not write to Notion yet.** Writing the Priority field needs access control on the app, so nobody passing by can change Notion. Until then, confirming shows which ticket and priority to set by hand. Once access control is in, confirm sets Priority and adds a comment with the evidence, as in step 5.

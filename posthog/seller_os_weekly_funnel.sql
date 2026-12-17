-- Weekly funnel, last 9 weeks (Monday start, current week included and still filling).
-- Unique persons per week; *_converted counts the same person doing both events in the same week.
SELECT
  week,
  sum(lp) AS lp_visits,
  sum(sf) AS sf_visits,
  sum(lp AND sf) AS lp_to_sf,
  sum(sf_wa) AS sf_whatsapp,
  sum(sf_direct) AS sf_direct,
  sum(m1s) AS m1_starters,
  sum(m1s AND val) AS m1_converted,
  sum(val) AS valuation_shown,
  sum(m2s) AS m2_starters,
  sum(m2s AND m2d) AS m2_converted,
  sum(m2d) AS m2_completed,
  sum(sif) AS remind_later,
  sum(ref_signup) AS referral_signups,
  sum(ref_sale) AS referral_sales
FROM (
  SELECT
    toStartOfWeek(timestamp, 1) AS week,
    person_id,
    max(event = '$pageview' AND properties.$host IN ('aampere.com', 'www.aampere.com')) AS lp,
    max(event = 'country_view') AS sf,
    max(event = 'country_view' AND lower(coalesce(properties.utm_source, '')) LIKE '%whatsapp%') AS sf_wa,
    max(event = 'country_view' AND coalesce(properties.utm_source, '') = '' AND coalesce(properties.$referring_domain, '$direct') = '$direct') AS sf_direct,
    max(event = 'registration_date_view') AS m1s,
    max(event = 'valuation_shown') AS val,
    max(event = 'car_ownership_view') AS m2s,
    max(event = 'full_conversion') AS m2d,
    max(event = 'valuation_remind_later') AS sif,
    max(event = 'referral_signup') AS ref_signup,
    max(event = 'referral_sale') AS ref_sale
  FROM events
  WHERE timestamp >= toStartOfWeek(now(), 1) - INTERVAL 8 WEEK
    AND event IN ('$pageview', 'country_view', 'registration_date_view', 'valuation_shown', 'car_ownership_view', 'full_conversion', 'valuation_remind_later', 'referral_signup', 'referral_sale')
    AND NOT (person_id IN COHORT 106614)
    AND coalesce(properties.$host, '') != '82.135.62.107'
    AND NOT match(coalesce(properties.$host, ''), 'dev|staging|localhost')
  GROUP BY week, person_id
)
GROUP BY week
ORDER BY week
LIMIT 20

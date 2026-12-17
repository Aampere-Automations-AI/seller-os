-- M2-completed listings, last 63 days, for the daily Pipedrive join (stays on the server; never shown on screen).
-- listing_id: the id query parameter of full_conversion's page (/continue/auction_ready?id=<listingId>),
--   which matches the Pipedrive deal field "Listing ID".
-- valuation_at: the seller's latest valuation within 30 days before M2. contact_information_complete counts too,
--   because the valuation shows right after it and valuation_shown under-fires since 15 Dec 2026.
WITH conv AS (
  SELECT
    person_id,
    extract(coalesce(toString(properties.page_location), toString(properties.$current_url), ''), '[?&]id=([A-Za-z0-9-]+)') AS listing_id,
    min(timestamp) AS m2_at
  FROM events
  WHERE event = 'full_conversion'
    AND timestamp >= now() - INTERVAL 63 DAY
    AND NOT (person_id IN COHORT 106614)
    AND coalesce(properties.$host, '') != '82.135.62.107'
    AND NOT match(coalesce(properties.$host, ''), 'dev|staging|localhost')
  GROUP BY person_id, listing_id
  HAVING listing_id != ''
),
val AS (
  SELECT person_id, timestamp AS at
  FROM events
  WHERE event IN ('valuation_shown', 'contact_information_complete')
    AND timestamp >= now() - INTERVAL 93 DAY
)
SELECT c.listing_id AS listing_id, min(c.m2_at) AS m2_at, max(v.at) AS valuation_at
FROM conv c
LEFT JOIN val v ON v.person_id = c.person_id
WHERE v.at IS NULL OR (v.at <= c.m2_at AND v.at >= c.m2_at - INTERVAL 30 DAY)
GROUP BY listing_id
ORDER BY m2_at DESC
LIMIT 5000

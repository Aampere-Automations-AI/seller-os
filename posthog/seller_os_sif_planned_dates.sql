-- Sell-In-Future sellers (remind-later in the last 180 days) by the month they plan to sell, next 12 months.
SELECT
  toStartOfMonth(sell_date) AS planned_month,
  count() AS sif_sellers
FROM (
  SELECT
    toDateOrNull(concat(substring(coalesce(sell_when, ''), 7, 4), '-', substring(coalesce(sell_when, ''), 4, 2), '-', substring(coalesce(sell_when, ''), 1, 2))) AS sell_date
  FROM (
    SELECT
      person_id,
      argMax(properties.sell_when_date, timestamp) AS sell_when
    FROM events
    WHERE timestamp >= now() - INTERVAL 180 DAY
      AND event = 'valuation_remind_later'
      AND NOT (person_id IN COHORT 106614)
      AND coalesce(properties.$host, '') != '82.135.62.107'
      AND NOT match(coalesce(properties.$host, ''), 'dev|staging|localhost')
    GROUP BY person_id
  )
)
WHERE sell_date >= toStartOfMonth(today()) AND sell_date < toStartOfMonth(today()) + INTERVAL 12 MONTH
GROUP BY planned_month
ORDER BY planned_month
LIMIT 20

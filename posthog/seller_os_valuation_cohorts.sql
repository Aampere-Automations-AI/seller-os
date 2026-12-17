-- Weekly cohorts by a person's first valuation_shown (data starts April 2026).
-- 7-day pool = no full_conversion and no remind-later within 7 days. SIF = remind-later within 7 days, no full_conversion.
-- "Back" = the same person re-enters the funnel (country_view, valuation_shown or car_ownership_view) after day 7.
-- dueN = pool members whose valuation is at least N days old, so backN / dueN is the rate.
SELECT
  toStartOfWeek(val_time, 1) AS cohort_week,
  count() AS valued,
  countIf(conv_24h) AS m2_24h,
  countIf(conv_7d) AS m2_7d,
  countIf(sif_flag) AS sif,
  countIf(pool_flag) AS pool7,
  countIf(pool_flag AND age_days >= 30) AS due30,
  countIf(pool_flag AND age_days >= 30 AND return_after <= 30) AS back30,
  countIf(pool_flag AND age_days >= 90) AS due90,
  countIf(pool_flag AND age_days >= 90 AND return_after <= 90) AS back90,
  countIf(pool_flag AND age_days >= 182) AS due180,
  countIf(pool_flag AND age_days >= 182 AND return_after <= 182) AS back180,
  countIf(pool_flag AND age_days >= 365) AS due365,
  countIf(pool_flag AND age_days >= 365 AND return_after <= 365) AS back365,
  countIf(sif_flag AND sell_due) AS sif_due,
  countIf(sif_flag AND sell_due AND sif_returned) AS sif_back
FROM (
  SELECT
    first_val AS val_time,
    dateDiff('day', toDate(first_val), today()) AS age_days,
    first_conv > toDateTime('2000-01-01 00:00:00') AND first_conv >= first_val - INTERVAL 1 DAY AND first_conv <= first_val + INTERVAL 1 DAY AS conv_24h,
    first_conv > toDateTime('2000-01-01 00:00:00') AND first_conv >= first_val - INTERVAL 1 DAY AND first_conv <= first_val + INTERVAL 7 DAY AS conv_7d,
    NOT conv_7d AND first_remind > toDateTime('2000-01-01 00:00:00') AND first_remind <= first_val + INTERVAL 7 DAY AS sif_flag,
    NOT conv_7d AND NOT sif_flag AS pool_flag,
    arrayFilter(d -> d > toDate(first_val) + 7, funnel_days) AS later_days,
    if(empty(later_days), 100000, dateDiff('day', toDate(first_val), arrayMin(later_days))) AS return_after,
    toDateOrNull(concat(substring(coalesce(sell_when, ''), 7, 4), '-', substring(coalesce(sell_when, ''), 4, 2), '-', substring(coalesce(sell_when, ''), 1, 2))) AS sell_date,
    sell_date IS NOT NULL AND dateDiff('day', sell_date, today()) >= 30 AS sell_due,
    sell_date IS NOT NULL AND arrayExists(d -> abs(dateDiff('day', d, sell_date)) <= 30, later_days) AS sif_returned
  FROM (
    SELECT
      person_id,
      minIf(timestamp, event = 'valuation_shown') AS first_val,
      minIf(timestamp, event = 'full_conversion') AS first_conv,
      minIf(timestamp, event = 'valuation_remind_later') AS first_remind,
      argMinIf(properties.sell_when_date, timestamp, event = 'valuation_remind_later') AS sell_when,
      groupUniqArrayIf(toDate(timestamp), event IN ('country_view', 'valuation_shown', 'car_ownership_view')) AS funnel_days
    FROM events
    WHERE timestamp >= toDateTime('2026-04-01 00:00:00')
      AND event IN ('valuation_shown', 'full_conversion', 'valuation_remind_later', 'country_view', 'car_ownership_view')
      AND NOT (person_id IN COHORT 106614)
      AND coalesce(properties.$host, '') != '82.135.62.107'
      AND NOT match(coalesce(properties.$host, ''), 'dev|staging|localhost')
    GROUP BY person_id
    HAVING countIf(event = 'valuation_shown') > 0
  )
)
GROUP BY cohort_week
ORDER BY cohort_week
LIMIT 200

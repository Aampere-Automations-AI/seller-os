-- Unique persons reaching each M1 and M2 step in the last 7 days, overall and per segment.
-- dims: all, device, browser, campaign (grouped by type), channel; country_view also gets path
-- (lp / dr = direct / wa = WhatsApp) and device@path, browser@path, channel@path for the arrival lanes.
SELECT
  event,
  ds.1 AS dim,
  ds.2 AS segment,
  uniq(person_id) AS persons
FROM (
  SELECT
    event,
    person_id,
    coalesce(nullIf(properties.$device_type, ''), 'Unknown') AS device,
    multiIf(
      properties.$browser IN ('Chrome', 'Chrome iOS'), 'Chrome',
      properties.$browser IN ('Safari', 'Mobile Safari'), 'Safari',
      properties.$browser = 'Samsung Internet', 'Samsung Internet',
      'Other') AS browser,
    multiIf(
      coalesce(properties.utm_campaign, '') = '', 'No campaign',
      match(properties.utm_campaign, '^[0-9]+$'), 'Google Ads',
      lower(coalesce(properties.utm_source, '')) IN ('facebook', 'fb', 'meta', 'instagram', 'ig') OR properties.utm_campaign ILIKE '%leads%', 'Meta ads',
      properties.utm_campaign ILIKE '%nurture%' OR lower(coalesce(properties.utm_medium, '')) = 'email', 'Email',
      'Other campaigns') AS campaign,
    multiIf(
      lower(coalesce(properties.utm_source, '')) IN ('facebook', 'fb', 'meta', 'instagram', 'ig'), 'Meta',
      lower(coalesce(properties.utm_medium, '')) IN ('cpc', 'ppc', 'paid', 'paidsearch') OR coalesce(properties.gad_source, '') != '', 'Paid search',
      coalesce(properties.utm_source, '') = '' AND match(coalesce(properties.$referring_domain, ''), 'google|bing|duckduckgo|ecosia|yahoo'), 'SEO',
      'Other') AS channel,
    multiIf(
      lower(coalesce(properties.utm_source, '')) LIKE '%whatsapp%', 'wa',
      coalesce(properties.utm_source, '') = '' AND coalesce(properties.$referring_domain, '$direct') = '$direct', 'dr',
      'lp') AS path
  FROM events
  WHERE timestamp >= now() - INTERVAL 7 DAY
    AND event IN ('country_view', 'vin_view', 'registration_date_view', 'mileage_view', 'vehicle_confirmed_view', 'seller_type_view', 'contact_information_view', 'valuation_shown',
                  'car_ownership_view', 'car_documents_view', 'registration_document_photos_view', 'photo_upload_instructions_view', 'exterior_photos_view', 'interior_photos_view',
                  'equipments_view', 'vehicle_defects_view', 'confirmation_view', 'full_conversion')
    AND NOT (person_id IN COHORT 106614)
    AND coalesce(properties.$host, '') != '82.135.62.107'
    AND NOT match(coalesce(properties.$host, ''), 'dev|staging|localhost')
)
ARRAY JOIN arrayConcat(
  [('all', 'all'), ('device', device), ('browser', browser), ('campaign', campaign), ('channel', channel)],
  if(event = 'country_view', [('path', path), (concat('device@', path), device), (concat('browser@', path), browser), (concat('channel@', path), channel)], [])
) AS ds
GROUP BY event, dim, segment
ORDER BY event, dim, persons DESC
LIMIT 2000

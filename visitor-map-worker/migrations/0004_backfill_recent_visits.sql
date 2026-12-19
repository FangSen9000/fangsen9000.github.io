WITH exact_visits AS (
    SELECT
        substr(visited_at, 1, 10) AS day,
        location_key,
        SUM(visits) AS visits
    FROM recent_visits
    WHERE visitor_hash NOT LIKE 'legacy:%'
    GROUP BY substr(visited_at, 1, 10), location_key
)
INSERT INTO recent_visits (
    visited_at,
    visitor_hash,
    location_key,
    country_code,
    region,
    city,
    latitude,
    longitude,
    visits
)
SELECT
    daily.day || 'T12:00:00.000Z',
    'legacy:' || daily.day || ':' || daily.location_key,
    daily.location_key,
    locations.country_code,
    locations.region,
    locations.city,
    locations.latitude,
    locations.longitude,
    daily.visits - COALESCE(exact_visits.visits, 0)
FROM daily_locations AS daily
JOIN locations ON locations.location_key = daily.location_key
LEFT JOIN exact_visits
    ON exact_visits.day = daily.day
   AND exact_visits.location_key = daily.location_key
WHERE daily.day >= date('now', '-30 days')
  AND daily.visits - COALESCE(exact_visits.visits, 0) > 0;

CREATE TABLE IF NOT EXISTS recent_visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    visited_at TEXT NOT NULL,
    visitor_hash TEXT NOT NULL,
    location_key TEXT NOT NULL,
    country_code TEXT,
    region TEXT,
    city TEXT,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    visits INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_recent_visits_visited_at
ON recent_visits (visited_at DESC);

CREATE INDEX IF NOT EXISTS idx_recent_visits_visitor_hash
ON recent_visits (visitor_hash);

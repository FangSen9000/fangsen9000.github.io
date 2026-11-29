CREATE TABLE IF NOT EXISTS social_stats (
    platform TEXT PRIMARY KEY,
    followers INTEGER NOT NULL,
    exact INTEGER NOT NULL DEFAULT 1,
    display TEXT NOT NULL,
    source TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

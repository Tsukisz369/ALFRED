CREATE TABLE IF NOT EXISTS fleet_discovery_quarantine (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  asset_id TEXT NOT NULL,
  source_type TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'pending_approval',
  candidate_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  approved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_fleet_quarantine_owner_status ON fleet_discovery_quarantine(owner_user_id,review_status,created_at DESC);
CREATE TABLE IF NOT EXISTS jarvis_briefings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  briefing_json TEXT NOT NULL,
  generated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jarvis_briefings_user_time ON jarvis_briefings(user_id,generated_at DESC);
CREATE TABLE IF NOT EXISTS jarvis_diagnostics (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jarvis_diagnostics_user_time ON jarvis_diagnostics(user_id,created_at DESC);

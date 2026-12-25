CREATE TABLE IF NOT EXISTS proactive_briefings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  briefing_json TEXT NOT NULL,
  generated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_proactive_briefings_user_latest
  ON proactive_briefings(user_id, generated_at DESC);

CREATE TABLE IF NOT EXISTS user_episodic_facts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  category TEXT NOT NULL,
  fact TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 0.65,
  source_message_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_episodic_facts_user_recent
  ON user_episodic_facts(user_id, updated_at DESC);

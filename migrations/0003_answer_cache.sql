PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS alfred_answer_cache (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_hash TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  model TEXT,
  sources_json TEXT,
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  hits INTEGER NOT NULL DEFAULT 0,
  UNIQUE(user_id, question_hash)
);
CREATE INDEX IF NOT EXISTS alfred_answer_cache_user_date_idx
  ON alfred_answer_cache(user_id, created_at DESC);

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS alfred_memories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  content TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'user',
  source_ref TEXT,
  confidence INTEGER NOT NULL DEFAULT 3,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS alfred_memories_user_idx ON alfred_memories(user_id,status,updated_at DESC);

CREATE TABLE IF NOT EXISTS alfred_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  metadata_json TEXT,
  source TEXT NOT NULL DEFAULT 'alfred',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS alfred_events_user_idx ON alfred_events(user_id,created_at DESC);

CREATE TABLE IF NOT EXISTS alfred_feedback (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating TEXT NOT NULL,
  model TEXT,
  context_label TEXT,
  correction TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS alfred_feedback_user_idx ON alfred_feedback(user_id,created_at DESC);

CREATE TABLE IF NOT EXISTS alfred_social_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tone TEXT NOT NULL DEFAULT 'natural',
  detail_level TEXT NOT NULL DEFAULT 'balanced',
  initiative TEXT NOT NULL DEFAULT 'medium',
  humor TEXT NOT NULL DEFAULT 'subtle',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS alfred_tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task_type TEXT NOT NULL,
  title TEXT NOT NULL,
  cadence TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  next_run_at TEXT NOT NULL,
  last_run_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS alfred_tasks_due_idx ON alfred_tasks(active,next_run_at);
CREATE INDEX IF NOT EXISTS alfred_tasks_user_idx ON alfred_tasks(user_id,created_at DESC);

CREATE TABLE IF NOT EXISTS alfred_eval_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  suite_version TEXT NOT NULL,
  passed INTEGER NOT NULL,
  failed INTEGER NOT NULL,
  skipped INTEGER NOT NULL,
  results_json TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS alfred_eval_user_idx ON alfred_eval_runs(user_id,created_at DESC);

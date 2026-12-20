-- OpenJarvis-inspired, privacy-preserving learning traces.
-- No prompts, answers, account identifiers, or raw personal data are stored.
CREATE TABLE IF NOT EXISTS alfred_learning_traces (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,
  model_id TEXT NOT NULL,
  task_type TEXT NOT NULL DEFAULT 'general',
  latency_ms INTEGER NOT NULL DEFAULT 0,
  success INTEGER NOT NULL DEFAULT 1 CHECK (success IN (0, 1)),
  quality_score REAL CHECK (quality_score IS NULL OR (quality_score >= 1 AND quality_score <= 5)),
  error_class TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_alfred_learning_traces_model_date
  ON alfred_learning_traces(model_id, created_at);
CREATE INDEX IF NOT EXISTS idx_alfred_learning_traces_task_model
  ON alfred_learning_traces(task_type, model_id);

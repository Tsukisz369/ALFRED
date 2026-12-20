-- Aggregated, non-identifying quality signals for adaptive routing.
CREATE TABLE IF NOT EXISTS alfred_model_quality (
  model_id TEXT NOT NULL,
  task_type TEXT NOT NULL DEFAULT 'general',
  positive_count INTEGER NOT NULL DEFAULT 0,
  negative_count INTEGER NOT NULL DEFAULT 0,
  correction_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(model_id, task_type)
);
CREATE INDEX IF NOT EXISTS idx_alfred_model_quality_task
  ON alfred_model_quality(task_type, updated_at DESC);

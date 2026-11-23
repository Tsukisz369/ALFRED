CREATE TABLE IF NOT EXISTS qa_examples (
  id TEXT PRIMARY KEY,
  dataset TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  license TEXT NOT NULL,
  source_url TEXT NOT NULL,
  split TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS qa_dataset_language_idx ON qa_examples(dataset, language);
CREATE INDEX IF NOT EXISTS qa_dataset_split_idx ON qa_examples(dataset, split);

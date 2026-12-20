-- Self-update audit and classic NLU/dialogue state. Reuses existing users, memories, feedback, events and learning traces.
CREATE TABLE IF NOT EXISTS alfred_self_updates (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  branch TEXT NOT NULL,
  pr_url TEXT,
  pr_number INTEGER,
  preview_url TEXT,
  deployment_id TEXT,
  status TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_alfred_self_updates_user_created
  ON alfred_self_updates(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alfred_self_updates_branch
  ON alfred_self_updates(branch);

CREATE TABLE IF NOT EXISTS alfred_intents (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  response_text TEXT NOT NULL DEFAULT '',
  slots_json TEXT NOT NULL DEFAULT '[]',
  synonyms_json TEXT NOT NULL DEFAULT '[]',
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, name)
);
CREATE INDEX IF NOT EXISTS idx_alfred_intents_user_enabled
  ON alfred_intents(user_id, enabled);

CREATE TABLE IF NOT EXISTS alfred_intent_examples (
  id TEXT PRIMARY KEY,
  intent_id TEXT NOT NULL REFERENCES alfred_intents(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phrase TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(intent_id, phrase)
);
CREATE INDEX IF NOT EXISTS idx_alfred_intent_examples_user
  ON alfred_intent_examples(user_id, intent_id);

CREATE TABLE IF NOT EXISTS alfred_dialogue_states (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_key TEXT NOT NULL,
  intent_id TEXT,
  slots_json TEXT NOT NULL DEFAULT '{}',
  missing_slots_json TEXT NOT NULL DEFAULT '[]',
  state TEXT NOT NULL DEFAULT 'collecting',
  updated_at TEXT NOT NULL,
  PRIMARY KEY(user_id, session_key)
);

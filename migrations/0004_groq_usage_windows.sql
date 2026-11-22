-- Cotas globais da organização Groq, separadas por modelo e janela.
-- Os contadores são compartilhados por todos os usuários do Alfred.
CREATE TABLE IF NOT EXISTS alfred_groq_usage_windows (
  model_id TEXT NOT NULL,
  window_type TEXT NOT NULL CHECK (window_type IN ('minute', 'day')),
  window_start INTEGER NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0 CHECK (requests >= 0),
  tokens INTEGER NOT NULL DEFAULT 0 CHECK (tokens >= 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (model_id, window_type, window_start)
);

CREATE INDEX IF NOT EXISTS alfred_groq_usage_updated_idx
  ON alfred_groq_usage_windows(updated_at);

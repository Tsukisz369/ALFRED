-- Remove somente dados das ferramentas de workspace e autoatualização descontinuadas.
-- Migrações anteriores permanecem imutáveis para preservar a cadeia D1.
DROP TABLE IF EXISTS alfred_codex_sessions;
DROP TABLE IF EXISTS alfred_self_updates;

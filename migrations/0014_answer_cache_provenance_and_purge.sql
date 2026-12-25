-- Persist provider provenance and remove entries that cannot be verified.
ALTER TABLE alfred_answer_cache ADD COLUMN provider TEXT;
DELETE FROM alfred_answer_cache
WHERE lower(coalesce(model, '')) IN ('deterministic-research-synthesis', 'local-conversation')
   OR provider IS NULL OR trim(provider) = '';
CREATE INDEX IF NOT EXISTS alfred_answer_cache_model_provider_idx
  ON alfred_answer_cache(model, provider);

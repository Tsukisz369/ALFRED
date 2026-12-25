CREATE TABLE IF NOT EXISTS fleet_assets (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  asset_class TEXT NOT NULL,
  protocol_version TEXT NOT NULL,
  manifest_json TEXT NOT NULL,
  state_json TEXT NOT NULL,
  state_etag TEXT NOT NULL,
  session_token_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  mode TEXT NOT NULL DEFAULT 'simulate',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fleet_assets_owner_updated ON fleet_assets(owner_user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS fleet_command_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  command_id TEXT NOT NULL,
  asset_id TEXT NOT NULL,
  action TEXT NOT NULL,
  risk_level TEXT NOT NULL,
  status TEXT NOT NULL,
  reason TEXT,
  timestamp TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fleet_command_log_asset_time ON fleet_command_log(asset_id, timestamp DESC);
CREATE TABLE IF NOT EXISTS fleet_nonces (
  asset_id TEXT NOT NULL,
  nonce TEXT NOT NULL,
  command_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(asset_id, nonce)
);
CREATE TABLE IF NOT EXISTS fleet_control_state (
  id INTEGER PRIMARY KEY CHECK (id=1),
  locked INTEGER NOT NULL DEFAULT 0,
  reason TEXT,
  actor_id TEXT,
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO fleet_control_state (id, locked, updated_at) VALUES (1, 0, CURRENT_TIMESTAMP);

const ASSET_CLASSES = new Set(["suit", "drone", "vehicle", "station", "facility"]);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,79}$/;
const ACTION_RE = /^[a-z][a-z0-9_.-]{1,63}$/i;

export const SAFE_FALLBACK_STATE = Object.freeze({
  mode: "offline_safe",
  policy: "maintain_vital_systems",
  actions: ["maintain_life_support", "preserve_stability", "record_local_events"],
  disable: ["mobility_actuators", "flight_actuators", "high_energy_outputs", "remote_unlocks"],
  queueLogs: true,
  reconnectRequiresFreshHandshake: true,
});

export function validateManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) return { ok: false, errors: ["manifest must be an object"] };
  if (typeof manifest.id !== "string" || !ID_RE.test(manifest.id)) errors.push("id_invalid");
  if (typeof manifest.name !== "string" || !manifest.name.trim() || manifest.name.length > 120) errors.push("name_invalid");
  if (!ASSET_CLASSES.has(manifest.class)) errors.push("class_invalid");
  if (typeof manifest.protocolVersion !== "string" || !/^\d+\.\d+(?:\.\d+)?$/.test(manifest.protocolVersion)) errors.push("protocol_version_invalid");
  if (!Array.isArray(manifest.capabilities) || manifest.capabilities.length > 64) errors.push("capabilities_invalid");
  else {
    const names = new Set();
    for (const capability of manifest.capabilities) {
      if (!capability || typeof capability !== "object" || !ACTION_RE.test(String(capability.name || "")) || names.has(capability.name)) { errors.push("capability_invalid"); continue; }
      names.add(capability.name);
      if (!["low", "medium", "high", "critical"].includes(capability.riskLevel || "medium")) errors.push("capability_risk_invalid");
      const params = capability.parameters || {};
      if (!params || typeof params !== "object" || Array.isArray(params) || Object.keys(params).length > 32) { errors.push("capability_parameters_invalid"); continue; }
      for (const [key, spec] of Object.entries(params)) {
        if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key) || !spec || typeof spec !== "object" || Array.isArray(spec)) { errors.push("parameter_invalid"); continue; }
        if (spec.min !== undefined && !Number.isFinite(spec.min)) errors.push("parameter_min_invalid");
        if (spec.max !== undefined && !Number.isFinite(spec.max)) errors.push("parameter_max_invalid");
        if (spec.min !== undefined && spec.max !== undefined && spec.min > spec.max) errors.push("parameter_range_invalid");
        if (!spec.type) errors.push("parameter_type_required");
        if (spec.type && !["number", "integer", "boolean", "string"].includes(spec.type)) errors.push("parameter_type_invalid");
        if ((spec.min !== undefined || spec.max !== undefined) && !["number", "integer"].includes(spec.type)) errors.push("parameter_limits_require_numeric_type");
      }
    }
  }
  if (!Array.isArray(manifest.sensors) || manifest.sensors.length > 128) errors.push("sensors_invalid");
  else for (const sensor of manifest.sensors) {
    if (!sensor || typeof sensor.name !== "string" || !/^[a-z][a-z0-9_.-]{1,63}$/i.test(sensor.name) || (sensor.unit !== undefined && typeof sensor.unit !== "string")) errors.push("sensor_invalid");
  }
  return { ok: errors.length === 0, errors };
}

export function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonicalJson(value[key])).join(",") + "}";
  return JSON.stringify(value);
}

export async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value)));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export function randomToken(bytes = 32) {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return [...data].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function createEtag(state) {
  return '"' + (await sha256(canonicalJson(state))).slice(0, 32) + '"';
}

export async function registerAsset(db, ownerId, manifest, options = {}) {
  const validation = validateManifest(manifest);
  if (!validation.ok) return { ok: false, status: 422, errors: validation.errors };
  const token = randomToken();
  const tokenHash = await sha256(token);
  const state = { telemetry: {}, safeMode: false, lastHeartbeat: new Date().toISOString(), mode: options.mode || "simulate" };
  const etag = await createEtag(state);
  const status = options.status || "active";
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO fleet_assets
    (id, owner_user_id, name, asset_class, protocol_version, manifest_json, state_json, state_etag, session_token_hash, status, mode, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name, manifest_json=excluded.manifest_json, state_json=excluded.state_json, state_etag=excluded.state_etag, session_token_hash=excluded.session_token_hash, status=excluded.status, mode=excluded.mode, updated_at=excluded.updated_at
    WHERE fleet_assets.owner_user_id=excluded.owner_user_id`)
    .bind(manifest.id, ownerId, manifest.name, manifest.class, manifest.protocolVersion, JSON.stringify(manifest), JSON.stringify(state), etag, tokenHash, status, state.mode, now, now).run();
  const row = await db.prepare("SELECT id FROM fleet_assets WHERE id=? AND owner_user_id=?").bind(manifest.id, ownerId).first();
  if (!row) return { ok: false, status: 409, errors: ["asset_id_owned_by_another_user"] };
  return { ok: true, sessionToken: token, stateEtag: etag, status, state, safeFallbackState: SAFE_FALLBACK_STATE };
}

export async function authenticateAsset(db, request, assetId) {
  const token = request.headers.get("X-Fleet-Session") || "";
  if (!/^[a-f0-9]{64}$/i.test(token)) return null;
  const tokenHash = await sha256(token);
  return db.prepare("SELECT * FROM fleet_assets WHERE id=? AND session_token_hash=?").bind(assetId, tokenHash).first();
}

const SIMULATOR_MANIFESTS = Object.freeze({
  "MARK-SIM-01": { id:"MARK-SIM-01", name:"MARK I Simulation", class:"suit", protocolVersion:"1.0.0", capabilities:[{name:"move",riskLevel:"medium",parameters:{speed:{type:"number",min:0,max:8}}},{name:"diagnostics",riskLevel:"low",parameters:{}}], sensors:[{name:"battery",unit:"percent"},{name:"temperature",unit:"celsius"},{name:"integrity",unit:"ratio"}] },
  "BATSUIT-SIM-01": { id:"BATSUIT-SIM-01", name:"Batsuit Simulation", class:"suit", protocolVersion:"1.0.0", capabilities:[{name:"stealth",riskLevel:"medium",parameters:{}},{name:"diagnostics",riskLevel:"low",parameters:{}}], sensors:[{name:"battery",unit:"percent"},{name:"temperature",unit:"celsius"},{name:"integrity",unit:"ratio"}] },
  "CAVE-CORE-01": { id:"CAVE-CORE-01", name:"Cave Core Simulation", class:"station", protocolVersion:"1.0.0", capabilities:[{name:"diagnostics",riskLevel:"low",parameters:{}},{name:"facility_control",riskLevel:"high",parameters:{enabled:{type:"boolean"}}}], sensors:[{name:"temperature",unit:"celsius"},{name:"integrity",unit:"ratio"},{name:"heartbeat",unit:"timestamp"}] },
  "DRONE-RECON-01": { id:"DRONE-RECON-01", name:"Recon Drone Simulation", class:"drone", protocolVersion:"1.0.0", capabilities:[{name:"hover",riskLevel:"high",parameters:{altitude:{type:"number",min:0,max:120}}},{name:"return_home",riskLevel:"medium",parameters:{}}], sensors:[{name:"battery",unit:"percent"},{name:"temperature",unit:"celsius"},{name:"altitude",unit:"meters"},{name:"heartbeat",unit:"timestamp"}] },
});
export function simulatedProfiles() {
  return Object.values(SIMULATOR_MANIFESTS).map(manifest=>({id:manifest.id,name:manifest.name,class:manifest.class,mode:"simulate",status:"simulated",capabilities:manifest.capabilities.map(item=>item.name),sensors:manifest.sensors.map(item=>item.name)}));
}
export function simulatedProfileManifest(profileId) { return SIMULATOR_MANIFESTS[profileId] || null; }

export { ASSET_CLASSES };

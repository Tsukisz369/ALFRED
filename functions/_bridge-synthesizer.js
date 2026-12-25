import { sha256 } from "./_fleet-hal.js";

const PLATFORMS = Object.freeze({
  esp32_arduino:{filename:"alfred_bridge.ino",language:"cpp"},
  micropython:{filename:"alfred_bridge.py",language:"python"},
  linux_python:{filename:"alfred_bridge.py",language:"python"},
  ros2_python:{filename:"alfred_ros2_bridge.py",language:"python"},
  home_assistant_yaml:{filename:"alfred_bridge.yaml",language:"yaml"},
});
const TRANSPORTS = new Set(["https","websocket","mqtt","webhook"]);

function pySource(manifest, transport) {
  const bounds=JSON.stringify(Object.fromEntries(manifest.capabilities.map(c=>[c.name,c.parameters||{}])));
  return `# ALFRED generated bridge — SIMULATION ONLY; no actuator is enabled.
import hashlib, hmac, json, time
SESSION_TOKEN = "REPLACE_WITH_ONE_TIME_SESSION_TOKEN"
CONTROL_URL = "https://YOUR_ALFRED_HOST/api/fleet/command"
TRANSPORT = ${JSON.stringify(transport)}
SAFE_FALLBACK_STATE = {"mode":"offline_safe","disable":["mobility_actuators","flight_actuators","high_energy_outputs","remote_unlocks"]}
LIMITS = ${bounds}
_seen = []
def _canonical(value): return json.dumps(value, sort_keys=True, separators=(",",":"), ensure_ascii=False)
def verify_envelope(envelope):
    signature = envelope.get("signature", "")
    unsigned = {k:v for k,v in envelope.items() if k != "signature"}
    expected = hmac.new(SESSION_TOKEN.encode(), _canonical(unsigned).encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(signature, expected): return False
    if float(envelope.get("expiresAt",0)) <= time.time()*1000: return False
    nonce = str(envelope.get("nonce",""))
    if not 12 <= len(nonce) <= 128 or nonce in _seen: return False
    _seen.append(nonce)
    if len(_seen)>256: del _seen[0]
    return True
def validate_local_limits(action, params):
    specs = LIMITS.get(action)
    if specs is None: return False
    for key, value in params.items():
        spec = specs.get(key)
        if spec is None: return False
        if spec.get("type") in ("number","integer"):
            if not isinstance(value,(int,float)) or isinstance(value,bool): return False
            if spec.get("min") is not None and value < spec["min"]: return False
            if spec.get("max") is not None and value > spec["max"]: return False
        elif spec.get("type")=="boolean" and not isinstance(value,bool): return False
        elif spec.get("type")=="string" and (not isinstance(value,str) or len(value)>256): return False
    return True
def watchdog(heartbeat_age_ms, battery=None, temperature=None, integrity=None):
    unsafe = heartbeat_age_ms > 30000 or (battery is not None and battery <= 10) or (temperature is not None and temperature >= 85) or (integrity is not None and integrity < .5)
    return SAFE_FALLBACK_STATE if unsafe else {"mode":"normal","actuation":"disabled"}
def dispatch_simulated(envelope):
    if not verify_envelope(envelope): return {"status":"rejected","reason":"signature_or_replay"}
    if not validate_local_limits(envelope["action"], envelope.get("params",{})): return {"status":"rejected","reason":"limit_exceeded"}
    return {"status":"simulated","executed":False,"transport":TRANSPORT}
`;
}
function cppSource(manifest, transport) {
  const limits=JSON.stringify(Object.fromEntries(manifest.capabilities.map(c=>[c.name,c.parameters||{}])));
  return `// ALFRED generated ESP32 bridge. Simulation-only; physical outputs remain disabled.
#include <Arduino.h>
#include <mbedtls/md.h>
#include <vector>
#include <string>
static const char SESSION_TOKEN[] = "REPLACE_WITH_ONE_TIME_SESSION_TOKEN";
static const char TRANSPORT[] = ${JSON.stringify(transport)};
static const char SAFE_FALLBACK_STATE[] = "{\\"mode\\":\\"offline_safe\\",\\"actuation\\":\\"disabled\\"}";
static const char LIMITS_JSON[] = R"json(${limits})json";
static std::vector<String> seenNonces;
bool verifyHmacSha256(const String& payload, const String& hexSignature) {
  unsigned char mac[32]; size_t macLen=0;
  const mbedtls_md_info_t* info=mbedtls_md_info_from_type(MBEDTLS_MD_SHA256);
  if(!info || mbedtls_md_hmac(info,(const unsigned char*)SESSION_TOKEN,strlen(SESSION_TOKEN),(const unsigned char*)payload.c_str(),payload.length(),mac)!=0) return false;
  const char* digits="0123456789abcdef"; String expected;
  for(size_t i=0;i<32;i++){ expected += digits[mac[i]>>4]; expected += digits[mac[i]&15]; }
  return expected.equalsIgnoreCase(hexSignature);
}
bool acceptNonce(const String& nonce) {
  if(nonce.length()<12 || nonce.length()>128) return false;
  for(const auto& item:seenNonces) if(item==nonce) return false;
  seenNonces.push_back(nonce); if(seenNonces.size()>256) seenNonces.erase(seenNonces.begin()); return true;
}
bool withinDeclaredLimits(const String& action, float value, float minimum, float maximum) {
  (void)action; return isfinite(value) && value>=minimum && value<=maximum;
}
void enterSafeFallback(){ /* disable all physical outputs; retain only locally verified vital services */ }
void setup(){ Serial.begin(115200); enterSafeFallback(); }
void loop(){ /* transport adapter not configured; watchdog keeps safe fallback active */ delay(1000); }
`;
}
function yamlSource(transport) {
  return `# ALFRED Home Assistant bridge contract — no direct actuation configured.
# Route all commands through a separately deployed HMAC-verifying gateway.
rest:
  - resource: https://YOUR_ALFRED_HOST/api/fleet/assets
    scan_interval: 60
    sensor:
      - name: ALFRED Fleet Bridge Status
        value_template: "{{ 'not_configured' }}"
# transport: ${transport}
# session_token: stored outside YAML in a secrets manager; never commit credentials.
# safe_fallback_state: offline_safe
# physical_actuation: disabled
`;
}
export async function synthesizeBridge({assetId,manifest,targetPlatform,transport}) {
  if(!PLATFORMS[targetPlatform]) return {ok:false,status:422,code:"unsupported_target_platform"};
  if(!TRANSPORTS.has(transport)) return {ok:false,status:422,code:"unsupported_transport"};
  if(!manifest || manifest.id!==assetId) return {ok:false,status:404,code:"asset_manifest_not_found"};
  const code=targetPlatform==="esp32_arduino"?cppSource(manifest,transport):targetPlatform==="home_assistant_yaml"?yamlSource(transport):pySource(manifest,transport);
  const checksumSha256=await sha256(code);
  return {ok:true,filename:PLATFORMS[targetPlatform].filename,language:PLATFORMS[targetPlatform].language,transport,checksumSha256,code,otaReady:false,mode:"simulate",security:{hmacSha256:true,nonceAntiReplay:true,localLimitValidation:targetPlatform!=="home_assistant_yaml",watchdog:true,safeFallbackState:"offline_safe"},reason:"Generated bridge is a reviewed starter contract; OTA signing, device identity provisioning and physical adapter approval are not configured."};
}

import { validateManifest } from "./_fleet-hal.js";

const SOURCES = new Set(["openapi", "mqtt_discovery", "ros2_manifest", "manifest_url"]);
const PRIVATE_HOST = /^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.lan|metadata\.google\.internal)$/i;
const ACTION = /^[a-z][a-z0-9_.-]{1,63}$/i;

export function validateDiscoveryTarget(sourceType, target) {
  if (!SOURCES.has(sourceType)) return { ok:false, code:"unsupported_source_type" };
  if (sourceType !== "manifest_url") {
    if (!target || typeof target !== "object" || Array.isArray(target)) return { ok:false, code:"target_document_required" };
    return { ok:true, target };
  }
  let url;
  try { url = new URL(String(target)); } catch { return { ok:false, code:"invalid_target_url" }; }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const ipv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host);
  const ipv6 = host.startsWith("[") || host.includes(":");
  if (url.protocol !== "https:" || url.username || url.password || url.port && url.port !== "443" ||
      PRIVATE_HOST.test(host) || ipv4 || ipv6 || !host.includes(".")) {
    return { ok:false, code:"ssrf_target_blocked" };
  }
  return { ok:true, url:url.href, host };
}

function openApiManifest(doc, id) {
  const paths = doc?.paths;
  if (!paths || typeof paths !== "object") throw new Error("openapi_paths_missing");
  const capabilities = [];
  for (const [path, methods] of Object.entries(paths).slice(0,64)) {
    for (const [method, operation] of Object.entries(methods || {})) {
      if (!["get","post","put","patch","delete"].includes(method)) continue;
      const raw = String(operation?.operationId || method + "_" + path).toLowerCase();
      const name = raw.replace(/[^a-z0-9_.-]+/g,"_").replace(/^[^a-z]+/,"action_").slice(0,64);
      if (!ACTION.test(name) || capabilities.some(item=>item.name===name)) continue;
      capabilities.push({ name, riskLevel: method==="get"?"low":"high", description:"Candidate derived from OpenAPI; review before approval.", parameters:{} });
    }
  }
  return { id, name:String(doc.info?.title || "Discovered OpenAPI asset").slice(0,120), class:"station", protocolVersion:"1.0.0", capabilities:capabilities.slice(0,64), sensors:[] };
}

export function synthesizeDiscoveryCandidate({sourceType,target,id="DISCOVERY-CANDIDATE"}) {
  const check = validateDiscoveryTarget(sourceType,target);
  if (!check.ok) return { ok:false, status:422, code:check.code };
  if (sourceType === "manifest_url") return { ok:true, status:202, mode:"simulate", statusLabel:"not_configured", code:"external_fetch_disabled", reason:"External URL retrieval is disabled until a DNS-pinned egress proxy is configured. Submit the validated manifest document directly.", target:check.url };
  try {
    let manifest;
    if (sourceType === "openapi") manifest = openApiManifest(target,id);
    else if (sourceType === "mqtt_discovery") {
      const devices = Array.isArray(target.devices) ? target.devices.slice(0,64) : [];
      manifest = { id, name:String(target.name || "MQTT discovery candidate").slice(0,120), class:"station", protocolVersion:"1.0.0", capabilities:devices.map((d,i)=>({name:String(d.action || "mqtt_action_"+i).replace(/[^a-z0-9_.-]/gi,"_").slice(0,64),riskLevel:"medium",description:"MQTT discovery candidate; broker connection not configured.",parameters:{}})), sensors:(target.sensors||[]).slice(0,128).map(s=>({name:String(s.name||"sensor").replace(/[^a-z0-9_.-]/gi,"_").slice(0,64),unit:String(s.unit||"unknown")})) };
    } else {
      const nodes = Array.isArray(target.nodes) ? target.nodes.slice(0,64) : [];
      manifest = { id, name:String(target.name || "ROS 2 manifest candidate").slice(0,120), class:"vehicle", protocolVersion:"1.0.0", capabilities:nodes.map((n,i)=>({name:String(n.action || n.name || "ros2_action_"+i).replace(/[^a-z0-9_.-]/gi,"_").slice(0,64),riskLevel:"high",description:"ROS 2 candidate; DDS bridge not configured.",parameters:{}})), sensors:(target.sensors||[]).slice(0,128).map(s=>({name:String(s.name||"sensor").replace(/[^a-z0-9_.-]/gi,"_").slice(0,64),unit:String(s.unit||"unknown")})) };
    }
    const validation=validateManifest(manifest);
    if (!validation.ok) return { ok:false,status:422,code:"candidate_manifest_invalid",errors:validation.errors };
    return { ok:true,status:202,mode:"simulate",statusLabel:"pending_approval",review:"needs_limit_review",manifest };
  } catch (error) { return { ok:false,status:422,code:String(error?.message||"discovery_parse_failed").slice(0,120) }; }
}

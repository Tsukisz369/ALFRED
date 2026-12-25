const CONNECTORS = Object.freeze({
  github: ["GITHUB_TOKEN"],
  drive: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  calendar: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  gmail: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  home_assistant: ["HOME_ASSISTANT_URL", "HOME_ASSISTANT_TOKEN"],
});

export function validateActionParams(action, params) {
  if (typeof action !== "string" || !/^[a-z][a-z0-9_.-]{1,80}$/i.test(action)) return { ok: false, code: "invalid_action" };
  if (!params || typeof params !== "object" || Array.isArray(params)) return { ok: false, code: "invalid_params" };
  const serialized = JSON.stringify(params);
  if (serialized.length > 16000) return { ok: false, code: "params_too_large" };
  if (Object.keys(params).length > 32) return { ok: false, code: "too_many_params" };
  return { ok: true };
}

export function connectorAvailability(connector, env = {}) {
  const required = CONNECTORS[connector];
  if (!required) return { configured: false, code: "unknown_connector" };
  const configured = required.every(key => typeof env[key] === "string" && env[key].trim());
  return configured ? { configured: true, code: null } : { configured: false, code: "not_configured" };
}

export async function requireSignedWebhook(request, secret, rawBody = "") {
  if (!secret || typeof secret !== "string" || typeof rawBody !== "string") return false;
  const supplied = request?.headers?.get?.("X-Alfred-Signature") || "";
  if (!/^sha256=[a-f0-9]{64}$/i.test(supplied)) return false;
  try {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)));
    const expected = "sha256=" + [...signature].map(byte => byte.toString(16).padStart(2, "0")).join("");
    return supplied.length === expected.length && [...supplied].every((char, index) => char === expected[index]);
  } catch { return false; }
}

export function requireStateBoundMutation({ token, validateState } = {}) {
  return Boolean(token && typeof validateState === "function");
}

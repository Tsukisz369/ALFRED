import { json, getUser, sameOrigin } from "../../_auth.js";

export async function requireFleetUser(context) {
  if (!sameOrigin(context.request)) return { response: json({ error: "origin_not_allowed" }, 403) };
  const user = await getUser(context.request, context.env);
  if (!user) return { response: json({ error: "not_authenticated" }, 401) };
  if (!context.env.DB) return { response: json({ error: "fleet_storage_unavailable" }, 503) };
  return { user };
}
export async function readJson(request) {
  try {
    const text = await request.text();
    if (text.length > 64000) return { error: "payload_too_large" };
    return { value: JSON.parse(text) };
  } catch { return { error: "invalid_json" }; }
}
export function errorResponse(result) { return json({ error: result.code || "fleet_error", ...result }, result.status || 400); }
export async function loadOwnedAsset(db, id, userId) {
  return db.prepare("SELECT * FROM fleet_assets WHERE id=? AND owner_user_id=?").bind(id, userId).first();
}

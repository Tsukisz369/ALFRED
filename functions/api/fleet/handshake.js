import { json } from "../../_auth.js";
import { registerAsset, simulatedProfileManifest } from "../../_fleet-hal.js";
import { requireFleetUser, readJson } from "./_shared.js";

export async function onRequestPost(context) {
  const auth = await requireFleetUser(context); if (auth.response) return auth.response;
  const body = await readJson(context.request); if (body.error) return json({ error: body.error }, body.error === "payload_too_large" ? 413 : 400);
  const manifest = body.value?.profileId ? simulatedProfileManifest(body.value.profileId) : (body.value?.manifest || body.value);
  if (!manifest) return json({ error: "unknown_simulator_profile" }, 404);
  const result = await registerAsset(context.env.DB, auth.user.id, manifest, { mode: "simulate" });
  if (!result.ok) return json({ error: "invalid_manifest", details: result.errors }, result.status);
  return json({ assetId: manifest.id, status: result.status, mode: "simulate", sessionToken: result.sessionToken, state_etag: result.stateEtag, state: result.state, safeFallbackState: result.safeFallbackState }, 201);
}

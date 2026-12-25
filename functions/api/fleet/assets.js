import { json } from "../../_auth.js";
import { simulatedProfiles } from "../../_fleet-hal.js";
import { requireFleetUser } from "./_shared.js";

export async function onRequestGet(context) {
  const auth = await requireFleetUser(context); if (auth.response) return auth.response;
  const result = await context.env.DB.prepare("SELECT id,name,asset_class AS class,protocol_version,status,mode,state_etag,updated_at FROM fleet_assets WHERE owner_user_id=? ORDER BY updated_at DESC").bind(auth.user.id).all();
  return json({ assets: result.results || [], simulatorProfiles: simulatedProfiles(), globalLockdown: await (async()=>{const row=await context.env.DB.prepare("SELECT locked FROM fleet_control_state WHERE id=1").first();return row?.locked===1;})() });
}

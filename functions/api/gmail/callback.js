import { getUser } from "../../_auth.js";

const REDIRECT = "https://alfred.kimpierre.com.br/api/gmail/callback";
function keyBytes(hex) { if (!/^[a-f0-9]{64}$/i.test(hex || "")) throw new Error("GMAIL_TOKEN_ENCRYPTION_KEY inválida."); return new Uint8Array((hex.match(/.{2}/g) || []).map(x => parseInt(x, 16))); }
function b64(bytes) { let s = ""; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s); }
async function seal(value, env) { const key = await crypto.subtle.importKey("raw", keyBytes(env.GMAIL_TOKEN_ENCRYPTION_KEY), { name: "AES-GCM" }, false, ["encrypt"]); const iv = crypto.getRandomValues(new Uint8Array(12)); const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(value))); return { cipher: b64(cipher), iv: b64(iv) }; }
function redirect(status) { return Response.redirect("https://alfred.kimpierre.com.br/plugins.html?gmail=" + encodeURIComponent(status), 302); }

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return redirect("session-expired");
  const url = new URL(request.url), state = String(url.searchParams.get("state") || ""), code = String(url.searchParams.get("code") || "");
  if (url.searchParams.get("error")) return redirect("denied");
  if (!/^[A-Za-z0-9_-]{30,80}$/.test(state) || !code || code.length > 4096) return redirect("invalid-state");
  try {
    const row = await env.DB.prepare("SELECT user_id FROM gmail_oauth_states WHERE state=? AND user_id=? AND expires_at>?").bind(state, user.id, new Date().toISOString()).first();
    if (!row || row.user_id !== user.id) return redirect("invalid-state");
    await env.DB.prepare("DELETE FROM gmail_oauth_states WHERE state=? AND user_id=?").bind(state, user.id).run();
    const form = new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: REDIRECT, grant_type: "authorization_code" });
    const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form, signal: AbortSignal.timeout(15000) });
    const fresh = await response.json();
    if (!response.ok || !fresh.access_token) throw new Error(fresh.error_description || fresh.error || "Google OAuth falhou.");
    let tokens = fresh;
    if (!tokens.refresh_token) {
      const existing = await env.DB.prepare("SELECT encrypted_tokens,iv FROM gmail_connections WHERE user_id=?").bind(user.id).first();
      if (existing) {
        const key = await crypto.subtle.importKey("raw", keyBytes(env.GMAIL_TOKEN_ENCRYPTION_KEY), { name: "AES-GCM" }, false, ["decrypt"]);
        const old = await crypto.subtle.decrypt({ name: "AES-GCM", iv: Uint8Array.from(atob(existing.iv), c => c.charCodeAt(0)) }, key, Uint8Array.from(atob(existing.encrypted_tokens), c => c.charCodeAt(0)));
        const previous = JSON.parse(new TextDecoder().decode(old));
        tokens = { ...fresh, refresh_token: previous.refresh_token };
      }
    }
    if (!tokens.refresh_token) throw new Error("Google não retornou refresh token; remova a autorização antiga e conecte novamente.");
    const encrypted = await seal(tokens, env), expiry = new Date(Date.now() + (Number(tokens.expires_in) || 3600) * 1000).toISOString(), now = new Date().toISOString();
    await env.DB.prepare("INSERT INTO gmail_connections(user_id,encrypted_tokens,iv,expires_at,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET encrypted_tokens=excluded.encrypted_tokens,iv=excluded.iv,expires_at=excluded.expires_at,updated_at=excluded.updated_at")
      .bind(user.id, encrypted.cipher, encrypted.iv, expiry, now).run();
    return redirect("connected");
  } catch (error) { console.error("[GMAIL_OAUTH]", String(error.message || error).slice(0, 180)); return redirect("error"); }
}

export async function onRequestGet({ env }) {
  const version = String(env?.CF_PAGES_COMMIT_SHA || env?.ALFRED_RELEASE_ID || "").trim() || null;
  return new Response(JSON.stringify({ version }), {
    status:200,
    headers:{
      "Content-Type":"application/json; charset=utf-8",
      "Cache-Control":"no-store, max-age=0",
      "Pragma":"no-cache"
    }
  });
}

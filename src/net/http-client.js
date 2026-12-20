/**
 * Provider HTTP transport. Native Tauri HTTP avoids WebView CORS; browser and
 * Node use standard fetch. URL allowlisting is enforced by tauri-plugin-http.
 */
export async function httpRequest(url, init = {}, options = {}) {
  const inTauri = options.isTauri ?? Boolean(globalThis.__TAURI_INTERNALS__);
  if (inTauri) {
    const nativeFetch = options.tauriFetch || (await import("@tauri-apps/plugin-http")).fetch;
    return nativeFetch(url, init);
  }
  const fetchImpl = options.fetch || globalThis.fetch;
  if (typeof fetchImpl !== "function") throw new Error("HTTP transport indisponível.");
  return fetchImpl(url, init);
}

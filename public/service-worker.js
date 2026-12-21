const CACHE_NAME = "alfred-shell-v17";
const CACHE_PREFIX = "alfred-shell-";
const SHELL = [
  "/",
  "/configuracoes",
  "/manifest.webmanifest",
  "/design-system.css?v=9",
  "/theme.css?v=7",
  "/alfred-evolution.css?v=2",
  "/alfred-design-system.css?v=2",
  "/interface-refinement.css",
  "/theme.js?v=2",
  "/i18n.js?v=6",
  "/navigation.js",
  "/icons/alfred.svg",
  "/alfred-core.js?v=2"
];
const CRITICAL_ASSET = /\.(?:html|css|js|mjs)$/i;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled(SHELL.map(path => cache.add(path)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;

  if (request.mode === "navigate" || CRITICAL_ASSET.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request, { cache: "no-store" });
        if (response.ok) {
          const key = request.mode === "navigate" && url.pathname === "/" ? "/" : request;
          await cache.put(key, response.clone());
        }
        return response;
      } catch (error) {
        const cached = await caches.match(request) || (request.mode === "navigate" ? await caches.match("/") : null);
        if (cached) return cached;
        return new Response(request.mode === "navigate"
          ? "Alfred está offline. Reconecte-se à internet para carregar a aplicação."
          : "Recurso indisponível enquanto offline.", {
            status: request.mode === "navigate" ? 503 : 504,
            headers: { "Content-Type": "text/plain;charset=utf-8", "Cache-Control": "no-store" }
          });
      }
    })());
    return;
  }

  if (/\.(?:svg|png|webp|woff2?)$/i.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      const network = fetch(request).then(response => {
        if (response.ok) cache.put(request, response.clone());
        return response;
      });
      return cached || await network;
    })());
  }
});

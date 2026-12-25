const CACHE_NAME = "alfred-shell-v36";
const CACHE_PREFIX = "alfred-shell-";
const SHELL = [
  "/",
  "/configuracoes",
  "/manifest.webmanifest",
  "/design-system.css?v=8",
  "/theme.css?v=31",
  "/alfred-evolution.css?v=31",
  "/alfred-design-system.css?v=31",
  "/interface-refinement.css?v=31",
  "/learning-recommendation.css?v=31",
  "/learning-recommendation.js?v=31",
  "/theme.js?v=2",
  "/i18n.js?v=8",
  "/contextual-welcome.js?v=2",
  "/navigation.js",
  "/icons/alfred.svg",
  "/alfred-core.js?v=2",\n  "/vision-tracker.html",\n  "/vision-tracker.js?v=1",\n  "/vision-geometry.js?v=1"
];
const STATIC_ASSET = /\.(?:html|css|js|mjs|svg|png|webp|woff2?|ico)$/i;
const isExcluded = pathname => /^\/(?:api|auth)(?:\/|$)/i.test(pathname);

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled(SHELL.map(path => cache.add(new Request(path, { cache: "reload" }))));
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
  if (url.origin !== self.location.origin || isExcluded(url.pathname)) return;
  if (request.mode !== "navigate" && !STATIC_ASSET.test(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(new Request(request, { cache: "reload" }));
      if (response.ok) {
        const key = request.mode === "navigate" && url.pathname === "/" ? "/" : request;
        await cache.put(key, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await cache.match(request) || (request.mode === "navigate" ? await cache.match("/") : null);
      if (cached) return cached;
      return new Response(request.mode === "navigate" ? "Alfred está offline. Reconecte-se à internet para carregar a aplicação." : "Recurso indisponível enquanto offline.", {
        status: request.mode === "navigate" ? 503 : 504,
        headers: { "Content-Type": "text/plain;charset=utf-8", "Cache-Control": "no-store" }
      });
    }
  })());
});

const VERSION = "__CACHE_VERSION__";
const FILES = "__PRECACHE_FILES__";
const PREFIX = "entregaprova-app-shell-";
const CACHE = PREFIX + VERSION;
const STATIC = new Set(FILES.filter((file) => file !== "/"));

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) =>
    cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" }))),
  ));
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin ||
      request.headers.has("Authorization") || url.pathname === "/api" || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate" && request.headers.get("Accept")?.includes("text/html")) {
    const documentPath = STATIC.has(url.pathname) && url.pathname.endsWith(".html") ? url.pathname : "/";
    // Use the shell paired with this worker so a waiting update can't mix revisions.
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(documentPath, { ignoreVary: true })) ?? fetch(request);
    })());
  } else if (STATIC.has(url.pathname) && !url.search && !request.headers.has("Range")) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      // These are public build files stored under canonical paths at install time.
      // Module requests can send different headers from the precache request.
      return (await cache.match(url.pathname, { ignoreVary: true })) ?? fetch(request);
    })());
  }
});

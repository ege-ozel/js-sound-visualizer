// Lets the app open without a connection once it has been visited: the page is
// fetched fresh when online, and everything else comes from the cache first.
const CACHE = "sound-visualizer-v1";
const BASIC = ["./", "./sample.mp3", "./favicon.svg", "./manifest.webmanifest"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(BASIC)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const keep = (request, response) => {
  if (response.ok && response.status === 200) {
    const copy = response.clone();
    caches.open(CACHE).then(cache => cache.put(request, copy));
  }
  return response;
};

// The page lists the files it already loaded (before this worker took over), so
// the very first visit is enough to work offline afterwards.
self.addEventListener("message", event => {
  const urls = event.data?.precache;
  if (!Array.isArray(urls)) return;
  const mine = urls.filter(u => typeof u === "string" && new URL(u, location.href).origin === location.origin);
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all(mine.map(u => cache.add(u).catch(() => {})))));
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;

  if (request.mode === "navigate") {
    // Online: the newest page. Offline: the one kept.
    event.respondWith(
      fetch(request)
        .then(response => keep("./", response))
        .catch(() => caches.match("./").then(hit => hit ?? Response.error())),
    );
    return;
  }
  event.respondWith(
    caches.match(request).then(hit => {
      if (hit && url.pathname.includes("/assets/")) return hit; // file names carry a hash: never stale
      const fresh = fetch(request).then(response => keep(request, response));
      if (!hit) return fresh;
      fresh.catch(() => {}); // refresh the kept copy quietly
      return hit;
    }),
  );
});

/* ShadiDate service worker — offline fallback + static asset cache ONLY.
 * Never caches API responses, auth, bookings, NIC or admin pages:
 * those are network-only so no private data can persist on a shared device. */
const CACHE = "shadidate-static-v1";
const PRECACHE = ["/offline", "/icons/icon-192.png", "/icons/icon-512.png", "/icon.svg"];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const privatePath = url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")
    || url.pathname.startsWith("/admin") || url.pathname.startsWith("/dashboard")
    || url.pathname.startsWith("/verify-nic") || url.pathname.startsWith("/book/")
    || url.pathname.startsWith("/contract/") || url.pathname.startsWith("/vendor");
  if (privatePath) return; // network only, never stored
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/offline")));
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(request, copy)); }
      return res;
    })));
  }
});

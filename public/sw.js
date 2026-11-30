/*
 * Cups offline helper (service worker). Only one job: if the internet is down and the POS page is
 * reloaded (or the POS computer restarts), open the POS from the last copy instead of Chrome's
 * "No internet" page, so the cashier can keep selling. Orders are kept on the device by the app
 * itself (src/lib/offline-orders.ts) and sent when the connection is back.
 *
 *  - The POS page (/pos): always from the internet when it answers within 6 s; the last good copy
 *    is kept for when it doesn't.
 *  - The app's script and style files (/_next/static, named by content so they never change):
 *    kept after first use.
 *  - Everything else (data, logins, saving) goes straight to the internet, untouched.
 */
const STATIC = "cups-static-v1";
const PAGES = "cups-pages-v1";
const OFFLINE_PAGES = ["/pos"];

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      const keep = [STATIC, PAGES];
      for (const k of await caches.keys()) if (!keep.includes(k)) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(fromCacheFirst(req));
    return;
  }
  if (req.mode === "navigate" && OFFLINE_PAGES.includes(url.pathname)) {
    e.respondWith(pageNetworkFirst(req, url.pathname));
  }
});

async function fromCacheFirst(req) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    cache.put(req, res.clone()).then(() => trim(cache, 600)).catch(() => {});
  }
  return res;
}

async function pageNetworkFirst(req, key) {
  const cache = await caches.open(PAGES);
  const net = fetch(req).then((res) => {
    // Only a real POS page (not a redirect to the login page).
    if (res.ok && !res.redirected && (res.headers.get("content-type") || "").includes("text/html")) {
      cache.put(key, res.clone()).catch(() => {});
    }
    return res;
  });
  net.catch(() => {}); // answered from the saved copy: a late failure is fine
  try {
    return await withTimeout(net, 6000);
  } catch {
    const hit = await cache.match(key);
    if (hit) return hit;
    return net; // nothing saved yet: keep waiting for the internet
  }
}

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}

/* Oldest files out once there are too many (each deploy adds new ones). */
async function trim(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

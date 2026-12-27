/**
 * Service Worker cho PWA "Đường Tới Nguyệt Quế 10"
 * - Network-first cho index.html và config.js để chủ game cập nhật Firebase / bản vá là máy khách nhận ngay.
 * - Stale-while-revalidate cho CSS, JS, icon và data/*.json để tải siêu nhanh trên 4G và chơi offline.
 * - Tuyệt đối KHÔNG cache request Firebase / Google APIs.
 */
const CACHE_NAME = "dtnq10-static-v1.0.3";
const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./config.js",
  "./data/fallback-bundle.js",
  "./manifest.json",
  "./assets/icons/192.png",
  "./assets/icons/512.png",
  "./assets/icons/maskable-512.png",
  "./assets/icons/apple-touch-icon.png",
  "./assets/styles/theme.css",
  "./assets/styles/stage.css",
  "./assets/styles/animations.css",
  "./js/math-parser.js",
  "./js/qr.js",
  "./js/audio.js",
  "./js/svg-graphics.js",
  "./js/video-player.js",
  "./js/generator.js",
  "./js/question-engine.js",
  "./js/network.js",
  "./js/game-engine.js",
  "./js/app.js",
  "./data/khoi_1_5.json",
  "./data/khoi_6_9.json",
  "./data/khoi_10_hk1.json",
  "./data/extended_extra.json",
  "./data/vcnv.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(PRECACHE_ASSETS.map((f) =>
        cache.add(f).catch((e) => console.warn("[SW] Không cache được:", f, e.message)))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  // Bỏ qua mọi API ngoài (Firebase, gstatic, Google Fonts, v.v.)
  if (url.origin !== self.location.origin) return;

  const isFreshPath =
    url.pathname.endsWith("/") ||
    url.pathname.endsWith("/index.html") ||
    url.pathname.endsWith(".js") ||
    url.pathname.endsWith(".css") ||
    url.pathname.endsWith("/manifest.json");

  if (isFreshPath) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((m) => m || caches.match("./index.html")))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});

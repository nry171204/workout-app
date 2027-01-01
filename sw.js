// 電波がなくても開けるよう、全ファイルを端末に保存して先にそこから返す。
// VERSIONは手で書き換えず `npm run stamp` で更新する。
const VERSION = 'f9e4b95e8b06';
const PREFIX = 'workout-app-';
const ASSETS = [
  './', 'styles.css', 'app.js', 'store.js', 'manifest.webmanifest',
  'fonts/barlow-semi-condensed-600.woff2',
  'icons/icon.svg', 'icons/chevron.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(PREFIX + VERSION)
      .then(cache => cache.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k.startsWith(PREFIX) && k !== PREFIX + VERSION).map(k => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const key = request.mode === 'navigate' ? './' : request;
  event.respondWith(
    caches.open(PREFIX + VERSION).then(c => c.match(key)).then(hit => hit ?? fetch(request)),
  );
});

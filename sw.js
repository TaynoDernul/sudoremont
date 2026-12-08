// Service worker: приложение и данные кэшируются при первом открытии и дальше работают без сети.
// При выпуске новой версии увеличьте VERSION — старый кэш удалится.
const VERSION = 'sr-v5';
const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'app/styles.css',
  'app/main.js',
  'app/md.js',
  'app/store.js',
  'app/llm.js',
  'app/voice.js',
  'src/rubric.js',
  'src/practical.js',
  'data/questions.json',
  'data/rubrics.json',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Сначала кэш (мгновенно и офлайн), параллельно — обновление из сети для следующего открытия.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});

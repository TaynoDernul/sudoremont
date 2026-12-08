// Service worker: приложение и данные кэшируются при первом открытии и дальше работают без сети.
// При выпуске новой версии увеличьте VERSION: браузер увидит новый sw.js, скачает ВСЕ файлы заново
// одним набором, удалит старый кэш, а открытая страница сама перезагрузится (см. main.js).
const VERSION = 'sr-v6';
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
  // cache: 'reload' — мимо HTTP-кэша браузера (GitHub Pages отдаёт max-age=600),
  // иначе в новый набор могли попасть старые файлы и версии бы перемешались
  event.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Только из кэша текущей версии — так все файлы всегда из одного выпуска. Чего нет в кэше — из сети.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      try {
        return await fetch(req);
      } catch {
        // офлайн и файла нет — для перехода по страницам отдаём оболочку приложения
        if (req.mode === 'navigate') return (await cache.match('./')) || Response.error();
        return Response.error();
      }
    }),
  );
});

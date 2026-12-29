// Keeps a copy of the app files so it works offline.
// VERSION is written by tools/set_version.py. Run that after every change in docs/.
const VERSION = '6e621f50cfb8';
const PREFIX = 'gym-tracker-'; // other sites on the same github.io address keep their caches
const CACHE = PREFIX + VERSION;
const FILES = [
  './', 'app.css', 'manifest.webmanifest',
  'js/app.js', 'js/body.js', 'js/chart.js', 'js/core.js', 'js/db.js', 'js/dom.js', 'js/pictures.js', 'js/rest.js',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))));
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(caches.open(CACHE)
    .then((cache) => cache.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true }))
    .then((hit) => hit || fetch(request)));
});

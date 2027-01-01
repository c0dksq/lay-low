// Keeps the game working with no signal. Uses the network when it answers
// quickly, so updates arrive straight away, and the saved copy when it doesn't.

const CACHE = 'lay-low';
const PATIENCE = 2500;
const FILES = [
  './', 'styles.css', 'favicon.svg',
  'patterns/back.svg', 'patterns/curse.svg', 'patterns/power.svg', 'patterns/time.svg',
  'src/app.js', 'src/cards.js', 'src/clock.js', 'src/config.js', 'src/game.js', 'src/geo.js', 'src/hide.js', 'src/island.js',
  'src/links.js', 'src/live.js', 'src/map.js', 'src/questions.js', 'src/rules.js', 'src/seek.js', 'src/seeker.js', 'src/ui.js',
];
const FONTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

async function respond(event) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
  // Hosts let browsers reuse files for a few minutes. Checking each time stops old and new files mixing.
  const fresh = fetch(request, { cache: 'no-cache' }).then((response) => {
    if (response.ok) event.waitUntil(cache.put(request, response.clone()));
    return response;
  });
  if (!saved) return fresh;
  const tooSlow = new Promise((_, fail) => { setTimeout(fail, PATIENCE); });
  return Promise.race([fresh, tooSlow]).then((response) => (response.ok ? response : saved), () => saved);
}

self.addEventListener('fetch', (event) => {
  const { origin } = new URL(event.request.url);
  if (event.request.method === 'GET' && (origin === self.location.origin || FONTS.includes(origin))) {
    event.respondWith(respond(event));
  }
});

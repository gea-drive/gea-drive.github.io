// GEA Drive · service worker: la app abre rápido y funciona aunque la señal sea débil.
// Nunca guarda respuestas del servidor (viajes, sesiones) ni del mapa.
const V = 'geadrive-8';
const BASE = ['./', 'index.html', 'app.css?v=5', 'app.js?v=7', 'config.js?v=3', 'emblema.webp', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'fonts/Montserrat-var.woff', 'manifest.webmanifest', 'sonido-inicio.mp3'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(BASE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/admin')) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});

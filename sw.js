// GEAdrive · service worker: la app abre rápido y funciona aunque la señal sea débil.
// Nunca guarda respuestas del servidor (viajes, sesiones) ni del mapa.
const V = 'geadrive-28';
const BASE = ['./', 'index.html', 'app.css?v=16', 'app.js?v=26', 'config.js?v=4', 'emblema.webp', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'fonts/Montserrat-var.woff', 'manifest.webmanifest', 'sonido-inicio.mp3', 'badge-96.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(BASE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/admin')) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});

// ---------- notificaciones ----------
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { cuerpo: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'GEAdrive', {
    body: d.cuerpo || '', icon: 'icon-192.png', badge: 'badge-96.png', lang: 'es',
    tag: d.tag || undefined, renotify: !!d.tag, data: { url: d.url || '/' },
    // una llamada vibra como teléfono y se queda en pantalla hasta que la toquen
    vibrate: d.llamada ? [900, 400, 900, 400, 900, 400, 900] : [200, 90, 200], requireInteraction: !!d.llamada
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const destino = new URL(e.notification.data && e.notification.data.url || '/', self.location.origin).href;
  const admin = destino.includes('/admin');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(lista => {
    const c = lista.find(x => x.url.includes('/admin') === admin);
    if (c) return c.focus().then(w => (w && w.navigate && !admin ? w.navigate(destino) : w)).catch(() => self.clients.openWindow(destino));
    return self.clients.openWindow(destino);
  }));
});

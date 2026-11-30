/* GEA Drive · app web (pasajero y piloto) */
(() => {
'use strict';
const C = window.GEA_DRIVE || {};
const API = String(C.api || '').replace(/\/+$/, '');
const CENTRO = C.centro || [14.5372, -91.6776];
let TARIFAS = C.tarifas || { moto: { base: 8, km: 2.5, minimo: 8 }, mototaxi: { base: 8, km: 3, minimo: 10 }, auto: { base: 15, km: 5, minimo: 20 } };
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const q = n => 'Q' + (Math.round(n * 100) / 100).toLocaleString('es-GT', { maximumFractionDigits: 2 });
const iniciales = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
const primerNombre = n => String(n || '').trim().split(/\s+/)[0];

/* ---------- almacenamiento ---------- */
const leer = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const guardar = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const S = { sesion: leer('geadrive.sesion'), pedido: null, online: false, geoWatch: null, ultimaUbic: null, ultimoEnvio: 0, vistos: new Set() };

/* ---------- íconos ---------- */
const I = {
  atras: '<path d="M15 18l-6-6 6-6"/>',
  moto: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17h4l3-6h4l1 6M13 11l-2-4H8M15 7h3"/>',
  mototaxi: '<path d="M3 15V9a3 3 0 0 1 3-3h7l4 5h2a2 2 0 0 1 2 2v2"/><circle cx="6.5" cy="17" r="2.5"/><circle cx="17.5" cy="17" r="2.5"/><path d="M9 17h6M3 11h11"/>',
  auto: '<path d="M5 16V11l2-5h10l2 5v5"/><path d="M3 16h18v3H3z"/><circle cx="7.5" cy="16" r="1.4"/><circle cx="16.5" cy="16" r="1.4"/><path d="M5 11h14"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  mira: '<path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7z" fill="#D73A2E" stroke="#fff" stroke-width="1.6"/><circle cx="12" cy="9" r="2.6" fill="#fff" stroke="none"/>',
  gps: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  tel: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  compartir: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>',
  escudo: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  alerta: '<path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17.5v.5"/>',
  lista: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  usuario: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
  sonido: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  volante: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 14.5V21M9.6 11.2L3.5 9.5M14.4 11.2l6.1-1.7"/>',
  dinero: '<path d="M12 2v20M17 6.5C17 4.6 14.8 3.5 12 3.5S7 4.6 7 6.5 9.2 9.5 12 10s5 1.6 5 3.5-2.2 3-5 3-5-1.1-5-3"/>',
  bandera: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  navegar: '<path d="M3 11l18-8-8 18-2-8z"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  chat: '<path d="M4 5h16v11H8l-4 4z"/>',
  salir: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  estrella: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  efectivo: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/>',
  mas: '<path d="M12 5v14M5 12h14"/>'
};
const ic = n => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const icV = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const TIPOS = { moto: { n: 'Moto', d: '1 pasajero', ic: 'moto' }, mototaxi: { n: 'Mototaxi', d: 'Hasta 3', ic: 'mototaxi' }, auto: { n: 'Auto', d: 'Hasta 4', ic: 'auto' } };

/* ---------- avisos ---------- */
let toastT;
function toast(m, ms = 3200) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
let audio;
function alertar() {
  try { navigator.vibrate && navigator.vibrate([180, 80, 180]); } catch {}
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const t = audio.currentTime;
    [0, .18].forEach((d, i) => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = i ? 880 : 660; g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(.25, t + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t + d + .16); o.connect(g).connect(audio.destination); o.start(t + d); o.stop(t + d + .18); });
  } catch {}
}

/* ---------- servidor ---------- */
class ErrorApi extends Error { constructor(m, codigo, estado) { super(m); this.codigo = codigo; this.estado = estado; } }
async function api(metodo, ruta, cuerpo) {
  const h = { 'Content-Type': 'application/json' };
  if (S.sesion?.token) h.Authorization = 'Bearer ' + S.sesion.token;
  let r;
  try { r = await fetch(API + ruta, { method: metodo, headers: h, body: cuerpo ? JSON.stringify(cuerpo) : undefined }); }
  catch { throw new ErrorApi('Sin conexión. Revise su internet e intente de nuevo.', 'red', 0); }
  let j = {}; try { j = await r.json(); } catch {}
  if (r.status === 401 && j.codigo === 'sesion') { cerrarSesion(false); toast('Su sesión terminó. Entre de nuevo.'); throw new ErrorApi(j.error, 'sesion', 401); }
  if (r.status === 403 && j.codigo === 'cuenta') { cerrarSesion(false); toast(j.error, 5000); throw new ErrorApi(j.error, 'cuenta', 403); }
  if (!r.ok || j.ok === false) throw new ErrorApi(j.error || 'Algo salió mal. Intente de nuevo.', j.codigo, r.status);
  return j;
}
function cerrarSesion(avisar = true) {
  if (avisar && S.sesion) { const ses = S.sesion; quitarAvisos().finally(() => { if (S.sesion === ses || !S.sesion) fetch(API + '/api/salir', { method: 'POST', headers: { Authorization: 'Bearer ' + ses.token } }).catch(() => {}); }); }
  detenerGeo(); S.sesion = null; S.pedido = null; guardar('geadrive.sesion', null);
  location.hash = '#/'; render();
}
function guardarSesion(token, usuario) { S.sesion = { token, usuario }; guardar('geadrive.sesion', S.sesion); }

/* ---------- temporizadores por pantalla ---------- */
let tareas = [], mapas = [];
function limpiar() { tareas.forEach(t => clearInterval(t)); tareas = []; detenerCompartir(); S.alMover = null; mapas.forEach(m => { try { m.remove(); } catch {} }); mapas = []; }
function cada(ms, fn) { const id = setInterval(() => { if (!document.hidden) fn(); }, ms); tareas.push(id); return id; }

/* ---------- ubicación ---------- */
function ubicacionActual(timeout = 9000) {
  return new Promise((ok, mal) => {
    if (!navigator.geolocation) return mal(new Error('Este teléfono no permite ubicación.'));
    navigator.geolocation.getCurrentPosition(p => ok([p.coords.latitude, p.coords.longitude]), e => mal(new Error(e.code === 1 ? 'Permita el acceso a su ubicación en el navegador.' : 'No se pudo obtener su ubicación.')), { enableHighAccuracy: true, timeout, maximumAge: 30000 });
  });
}
function iniciarGeo() {
  if (S.geoWatch != null || !navigator.geolocation) return;
  S.geoWatch = navigator.geolocation.watchPosition(p => {
    S.ultimaUbic = [p.coords.latitude, p.coords.longitude];
    if (Date.now() - S.ultimoEnvio > 15000) { S.ultimoEnvio = Date.now(); api('POST', '/api/piloto/estado', { lat: S.ultimaUbic[0], lng: S.ultimaUbic[1] }).catch(() => {}); }
    if (window._marcaYo) window._marcaYo.setLatLng(S.ultimaUbic);
    if (S.alMover) S.alMover(S.ultimaUbic);
  }, () => {}, { enableHighAccuracy: true, maximumAge: 10000 });
}
function detenerGeo() { if (S.geoWatch != null) { navigator.geolocation.clearWatch(S.geoWatch); S.geoWatch = null; } }
// El pasajero comparte su ubicación con su piloto solo mientras la pantalla del viaje está abierta
function compartirUbicacion(viajeId, alMover, alFallar) {
  detenerCompartir();
  if (!navigator.geolocation) return alFallar && alFallar();
  let ultimo = 0;
  S.geoPas = navigator.geolocation.watchPosition(p => {
    const ll = [p.coords.latitude, p.coords.longitude];
    if (alMover) alMover(ll);
    if (Date.now() - ultimo > 12000) { ultimo = Date.now(); api('POST', `/api/viajes/${viajeId}/ubicacion`, { lat: ll[0], lng: ll[1] }).catch(() => {}); }
  }, e => { if (alFallar) alFallar(e); }, { enableHighAccuracy: true, maximumAge: 10000 });
}
function detenerCompartir() { if (S.geoPas != null) { navigator.geolocation.clearWatch(S.geoPas); S.geoPas = null; } }

/* ---------- notificaciones (Web Push) ---------- */
const avisosPosibles = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && location.protocol === 'https:';
const avisosEstado = () => !avisosPosibles() ? 'no' : Notification.permission; // granted | denied | default | no
const b64aBytes = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); s += '='.repeat((4 - s.length % 4) % 4); return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
async function registroSW() { return navigator.serviceWorker.getRegistration() .then(r => r || navigator.serviceWorker.register('sw.js')).then(() => navigator.serviceWorker.ready); }
// pedir = true solo cuando el usuario tocó algo (Chrome exige un toque para preguntar)
async function activarAvisos(pedir) {
  if (!S.sesion || !avisosPosibles()) return 'no';
  let p = Notification.permission;
  if (p === 'default' && pedir) { try { p = await Notification.requestPermission(); } catch { p = 'default'; } }
  if (p !== 'granted') return p;
  try {
    const reg = await registroSW();
    let sub = await reg.pushManager.getSubscription();
    if (!sub) { const { clave } = await api('GET', '/api/push/clave'); sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aBytes(clave) }); }
    await api('POST', '/api/push/suscribir', sub.toJSON());
    return 'granted';
  } catch (e) { return 'error'; }
}
async function quitarAvisos() {
  try { const reg = await navigator.serviceWorker.getRegistration(); const sub = reg && await reg.pushManager.getSubscription(); if (sub) { await api('POST', '/api/push/quitar', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); } } catch {}
}

/* ---------- ruta por calles (servicio OSRM gratuito; si falla, línea recta) ---------- */
const RUTEO = String(C.rutas ?? 'https://router.project-osrm.org').replace(/\/+$/, '');
const RUTAS = new Map();
async function rutaCalles(a, b) {
  if (!RUTEO || !a || !b) return null;
  const k = [a, b].map(p => p[0].toFixed(4) + ',' + p[1].toFixed(4)).join(';');
  if (RUTAS.has(k)) return RUTAS.get(k);
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(`${RUTEO}/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson`, { signal: ctl.signal });
    const x = (await r.json()).routes?.[0];
    if (!x || !x.geometry) return null;
    const res = { km: x.distance / 1000, min: x.duration / 60, linea: x.geometry.coordinates.map(c => [c[1], c[0]]) };
    if (RUTAS.size > 50) RUTAS.clear();
    RUTAS.set(k, res);
    return res;
  } catch { return null; } finally { clearTimeout(t); }
}
const enMin = n => n < 2 ? 'menos de 2 min' : `unos ${n} min`;
const minutos = r => enMin(Math.round(r.min * 1.15)); // margen por tráfico y paradas
// Dibuja la ruta en el mapa y la vuelve a calcular solo si el punto de salida se movió más de 150 m o pasó 1 minuto
function trazador(m, color = '#D73A2E') {
  const st = { capa: null, a: null, b: null, ts: 0, r: null };
  return async (a, b) => {
    if (!m || !a || !b) return st.r;
    const igualB = st.b && kmEntre(st.b, b) < .02;
    if (igualB && st.a && kmEntre(st.a, a) < .15 && Date.now() - st.ts < 60000) return st.r;
    st.a = a; st.b = b; st.ts = Date.now();
    const r = await rutaCalles(a, b);
    if (!mapas.includes(m)) return r;
    if (st.capa) st.capa.remove();
    st.capa = r ? L.polyline(r.linea, { color, weight: 5, opacity: .85 }).addTo(m) : L.polyline([a, b], { color, weight: 4, dashArray: '6 8' }).addTo(m);
    st.r = r;
    return r;
  };
}
const kmEntre = (a, b) => { const R = 6371, r = Math.PI / 180, da = (b[0] - a[0]) * r, dob = (b[1] - a[1]) * r; const h = Math.sin(da / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dob / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const navegarA = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;

/* ---------- mapa (Leaflet + OpenStreetMap) ---------- */
function crearMapa(caja, { centro = CENTRO, zoom = 15, mira = false } = {}) {
  if (!window.L) { caja.insertAdjacentHTML('beforeend', '<div class="mapa-falla">No se pudo cargar el mapa. Revise su conexión y vuelva a abrir la app.</div>'); return null; }
  const div = document.createElement('div'); div.style.cssText = 'position:absolute;inset:0'; caja.prepend(div);
  const m = L.map(div, { zoomControl: false, attributionControl: true }).setView(centro, zoom);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
  m.attributionControl.setPrefix(false);
  if (mira) caja.insertAdjacentHTML('beforeend', `<div class="mira"><svg viewBox="0 0 24 24">${I.mira}</svg></div>`);
  mapas.push(m);
  setTimeout(() => m.invalidateSize(), 60);
  return m;
}
const icono = (cls, t = 18) => window.L ? L.divIcon({ className: '', html: `<div class="${cls}" style="width:${t}px;height:${t}px"></div>`, iconSize: [t, t], iconAnchor: [t / 2, t / 2] }) : null;
function marcar(m, latlng, cls, t) { return m ? L.marker(latlng, { icon: icono(cls, t), interactive: false }).addTo(m) : null; }
function encuadrar(m, puntos) { if (!m) return; const p = puntos.filter(Boolean); if (p.length === 1) m.setView(p[0], 16); else if (p.length) m.fitBounds(L.latLngBounds(p), { padding: [48, 48], maxZoom: 16 }); }
let geoT, geoCtrl;
function referenciaDe(lat, lng, input) {
  clearTimeout(geoT);
  geoT = setTimeout(async () => {
    if (input.dataset.editado) return;
    try {
      geoCtrl?.abort(); geoCtrl = new AbortController();
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&accept-language=es`, { signal: geoCtrl.signal });
      const j = await r.json(); const a = j.address || {};
      const t = [j.name || [a.road, a.house_number].filter(Boolean).join(' '), a.neighbourhood || a.suburb || a.quarter].filter(Boolean).join(', ');
      if (t && !input.dataset.editado) { input.value = t.slice(0, 110); }
    } catch {}
  }, 700);
}

/* ---------- plantillas ---------- */
const cab = (t, atras) => `<header class="cab">${atras != null ? `<a class="atras" href="#/${atras}" aria-label="Atrás">${ic('atras')}</a>` : '<img class="logo" src="emblema.webp" alt="" width="34" height="34">'}<h1>${t}</h1></header>`;
const navP = act => `<nav class="pie-nav">${[['viajar', 'Viajar', 'pin'], ['viajes', 'Mis viajes', 'lista'], ['cuenta', 'Cuenta', 'usuario']].map(([r, t, i]) => `<a href="#/${r}" class="${act === r ? 'on' : ''}">${ic(i)}${t}</a>`).join('')}</nav>`;
const navC = act => `<nav class="pie-nav">${[['piloto', 'Solicitudes', 'bandera'], ['ganancias', 'Ganancias', 'dinero'], ['cuenta', 'Cuenta', 'usuario']].map(([r, t, i]) => `<a href="#/${r}" class="${act === r ? 'on' : ''}">${ic(i)}${t}</a>`).join('')}</nav>`;
const calif = u => u && u.calificacion ? `<span class="estrella">★</span> ${u.calificacion.toFixed(1)}` : 'Nuevo';
function errorEn(el, e) { el.innerHTML = `<div class="error">${esc(e.message || e)}</div>`; }
async function conBoton(btn, fn) {
  if (btn.disabled) return; const html = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="gira"></span>';
  try { await fn(); } finally { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = html; } }
}
function sugerido(tipo, km) { const t = TARIFAS[tipo] || TARIFAS.moto; return Math.max(t.minimo, Math.round(t.base + t.km * (km || 0))); }

/* ---------- instalación como app ---------- */
let pideInstalar = null;
const DIA_MS = 864e5;
const enApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); pideInstalar = e; });
window.addEventListener('appinstalled', () => { pideInstalar = null; ocultarBanner(); const b = $('#instalar'); if (b) b.hidden = true; toast('GEA Drive quedó instalada en su teléfono.'); });
// Si Chrome ofrece instalar, se instala directo; si no (iPhone, WhatsApp, Chrome sin aviso), va a la página de instalación con los pasos
async function instalar() {
  if (!pideInstalar) { location.href = 'instalar/'; return; }
  pideInstalar.prompt(); let r = null; try { r = await pideInstalar.userChoice; } catch {}
  pideInstalar = null;
  if (r && r.outcome === 'accepted') { ocultarBanner(); const b = $('#instalar'); if (b) b.hidden = true; }
}
// Aviso de instalación arriba, solo cuando se abre en el navegador; si lo cierra, no vuelve a salir en 3 días
function ocultarBanner() { const b = $('#bInst'); if (b) b.hidden = true; document.body.classList.remove('con-banner'); }
(function banner() {
  const b = $('#bInst'); if (!b || enApp()) return;
  let cerrado = 0; try { cerrado = +localStorage.getItem('geadrive.banner') || 0; } catch {}
  if (Date.now() - cerrado < 3 * DIA_MS) return;
  b.hidden = false; document.body.classList.add('con-banner');
  $('#bInstOk').onclick = instalar;
  $('#bInstX').onclick = () => { try { localStorage.setItem('geadrive.banner', String(Date.now())); } catch {} ocultarBanner(); };
})();

/* ---------- pantallas públicas ---------- */
function vBienvenida() {
  app.innerHTML = `<section class="pant"><div class="bien">
    <img src="emblema.webp" alt="Emblema GEA Drive" width="150" height="150">
    <h1>GEA <span>Drive</span></h1>
    <p class="lema">Moto, mototaxi y auto en Retalhuleu.<br>Usted propone el precio.</p>
    ${API ? '' : '<div class="aviso-conf">Estamos terminando de configurar GEA Drive. Muy pronto podrá pedir y ofrecer viajes aquí.</div>'}
    <div class="acciones">
      <a class="btn claro" href="#/registro/pasajero">Quiero viajar</a>
      <a class="btn rojo" href="#/registro/piloto">Quiero manejar y ganar</a>
      <a class="btn borde" href="#/entrar">Ya tengo cuenta</a>
      <button class="btn borde peq" id="instalar" ${enApp() ? 'hidden' : ''}>Instalar GEA Drive en este teléfono</button>
    </div>
    <p class="legal">Pilotos verificados en persona por GEA Drive · Pago en efectivo</p>
  </div></section>`;
  $('#instalar').onclick = instalar;
}

function vEntrar() {
  let rol = 'pasajero';
  app.innerHTML = `<section class="pant">${cab('Entrar', '')}<div class="scroll"><form class="pad" id="f" novalidate>
    <div class="segm" role="tablist"><button type="button" data-r="pasajero" class="on">Pasajero</button><button type="button" data-r="piloto">Piloto</button></div>
    <label class="l" for="tel">Teléfono</label><input class="inp" id="tel" inputmode="tel" autocomplete="tel" placeholder="4000 0000" required>
    <label class="l" for="pin">PIN</label><input class="inp pin" id="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="6" required>
    <div id="err"></div>
    <button class="btn rojo" style="margin-top:20px" id="ok">Entrar</button>
    <p class="mut peq" style="text-align:center;margin-top:16px">¿No tiene cuenta? <a href="#/registro/pasajero">Crear cuenta</a></p>
    <p class="mut peq" style="text-align:center;margin-top:8px">¿Olvidó su PIN? Pida a GEA Drive que lo restablezca.</p>
  </form></div></section>`;
  $('.atras', app).setAttribute('href', '#/');
  $$('.segm button', app).forEach(b => b.onclick = () => { rol = b.dataset.r; $$('.segm button', app).forEach(x => x.classList.toggle('on', x === b)); });
  $('#f').onsubmit = e => { e.preventDefault(); conBoton($('#ok'), async () => {
    try { const j = await api('POST', '/api/entrar', { rol, telefono: $('#tel').value, pin: $('#pin').value }); guardarSesion(j.token, j.usuario); location.hash = '#/' + (rol === 'piloto' ? 'piloto' : 'viajar'); }
    catch (e) { errorEn($('#err'), e); }
  }); };
}

function vRegistro(rol) {
  const piloto = rol === 'piloto';
  app.innerHTML = `<section class="pant">${cab(piloto ? 'Registro de piloto' : 'Crear cuenta', '')}<div class="scroll"><form class="pad" id="f" novalidate>
    <div class="segm"><a class="btn peq ${piloto ? '' : 'claro'}" href="#/registro/pasajero" style="min-height:44px">Pasajero</a><a class="btn peq ${piloto ? 'claro' : ''}" href="#/registro/piloto" style="min-height:44px">Piloto</a></div>
    ${piloto ? '<p class="mut peq" style="margin-top:14px">GEA Drive revisa en persona su DPI, licencia, tarjeta de circulación y vehículo antes de activar su cuenta.</p>' : ''}
    <label class="l" for="nom">Nombre completo</label><input class="inp" id="nom" autocomplete="name" maxlength="60" placeholder="Como aparece en su DPI">
    <label class="l" for="tel">Teléfono (WhatsApp)</label><input class="inp" id="tel" inputmode="tel" autocomplete="tel" placeholder="4000 0000">
    ${piloto ? `<label class="l" for="tipo">Vehículo</label><select class="inp" id="tipo"><option value="moto">Moto</option><option value="mototaxi" selected>Mototaxi</option><option value="auto">Auto</option></select>
    <label class="l" for="veh">Marca y modelo</label><input class="inp" id="veh" maxlength="60" placeholder="Ej.: Bajaj RE 2020">
    <label class="l" for="pla">Placa</label><input class="inp" id="pla" maxlength="12" placeholder="Ej.: M-123ABC" style="text-transform:uppercase">` : ''}
    <label class="l" for="pin">Cree un PIN de 4 a 6 números</label><input class="inp pin" id="pin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6">
    <label class="l" for="pin2">Repita el PIN</label><input class="inp pin" id="pin2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6">
    <div id="err"></div>
    <button class="btn ${piloto ? 'rojo' : 'claro'}" style="margin-top:20px" id="ok">${piloto ? 'Enviar registro' : 'Crear cuenta'}</button>
    <p class="mut peq" style="text-align:center;margin-top:14px">Al crear su cuenta acepta las reglas de uso y seguridad de GEA Drive.</p>
    <p class="mut peq" style="text-align:center;margin-top:8px">¿Ya tiene cuenta? <a href="#/entrar">Entrar</a></p>
  </form></div></section>`;
  $('.atras', app).setAttribute('href', '#/');
  $('#f').onsubmit = e => { e.preventDefault(); conBoton($('#ok'), async () => {
    if ($('#pin').value !== $('#pin2').value) return errorEn($('#err'), 'Los dos PIN no coinciden.');
    const b = { rol, nombre: $('#nom').value, telefono: $('#tel').value, pin: $('#pin').value };
    if (piloto) Object.assign(b, { tipo: $('#tipo').value, vehiculo: $('#veh').value, placa: $('#pla').value });
    try { const j = await api('POST', '/api/registro', b); guardarSesion(j.token, j.usuario); location.hash = '#/' + (piloto ? 'piloto' : 'viajar'); }
    catch (e) { errorEn($('#err'), e); }
  }); };
}

function vConfiguracion() {
  app.innerHTML = `<section class="pant"><div class="bien"><img src="emblema.webp" alt="" width="150" height="150"><h1>GEA <span>Drive</span></h1>
  <div class="aviso-conf">Estamos terminando de configurar el servicio. Vuelva pronto.</div><div class="acciones"><a class="btn borde" href="#/">Volver</a></div></div></section>`;
}

/* ---------- pasajero ---------- */
async function vViajar() {
  app.innerHTML = `<section class="pant"><div class="cargando"><i></i></div>${navP('viajar')}</section>`;
  let j; try { j = await api('GET', '/api/viaje/actual'); } catch (e) { return vFalla(e, navP('viajar')); }
  const v = j.viaje;
  if (!v) return vPedir();
  if (v.estado === 'buscando') return vOfertas(v);
  if (['aceptado', 'llego', 'en_viaje'].includes(v.estado)) return vViajePas(v);
  if (v.estado === 'completado') return vCalificar(v);
  return vPedir();
}
function vFalla(e, nav = '') {
  app.innerHTML = `<section class="pant">${cab('GEA Drive')}<div class="scroll"><div class="vacio"><b>No pudimos cargar la información</b>${esc(e.message)}</div><div class="sec"><button class="btn borde" id="re">Intentar de nuevo</button></div></div>${nav}</section>`;
  $('#re').onclick = render;
}

function vPedir() {
  const P = S.pedido = S.pedido || { paso: 'origen', tipo: 'mototaxi', origen: null, destino: null, oferta: null };
  const conMira = P.paso !== 'detalle';
  app.innerHTML = `<section class="pant">
    <div class="mapa-caja mapa-alto" id="mapa">${conMira ? `<button class="mapa-btn" id="gps" aria-label="Usar mi ubicación">${ic('gps')}</button>` : ''}</div>
    <div class="hoja"><div class="asa"></div><div class="scroll"><div class="sec col" id="paso"></div></div></div>
    ${navP('viajar')}</section>`;
  const m = crearMapa($('#mapa'), { centro: P.paso === 'destino' && P.destino ? [P.destino.lat, P.destino.lng] : P.origen ? [P.origen.lat, P.origen.lng] : CENTRO, zoom: 16, mira: conMira });
  const paso = $('#paso');
  if (P.paso === 'origen' || P.paso === 'destino') {
    const esO = P.paso === 'origen';
    if (!esO && m && P.origen) marcar(m, [P.origen.lat, P.origen.lng], 'pin-o', 18);
    paso.innerHTML = `
      ${esO ? '' : `<div class="ruta-res mut"><span><i class="punto" style="background:#F7F8F9"></i>${esc(P.origen.txt)}</span></div>`}
      <div><p class="etq">${esO ? 'Mueva el mapa hasta su punto de partida' : 'Mueva el mapa hasta su destino'}</p>
      <div class="campo"><span class="punto" style="background:${esO ? '#F7F8F9' : 'var(--rojo2)'};${esO ? '' : 'border-radius:3px'}"></span><input id="ref" maxlength="110" placeholder="${esO ? 'Referencia: frente al parque, casa celeste…' : 'Referencia del destino'}" value="${esc((esO ? P.origen : P.destino)?.txt || '')}"></div></div>
      <div id="err"></div>
      <button class="btn ${esO ? 'claro' : 'rojo'}" id="ok">${esO ? 'Confirmar punto de partida' : 'Confirmar destino'}</button>
      ${esO ? '' : '<button class="btn borde peq" id="vol">Cambiar punto de partida</button>'}`;
    const ref = $('#ref');
    ref.addEventListener('input', () => ref.dataset.editado = ref.value ? '1' : '');
    if (ref.value) ref.dataset.editado = '1';
    if (m) { m.on('moveend', () => { const c = m.getCenter(); referenciaDe(c.lat, c.lng, ref); }); if (!ref.value) { const c = m.getCenter(); referenciaDe(c.lat, c.lng, ref); } }
    const irGps = async (silencio) => { try { const p = await ubicacionActual(); m && m.setView(p, 17); } catch (e) { if (!silencio) toast(e.message); } };
    $('#gps') && ($('#gps').onclick = () => irGps(false));
    if (esO && !P.origen) irGps(true);
    $('#ok').onclick = () => {
      if (!m) return errorEn($('#err'), 'El mapa no cargó. Revise su conexión.');
      const c = m.getCenter(), txt = ref.value.trim();
      if (txt.length < 2) return errorEn($('#err'), 'Escriba una referencia para que el piloto lo encuentre.');
      const pt = { txt, lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6) };
      if (esO) { P.origen = pt; P.paso = 'destino'; }
      else {
        if (kmEntre([P.origen.lat, P.origen.lng], [pt.lat, pt.lng]) < 0.1) return errorEn($('#err'), 'El destino está demasiado cerca del punto de partida.');
        P.destino = pt; P.paso = 'detalle'; P.oferta = null;
      }
      vPedir();
    };
    $('#vol') && ($('#vol').onclick = () => { P.paso = 'origen'; vPedir(); });
    return;
  }
  // detalle: tipo y precio
  const o = [P.origen.lat, P.origen.lng], d = [P.destino.lat, P.destino.lng];
  let dist = kmEntre(o, d) * 1.3, rc = null; // aproximación hasta que llegue la ruta por calles
  if (m) { marcar(m, o, 'pin-o', 18); marcar(m, d, 'pin-d', 18); encuadrar(m, [o, d]); }
  trazador(m)(o, d).then(r => {
    if (!r || !$('#ok')) return;
    const sugAntes = sugerido(P.tipo, dist);
    rc = r; dist = r.km; P.distKm = Math.round(r.km * 100) / 100;
    if (P.oferta === sugAntes) P.oferta = null;
    pinta();
  });
  P.distKm = null;
  const pinta = () => {
    const sug = sugerido(P.tipo, dist);
    if (P.oferta == null) P.oferta = sug;
    paso.innerHTML = `
      <div class="ruta-res"><span><i class="punto" style="background:#F7F8F9"></i>${esc(P.origen.txt)}</span><span><i class="punto" style="background:var(--rojo2);border-radius:3px"></i>${esc(P.destino.txt)}</span><span class="mut peq" style="font-weight:500">${rc ? `${dist.toFixed(1)} km por calles · ${minutos(rc)}` : `Aprox. ${dist.toFixed(1)} km`} · <a href="#" id="cam">cambiar</a></span></div>
      <div class="tipos-v">${Object.entries(TIPOS).map(([k, t]) => `<button class="tipo-v ${P.tipo === k ? 'on' : ''}" data-t="${k}">${icV(t.ic)}<b>${t.n}</b><small>${t.d}</small></button>`).join('')}</div>
      <div><p class="etq">Su oferta · sugerido ${q(sug)}</p>
        <div class="precio"><button id="menos" aria-label="Bajar Q1">−</button><div class="monto">${q(P.oferta)}<small>Pago en efectivo</small></div><button id="mas" aria-label="Subir Q1">+</button></div>
        <p class="mut peq" style="margin-top:8px">${P.oferta < sug * .85 ? 'Oferta baja: puede tardar más en encontrar piloto.' : P.oferta >= sug ? 'Buena oferta: los pilotos cercanos responden más rápido.' : 'Oferta aceptable.'}</p></div>
      <div id="err"></div>
      <button class="btn rojo" id="ok">Buscar piloto por ${q(P.oferta)}</button>`;
    $$('.tipo-v', paso).forEach(b => b.onclick = () => { P.tipo = b.dataset.t; P.oferta = null; pinta(); });
    $('#menos').onclick = () => { P.oferta = Math.max(5, P.oferta - 1); pinta(); };
    $('#mas').onclick = () => { P.oferta = Math.min(1000, P.oferta + 1); pinta(); };
    $('#cam').onclick = e => { e.preventDefault(); P.paso = 'destino'; vPedir(); };
    $('#ok').onclick = () => conBoton($('#ok'), async () => {
      if (avisosEstado() === 'default') activarAvisos(true);
      try { const j = await api('POST', '/api/viajes', { tipo: P.tipo, origen: P.origen, destino: P.destino, oferta: P.oferta, distancia_km: P.distKm || undefined }); S.vistos = new Set(); vOfertas(j.viaje); }
      catch (e) { if (e.codigo === 'en_curso') return render(); errorEn($('#err'), e); }
    });
  };
  pinta();
}

function vOfertas(v) {
  app.innerHTML = `<section class="pant">
    <div class="mapa-caja mapa-medio" id="mapa"></div>
    <div class="hoja"><div class="asa"></div><div class="scroll"><div class="sec col">
      <div class="buscando"><span class="pulso"></span><span style="flex:1">Buscando piloto · su oferta <b>${q(v.oferta)}</b> · ${TIPOS[v.tipo].n}</span><span class="mut peq" id="vence"></span></div>
      <div id="ofs" class="col"></div>
      <p class="mut peq" id="nada">Avisamos a los pilotos cercanos. Las ofertas aparecen aquí; usted elige cuál aceptar.</p>
      <div id="err"></div>
      <button class="btn borde peq" id="can">Cancelar solicitud</button>
    </div></div></div>${navP('viajar')}</section>`;
  const m = crearMapa($('#mapa'));
  if (m) { const o = [v.origen.lat, v.origen.lng], d = [v.destino.lat, v.destino.lng]; marcar(m, o, 'pin-o', 18); marcar(m, d, 'pin-d', 18); encuadrar(m, [o, d]); }
  const pintaOfertas = ofs => {
    const caja = $('#ofs'); if (!caja) return;
    $('#nada').hidden = ofs.length > 0;
    const ids = new Set(ofs.map(o => o.id));
    $$('.oferta', caja).forEach(el => { if (!ids.has(el.dataset.id)) el.remove(); });
    let nuevas = 0;
    for (const o of ofs) {
      let el = caja.querySelector(`[data-id="${o.id}"]`);
      const html = `<div class="fila"><span class="av">${esc(iniciales(o.piloto.nombre))}</span><div style="flex:1;min-width:0"><b>${esc(o.piloto.nombre)}</b><div class="mut peq">${calif(o.piloto)} · ${esc(o.piloto.vehiculo || '')}</div><div class="mut peq">${o.piloto.km != null ? `A ${o.piloto.km} km de usted · ` : ''}<span class="placa" style="font-size:11px;padding:0 6px">${esc(o.piloto.placa || '')}</span></div></div><div class="monto-of">${q(o.monto)}<small>${o.monto > v.oferta ? 'contraoferta' : 'acepta su precio'}</small></div></div>
        <button class="btn rojo peq" data-ok>Aceptar ${q(o.monto)}</button>`;
      if (!el) { el = document.createElement('div'); el.className = 'oferta'; el.dataset.id = o.id; caja.appendChild(el); if (!S.vistos.has(o.id)) { nuevas++; S.vistos.add(o.id); } }
      if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; $('[data-ok]', el).onclick = e => conBoton(e.currentTarget, async () => {
        try { const j = await api('POST', `/api/viajes/${v.id}/aceptar`, { oferta_id: o.id }); vViajePas(j.viaje); }
        catch (er) { errorEn($('#err'), er); actualizar(); }
      }); }
    }
    if (nuevas) alertar();
  };
  const reloj = () => { const s = Math.max(0, Math.round((v.vence - Date.now()) / 1000)); const e = $('#vence'); if (e) e.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const actualizar = async () => {
    try {
      const j = await api('GET', '/api/viajes/' + v.id); const x = j.viaje;
      if (x.estado === 'buscando') return pintaOfertas(x.ofertas || []);
      if (x.estado === 'sin_piloto') return vSinPiloto(x);
      render();
    } catch (e) { if (e.codigo !== 'red') errorEn($('#err'), e); }
  };
  pintaOfertas(v.ofertas || []); reloj();
  cada(1000, reloj); cada(4000, actualizar);
  $('#can').onclick = () => conBoton($('#can'), async () => { try { await api('POST', `/api/viajes/${v.id}/cancelar`); toast('Solicitud cancelada.'); if (S.pedido) S.pedido.paso = 'detalle'; render(); } catch (e) { errorEn($('#err'), e); } });
}

function vSinPiloto(v) {
  limpiar();
  app.innerHTML = `<section class="pant">${cab('Sin piloto disponible')}<div class="scroll"><div class="sec col">
    <div class="tarjeta"><b>Ningún piloto tomó su solicitud a tiempo.</b><p class="mut peq" style="margin-top:6px">Puede intentar de nuevo con una oferta un poco más alta o con otro tipo de vehículo.</p></div>
    <button class="btn rojo" id="re">Intentar de nuevo por ${q(v.oferta + 2)}</button><button class="btn borde" id="camb">Cambiar oferta o vehículo</button>
  </div></div>${navP('viajar')}</section>`;
  const base = { tipo: v.tipo, origen: v.origen, destino: v.destino, distancia_km: v.distancia_km };
  $('#re').onclick = () => conBoton($('#re'), async () => { try { const j = await api('POST', '/api/viajes', { ...base, oferta: v.oferta + 2 }); vOfertas(j.viaje); } catch (e) { toast(e.message); } });
  $('#camb').onclick = () => { S.pedido = { paso: 'detalle', ...base, oferta: v.oferta + 2 }; vPedir(); };
}

const PASOS = ['aceptado', 'llego', 'en_viaje', 'completado'];
function vViajePas(v) {
  const p = v.piloto || {};
  const titulo = { aceptado: 'Su piloto va en camino', llego: 'Su piloto llegó', en_viaje: 'En viaje a su destino' }[v.estado] || '';
  const sub = { aceptado: `Espérelo en: ${esc(v.origen.txt)}`, llego: `Antes de subir, dígale su código: <b>${esc(v.codigo)}</b>`, en_viaje: esc(v.destino.txt) }[v.estado] || '';
  const compartir = `https://wa.me/?text=${encodeURIComponent(`Voy en GEA Drive (${TIPOS[v.tipo].n}) con ${p.nombre || ''}, placa ${p.placa || ''}. De: ${v.origen.txt}. A: ${v.destino.txt}.`)}`;
  app.innerHTML = `<section class="pant">
    <div class="mapa-caja mapa-medio" id="mapa"><div class="mapa-sup"><div class="estado-viaje">${ic('reloj')}<div><b id="tit">${titulo}</b><span class="peq" style="color:#5C5F63" id="sub">${sub}</span></div></div></div></div>
    <div class="hoja"><div class="asa"></div><div class="scroll"><div class="sec col">
      <div class="prog">${PASOS.map(s => `<i class="${PASOS.indexOf(s) <= PASOS.indexOf(v.estado) ? 'on' : ''}"></i>`).join('')}</div>
      <div class="fila"><span class="av">${esc(iniciales(p.nombre))}</span><div style="flex:1;min-width:0"><b>${esc(p.nombre)}</b><div class="mut peq">${calif(p)} · ${esc(p.vehiculo || '')}</div></div><span class="placa">${esc(p.placa || '')}</span></div>
      <div class="tarjeta fila" style="padding:12px 14px"><div style="flex:1"><div class="mut peq">Código de seguridad</div><div class="codigo">${esc(v.codigo)}</div></div><div style="text-align:right"><div class="mut peq">Precio acordado</div><b style="font-size:22px">${q(v.precio_final)}</b><div class="mut peq">en efectivo</div></div></div>
      <div class="acciones3"><a href="tel:${esc(p.telefono || '')}">${ic('tel')}Llamar</a><a href="${compartir}" target="_blank" rel="noopener">${ic('compartir')}Compartir viaje</a><a class="sos" href="tel:110">${ic('alerta')}Emergencia 110</a></div>
      <p class="mut peq" id="comp">${v.estado === 'en_viaje' ? 'Su recorrido queda registrado como respaldo de seguridad.' : 'Su piloto ve su ubicación mientras lo espera, para encontrarlo más fácil.'}</p>
      <div id="err"></div>
      ${v.estado !== 'en_viaje' ? '<button class="btn borde peq" id="can">Cancelar viaje</button>' : ''}
    </div></div></div>${navP('viajar')}</section>`;
  const m = crearMapa($('#mapa'));
  let mp = null, my = null, yo = null;
  const o = [v.origen.lat, v.origen.lng], d = [v.destino.lat, v.destino.lng];
  if (m) { marcar(m, o, 'pin-o', 18); marcar(m, d, 'pin-d', 18); }
  const ruta = trazador(m);
  const llPil = x => { const u = x.piloto?.ubicacion; return u ? [u.lat, u.lng] : null; };
  const posPil = x => { const ll = llPil(x); if (!m || !ll) return; if (mp) mp.setLatLng(ll); else mp = marcar(m, ll, 'pin-p', 22); };
  // en camino: ruta del piloto al punto de partida; en viaje: desde donde va el pasajero (o el piloto) hasta el destino
  const actualizar = async x => {
    posPil(x);
    if (x.estado === 'aceptado') {
      const a = llPil(x); if (!a) return;
      const r = await ruta(a, o);
      const k = r ? r.km : kmEntre(a, o) * 1.3;
      $('#tit') && ($('#tit').textContent = k < .15 ? 'Su piloto está por llegar' : `Su piloto llega en ${r ? minutos(r) : enMin(Math.round(k / 25 * 60))}`);
    } else if (x.estado === 'en_viaje') {
      const a = yo || llPil(x) || o;
      const r = await ruta(a, d);
      if (r && $('#sub')) $('#sub').textContent = `${v.destino.txt} · faltan ${minutos(r)}`;
    } else await ruta(o, d);
  };
  encuadrar(m, [v.estado === 'en_viaje' ? null : o, d, llPil(v)]);
  actualizar(v);
  compartirUbicacion(v.id, ll => { yo = ll; if (!m) return; if (my) my.setLatLng(ll); else my = marcar(m, ll, 'pin-yo', 16); },
    e => { if ($('#comp')) $('#comp').textContent = e && e.code === 1 ? 'Permita la ubicación en el navegador para que su piloto lo encuentre más fácil.' : ''; });
  cada(5000, async () => {
    try { const j = await api('GET', '/api/viajes/' + v.id); const x = j.viaje;
      if (x.estado !== v.estado) { if (x.estado === 'llego') alertar(); if (x.estado === 'cancelado') toast('El piloto canceló el viaje. Puede pedir otro.', 5000); return render(); }
      actualizar(x);
    } catch {}
  });
  $('#can') && ($('#can').onclick = () => { if (!confirmar('¿Cancelar este viaje?')) return; conBoton($('#can'), async () => { try { await api('POST', `/api/viajes/${v.id}/cancelar`); toast('Viaje cancelado.'); render(); } catch (e) { errorEn($('#err'), e); } }); });
}
function confirmar(m) { try { return window.confirm(m); } catch { return true; } }

function vCalificar(v) {
  let n = 5;
  const p = v.piloto || {};
  app.innerHTML = `<section class="pant">${cab('Llegó a su destino')}<div class="scroll"><div class="sec col" style="padding-bottom:20px">
    <div style="text-align:center"><span class="av" style="width:72px;height:72px;font-size:22px;margin:0 auto 10px">${esc(iniciales(p.nombre))}</span><b style="font-size:17px">¿Cómo fue su viaje con ${esc(primerNombre(p.nombre))}?</b></div>
    <div class="estrellas" id="est">${[1, 2, 3, 4, 5].map(i => `<button data-n="${i}" class="on" aria-label="${i} estrellas"><svg viewBox="0 0 24 24">${I.estrella}</svg></button>`).join('')}</div>
    <textarea class="inp" id="com" maxlength="300" placeholder="Comentario (opcional)" style="height:84px;padding:12px 14px;resize:none"></textarea>
    <div class="tarjeta"><p class="etq">Resumen</p>
      <div class="linea"><span>${esc(v.origen.txt)} → ${esc(v.destino.txt)}</span><span>${TIPOS[v.tipo].n}</span></div>
      <div class="linea"><span>Forma de pago</span><span>Efectivo</span></div>
      <div class="linea total"><span>Total</span><span>${q(v.precio_final)}</span></div></div>
    <div id="err"></div>
    <button class="btn rojo" id="ok">Enviar calificación</button>
  </div></div>${navP('viajar')}</section>`;
  $('#est').onclick = e => { const b = e.target.closest('button'); if (!b) return; n = +b.dataset.n; $$('#est button').forEach(x => x.classList.toggle('on', +x.dataset.n <= n)); };
  $('#ok').onclick = () => conBoton($('#ok'), async () => { try { await api('POST', `/api/viajes/${v.id}/calificar`, { estrellas: n, comentario: $('#com').value.trim() || undefined }); S.pedido = null; toast('¡Gracias! Su calificación ayuda a mantener el servicio seguro.'); render(); } catch (e) { errorEn($('#err'), e); } });
}

const ESTADO_TXT = { completado: ['Completado', 'v'], cancelado: ['Cancelado', 'r'], sin_piloto: ['Sin piloto', 'g'], buscando: ['Buscando', 'a'], aceptado: ['En curso', 'a'], llego: ['En curso', 'a'], en_viaje: ['En curso', 'a'] };
const fecha = ts => new Date(ts).toLocaleString('es-GT', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
async function vHistorial() {
  const piloto = S.sesion.usuario.rol === 'piloto';
  app.innerHTML = `<section class="pant">${cab(piloto ? 'Viajes realizados' : 'Mis viajes')}<div class="scroll"><div class="sec" id="lista"><div class="cargando" style="padding:40px"><i></i></div></div></div>${piloto ? navC('ganancias') : navP('viajes')}</section>`;
  try {
    const j = await api('GET', '/api/viajes');
    $('#lista').innerHTML = j.viajes.length ? j.viajes.map(v => { const [t, c] = ESTADO_TXT[v.estado] || [v.estado, 'g']; return `<div class="viaje-h"><span class="ic">${ic(TIPOS[v.tipo].ic)}</span><div style="min-width:0"><b>${esc(v.origen_txt)} → ${esc(v.destino_txt)}</b><span class="mut peq">${fecha(v.creado)}${v.otro ? ' · ' + esc(v.otro) : ''}</span></div><div class="der"><b>${q(v.precio_final ?? v.oferta)}</b><div><span class="est ${c}">${t}</span></div></div></div>`; }).join('')
      : `<div class="vacio"><b>Todavía no hay viajes</b>${piloto ? 'Conéctese para recibir solicitudes.' : 'Cuando pida su primer viaje aparecerá aquí.'}</div>`;
  } catch (e) { errorEn($('#lista'), e); }
}

const sonidoOn = () => { try { return localStorage.getItem('gd.sonido') !== '0'; } catch { return true; } };
function vCuenta() {
  const u = S.sesion.usuario, piloto = u.rol === 'piloto';
  const sop = String(C.soporte || '').replace(/\D/g, '');
  app.innerHTML = `<section class="pant">${cab('Cuenta')}<div class="scroll"><div class="sec">
    <div class="tarjeta fila" style="margin-bottom:8px"><span class="av">${esc(iniciales(u.nombre))}</span><div style="flex:1;min-width:0"><b>${esc(u.nombre)}</b><div class="mut peq">${esc(u.telefono)} · ${piloto ? 'Piloto' : 'Pasajero'}</div></div>${piloto ? `<span class="est ${u.estado === 'activo' ? 'v' : 'a'}">${u.estado === 'activo' ? 'Activo' : 'En revisión'}</span>` : ''}</div>
    ${piloto ? `<div class="op"><span class="ic">${ic(TIPOS[u.tipo]?.ic || 'moto')}</span><span><b>${esc(u.vehiculo || '')}</b><small>Placa ${esc(u.placa || '')}</small></span></div><a class="op" href="#/historial">${'<span class="ic">' + ic('lista') + '</span>'}<span><b>Viajes realizados</b><small>Historial completo</small></span></a>` : ''}
    <p class="etq" style="margin-top:18px">Seguridad</p>
    <div class="op"><span class="ic">${ic('escudo')}</span><span><b>Código de seguridad</b><small>${piloto ? 'Pida el código de 4 números antes de iniciar cada viaje.' : 'Dé su código de 4 números solo al piloto asignado, al subir.'}</small></span></div>
    <div class="op"><span class="ic">${ic('compartir')}</span><span><b>Compartir el viaje</b><small>Durante el viaje puede enviar los datos del piloto a un familiar por WhatsApp.</small></span></div>
    <a class="op" href="tel:110"><span class="ic">${ic('alerta')}</span><span><b>Emergencia: PNC 110</b><small>Llame si se siente en peligro.</small></span></a>
    ${sop ? `<a class="op" href="https://wa.me/502${sop}" target="_blank" rel="noopener"><span class="ic">${ic('chat')}</span><span><b>Soporte GEA Drive</b><small>WhatsApp ${sop.slice(0, 4)}-${sop.slice(4)}</small></span></a>` : ''}
    <p class="etq" style="margin-top:18px">Preferencias</p>
    <button class="op" id="avi"><span class="ic">${ic('alerta')}</span><span><b>Notificaciones</b><small id="aviT"></small></span></button>
    <button class="op" id="son"><span class="ic">${ic('sonido')}</span><span><b>Sonido al abrir la app</b><small id="sonT">${sonidoOn() ? 'Activado · toque para silenciar' : 'Silenciado · toque para activar'}</small></span></button>
    <button class="op" id="salir" style="margin-bottom:20px"><span class="ic">${ic('salir')}</span><span><b>Salir</b><small>Cerrar sesión en este teléfono</small></span></button>
  </div></div>${piloto ? navC('cuenta') : navP('cuenta')}</section>`;
  $('#salir').onclick = () => { if (confirmar('¿Cerrar sesión?')) cerrarSesion(); };
  const textoAvisos = () => ({ granted: 'Activadas · toque para enviar una prueba', default: 'Desactivadas · toque para activarlas', denied: 'Bloqueadas en este teléfono · toque para ver cómo activarlas', no: 'Instale GEA Drive como app para recibirlas' })[avisosEstado()] || '';
  $('#aviT').textContent = textoAvisos();
  $('#avi').onclick = () => conBoton($('#avi'), async () => {
    const e = avisosEstado();
    if (e === 'no') { location.href = 'instalar/'; return; }
    if (e === 'denied') { toast('Abra Ajustes del teléfono → Aplicaciones → GEA Drive (o Chrome) → Notificaciones, y actívelas.', 7000); return; }
    const r = await activarAvisos(true);
    if (r === 'granted') { try { const j = await api('POST', '/api/push/prueba'); toast(j.enviados ? 'Prueba enviada. Debe llegarle en unos segundos.' : 'No se pudo entregar la prueba. Intente de nuevo.', 4500); } catch (er) { toast(er.message); } }
    else if (r === 'error') toast('No se pudieron activar. Revise su conexión e intente de nuevo.');
    $('#aviT').textContent = textoAvisos();
  });
  $('#son').onclick = () => { const on = !sonidoOn(); try { localStorage.setItem('gd.sonido', on ? '1' : '0'); } catch {} $('#sonT').textContent = on ? 'Activado · toque para silenciar' : 'Silenciado · toque para activar'; if (on) { try { const a = new Audio('sonido-inicio.mp3'); a.volume = .8; a.play().catch(() => {}); } catch {} } };
}

/* ---------- piloto ---------- */
async function vPiloto() {
  app.innerHTML = `<section class="pant"><div class="cargando"><i></i></div>${navC('piloto')}</section>`;
  let yo; try { yo = await api('GET', '/api/yo'); } catch (e) { return vFalla(e, navC('piloto')); }
  S.sesion.usuario = yo.usuario; guardar('geadrive.sesion', S.sesion);
  const u = yo.usuario;
  if (u.estado === 'pendiente') {
    app.innerHTML = `<section class="pant">${cab('Registro en revisión')}<div class="scroll"><div class="sec col">
      <div class="tarjeta"><b>Gracias, ${esc(primerNombre(u.nombre))}.</b><p class="mut" style="margin-top:6px">GEA Drive revisará en persona sus documentos y su vehículo. Le avisaremos por WhatsApp cuando su cuenta esté activa.</p></div>
      <div class="tarjeta"><p class="etq">Lleve a la revisión</p>${['DPI vigente', 'Licencia de conducir vigente', 'Tarjeta de circulación del vehículo', 'Su vehículo en buen estado'].map(t => `<div class="linea"><span>${t}</span>${ic('check')}</div>`).join('')}</div>
      ${avisosEstado() === 'granted' ? '<p class="mut peq" style="text-align:center">Le enviaremos una notificación cuando su cuenta esté aprobada.</p>' : avisosEstado() === 'default' ? '<button class="btn rojo" id="av">Avisarme cuando me aprueben</button>' : ''}
      <button class="btn borde" id="re">Revisar si ya fue aprobada</button>
    </div></div>${navC('piloto')}</section>`;
    $('#re').onclick = () => conBoton($('#re'), async () => { await vPiloto(); });
    $('#av') && ($('#av').onclick = () => conBoton($('#av'), async () => { const r = await activarAvisos(true); toast(r === 'granted' ? 'Listo. Le avisaremos por notificación.' : 'No se activaron las notificaciones. Puede hacerlo en Cuenta.', 4500); vPiloto(); }));
    return;
  }
  let j; try { j = await api('GET', '/api/viaje/actual'); } catch (e) { return vFalla(e, navC('piloto')); }
  if (j.viaje) { iniciarGeo(); return vViajePil(j.viaje); }
  S.online = !!u.online;
  if (S.online) iniciarGeo(); else detenerGeo();
  app.innerHTML = `<section class="pant">${cab('Modo piloto')}<div class="scroll"><div class="sec col" style="padding-bottom:20px">
    <div class="conectar"><div><b id="estT">${S.online ? 'Conectado' : 'Desconectado'}</b><div class="mut peq" id="estS">${S.online ? 'Recibiendo solicitudes cercanas' : 'Conéctese para recibir viajes'}</div></div><button class="big-sw ${S.online ? 'on' : ''}" id="sw" aria-label="Conectarse" aria-pressed="${S.online}"></button></div>
    <div class="kpis" id="kp"><div class="kpi"><small>Hoy</small><b>—</b></div><div class="kpi"><small>Viajes</small><b>—</b></div><div class="kpi"><small>Calificación</small><b>—</b></div></div>
    <div id="sol" class="col"></div>
  </div></div>${navC('piloto')}</section>`;
  api('GET', '/api/piloto/resumen').then(r => { $('#kp') && ($('#kp').innerHTML = `<div class="kpi"><small>Hoy (neto)</small><b>${q(r.hoy.neto)}</b></div><div class="kpi"><small>Viajes hoy</small><b>${r.hoy.viajes}</b></div><div class="kpi"><small>Calificación</small><b>${r.calificacion ? r.calificacion.toFixed(1) : '—'}</b></div>`); }).catch(() => {});
  const pintar = async () => {
    const caja = $('#sol'); if (!caja) return;
    if (!S.online) { caja.dataset.h = ''; caja.innerHTML = '<div class="tarjeta mut peq" style="text-align:center">Sin solicitudes mientras esté desconectado.</div>'; return; }
    let r; try { r = await api('GET', '/api/piloto/solicitudes'); } catch (e) { if (e.codigo !== 'red') caja.innerHTML = `<div class="error">${esc(e.message)}</div>`; return; }
    if (r.ocupado) return render();
    const aviso = r.con_ubicacion ? '' : '<p class="mut peq">Active su ubicación para ver primero las solicitudes más cercanas.</p>';
    if (!r.solicitudes.length) { const h = aviso + '<div class="buscando"><span class="pulso"></span>Esperando solicitudes cerca de usted…</div>'; if (caja.dataset.h !== h) { caja.dataset.h = h; caja.innerHTML = h; } return; }
    let nuevas = 0;
    const html = r.solicitudes.map(s => {
      if (!S.vistos.has(s.id)) { nuevas++; S.vistos.add(s.id); }
      const ofrecido = s.mi_oferta && s.mi_oferta.estado === 'pendiente';
      return `<div class="solicitud" data-id="${s.id}">
        <div class="fila"><div style="flex:1;min-width:0"><b>${esc(s.pasajero)}</b><div class="peq gris">${s.km_a_origen != null ? `A ${s.km_a_origen} km de usted · ` : ''}viaje de ${s.distancia_km} km</div></div><div class="of">${q(s.oferta)}</div></div>
        <div class="ruta-res"><span><i class="punto" style="background:#141517"></i>${esc(s.origen.txt)}</span><span><i class="punto" style="background:#B3201F;border-radius:3px"></i>${esc(s.destino.txt)}</span></div>
        ${ofrecido ? `<div class="buscando" style="background:#E4E7EA;color:#141517"><span class="pulso"></span>Ofreció ${q(s.mi_oferta.monto)}. Esperando al pasajero…</div>` : `
        <div><div class="peq gris" style="margin-bottom:6px;font-weight:600">Contraoferta</div><div class="contra">${[2, 5, 10].map(x => `<button data-m="${s.oferta + x}">${q(s.oferta + x)}</button>`).join('')}</div></div>
        <button class="btn rojo peq" data-m="${s.oferta}">Aceptar ${q(s.oferta)}</button>`}
        <a class="btn borde peq" href="${navegarA(s.origen.lat, s.origen.lng)}" target="_blank" rel="noopener">${ic('navegar')}Ver punto de partida en Google Maps</a>
      </div>`;
    }).join('');
    if (caja.dataset.h === aviso + html) return;
    caja.dataset.h = aviso + html; caja.innerHTML = aviso + html;
    if (nuevas) alertar();
    $$('[data-m]', caja).forEach(b => b.onclick = () => conBoton(b, async () => {
      const id = b.closest('.solicitud').dataset.id;
      try { await api('POST', `/api/viajes/${id}/ofertar`, { monto: +b.dataset.m }); toast(`Oferta de ${q(+b.dataset.m)} enviada.`); } catch (e) { toast(e.message, 4500); } caja.dataset.h = ''; pintar();
    }));
  };
  pintar();
  cada(5000, async () => { await pintar(); });
  $('#sw').onclick = () => conBoton($('#sw'), async () => {
    const quiere = !S.online, b = { online: quiere };
    if (quiere) { try { const p = await ubicacionActual(); b.lat = p[0]; b.lng = p[1]; S.ultimaUbic = p; } catch (e) { toast(e.message + ' Igual verá las solicitudes, sin distancia.', 5000); } }
    try { await api('POST', '/api/piloto/estado', b); S.online = quiere; quiere ? iniciarGeo() : detenerGeo(); vPiloto(); } catch (e) { toast(e.message); return; }
    if (quiere && avisosEstado() === 'default') activarAvisos(true).then(r => { if (r === 'granted') toast('Listo: le avisaremos de nuevas solicitudes aunque la app esté cerrada.', 4500); });
  });
}

function vViajePil(v) {
  const pa = v.pasajero || {};
  const titulo = { aceptado: 'Vaya al punto de partida', llego: 'Pida el código al pasajero', en_viaje: 'Lleve al pasajero a su destino' }[v.estado];
  const destinoNav = v.estado === 'en_viaje' ? v.destino : v.origen;
  app.innerHTML = `<section class="pant">
    <div class="mapa-caja mapa-medio" id="mapa"><div class="mapa-sup"><div class="estado-viaje">${ic('volante')}<div><b>${titulo}</b><span class="peq" style="color:#5C5F63">${esc(v.estado === 'en_viaje' ? v.destino.txt : v.origen.txt)}<span id="eta"></span></span></div></div></div></div>
    <div class="hoja"><div class="asa"></div><div class="scroll"><div class="sec col">
      <div class="prog">${PASOS.map(s => `<i class="${PASOS.indexOf(s) <= PASOS.indexOf(v.estado) ? 'on' : ''}"></i>`).join('')}</div>
      <div class="fila"><span class="av">${esc(iniciales(pa.nombre))}</span><div style="flex:1;min-width:0"><b>${esc(pa.nombre)}</b><div class="mut peq">${TIPOS[v.tipo].n} · ${v.distancia_km} km</div></div><div class="monto-of">${q(v.precio_final)}<small>cobrar en efectivo</small></div></div>
      <div class="ruta-res"><span><i class="punto" style="background:#F7F8F9"></i>${esc(v.origen.txt)}</span><span><i class="punto" style="background:var(--rojo2);border-radius:3px"></i>${esc(v.destino.txt)}</span></div>
      <a class="btn claro" href="${navegarA(destinoNav.lat, destinoNav.lng)}" target="_blank" rel="noopener">${ic('navegar')}${v.estado === 'en_viaje' ? 'Navegar al destino' : 'Navegar al punto de partida'}</a>
      ${v.estado === 'aceptado' ? '<button class="btn rojo" id="llegue">Ya llegué</button>' : ''}
      ${v.estado === 'llego' || v.estado === 'aceptado' ? `<div ${v.estado === 'aceptado' ? 'hidden' : ''} id="cod" class="col"><label class="l" for="c" style="margin:0">Código de 4 números del pasajero</label><input class="inp pin" id="c" inputmode="numeric" maxlength="4" autocomplete="off"><button class="btn rojo" id="ini">Iniciar viaje</button></div>` : ''}
      ${v.estado === 'en_viaje' ? '<button class="btn verde" id="fin">Terminar viaje</button>' : ''}
      <div id="err"></div>
      <div class="acciones3"><a href="tel:${esc(pa.telefono || '')}">${ic('tel')}Llamar</a><a href="https://wa.me/502${esc(pa.telefono || '')}" target="_blank" rel="noopener">${ic('chat')}WhatsApp</a><a class="sos" href="tel:110">${ic('alerta')}Emergencia 110</a></div>
      ${v.estado !== 'en_viaje' ? '<button class="btn borde peq" id="can">Cancelar viaje</button>' : ''}
    </div></div></div>${navC('piloto')}</section>`;
  const m = crearMapa($('#mapa'));
  const o = [v.origen.lat, v.origen.lng], d = [v.destino.lat, v.destino.lng];
  if (m) { marcar(m, o, 'pin-o', 18); marcar(m, d, 'pin-d', 18); window._marcaYo = S.ultimaUbic ? marcar(m, S.ultimaUbic, 'pin-p', 22) : null; encuadrar(m, [v.estado === 'en_viaje' ? null : o, d, S.ultimaUbic]); }
  // pasajero en vivo (solo mientras espera) y ruta por calles desde la posición del piloto
  let mpa = null;
  const posPas = x => { const u = x.pasajero?.ubicacion; if (!m || !u) return; const ll = [u.lat, u.lng]; if (mpa) mpa.setLatLng(ll); else mpa = marcar(m, ll, 'pin-yo', 16); };
  const ruta = trazador(m), meta = v.estado === 'en_viaje' ? d : o;
  const recalcular = async ll => {
    const a = ll || S.ultimaUbic; if (!a) { if (v.estado === 'en_viaje') ruta(o, d); return; }
    if (!window._marcaYo && m) window._marcaYo = marcar(m, a, 'pin-p', 22);
    const r = await ruta(a, meta);
    if (r && $('#eta')) $('#eta').textContent = ` · ${r.km.toFixed(1)} km, ${minutos(r)}`;
  };
  if (v.estado === 'llego') ruta(o, d); else { S.alMover = recalcular; recalcular(); }
  // aunque el piloto esté detenido, su posición se reporta cada 15 s mientras dure el viaje (respaldo del recorrido)
  const reportar = () => { if (S.ultimaUbic && Date.now() - S.ultimoEnvio > 14000) { S.ultimoEnvio = Date.now(); api('POST', '/api/piloto/estado', { lat: S.ultimaUbic[0], lng: S.ultimaUbic[1] }).catch(() => {}); } };
  S.ultimoEnvio = 0; reportar(); cada(15000, reportar);
  posPas(v);
  const paso = (estado, extra = {}) => api('POST', `/api/viajes/${v.id}/estado`, { estado, ...extra });
  $('#llegue') && ($('#llegue').onclick = () => conBoton($('#llegue'), async () => { try { const j = await paso('llego'); vViajePil(j.viaje); } catch (e) { errorEn($('#err'), e); } }));
  $('#ini') && ($('#ini').onclick = () => conBoton($('#ini'), async () => { try { const j = await paso('en_viaje', { codigo: $('#c').value }); vViajePil(j.viaje); } catch (e) { errorEn($('#err'), e); } }));
  $('#fin') && ($('#fin').onclick = () => { if (!confirmar(`¿Terminar el viaje? Cobre ${q(v.precio_final)} en efectivo.`)) return; conBoton($('#fin'), async () => { try { await paso('completado'); toast(`Viaje terminado. Cobre ${q(v.precio_final)} en efectivo.`, 6000); render(); } catch (e) { errorEn($('#err'), e); } }); });
  $('#can') && ($('#can').onclick = () => { if (!confirmar('¿Cancelar este viaje? Úselo solo si no puede llegar o el pasajero no aparece.')) return; conBoton($('#can'), async () => { try { await api('POST', `/api/viajes/${v.id}/cancelar`); toast('Viaje cancelado.'); render(); } catch (e) { errorEn($('#err'), e); } }); });
  cada(6000, async () => { try { const j = await api('GET', '/api/viajes/' + v.id); if (j.viaje.estado !== v.estado && j.viaje.estado === 'cancelado') { toast('El pasajero canceló el viaje.', 5000); alertar(); return render(); } posPas(j.viaje); } catch {} });
}

async function vGanancias() {
  app.innerHTML = `<section class="pant">${cab('Ganancias')}<div class="scroll"><div class="sec col" id="g" style="padding-bottom:20px"><div class="cargando" style="padding:40px"><i></i></div></div></div>${navC('ganancias')}</section>`;
  try {
    const r = await api('GET', '/api/piloto/resumen');
    const max = Math.max(1, ...r.por_dia.map(d => d.total));
    const dias = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
    $('#g').innerHTML = `
      <div class="tarjeta"><div class="mut peq">Últimos 7 días (neto para usted)</div><b style="font-size:34px;font-weight:800">${q(r.semana.neto)}</b><div class="mut peq">${r.semana.viajes} ${r.semana.viajes === 1 ? "viaje completado" : "viajes completados"}</div>
        <div class="barras">${r.por_dia.map((d, i) => `<div class="${i === 6 ? 'hoy' : ''}"><i style="height:${Math.round(d.total / max * 100)}%" title="${q(d.total)}"></i><small>${dias[new Date(d.dia + 6 * 3600e3).getUTCDay()]}</small></div>`).join('')}</div></div>
      <div class="tarjeta"><p class="etq">Detalle de la semana</p>
        <div class="linea"><span>Cobrado a pasajeros</span><b>${q(r.semana.cobrado)}</b></div>
        <div class="linea"><span>Comisión GEA Drive (${r.comision_pct} %)</span><b style="color:#ff8a80">−${q(r.semana.comision)}</b></div>
        <div class="linea total"><span>Para usted</span><span>${q(r.semana.neto)}</span></div></div>
      <div class="tarjeta"><p class="etq">Hoy</p>
        <div class="linea"><span>Viajes</span><b>${r.hoy.viajes}</b></div><div class="linea"><span>Cobrado</span><b>${q(r.hoy.cobrado)}</b></div><div class="linea"><span>Comisión</span><b>${q(r.hoy.comision)}</b></div></div>
      ${r.cuenta ? `<div class="tarjeta"><p class="etq">Su cuenta con GEA Drive</p>
        <div class="linea"><span>Comisión de todos sus viajes</span><b>${q(r.cuenta.generada)}</b></div>
        <div class="linea"><span>Usted ya pagó</span><b>${q(r.cuenta.pagada)}</b></div>
        <div class="linea total"><span>${r.cuenta.pendiente > 0 ? 'Pendiente de pagar' : 'Está al día'}</span><span style="color:${r.cuenta.pendiente > 0 ? '#f1c25a' : '#5fd39a'}">${q(Math.max(0, r.cuenta.pendiente))}</span></div>
        ${r.cuenta.ultimo_pago ? `<div class="mut peq" style="margin-top:6px">Último pago: ${new Date(r.cuenta.ultimo_pago).toLocaleDateString('es-GT', { day: 'numeric', month: 'long' })}</div>` : ''}</div>` : ''}
      <a class="btn borde" href="#/historial">Ver viajes realizados</a>`;
  } catch (e) { errorEn($('#g'), e); }
}

/* ---------- enrutador ---------- */
function ruta() { return location.hash.replace(/^#\/?/, ''); }
function render() {
  limpiar(); window._marcaYo = null;
  const r = ruta(), u = S.sesion?.usuario;
  if (!u) {
    if (!API && r) return vConfiguracion();
    if (r === 'entrar') return vEntrar();
    if (r === 'registro/pasajero') return vRegistro('pasajero');
    if (r === 'registro/piloto') return vRegistro('piloto');
    return vBienvenida();
  }
  if (u.rol === 'piloto') {
    if (r === 'ganancias') return vGanancias();
    if (r === 'historial') return vHistorial();
    if (r === 'cuenta') return vCuenta();
    if (r !== 'piloto') { history.replaceState(null, '', '#/piloto'); }
    return vPiloto();
  }
  if (r === 'viajes') return vHistorial();
  if (r === 'cuenta') return vCuenta();
  if (r !== 'viajar') history.replaceState(null, '', '#/viajar');
  return vViajar();
}
window.addEventListener('hashchange', render);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.sesion && ['viajar', 'piloto'].includes(ruta())) render(); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
// Tarifas y WhatsApp de soporte vienen del panel de administración; si no hay conexión se usan los últimos conocidos
function aplicarAjustes(a) { if (!a) return; if (a.tarifas) TARIFAS = a.tarifas; if (typeof a.soporte === 'string') C.soporte = a.soporte; }
aplicarAjustes(leer('geadrive.ajustes'));
if (API) fetch(API + '/api/ajustes').then(r => r.json()).then(a => { if (a && a.ok) { aplicarAjustes(a); guardar('geadrive.ajustes', { tarifas: a.tarifas, soporte: a.soporte }); } }).catch(() => {});
if (S.sesion && avisosEstado() === 'granted') activarAvisos(false);
render();
})();

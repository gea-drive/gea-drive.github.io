/* GEAdrive · app web (pasajero y piloto) */
(() => {
'use strict';
const C = window.GEA_DRIVE || {};
const VERSION_APP = '6.1.0.8';   // sube 0.1 en cada actualización
const API = String(C.api || '').replace(/\/+$/, '');
// Centro del mapa cuando aún no hay GPS: la última ubicación del teléfono (sirve en cualquier ciudad)
let ultimaGuardada = null;
try { const u = JSON.parse(localStorage.getItem('geadrive.ubic'))?.ll; if (Array.isArray(u) && u.every(Number.isFinite)) ultimaGuardada = u; } catch {}
const CENTRO = ultimaGuardada || C.centro || [14.5372, -91.6776];
let TARIFAS = C.tarifas || { moto: { minimo: 10, incluye_km: 3, paso: 5, cada_km: 3 }, mototaxi: { minimo: 10, incluye_km: 3, paso: 5, cada_km: 3 }, auto: { minimo: 20, incluye_km: 3, paso: 5, cada_km: 2 } };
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
if (location.hostname === '127.0.0.1') window.__S = S;   // solo en las pruebas locales

/* ---------- registro de errores: Firebase Crashlytics (app) y servidor ---------- */
const erroresVistos = new Set();
function reportarError(msg, donde) {
  const t = String(msg || '').slice(0, 300);
  if (!t || /ResizeObserver|Script error|Failed to fetch|NetworkError|Load failed|AbortError|cancel/i.test(t)) return;
  if (erroresVistos.size >= 5 || erroresVistos.has(t)) return;
  erroresVistos.add(t);
  try { window.GEAnativo && GEAnativo.error && GEAnativo.error(`${t} @ ${donde || ''} · v${VERSION_APP}`); } catch {}
  try { if (API) fetch(API + '/api/errores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true, body: JSON.stringify({ m: t, d: String(donde || '').slice(0, 200), v: VERSION_APP, r: location.hash.slice(0, 60), a: /GEAdriveApp/.test(navigator.userAgent) ? 'app' : 'web' }) }).catch(() => {}); } catch {}
}
window.addEventListener('error', e => reportarError(e.message, `${String(e.filename || '').split('/').pop()}:${e.lineno}`));
window.addEventListener('unhandledrejection', e => reportarError(e.reason && (e.reason.message || e.reason), 'promesa'));

/* ---------- íconos ---------- */
const I = {
  atras: '<path d="M15 18l-6-6 6-6"/>',
  // vehículos en línea (dibujos propios, un solo color)
  moto: '<g fill="none" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.2" cy="16.2" r="3.1"/><circle cx="18.8" cy="16.2" r="3.1"/><path d="M5.2 16.2l3.4-3.4h5.2"/><path d="M13.8 12.8l-1.4-2.6h-3.7c-.8 0-1.3.3-1.8.9"/><path d="M16.4 8l2.4 8.2"/><path d="M14.6 7.4h3.4"/><path d="M12.6 10.2l3.4-1.2"/><path d="M10 14.2h3.6v2H10z"/></g>',
  mototaxi: '<g fill="none" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round"><path d="M3.6 9V7.4c0-1.1.9-1.8 2-1.8h7.2c1.2 0 2.2.7 2.7 1.8L16 9z"/><path d="M4.4 9v6.8M13.2 9v6.8"/><path d="M15.6 9l1.2 3.6h1.6c1 0 1.7.3 2.1 1.1l.5 1c.1.3.1.6.1 1H19"/><path d="M6.8 12.6h4.4"/><path d="M4.4 15.8h1.2M9.6 15.8h5.6"/><circle cx="7.6" cy="16.3" r="2"/><circle cx="17.7" cy="16.9" r="1.6"/></g>',
  auto: '<g fill="none" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round"><path d="M5.1 16H3.7a.7.7 0 0 1-.7-.7v-2.7c0-.6.4-1.1 1-1.3l3-.9 2.2-3.1c.4-.6 1-.9 1.7-.9h4.2c.7 0 1.3.3 1.7.9l2 2.9 1.4.4c.7.2 1.1.7 1.1 1.4v3.3a.7.7 0 0 1-.7.7h-1.5"/><path d="M8.9 16h6.2"/><circle cx="7" cy="16.1" r="1.9"/><circle cx="17" cy="16.1" r="1.9"/><path d="M9.6 10.6l1.5-2.5h3.6l1.7 2.5z"/><path d="M12.8 8.1v2.5"/><path d="M20.6 12.6h.4M3 12.6h.4"/></g>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  mira: '<path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7z" fill="#D73A2E" stroke="#fff" stroke-width="1.6"/><circle cx="12" cy="9" r="2.6" fill="#fff" stroke="none"/>',
  gps: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  tel: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  compartir: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>',
  escudo: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  alerta: '<path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17.5v.5"/>',
  cerrar: '<path d="M6 6l12 12M18 6L6 18"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  micno: '<path d="M3 3l18 18M9 9v2a3 3 0 0 0 5 2.2M15 10V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11.5 5.3M19 11a7 7 0 0 1-.6 2.8M12 18v3"/>',
  enviar: '<path d="M4 12l16-8-6 16-3-7z"/>',
  idea: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
  lista: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  usuario: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
  sonido: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  volante: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 14.5V21M9.6 11.2L3.5 9.5M14.4 11.2l6.1-1.7"/>',
  dinero: '<path d="M12 2v20M17 6.5C17 4.6 14.8 3.5 12 3.5S7 4.6 7 6.5 9.2 9.5 12 10s5 1.6 5 3.5-2.2 3-5 3-5-1.1-5-3"/>',
  bandera: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  navegar: '<path d="M3 11l18-8-8 18-2-8z"/>',
  casa: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  rostro: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 15.5a3.8 3.8 0 0 0 5 0"/>',
  cuadricula: '<circle cx="6" cy="6" r="1.4"/><circle cx="12" cy="6" r="1.4"/><circle cx="18" cy="6" r="1.4"/><circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/><circle cx="6" cy="18" r="1.4"/><circle cx="12" cy="18" r="1.4"/><circle cx="18" cy="18" r="1.4"/>',
  recibo: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  sobre: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  familia: '<circle cx="8" cy="6" r="2.2"/><circle cx="17" cy="9" r="1.8"/><path d="M5 21v-7a3 3 0 0 1 6 0v7M14.5 21v-5a2.5 2.5 0 0 1 5 0v5"/>',
  grupo: '<circle cx="12" cy="7" r="2.6"/><circle cx="5.5" cy="10" r="2"/><circle cx="18.5" cy="10" r="2"/><path d="M7.5 20v-3a4.5 4.5 0 0 1 9 0v3M2.5 18.5v-1.5a3 3 0 0 1 3-3M21.5 18.5v-1.5a3 3 0 0 0-3-3"/>',
  maletin: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  trofeo: '<path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 14v4M8 20h8"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  candado: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  brillo: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>',
  accesib: '<circle cx="12" cy="4.5" r="1.8"/><path d="M5 8.5l7 1.5 7-1.5M12 10v5M8.5 21l3.5-6 3.5 6"/>',
  etiqueta: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>',
  celular: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  chat: '<path d="M4 5h16v11H8l-4 4z"/>',
  salir: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  estrella: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  efectivo: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  lupa: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  campana: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7h.1a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  ayuda: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 .5c0 1.7-2.5 2-2.5 3.5M12 17h.01"/>',
  huella: '<path d="M7 11a5 5 0 0 1 10 0v2M12 11v4a6 6 0 0 1-1.5 4M9 13a3 3 0 0 1 0 0v1a8 8 0 0 1-2 5M15 13v2a8 8 0 0 1-1 4M4.5 9A8 8 0 0 1 19.5 9M19 13v1"/>',
  camara: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  derecha: '<path d="M9 6l6 6-6 6"/>',
  descargar: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  reloj2: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  porcentaje: '<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  regalo: '<rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v8h14v-8M12 8v13M12 8C10 4 6 4 6.5 6.5S10 8 12 8zM12 8c2-4 6-4 5.5-1.5S14 8 12 8z"/>',
  billetera: '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4z"/><path d="M4 7l11-3v3M16 13h2"/>'
};
const ic = n => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
// moto, mototaxi y auto usan sus ilustraciones (vehiculos/*.webp); true = la imagen mira a la izquierda (el mapa las voltea según el rumbo)
const VEH_IMG = { moto: false, mototaxi: true, auto: true };
const icV = n => n in VEH_IMG ? `<img class="vimg${VEH_IMG[n] ? ' f-izq' : ''}" src="vehiculos/${n}.webp?v=1" alt="" draggable="false" decoding="async">` : `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
// vehículos con servicio activo (los define el panel); para arrancar, solo mototaxi
let TIPOS_ON = ['mototaxi'];
const tiposOn = () => Object.entries(TIPOS).filter(([k]) => TIPOS_ON.includes(k));
const TIPOS = { mototaxi: { n: 'Mototaxi', d: 'Hasta 3', ic: 'mototaxi' }, moto: { n: 'Moto', d: '1 pasajero', ic: 'moto' }, auto: { n: 'Auto', d: 'Hasta 4', ic: 'auto' } };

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
  // con poca señal: tiempo máximo por intento y un reintento automático en las consultas
  let r;
  for (let intento = 0; ; intento++) {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), metodo === 'GET' ? 15000 : 25000);
    try { r = await fetch(API + ruta, { method: metodo, headers: h, body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: ctrl.signal }); clearTimeout(t); senal(true); break; }
    catch { clearTimeout(t);
      if (metodo === 'GET' && intento < 1) { await new Promise(ok => setTimeout(ok, 1500)); continue; }
      senal(false); throw new ErrorApi(navigator.onLine === false ? 'Sin internet. Revise sus datos o wifi e intente de nuevo.' : 'Señal débil: no se pudo conectar. Intente de nuevo en un momento.', 'red', 0); }
  }
  let j = {}; try { j = await r.json(); } catch {}
  if (r.status === 401 && j.codigo === 'sesion') { cerrarSesion(false); toast('Su sesión terminó. Entre de nuevo.'); throw new ErrorApi(j.error, 'sesion', 401); }
  if (r.status === 403 && j.codigo === 'cuenta') { cerrarSesion(false); toast(j.error, 5000); throw new ErrorApi(j.error, 'cuenta', 403); }
  if (!r.ok || j.ok === false) throw new ErrorApi(j.error || 'Algo salió mal. Intente de nuevo.', j.codigo, r.status);
  return j;
}
// aviso discreto arriba cuando no hay internet o la señal es muy débil
let senalMala = 0;
function senal(bien) {
  senalMala = bien ? 0 : senalMala + 1;
  let b = document.getElementById('sin-senal');
  const mostrar = navigator.onLine === false || senalMala >= 2;
  if (mostrar && !b) { b = document.createElement('div'); b.id = 'sin-senal'; b.setAttribute('role', 'status'); document.body.append(b); }
  if (b) { b.textContent = navigator.onLine === false ? 'Sin internet · reintentando…' : 'Señal débil · reintentando…'; b.hidden = !mostrar; }
}
addEventListener('online', () => senal(true)); addEventListener('offline', () => senal(false));
function cerrarSesion(avisar = true) {
  if (avisar && S.sesion) { const ses = S.sesion; quitarAvisos().finally(() => { if (S.sesion === ses || !S.sesion) fetch(API + '/api/salir', { method: 'POST', headers: { Authorization: 'Bearer ' + ses.token } }).catch(() => {}); }); }
  sessionStorage.removeItem('gd.elegirModo');
  detenerGeo(); cerrarVivo(); S.sesion = null; S.pedido = null; guardar('geadrive.sesion', null); guardar('geadrive.fondo', null);
  location.hash = '#/'; render();
}
function guardarSesion(token, usuario) { if (!S.sesion) sessionStorage.setItem('gd.elegirModo', '1'); const otro = !S.sesion || S.sesion.token !== token; S.sesion = { token, usuario }; guardar('geadrive.sesion', S.sesion); setTimeout(registrarFcm, 1500); setTimeout(cargarMiRostro, 400); try { window.GEAnativo && GEAnativo.usuario && GEAnativo.usuario(usuario.id); } catch {} if (otro) { cerrarVivo(); setTimeout(conectarVivo, 300); } }
// App Android nativa: registra este teléfono para recibir avisos y llamadas aunque la app esté cerrada
async function registrarFcm(intento = 0) {
  try {
    if (!S.sesion || !window.GEAnativo || !GEAnativo.fcmToken) return;
    const t = GEAnativo.fcmToken();
    if (!t) { if (intento < 6) setTimeout(() => registrarFcm(intento + 1), 5000); return; }
    await api('POST', '/api/fcm/registrar', { token: t });
  } catch {}
}

/* ---------- temporizadores por pantalla ---------- */
let tareas = [], mapas = [];
function limpiar() { tareas.forEach(t => clearInterval(t)); tareas = []; oyentesPantalla.forEach(f => VIVO.oyentes.delete(f)); oyentesPantalla = []; detenerCompartir(); S.alMover = null; mapas.forEach(m => { try { m.remove(); } catch {} }); mapas = []; }
// cada(ms, fn, lento): repite fn cada ms; si hay conexión en vivo, solo cada «lento» ms (los avisos llegan al instante)
function cada(ms, fn, lento) { let ult = Date.now(); const id = setInterval(() => { if (document.hidden) return; if (lento && enVivo() && Date.now() - ult < lento) return; ult = Date.now(); fn(); }, ms); tareas.push(id); return id; }

/* ---------- tiempo real (WebSocket con el servidor): avisos al instante; si se corta, siguen las consultas normales ---------- */
const VIVO = { ws: null, abierto: false, intentos: 0, t: 0, ping: 0, oyentes: new Set() };
let oyentesPantalla = [];
const enVivo = () => VIVO.abierto;
async function conectarVivo() {
  if (!API || !S.sesion || VIVO.ws || VIVO.pidiendo || document.hidden || typeof WebSocket !== 'function') return;
  // boleto de un solo uso (60 s): la sesión nunca viaja en la dirección de la conexión
  VIVO.pidiendo = true;
  let boleto = null; try { boleto = (await api('POST', '/api/vivo/boleto')).boleto; } catch {}
  VIVO.pidiendo = false;
  if (!S.sesion || VIVO.ws) return;
  if (!boleto) { clearTimeout(VIVO.t); VIVO.t = setTimeout(conectarVivo, Math.min(30000, 1500 * 2 ** VIVO.intentos++)); return; }
  let ws;
  try { ws = new WebSocket(API.replace(/^http/, 'ws') + '/api/vivo?boleto=' + encodeURIComponent(boleto)); } catch { return; }
  VIVO.ws = ws;
  ws.onopen = () => { if (VIVO.ws !== ws) return; VIVO.abierto = true; VIVO.intentos = 0; clearInterval(VIVO.ping); VIVO.ping = setInterval(() => { try { ws.send('ping'); } catch {} }, 25000); avisarVivo({ t: 'conectado' }); };
  ws.onmessage = e => { if (e.data === 'pong') return; let m; try { m = JSON.parse(e.data); } catch { return; } avisarVivo(m); };
  ws.onclose = () => {
    if (VIVO.ws !== ws) return;
    clearInterval(VIVO.ping); VIVO.ws = null; VIVO.abierto = false;
    if (!S.sesion) return;
    clearTimeout(VIVO.t); VIVO.t = setTimeout(conectarVivo, Math.min(30000, 1500 * 2 ** VIVO.intentos++));
  };
  ws.onerror = () => {};
}
function cerrarVivo() { clearTimeout(VIVO.t); clearInterval(VIVO.ping); const ws = VIVO.ws; VIVO.ws = null; VIVO.abierto = false; try { ws && ws.close(1000); } catch {} }
function avisarVivo(m) { VIVO.oyentes.forEach(f => { try { f(m); } catch {} }); }
function alVivo(f) { VIVO.oyentes.add(f); oyentesPantalla.push(f); }
function enviarVivo(m) { if (!VIVO.abierto) return false; try { VIVO.ws.send(JSON.stringify(m)); return true; } catch { return false; } }
// ubicación propia durante el viaje: va directo a la otra persona (si se movió o cada 20 s)
function ubicVivo(viajeId) { let u = null, t = 0; return ll => { if (!ll) return; const now = Date.now(); if (u && kmEntre(u, ll) < .005 && now - t < 20000) return; if (enviarVivo({ t: 'ubic', v: viajeId, lat: ll[0], lng: ll[1] })) { u = ll; t = now; } }; }
document.addEventListener('visibilitychange', () => { if (!document.hidden) conectarVivo(); });
// Mototaxi vuelve a quedar marcada cada vez que se abre la app (salvo que ya esté armando un viaje con destino)
document.addEventListener('visibilitychange', () => { const P = S.pedido; if (!document.hidden && P && P.paso !== 'detalle' && !P.destino && P.tipo !== 'mototaxi' && TIPOS_ON.includes('mototaxi')) { P.tipo = 'mototaxi'; P.oferta = null; $$('.tab-v').forEach(x => { const si = x.dataset.t === 'mototaxi'; x.classList.toggle('on', si); x.setAttribute('aria-selected', si); }); } });

/* ---------- ubicación ---------- */
// Con poca señal el teléfono da primero una ubicación aproximada (antenas o wifi, a veces a cientos de metros)
// y el GPS mejora en los segundos siguientes. Escuchamos varias lecturas y nos quedamos con la más precisa.
const ERR_GEO = e => new Error(e && e.code === 1 ? 'Permita el acceso a su ubicación en el navegador.' : 'No se pudo obtener su ubicación. Mueva el mapa hasta su punto.');
function ubicacionPrecisa({ objetivo = 30, maxMs = 12000, alMejorar } = {}) {
  return new Promise((ok, mal) => {
    if (!navigator.geolocation) return mal(new Error('Este teléfono no permite ubicación.'));
    let mejor = null, fin = false, id = null;
    const terminar = () => { if (fin) return; fin = true; clearTimeout(t); if (id != null) navigator.geolocation.clearWatch(id);
      if (mejor) { guardar('geadrive.ubic', { ...mejor, ts: Date.now() }); ok(mejor); }
      else { const c = leer('geadrive.ubic'); c && Date.now() - c.ts < 10 * 60000 ? ok({ ...c, viejo: true }) : mal(ERR_GEO()); } };
    const t = setTimeout(terminar, maxMs);
    id = navigator.geolocation.watchPosition(p => {
      const f = { ll: [p.coords.latitude, p.coords.longitude], acc: Math.round(p.coords.accuracy || 9999) };
      if (!mejor || f.acc < mejor.acc) { mejor = f; alMejorar && alMejorar(f); }
      if (f.acc <= objetivo) terminar();
    }, e => { if (e.code === 1) { fin = true; clearTimeout(t); navigator.geolocation.clearWatch(id); mal(ERR_GEO(e)); } }, { enableHighAccuracy: true, maximumAge: 0, timeout: maxMs });
  });
}
async function ubicacionActual(maxMs = 10000) { return (await ubicacionPrecisa({ objetivo: 50, maxMs })).ll; }
// Filtro de lecturas en movimiento: descarta las muy imprecisas y los saltos imposibles (señal débil o rebote de antenas)
function filtroUbic() {
  let ult = null;
  return p => {
    const f = { ll: [p.coords.latitude, p.coords.longitude], acc: p.coords.accuracy || 9999, ts: p.timestamp || Date.now() };
    if (!ult) { if (f.acc > 500) return null; ult = f; return f; }
    const seg = Math.max(1, (f.ts - ult.ts) / 1000), m = kmEntre(ult.ll, f.ll) * 1000;
    if (f.acc > 100 && f.acc > ult.acc * 1.5 && seg < 90) return null;          // mucho peor que la anterior: ignorar
    if (m / seg > 40 && m > f.acc + ult.acc) return null;                       // más de 140 km/h: salto falso
    ult = f; return f;
  };
}
function iniciarGeo() {
  if (S.geoWatch != null || !navigator.geolocation) return;
  const filtro = filtroUbic();
  S.geoWatch = navigator.geolocation.watchPosition(p => {
    const f = filtro(p); if (!f) return;
    S.ultimaUbic = f.ll; S.ultimaPrec = Math.round(f.acc); S.ultimaVel = p.coords.speed; S.ultimoRumbo = p.coords.heading;
    if (Date.now() - S.ultimoEnvio > 15000) { S.ultimoEnvio = Date.now(); api('POST', '/api/piloto/estado', { lat: S.ultimaUbic[0], lng: S.ultimaUbic[1] }).catch(() => {}); }
    if (window._marcaYo) window._marcaYo.setLatLng(S.ultimaUbic);
    if (S.alMover) S.alMover(S.ultimaUbic);
  }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
}
function detenerGeo() { if (S.geoWatch != null) { navigator.geolocation.clearWatch(S.geoWatch); S.geoWatch = null; } }
// El pasajero comparte su ubicación con su piloto solo mientras la pantalla del viaje está abierta
function compartirUbicacion(viajeId, alMover, alFallar) {
  detenerCompartir();
  if (!navigator.geolocation) return alFallar && alFallar();
  let ultimo = 0; const filtro = filtroUbic();
  S.geoPas = navigator.geolocation.watchPosition(p => {
    const f = filtro(p); if (!f) return;
    const ll = f.ll;
    if (alMover) alMover(ll);
    if (Date.now() - ultimo > 12000) { ultimo = Date.now(); api('POST', `/api/viajes/${viajeId}/ubicacion`, { lat: ll[0], lng: ll[1] }).catch(() => {}); }
  }, e => { if (alFallar) alFallar(e); }, { enableHighAccuracy: true, maximumAge: 5000 });
}
function detenerCompartir() { if (S.geoPas != null) { navigator.geolocation.clearWatch(S.geoPas); S.geoPas = null; } }

/* ---------- notificaciones (Web Push) ---------- */
const avisosPosibles = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && location.protocol === 'https:';
// En la app instalada no existe el aviso del navegador: se usa el permiso real del teléfono y Firebase (GEAnativo)
const avisosApp = () => !!(window.GEAnativo && GEAnativo.avisos);
const estadoApp = () => { try { return JSON.parse(GEAnativo.avisos()); } catch { return { on: false, token: false }; } };
const avisosEstado = () => avisosApp() ? (estadoApp().on ? 'granted' : 'default') : !avisosPosibles() ? 'no' : Notification.permission; // granted | denied | default | no
const b64aBytes = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); s += '='.repeat((4 - s.length % 4) % 4); return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
async function registroSW() { return navigator.serviceWorker.getRegistration() .then(r => r || navigator.serviceWorker.register('sw.js')).then(() => navigator.serviceWorker.ready); }
// pedir = true solo cuando el usuario tocó algo (Chrome exige un toque para preguntar)
async function activarAvisos(pedir) {
  if (avisosApp()) {
    if (estadoApp().on) { registrarFcm(); return 'granted'; }
    if (!pedir) return 'default';
    // la app nativa muestra la pregunta de Android o abre los ajustes de notificaciones de GEAdrive
    await new Promise(ok => {
      const fin = () => { clearTimeout(t); window.__avisosNativos = null; ok(); };
      const t = setTimeout(fin, 120000);
      window.__avisosNativos = fin;
      try { GEAnativo.pedirAvisos(); } catch { fin(); }
    });
    if (estadoApp().on) { registrarFcm(); return 'granted'; }
    return 'default';
  }
  if (!S.sesion || !avisosPosibles()) return 'no';
  let p = Notification.permission;
  // algunos navegadores (Brave, apps sin el diálogo de Android 13) nunca responden: se corta el tiempo de espera
  const conTiempo = (pr, ms) => Promise.race([pr, new Promise((_, no) => setTimeout(() => no(new Error('tiempo')), ms))]);
  if (p === 'default' && pedir) {
    try { p = await conTiempo(Notification.requestPermission(), 25000); }
    catch (e) { if (e && e.message === 'tiempo') { try { localStorage.setItem('gea_push_falla', '1'); } catch {} return 'servicio'; } p = 'default'; }
  }
  if (p !== 'granted') return p;
  let paso = 'sw';
  try {
    const reg = await conTiempo(registroSW(), 15000);
    paso = 'sub';
    let sub = await reg.pushManager.getSubscription();
    if (!sub) { const { clave } = await api('GET', '/api/push/clave'); paso = 'servicio'; sub = await conTiempo(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aBytes(clave) }), 15000); }
    paso = 'red';
    await api('POST', '/api/push/suscribir', sub.toJSON());
    try { localStorage.removeItem('gea_push_falla'); } catch {}
    return 'granted';
  } catch (e) {
    // el permiso está dado pero el navegador no entrega avisos (Brave con mensajería push apagada, etc.)
    if (paso === 'servicio' || paso === 'sw') { try { localStorage.setItem('gea_push_falla', '1'); } catch {} return 'servicio'; }
    return 'error';
  }
}
const esBrave = () => !!navigator.brave;
const pushFalla = () => { if (avisosApp()) return false; try { return localStorage.getItem('gea_push_falla') === '1'; } catch { return false; } };
const AYUDA_PUSH = () => esBrave()
  ? 'Está usando el navegador Brave, que bloquea las notificaciones. Opción 1: abra GEAdrive en Google Chrome. Opción 2: en Brave vaya a Menú (⋮) → Configuración → Privacidad y seguridad y active «Usar servicios de Google para mensajería push»; luego cierre y abra GEAdrive.'
  : enApk() ? 'El teléfono no mostró el permiso. Actualice GEAdrive (Menú → Actualizar app) e intente de nuevo. Si sigue igual: Ajustes del teléfono → Aplicaciones → GEAdrive → Notificaciones → Permitir.'
  : 'Su navegador no permitió recibir avisos. Abra GEAdrive en Google Chrome y actívelas de nuevo.';
async function quitarAvisos() {
  try { const reg = await navigator.serviceWorker.getRegistration(); const sub = reg && await reg.pushManager.getSubscription(); if (sub) { await api('POST', '/api/push/quitar', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); } } catch {}
}

/* ---------- ruta por calles: calculada en el teléfono con la red propia (mapa.js); si falla, línea recta ---------- */
const RUTAS = new Map();
async function rutaCalles(a, b) {
  if (!a || !b || !window.GEAmapa) return null;
  const k = [a, b].map(p => p[0].toFixed(4) + ',' + p[1].toFixed(4)).join(';');
  if (RUTAS.has(k)) return RUTAS.get(k);
  try {
    const res = await GEAmapa.ruta(a, b);
    if (!res) return null;
    if (RUTAS.size > 50) RUTAS.clear();
    RUTAS.set(k, res);
    return res;
  } catch { return null; }
}
const enMin = n => n < 2 ? 'menos de 2 min' : `unos ${n} min`;
const minutos = r => enMin(Math.round(r.min * 1.15)); // margen por tráfico y paradas
// Dibuja la ruta en el mapa y la vuelve a calcular solo si el punto de salida se movió más de 150 m o pasó 1 minuto
function trazador(m, color) {
  const st = { capa: null, a: null, b: null, ts: 0, r: null };
  return async (a, b) => {
    if (!m || !a || !b) return st.r;
    const igualB = st.b && kmEntre(st.b, b) < .02;
    if (igualB && st.a && kmEntre(st.a, a) < .15 && Date.now() - st.ts < 60000) return st.r;
    st.a = a; st.b = b; st.ts = Date.now();
    const r = await rutaCalles(a, b);
    if (!mapas.includes(m)) return r;
    if (st.capa) st.capa.remove();
    st.capa = r ? m.linea(r.linea, { color, ancho: 6 }) : m.linea([a, b], { color, ancho: 4, punteada: true });
    st.r = r;
    return r;
  };
}
const kmEntre = (a, b) => { const R = 6371, r = Math.PI / 180, da = (b[0] - a[0]) * r, dob = (b[1] - a[1]) * r; const h = Math.sin(da / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dob / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const navegarA = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;

/* ---------- mapa propio (mapa.js: MapLibre con datos de Retalhuleu; Leaflet si el teléfono no tiene WebGL) ---------- */
function crearMapa(caja, { centro = CENTRO, zoom = 15, mira = false } = {}) {
  if (!window.GEAmapa) { caja.insertAdjacentHTML('beforeend', '<div class="mapa-falla">No se pudo cargar el mapa. Revise su conexión y vuelva a abrir la app.</div>'); return null; }
  const m = GEAmapa.crear(caja, { centro, zoom });
  if (mira) caja.insertAdjacentHTML('beforeend', `<div class="mira"><svg viewBox="0 0 24 24">${I.mira}</svg></div>`);
  mapas.push(m);
  return m;
}
// pin-p = vehículo del piloto: se desliza suave y mira hacia donde avanza
function marcar(m, latlng, cls, t = 18, tipo) {
  if (!m || !latlng) return null;
  if (cls === 'pin-p') { const k = TIPOS[tipo] ? tipo : TIPOS[S.sesion?.usuario?.tipo] ? S.sesion.usuario.tipo : 'mototaxi'; return m.marca(latlng, `<div class="veh-arriba ${k}">${vArriba(k)}</div>`, { rotar: true, animar: true, z: 3 }); }
  return m.marca(latlng, `<div class="${cls}" style="width:${t}px;height:${t}px"></div>`, { animar: cls === 'pin-yo', z: cls === 'pin-yo' ? 2 : 1 });
}
function encuadrar(m, puntos) { if (m) m.encuadrar(puntos.filter(Boolean)); }
/* ---------- plantillas ---------- */
const botonMenu = () => `<button class="menu-btn" data-menu aria-label="Abrir menú">${ic('menu')}</button>`;
const cab = (t, atras) => `<header class="cab">${atras != null ? `<a class="atras" href="#/${atras}" aria-label="Atrás">${ic('atras')}</a>` : S.sesion ? '' : '<img class="logo" src="emblema.webp" alt="" width="34" height="34">'}<h1>${t}</h1></header>`;
const fotoDe = u => u && u.foto && u.id ? `${API}/api/foto/${u.id}` : '';
// La foto del registro facial de la propia cuenta (solo la ve su dueño): sale en el círculo de perfil en lugar de las iniciales
let ROSTRO_URL = null, ROSTRO_DE = null;
const esYo = u => !!(u && S.sesion && S.sesion.usuario && u.id === S.sesion.usuario.id);
const avatar = (u, cls = 'av') => fotoDe(u) ? `<img class="${cls} foto" src="${fotoDe(u)}" alt="" loading="lazy">`
  : esYo(u) && ROSTRO_URL && ROSTRO_DE === u.id ? `<img class="${cls} foto" src="${ROSTRO_URL}" alt="">`
  : `<span class="${cls}"${esYo(u) && u.rostro ? ' data-yo="1"' : ''}>${esc(iniciales(u && u.nombre))}</span>`;
async function cargarMiRostro() {
  const u = S.sesion && S.sesion.usuario; if (!u || !API || !u.rostro || fotoDe(u)) return;
  if (ROSTRO_DE === u.id && ROSTRO_URL) return ponerRostro();
  try {
    const r = await fetch(API + '/api/yo/rostro', { headers: { Authorization: 'Bearer ' + S.sesion.token } });
    if (!r.ok) return;
    const url = URL.createObjectURL(await r.blob());
    if (ROSTRO_URL) URL.revokeObjectURL(ROSTRO_URL);
    ROSTRO_URL = url; ROSTRO_DE = u.id; ponerRostro();
  } catch {}
}
function ponerRostro() {
  if (!ROSTRO_URL) return;
  $$('span.av[data-yo]').forEach(el => { const im = document.createElement('img'); im.className = el.className + ' foto'; im.src = ROSTRO_URL; im.alt = ''; el.replaceWith(im); });
}
new MutationObserver(() => { if (ROSTRO_URL) ponerRostro(); }).observe(document.documentElement, { childList: true, subtree: true });
const calif = u => u && u.calificacion ? `<span class="estrella">★</span> ${u.calificacion.toFixed(1)}` : 'Nuevo';
// Menú lateral (como en las apps de viaje): perfil, secciones y cambio de modo
function abrirMenu() {
  const u = S.sesion && S.sesion.usuario; if (!u) return;
  const piloto = u.rol === 'piloto', r = ruta();
  const sop = String(C.soporte || '').replace(/\D/g, '');
  const it = (href, icono, t, act) => `<a href="${href}" class="${act ? 'on' : ''}">${ic(icono)}<span>${t}</span></a>`;
  const caja = document.createElement('div'); caja.className = 'cajon'; caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-label', 'Menú');
  caja.innerHTML = `<div class="cajon-panel">
    <a class="cajon-perfil" href="#/cuenta">${avatar(u)}<span><b>${esc(u.nombre)}</b><small>${piloto ? (u.calificacion ? `<span class="estrella">★</span> ${u.calificacion.toFixed(2)} (${u.viajes_calificados})` : 'Piloto nuevo') : 'Pasajero'}</small></span>${ic('derecha')}</a>
    <nav>${piloto
      ? it('#/piloto', 'bandera', 'Solicitudes', r === 'piloto') + it('#/saldo', 'billetera', 'Saldo', r === 'saldo') + it('#/ganancias', 'dinero', 'Ganancias', r === 'ganancias') + it('#/historial', 'reloj2', 'Viajes realizados', r === 'historial') + it('#/llamadas', 'tel', 'Llamadas', r === 'llamadas')
      : it('#/viajar', 'pin', 'Pedir viaje', r === 'viajar') + it('#/programados', 'reloj2', 'Viajes programados', r === 'programados') + it('#/favoritos', 'estrella', 'Pilotos favoritos', r === 'favoritos') + it('#/viajes', 'reloj2', 'Historial de viajes', r === 'viajes') + it('#/llamadas', 'tel', 'Llamadas', r === 'llamadas')}
      ${it('#/notificaciones', 'campana', 'Notificaciones', r === 'notificaciones')}${it('#/seguridad', 'escudo', 'Seguridad', r === 'seguridad')}${it('#/cuenta', 'ajustes', 'Configuración', r === 'cuenta')}
      ${it('#/soporte', 'chat', 'Soporte', r === 'soporte')}
      ${it('#/comentarios', 'idea', 'Comentarios y sugerencias', r === 'comentarios')}
      <a href="#/promociones" class="${r === 'promociones' ? 'on' : ''}">${ic('regalo')}<span>Promociones</span>${C.promo && !u.promo ? '<i class="punto-nuevo" aria-label="Promoción disponible"></i>' : ''}</a>
      <a href="#/actualizar" class="${r === 'actualizar' ? 'on' : ''}">${ic('descargar')}<span>Actualizar app</span>${S.nueva ? '<i class="punto-nuevo" aria-label="Hay una versión nueva"></i>' : ''}</a>
      <a href="#" data-compartir>${ic('compartir')}<span>Compartir GEAdrive</span></a>
      ${enApp() ? '' : `<a href="instalar/">${ic('descargar')}<span>Instalar la app</span></a>`}</nav>
    <div class="cajon-pie"><button class="btn rojo" id="modo">${piloto ? 'Modo pasajero' : 'Modo piloto'}</button><p class="version">Versión ${VERSION_APP}</p></div>
  </div>`;
  document.body.append(caja);
  requestAnimationFrame(() => caja.classList.add('on'));
  const cerrar = () => { caja.classList.remove('on'); setTimeout(() => caja.remove(), 250); document.removeEventListener('keydown', tecla); };
  const tecla = e => { if (e.key === 'Escape') cerrar(); };
  document.addEventListener('keydown', tecla);
  caja.onclick = e => { if (e.target === caja || e.target.closest('a')) cerrar(); };
  $('#modo', caja).onclick = () => { cerrar(); cambiarModo(piloto ? 'pasajero' : 'piloto'); };
}
document.addEventListener('click', e => { if (e.target.closest('[data-menu]')) abrirMenu(); });
// Invitar: comparte el enlace de Google Play (WhatsApp, Facebook…); al pegarlo aparece la tarjeta con la imagen de GEAdrive
document.addEventListener('click', async e => {
  if (!e.target.closest('[data-compartir]')) return;
  e.preventDefault();
  const url = 'https://play.google.com/store/apps/details?id=com.geadrive.app', texto = C.promo ? `Pida su ${tiposOn().map(([, t]) => t.n.toLowerCase()).join(' o ')} en Retalhuleu y Quetzaltenango con GEAdrive y gane Q${C.promo.pasajero} de bienvenida con el código ${C.promo.codigo}:` : 'Pida su moto, mototaxi o auto en Retalhuleu con GEAdrive. Usted pone el precio:';
  try { if (navigator.share) { await navigator.share({ title: 'GEAdrive', text: texto, url }); return; } } catch (er) { if (er && er.name === 'AbortError') return; }
  location.href = 'https://wa.me/?text=' + encodeURIComponent(texto + ' ' + url);
});
async function cambiarModo(modo) {
  try {
    const j = await api('POST', '/api/modo', { modo });
    detenerGeo(); S.pedido = null; guardar('geadrive.fondo', null); guardarSesion(j.token, j.usuario);
    if (avisosEstado() === 'granted') activarAvisos(false);
    toast(modo === 'piloto' ? 'Modo piloto' : 'Modo pasajero');
    location.hash = modo === 'piloto' ? '#/piloto' : '#/viajar'; render();
  } catch (e) {
    if (e.codigo === 'sin_piloto') { location.hash = '#/ser-piloto'; return; }
    toast(e.message, 5000);
  }
}

function errorEn(el, e) { el.innerHTML = `<div class="error">${esc(e.message || e)}</div>`; }
// botón de deslizar (aceptar un viaje): hay que llevar el círculo hasta el final; con teclado, Enter o espacio
function deslizarParaAceptar(el, alAceptar) {
  const k = $('i', el); let x0 = null, dx = 0, max = 0;
  const poner = v => { k.style.transform = `translateX(${v}px)`; el.style.setProperty('--avance', max ? (v / max).toFixed(3) : 0); };
  const fin = () => { if (x0 == null) return; x0 = null; k.style.transition = ''; if (dx >= max * .85) { poner(max); el.classList.add('hecho'); alAceptar(); } else poner(0); dx = 0; };
  k.addEventListener('pointerdown', e => { if (el.classList.contains('hecho')) return; x0 = e.clientX; max = el.clientWidth - k.offsetWidth - 12; k.style.transition = 'none'; k.setPointerCapture(e.pointerId); });
  k.addEventListener('pointermove', e => { if (x0 == null) return; dx = Math.max(0, Math.min(max, e.clientX - x0)); poner(dx); });
  k.addEventListener('pointerup', fin); k.addEventListener('pointercancel', fin);
  el.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !el.classList.contains('hecho')) { e.preventDefault(); el.classList.add('hecho'); alAceptar(); } });
}
async function conBoton(btn, fn) {
  if (btn.disabled) return; const html = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="gira"></span>';
  try { await fn(); } finally { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = html; } }
}
// tarifa por tramos: el mínimo cubre la misma zona; luego sube de Q5 en Q5 (Q10, Q15, Q20…)
const tarifa = tipo => { const t = TARIFAS[tipo] || TARIFAS.mototaxi || {}; return t.paso ? t : { minimo: 10, incluye_km: 3, paso: 5, cada_km: 3 }; };
// lugares guardados y destinos recientes: se guardan en este teléfono
const lugares = () => { const x = leer('geadrive.lugares') || {}; return { guardados: x.guardados || [], recientes: x.recientes || [] }; };
const mismoLugar = (a, b) => Math.abs(a.lat - b.lat) < .0004 && Math.abs(a.lng - b.lng) < .0004;
const recordarDestino = d => { const L = lugares(); L.recientes = [{ txt: d.txt, lat: d.lat, lng: d.lng }, ...L.recientes.filter(x => !mismoLugar(x, d))].slice(0, 5); guardar('geadrive.lugares', L); };
const guardarLugar = (n, d) => { const L = lugares(); L.guardados = [{ n, txt: d.txt, lat: d.lat, lng: d.lng }, ...L.guardados.filter(x => !mismoLugar(x, d))].slice(0, 8); guardar('geadrive.lugares', L); };
const quitarLugar = i => { const L = lugares(); L.guardados.splice(i, 1); guardar('geadrive.lugares', L); };
function sugerido(tipo, km) { const t = tarifa(tipo); return t.minimo + t.paso * Math.ceil(Math.max(0, (km || 0) - t.incluye_km) / t.cada_km); }
// recoger en la puerta de la casa: el panel fija el recargo (Q5 de fábrica); se suma al precio sugerido, sin salirse de los saltos de la tarifa
const recargoCasa = () => { const r = (leer('geadrive.ajustes') || {}).recargo_casa; return Number.isFinite(r) && r >= 0 ? r : 5; };
function conRecogida(tipo, monto, recoger) { if (recoger !== 'casa') return monto; const t = tarifa(tipo); return t.minimo + Math.ceil(Math.max(0, monto + recargoCasa() - t.minimo) / t.paso) * t.paso; }
const RECOGER = { calle: ['pin', 'En la calle o lugar público', 'Usted sale a la calle o espera en un lugar visible'], casa: ['casa', 'En la puerta de mi casa', 'El piloto entra hasta su casa'] };
function selectorRecoger(P) {
  const r = recargoCasa();
  return `<div id="recoger"><p class="etq">¿Dónde lo recogemos?</p><div class="recoger" role="radiogroup" aria-label="Dónde lo recogemos">${['calle', 'casa'].map(k => `<button type="button" class="rec${P.recoger === k ? ' on' : ''}" data-r="${k}" role="radio" aria-checked="${P.recoger === k}">${ic(RECOGER[k][0])}<span><b>${RECOGER[k][1]}</b><small>${k === 'casa' ? (r ? `+${q(r)} al precio sugerido` : 'Sin costo extra') : RECOGER[k][2]}</small></span></button>`).join('')}</div></div>`;
}

/* ---------- instalación como app ---------- */
let pideInstalar = null;
const DIA_MS = 864e5;
const enApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true || enApk();
// ¿Abierta desde la app Android (APK)? La app abre ?app=android&v=<versión>, llega con referrer android-app://
// y se identifica como GEAdriveApp/<versión>. Las versiones tienen hasta 5 números (ej. 5.1.1.2).
try {
  const VER = /^\d+(\.\d+){0,4}$/, ua = /GEAdriveApp\/(\d+(?:\.\d+)*)/.exec(navigator.userAgent), deApk = /[?&]app=android/.test(location.search);
  if (ua || deApk || document.referrer.startsWith('android-app://com.geadrive.app')) localStorage.setItem('geadrive.apk', '1');
  // instalada desde Google Play: las actualizaciones de la app se hacen en la tienda
  if (/GEAdrivePlay/.test(navigator.userAgent) || /[?&]tienda=play/.test(location.search)) localStorage.setItem('geadrive.tienda', 'play');
  // versión instalada: primero la que dice la app misma (también al abrir desde una notificación); si no, la del enlace de inicio
  let v = ''; try { v = window.GEAnativo && GEAnativo.version ? String(GEAnativo.version() || '') : ''; } catch {}
  if (!VER.test(v)) v = ua ? ua[1] : deApk ? new URLSearchParams(location.search).get('v') || '' : '';
  if (VER.test(v)) localStorage.setItem('geadrive.apkv', v);
} catch {}
function enApk() { try { return localStorage.getItem('geadrive.apk') === '1'; } catch { return false; } }
function dePlay() { try { return localStorage.getItem('geadrive.tienda') === 'play'; } catch { return false; } }
// Servicio nativo del piloto (pantalla apagada + alarma de solicitudes), solo dentro del APK
const intentoPiloto = (accion, token) => `intent://piloto?accion=${accion}${token ? '&token=' + encodeURIComponent(token) : ''}#Intent;scheme=geadrive;package=com.geadrive.app;end`;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); pideInstalar = e; });
window.addEventListener('appinstalled', () => { pideInstalar = null; ocultarBanner(); const b = $('#instalar'); if (b) b.hidden = true; toast('GEAdrive quedó instalada en su teléfono.'); });
// Si Chrome ofrece instalar, se instala directo; si no (iPhone, WhatsApp, Chrome sin aviso), va a la página de instalación con los pasos
async function instalar() {
  if (!pideInstalar || /Android/.test(navigator.userAgent)) { location.href = 'instalar/'; return; }   // en Android se ofrece la app oficial (APK)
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

/* ---------- pantallas públicas: bienvenida, teléfono, PIN, cuenta nueva, huella, ubicación ---------- */
const ILUS_BIENVENIDA = `<svg class="ilus" viewBox="0 0 320 270" role="img" aria-label="Un mototaxi recorre la ruta entre dos puntos del mapa">
  <defs><linearGradient id="bAc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F1F3F5"/><stop offset="1" stop-color="#9AA3AC"/></linearGradient>
  <clipPath id="bCl"><path d="M36 58 L282 26 L298 226 L50 254 Z"/></clipPath></defs>
  <path d="M36 58 L282 26 L298 226 L50 254 Z" fill="#23262A"/>
  <g clip-path="url(#bCl)" stroke="#2F3338" stroke-width="12" fill="none" stroke-linecap="round"><path d="M0 116 L320 84"/><path d="M0 196 L320 164"/><path d="M104 0 L126 270"/><path d="M214 0 L232 270"/></g>
  <path d="M84 212 C120 170 150 196 172 150 S222 98 248 80" stroke="#D73A2E" stroke-width="7" fill="none" stroke-linecap="round"/>
  <circle cx="84" cy="212" r="10" fill="#141517" stroke="#F7F8F9" stroke-width="5"/>
  <g transform="translate(248 80)"><path d="M0 0 C-4 -8 -17 -18 -17 -30 A17 17 0 1 1 17 -30 C17 -18 4 -8 0 0Z" fill="#D73A2E"/><circle cx="0" cy="-30" r="6.5" fill="#F7F8F9"/></g>
  <g transform="translate(132 132)">
    <path d="M4 -24 Q6 -30 14 -30 L46 -30 Q54 -30 54 -24 L56 0 L2 0 Z" fill="#141517" stroke="#B9C0C7" stroke-width="2.5"/>
    <path d="M0 34 L0 10 Q0 0 10 0 L48 0 Q58 0 62 10 L70 34 Z" fill="url(#bAc)"/>
    <rect x="0" y="16" width="70" height="6" fill="#D73A2E"/>
    <circle cx="14" cy="36" r="10" fill="#141517" stroke="#8C959F" stroke-width="3.5"/><circle cx="58" cy="36" r="10" fill="#141517" stroke="#8C959F" stroke-width="3.5"/>
  </g>
  <g transform="translate(40 86)"><rect x="0" y="-26" width="74" height="40" rx="12" fill="#F7F8F9"/><path d="M18 14 L26 26 L32 14Z" fill="#F7F8F9"/><text x="37" y="1" text-anchor="middle" font-family="Montserrat,sans-serif" font-weight="800" font-size="20" fill="#B3201F">Q15</text></g>
</svg>`;
const telBonito = t => String(t || '').replace(/\D/g, '').replace(/^(\d{4})(\d{0,4}).*/, (m, a, b) => b ? `${a} ${b}` : a);
const telTxt = t => { const d = String(t).replace(/\D/g, ''); return `${d.slice(0, 4)}-${d.slice(4)}`; };
const a64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const llavesPosibles = async () => { try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; } };
async function entrarConHuella() {
  const { publicKey: o } = await api('GET', '/api/llave/opciones-entrar');
  o.challenge = b64aBytes(o.challenge);
  let c; try { c = await navigator.credentials.get({ publicKey: o }); } catch { throw new ErrorApi('No se completó la verificación con huella.', 'cancelado'); }
  const j = await api('POST', '/api/llave/entrar', { id: c.id, response: { clientDataJSON: a64(c.response.clientDataJSON), authenticatorData: a64(c.response.authenticatorData), signature: a64(c.response.signature) } });
  guardar('geadrive.huella', true); guardarSesion(j.token, j.usuario); despuesDeEntrar(true);
}
async function crearLlave() {
  const { publicKey: o } = await api('GET', '/api/llave/opciones-registro');
  o.challenge = b64aBytes(o.challenge); o.user.id = b64aBytes(o.user.id);
  o.excludeCredentials = (o.excludeCredentials || []).map(x => ({ ...x, id: b64aBytes(x.id) }));
  let c; try { c = await navigator.credentials.create({ publicKey: o }); } catch (e) { throw new ErrorApi(e && e.name === 'InvalidStateError' ? 'Este teléfono ya tiene su huella registrada.' : 'No se completó el registro de la huella.', 'cancelado'); }
  await api('POST', '/api/llave/registrar', { id: c.id, response: { clientDataJSON: a64(c.response.clientDataJSON), attestationObject: a64(c.response.attestationObject) } });
  guardar('geadrive.huella', true);
}
/* ---------- seguridad: registro facial (archivo interno) y entrar con el rostro o la huella ---------- */
// marcas de este teléfono: con qué cuenta se puede entrar con el rostro o la huella
const disp = () => leer('geadrive.disp') || {};
const guardarDisp = (tipo, x) => { const d = { ...disp() }; if (x) d[tipo] = x; else delete d[tipo]; guardar('geadrive.disp', d); };
const rostroObligatorio = () => (leer('geadrive.ajustes') || {}).rostro_obligatorio !== false;
const faltaRostro = () => !!(S.sesion && !S.sesion.usuario.rostro && rostroObligatorio());
const rostroPosible = () => !!(window.indexedDB && window.crypto && crypto.subtle && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
// huella de la app Android (llave en el Keystore del teléfono): null si no es la app o es una versión anterior
const huellaNativa = () => { try { return window.GEAnativo && GEAnativo.huella ? JSON.parse(GEAnativo.huella()) : null; } catch { return null; } };
function pedirHuella(op, reto, titulo) {
  return new Promise(ok => {
    const t = setTimeout(() => { window.__huellaRes = null; ok({ ok: false, error: 'tiempo' }); }, 120000);
    window.__huellaRes = r => { clearTimeout(t); window.__huellaRes = null; ok(r || { ok: false, error: 'error' }); };
    try { if (op === 'activar') GEAnativo.huellaActivar(reto); else GEAnativo.huellaFirmar(reto, titulo || ''); } catch { clearTimeout(t); window.__huellaRes = null; ok({ ok: false, error: 'error' }); }
  });
}
const ERR_HUELLA = { cancelado: 'Se canceló la huella.', bloqueada: 'Demasiados intentos con la huella. Espere un momento o entre con su PIN.', sin_huella: 'Registre una huella en los ajustes de su teléfono para usar esta opción.', invalidada: 'Las huellas de su teléfono cambiaron. Por seguridad, active de nuevo el ingreso con huella.', sin_llave: 'El ingreso con huella no está activado en este teléfono.', version: 'Su teléfono necesita Android 9 o más reciente para entrar con huella.', sin_sensor: 'Este teléfono no tiene lector de huella.', no_disponible: 'El lector de huella no está disponible ahora.', tiempo: 'No se completó la huella.', error: 'No se pudo usar la huella. Intente de nuevo.' };
const errHuella = r => new ErrorApi(ERR_HUELLA[r.error] || ERR_HUELLA.error, r.error === 'cancelado' ? 'cancelado' : 'huella');
// rostro.js (reconocimiento facial) se carga solo cuando se usa
let rostroJs = null;
function moduloRostro() {
  if (window.GEArostro) return Promise.resolve(window.GEArostro);
  if (!rostroJs) rostroJs = new Promise((ok, mal) => { const sc = document.createElement('script'); sc.src = 'rostro.js?v=6'; sc.onload = () => ok(window.GEArostro); sc.onerror = () => { rostroJs = null; mal(new ErrorApi('No se pudo cargar el reconocimiento facial. Revise su conexión.')); }; document.head.append(sc); });
  return rostroJs;
}
async function capturaRostro(titulo, modo) {
  const R = await moduloRostro();
  try { return await R.capturar({ titulo, modo }); } catch (e) { throw new ErrorApi(e.message, e.codigo || 'rostro'); }
}
async function activarHuella() {
  const h = huellaNativa();
  if (!h || !h.disponible) throw new ErrorApi(ERR_HUELLA[h ? h.motivo : 'error'] || 'Este teléfono no permite usar la huella.', 'huella');
  const { reto } = await api('POST', '/api/disp/reto');
  const r = await pedirHuella('activar', reto);
  if (!r.ok) throw errHuella(r);
  const viejo = disp().huella, u = S.sesion.usuario;
  const j = await api('POST', '/api/disp/registrar', { tipo: 'huella', publica: r.publica, firma: r.firma, reto, reemplaza: viejo && viejo.id });
  guardarDisp('huella', { id: j.id, telefono: u.telefono, nombre: primerNombre(u.nombre) });
}
async function activarRostro() {
  const R = await moduloRostro();
  if (!R.soportado()) throw new ErrorApi('Este teléfono no permite entrar con el rostro.');
  const { reto } = await api('POST', '/api/disp/reto');
  const publica = await R.llave.crear('rostro');
  const viejo = disp().rostro, u = S.sesion.usuario;
  const j = await api('POST', '/api/disp/registrar', { tipo: 'rostro', publica, firma: await R.llave.firmar('rostro', reto), reto, reemplaza: viejo && viejo.id });
  guardarDisp('rostro', { id: j.id, telefono: u.telefono, nombre: primerNombre(u.nombre) });
}
async function desactivarDisp(tipo) {
  const d = disp()[tipo];
  if (d) { try { await api('POST', '/api/disp/quitar', { id: d.id }); } catch { /* sin conexión: igual se borra aquí */ } }
  guardarDisp(tipo, null);
  if (tipo === 'huella') { try { GEAnativo.huellaBorrar(); } catch { /* nada */ } }
  else { try { (await moduloRostro()).llave.borrar('rostro'); } catch { /* nada */ } }
}
async function entrarDisp(tipo) {
  const d = disp()[tipo];
  if (!d) throw new ErrorApi('Esta opción no está activada en este teléfono.');
  const rasgos = tipo === 'rostro' ? (await capturaRostro('Entrar con su rostro', 'entrar')).rasgos : undefined;
  const { reto } = await api('POST', '/api/disp/reto-entrar', { id: d.id }).catch(e => { if (e.codigo === 'llave') guardarDisp(tipo, null); throw e; });
  let firma;
  if (tipo === 'huella') {
    const r = await pedirHuella('firmar', reto, 'Entrar a GEAdrive');
    if (!r.ok) { if (r.error === 'invalidada' || r.error === 'sin_llave') guardarDisp('huella', null); throw errHuella(r); }
    firma = r.firma;
  } else firma = await (await moduloRostro()).llave.firmar('rostro', reto);
  try {
    const j = await api('POST', '/api/disp/entrar', { id: d.id, reto, firma, rasgos });
    guardarSesion(j.token, j.usuario); despuesDeEntrar(true);
  } catch (e) { if (e.codigo === 'llave') guardarDisp(tipo, null); throw e; }
}
// botones "Entrar con mi rostro" y "Entrar con huella" (solo los activados en este teléfono)
function botonesDisp() {
  const d = disp(), h = huellaNativa(), b = [];
  if (d.rostro) b.push(`<button type="button" class="btn borde" data-ed="rostro">${ic('rostro')}Entrar con mi rostro${d.rostro.nombre ? ' · ' + esc(d.rostro.nombre) : ''}</button>`);
  if (d.huella && h && h.llave) b.push(`<button type="button" class="btn borde" data-ed="huella">${ic('huella')}Entrar con huella${d.huella.nombre ? ' · ' + esc(d.huella.nombre) : ''}</button>`);
  return b.join('');
}
function conectarBotonesDisp(caja) {
  $$('[data-ed]', app).forEach(b => b.onclick = () => conBoton(b, async () => {
    try { await entrarDisp(b.dataset.ed); } catch (e) { if (e.codigo === 'cancelado') return; errorEn(caja(), e); if (!disp()[b.dataset.ed]) b.remove(); }
  }));
}
async function ofrecerSeguridad() {
  const d = disp(), h = huellaNativa(), u = S.sesion.usuario;
  if (h && h.disponible && !(d.huella && h.llave)) return true;
  if (!h && !leer('geadrive.huella') && await llavesPosibles()) return true;
  return !!(u.rostro && rostroPosible() && !d.rostro);
}
function vRostro() {
  const u = S.sesion.usuario, piloto = u.rol === 'piloto', hecho = u.rostro;
  const volver = S.volverRostro, obligado = !!volver && rostroObligatorio();
  app.innerHTML = `<section class="pant">${cab('Registro facial', '')}<div class="scroll"><div class="pad col" style="gap:16px">
    <div class="rostro-ilus">${ic('rostro')}</div>
    <h1 style="font-size:26px">${hecho ? 'Su registro facial está completo' : obligado ? (piloto ? 'Antes de conectarse, registre su rostro' : 'Antes de su viaje, registre su rostro') : 'Registre su rostro'}</h1>
    <p class="mut">${hecho ? 'Puede repetirlo para actualizar la foto. Tiene que ser la misma persona.' : `Por su seguridad y la de ${piloto ? 'los pasajeros' : 'los pilotos'}, GEAdrive guarda un registro facial de cada pasajero y cada piloto. Toma menos de un minuto.`}</p>
    <div class="ventajas">
      <div>${ic('camara')}<span>Es una selfie en vivo: le pediremos cerrar los ojos un segundo y girar un poco la cabeza.</span></div>
      <div>${ic('candado')}<span>Queda en el archivo interno de GEAdrive. Solo lo ve el equipo de seguridad; no se muestra a pasajeros ni pilotos.</span></div>
      <div>${ic('huella')}<span>Además podrá entrar a GEAdrive con su rostro en este teléfono.</span></div>
    </div>
    <label class="acepto"><input type="checkbox" id="acepto"${hecho ? ' checked' : ''}><span>Acepto que GEAdrive guarde mi registro facial para la seguridad de pasajeros y pilotos, como explica la <a href="privacidad/" target="_blank" rel="noopener">Política de privacidad</a>.</span></label>
    <div id="err"></div>
    <button class="btn rojo" id="ok">${ic('camara')}${hecho ? 'Actualizar mi registro' : 'Comenzar registro facial'}</button>
    ${obligado ? '' : `<button class="btn gris" id="luego">${hecho ? 'Volver' : 'Ahora no'}</button>`}
    ${rostroPosible() ? '' : '<p class="mut peq">Este teléfono no permite usar la cámara aquí. Actualice la app o use otro teléfono.</p>'}
  </div></div></section>`;
  const salir = () => { const v = S.volverRostro; S.volverRostro = null; if (v) location.hash = v; else despuesDeEntrar(); };
  $('.atras', app).onclick = e => { e.preventDefault(); if (!obligado) sessionStorage.setItem('gd.rostroLuego', '1'); salir(); };
  $('#luego') && ($('#luego').onclick = () => { sessionStorage.setItem('gd.rostroLuego', '1'); salir(); });
  $('#ok').onclick = () => {
    if (!$('#acepto').checked) return errorEn($('#err'), 'Marque la casilla para aceptar el registro facial.');
    conBoton($('#ok'), async () => {
      try {
        const c = await capturaRostro('Registro facial', 'registro');
        // piloto: se compara también con su foto de perfil (el panel avisa si no se parecen)
        let perfil = null;
        if (piloto && u.foto && API) { try { const R = await moduloRostro(); const bl = await (await fetch(`${API}/api/foto/${u.id}`)).blob(); const r = await R.rasgosDeFoto(bl); if (r) perfil = Math.round(R.distancia(r, c.rasgos) * 1000) / 1000; } catch { /* sin foto de perfil legible */ } }
        const j = await api('POST', '/api/rostro', { foto: c.foto, rasgos: c.rasgos, vivo: c.vivo, perfil });
        S.sesion.usuario = j.usuario; guardar('geadrive.sesion', S.sesion); ROSTRO_DE = null; cargarMiRostro();
        toast(hecho ? 'Registro facial actualizado.' : 'Listo: su registro facial quedó guardado.', 4000);
        // entrar con el rostro en este teléfono: se activa de una vez (lo puede quitar en Configuración)
        if (!disp().rostro) { try { await activarRostro(); } catch { /* se puede activar después */ } }
        salir();
      } catch (e) { if (e.codigo === 'cancelado') return; errorEn($('#err'), e); if (e.codigo === 'actualizar') $('#err').insertAdjacentHTML('beforeend', '<a class="btn borde peq" href="#/actualizar" style="margin-top:8px">Actualizar GEAdrive</a>'); }
    });
  };
}
// antes de pedir, programar o conectarse: si falta el registro facial, se hace y se vuelve aquí
function pedirRegistroFacial(volver) { S.volverRostro = volver || location.hash || '#/'; location.hash = '#/rostro'; }

// después de entrar: registro facial, ofrecer huella o rostro (una vez), explicar ubicación (una vez) y abrir la pantalla principal
async function despuesDeEntrar(conHuella) {
  S.tmp = null;
  if (avisosEstado() === 'granted') activarAvisos(false);
  const u = S.sesion.usuario;
  // al iniciar sesión o crear la cuenta se pregunta primero: ¿pasajero o piloto?
  if (sessionStorage.getItem('gd.elegirModo') && ['pasajero', 'piloto'].includes(u.rol)) { location.hash = '#/elegir-modo'; return; }
  if (!u.rostro && ['pasajero', 'piloto'].includes(u.rol) && rostroPosible() && !sessionStorage.getItem('gd.rostroLuego')) { S.volverRostro = null; location.hash = '#/rostro'; return; }
  if (!conHuella && !leer('geadrive.huellaNo') && await ofrecerSeguridad()) { location.hash = '#/huella'; return; }
  let ubic = 'prompt'; try { ubic = (await navigator.permissions.query({ name: 'geolocation' })).state; } catch {}
  if (ubic !== 'granted' && !leer('geadrive.ubicVista')) { location.hash = '#/ubicacion'; return; }
  location.hash = S.sesion.usuario.rol === 'piloto' ? '#/piloto' : '#/viajar';
}

function vElegirModo() {
  const op = (modo, icono, t, d) => `<button type="button" class="opcion-veh opcion-modo" data-m="${modo}"><span class="ic-veh">${ic(icono)}</span><span><b>${t}</b><small>${d}</small></span>${ic('derecha')}</button>`;
  app.innerHTML = `<section class="pant"><div class="scroll"><div class="pad col">
    <h2 style="margin-top:24px">¿Cómo quiere usar GEAdrive?</h2>
    <p class="mut">Después puede cambiar de modo en el menú.</p>
    ${op('pasajero', 'pin', 'Pasajero', 'Quiero pedir un viaje')}
    ${op('piloto', 'volante', 'Piloto', 'Quiero manejar y ganar dinero')}
  </div></div></section>`;
  app.querySelectorAll('[data-m]').forEach(b => b.onclick = () => conBoton(b, async () => {
    const modo = b.dataset.m;
    try {
      if (S.sesion.usuario.rol !== modo) {
        const j = await api('POST', '/api/modo', { modo });
        detenerGeo(); guardarSesion(j.token, j.usuario);
      }
      sessionStorage.removeItem('gd.elegirModo'); await despuesDeEntrar();
    } catch (e) {
      if (e.codigo === 'sin_piloto') { sessionStorage.removeItem('gd.elegirModo'); location.hash = '#/ser-piloto'; return; }
      toast(e.message, 5000);
    }
  }));
}

// pasajero que ya es piloto: en vez de invitarlo a registrarse, se le muestra «Modo piloto»
function pintarPiloto() {
  const u = S.sesion && S.sesion.usuario; if (!u || u.rol !== 'pasajero' || !u.tiene_piloto) return;
  const chip = $('#serpil'); if (chip) { $('b', chip).textContent = 'Modo piloto'; $('small', chip).textContent = 'Toque para cambiar'; }
  $('#invpil') && $('#invpil').remove();
  const fila = app.querySelector('a.li[href="#/ser-piloto"]');
  if (fila) {
    const b = document.createElement('button'); b.className = 'li'; b.innerHTML = `${ic('volante')}<span><b>Modo piloto</b></span>${ic('derecha')}`;
    b.onclick = () => cambiarModo('piloto'); fila.replaceWith(b);
  }
}
async function revisarPiloto() {
  const u = S.sesion && S.sesion.usuario; if (!u || u.rol !== 'pasajero') return;
  pintarPiloto();
  try {
    const y = await api('GET', '/api/yo');
    if (y.usuario && S.sesion && S.sesion.usuario.id === y.usuario.id) { S.sesion.usuario = y.usuario; guardar('geadrive.sesion', S.sesion); pintarPiloto(); }
  } catch {}
}

function vBienvenida() {
  app.innerHTML = `<section class="pant"><div class="bien">
    <div class="bien-marca"><img src="emblema.webp" alt="" width="34" height="34"><b>GEA<span>drive</span></b></div>
    ${ILUS_BIENVENIDA}
    <h1>${C.control?.textos?.titulo ? esc(C.control.textos.titulo) : 'Usted pone el precio.<br>Viaje seguro.'}</h1>
    <p class="lema">${esc(C.control?.textos?.lema || 'Elija entre las ofertas de pilotos de su ciudad, verificados en persona.')}</p>
    ${C.promo ? `<a class="promo-chip" href="#/telefono">${ic('regalo')}<span>Gane <b>Q${C.promo.pasajero}</b> de bienvenida con el código <b>${esc(C.promo.codigo)}</b></span></a>` : ''}
    ${API ? '' : '<div class="aviso-conf">Estamos terminando de configurar GEAdrive. Muy pronto podrá pedir y ofrecer viajes aquí.</div>'}
    <div class="acciones">
      <div id="errB"></div>
      ${botonesDisp()}
      <div id="gBtn" class="g-btn" ${C.google && C.control?.google !== false ? '' : 'hidden'}></div>
      <a class="btn gris" href="#/telefono">Continuar con el teléfono</a>
    </div>
    <p class="legal">Al continuar acepta los <a href="terminos/">Términos de uso</a> y la <a href="privacidad/">Política de privacidad</a></p>
  </div></section>`;
  if (C.google && C.control?.google !== false) botonGoogle($('#gBtn'));
  conectarBotonesDisp(() => $('#errB'));
}
function botonGoogle(caja) {
  // En la app Android (ventana propia) Google bloquea el ingreso: se hace en el navegador y regresa a la app
  if (/GEAdriveApp/.test(navigator.userAgent) && window.GEAnativo && GEAnativo.abrirGoogle) {
    caja.innerHTML = '<button type="button" class="btn gris" id="gNat" style="width:100%">Continuar con Google</button>';
    $('#gNat').onclick = () => { try { GEAnativo.abrirGoogle(); } catch { toast('No se pudo abrir Google.', 4000); } };
    return;
  }
  const pintar = () => {
    google.accounts.id.initialize({ client_id: C.google, callback: r => conGoogle(r.credential), ux_mode: 'popup', use_fedcm_for_button: true });
    google.accounts.id.renderButton(caja, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', width: Math.min(400, caja.clientWidth || 320), locale: 'es' });
  };
  if (window.google && google.accounts) return pintar();
  const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true; sc.onload = pintar; sc.onerror = () => { caja.hidden = true; }; document.head.append(sc);
}
window.conGoogleNativo = c => conGoogle(c);
async function conGoogle(credential) {
  try {
    const j = await api('POST', '/api/google', { credential });
    if (j.token) { guardarSesion(j.token, j.usuario); return despuesDeEntrar(); }
    S.tmp = { google: j.boleto, nombre: j.nombre, apellido: j.apellido, email: j.email };
    // cuenta nueva: primero el código que llega al correo y después el teléfono
    if (C.verificacion && C.metodo === 'correo') { await pedirCodigoGoogle(); return; }
    location.hash = '#/telefono';
  } catch (e) { toast(e.message, 5000); }
}
async function pedirCodigoGoogle() {
  const j = await api('POST', '/api/google/codigo', { boleto: S.tmp.google });
  S.tmp.destino = j.destino; S.tmp.enviado = Date.now(); S.tmp.correoOk = false;
  location.hash = '#/codigo-google';
}
function vCodigoGoogle() {
  const t = S.tmp; if (!t || !t.google || !t.destino) { location.hash = '#/'; return; }
  app.innerHTML = `<section class="pant">${cab('Confirme su correo', '')}<div class="scroll"><form class="pad col" id="f" novalidate>
    <p class="mut">Le enviamos un código de 6 números a su correo <b style="color:var(--blanco)">${esc(t.destino)}</b>.</p>
    ${AVISO_SPAM}
    <input class="inp pin codigo6" id="cod" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" aria-label="Código de 6 números">
    <div id="err"></div>
    <button class="btn rojo" id="ok">Verificar</button>
    <button type="button" class="btn borde peq" id="re" disabled>Reenviar código</button>
    <button type="button" class="btn borde peq" id="omitir">Continuar sin verificar el correo</button>
  </form></div></section>`;
  $('.atras', app).setAttribute('href', '#/');
  $('#omitir').onclick = () => { t.sinCorreo = true; t.correoOk = true; location.hash = '#/telefono'; };
  const cod = $('#cod'); setTimeout(() => cod.focus(), 200);
  const re = $('#re');
  const reloj = () => { const s = Math.max(0, 60 - Math.round((Date.now() - t.enviado) / 1000)); if (!re.isConnected) return; re.disabled = s > 0; re.textContent = s > 0 ? `Reenviar código en ${s} s` : 'Reenviar código'; };
  reloj(); cada(1000, reloj);
  re.onclick = () => conBoton(re, async () => { try { const j = await api('POST', '/api/google/codigo', { boleto: t.google }); t.destino = j.destino; t.enviado = Date.now(); toast('Le enviamos un código nuevo.'); } catch (e) { errorEn($('#err'), e); } });
  const enviar = () => conBoton($('#ok'), async () => {
    try { await api('POST', '/api/google/verificar', { boleto: t.google, codigo: cod.value }); t.correoOk = true; location.hash = '#/telefono'; }
    catch (e) { errorEn($('#err'), e); cod.select(); }
  });
  cod.oninput = () => { cod.value = cod.value.replace(/\D/g, ''); if (cod.value.length === 6) enviar(); };
  $('#f').onsubmit = e => { e.preventDefault(); enviar(); };
}

function vTelefono() {
  const g = S.tmp && S.tmp.google;
  // con Google el correo se confirma con un código antes de pedir el teléfono
  if (g && C.verificacion && C.metodo === 'correo' && !S.tmp.correoOk) { location.hash = S.tmp.destino ? '#/codigo-google' : '#/'; return; }
  app.innerHTML = `<section class="pant">${cab(g ? 'Confirme su número' : 'Su número de teléfono', '')}<div class="scroll"><form class="pad col" id="f" novalidate>
    <p class="mut">${g ? `Hola ${esc(S.tmp.nombre || '')}. Falta su número para que el piloto pueda comunicarse con usted.` : 'Entre o cree su cuenta con su número de WhatsApp.'}</p>
    <div class="tel-caja"><span class="tel-pais">🇬🇹 +502</span><input class="inp" id="tel" inputmode="tel" autocomplete="tel-national" placeholder="4000 0000" maxlength="9" value="${esc(telBonito(S.tmp && S.tmp.telefono))}" aria-label="Número de teléfono"></div>
    <div id="err"></div>
    <button class="btn rojo" id="ok">Continuar</button>
    ${g ? '' : botonesDisp()}
    <button type="button" class="btn borde" id="hu" hidden>${ic('huella')}Entrar con huella</button>
  </form></div></section>`;
  conectarBotonesDisp(() => $('#err'));
  $('.atras', app).setAttribute('href', '#/');
  const tel = $('#tel');
  tel.oninput = () => { tel.value = telBonito(tel.value); };
  setTimeout(() => tel.focus(), 200);
  if (!g) llavesPosibles().then(si => { if (si && $('#hu')) { $('#hu').hidden = false; $('#hu').onclick = () => conBoton($('#hu'), async () => { try { await entrarConHuella(); } catch (e) { if (e.codigo !== 'cancelado') errorEn($('#err'), e); else toast(e.message); } }); } });
  $('#f').onsubmit = e => { e.preventDefault(); conBoton($('#ok'), async () => {
    try {
      const j = await api('POST', '/api/telefono', { telefono: tel.value });
      S.tmp = { ...(S.tmp || {}), telefono: tel.value.replace(/\D/g, '') };
      if (!j.existe && C.verificacion && !(S.tmp.google && C.metodo === 'correo')) { if (C.metodo === 'correo') { location.hash = '#/correo'; return; } return pedirCodigo('registro', $('#err')); }
      location.hash = j.existe ? '#/pin' : '#/nuevo';
    } catch (e) { errorEn($('#err'), e); }
  }); };
}

function vPin() {
  if (!S.tmp || !S.tmp.telefono) { location.hash = '#/telefono'; return; }
  app.innerHTML = `<section class="pant">${cab('Ingrese su PIN', 'telefono')}<div class="scroll"><form class="pad col" id="f" novalidate>
    <p class="mut">Cuenta del ${esc(telTxt(S.tmp.telefono))}${S.tmp.google ? '. Al entrar, su cuenta de Google quedará vinculada.' : ''}</p>
    <input class="inp pin" id="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="6" placeholder="••••" aria-label="PIN">
    <div id="err"></div>
    <button class="btn rojo" id="ok">Entrar</button>
    ${C.verificacion ? '<button type="button" class="btn borde peq" id="olv">Olvidé mi PIN</button>' : '<p class="mut peq" style="text-align:center">¿Olvidó su PIN? Escriba a soporte de GEAdrive para que se lo restablezcan.</p>'}
  </form></div></section>`;
  $('#olv') && ($('#olv').onclick = () => conBoton($('#olv'), () => pedirCodigo('pin', $('#err'))));
  setTimeout(() => $('#pin') && $('#pin').focus(), 200);
  $('#f').onsubmit = e => { e.preventDefault(); conBoton($('#ok'), async () => {
    try { const j = await api('POST', '/api/entrar', { telefono: S.tmp.telefono, pin: $('#pin').value, google: S.tmp.google || undefined }); guardarSesion(j.token, j.usuario); despuesDeEntrar(); }
    catch (e) { errorEn($('#err'), e); }
  }); };
}

function vNuevo() {
  if (!S.tmp || !S.tmp.telefono) { location.hash = '#/telefono'; return; }
  const t = S.tmp;
  app.innerHTML = `<section class="pant">${cab('Confirme su información', 'telefono')}<div class="scroll"><form class="pad col" id="f" novalidate>
    <p class="mut">Es nuevo en GEAdrive. Su número: <b style="color:var(--blanco)">${esc(telTxt(t.telefono))}</b></p>
    <div class="flot"><input class="inp" id="nom" autocomplete="given-name" maxlength="30" placeholder=" " value="${esc(t.nombre || '')}"><label for="nom">Nombre</label></div>
    <div class="flot"><input class="inp" id="ape" autocomplete="family-name" maxlength="30" placeholder=" " value="${esc(t.apellido || '')}"><label for="ape">Apellido</label></div>
    ${t.email || t.correo ? `<div class="flot"><input class="inp" value="${esc(t.correo || t.email)}" disabled placeholder=" "><label>Correo electrónico${t.correo ? ' · verificado' : ''}</label></div>` : ''}
    <div><label class="l" for="pin">Cree un PIN de 4 a 6 números</label><input class="inp pin" id="pin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6"></div>
    <div><label class="l" for="pin2" style="margin-top:0">Repita el PIN</label><input class="inp pin" id="pin2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6"></div>
    ${C.promo ? `<div class="flot"><input class="inp" id="promo" maxlength="20" placeholder=" " style="text-transform:uppercase" value="${esc(t.promo || '')}"><label for="promo">Código de promoción (opcional)</label></div>` : ''}
    <fieldset class="edad-f"><legend class="l">Su edad</legend>
      ${[['adulto', 'Tengo 18 años o más'], ['menor_autorizado', 'Tengo 16 o 17 años y mi madre, padre o tutor autoriza que use GEAdrive'], ['menor_16', 'Tengo menos de 16 años']].map(([v, tx]) => `<label class="opc-e"><input type="radio" name="edad" value="${v}"${t.edad === v ? ' checked' : ''}><span>${tx}</span></label>`).join('')}
    </fieldset>
    <p class="mut peq">Con el PIN entra si cambia de teléfono. En este teléfono podrá entrar con su huella.</p>
    <p class="mut peq">Al crear su cuenta acepta los <a href="terminos/" target="_blank" rel="noopener">términos de uso</a> y la <a href="privacidad/" target="_blank" rel="noopener">política de privacidad</a>.</p>
    <div id="err"></div>
    <button class="btn rojo" id="ok">Crear cuenta</button>
  </form></div></section>`;
  $('#f').onsubmit = e => { e.preventDefault(); conBoton($('#ok'), async () => {
    if ($('#pin').value !== $('#pin2').value) return errorEn($('#err'), 'Los dos PIN no coinciden.');
    const edadSel = (document.querySelector('input[name="edad"]:checked') || {}).value;
    if (!edadSel) return errorEn($('#err'), 'Indique su edad para crear la cuenta.');
    if (edadSel === 'menor_16') return errorEn($('#err'), 'GEAdrive es para personas de 16 años o más. Pida a un adulto que pida el viaje por usted desde su cuenta.');
    t.edad = edadSel;
    const nombre = `${$('#nom').value.trim()} ${$('#ape').value.trim()}`.trim();
    const codigo = $('#promo') ? $('#promo').value.trim() : '';
    try {
      const j = await api('POST', '/api/registro', { rol: 'pasajero', nombre, telefono: t.telefono, pin: $('#pin').value, edad: edadSel, google: t.google || undefined, verificado: t.verificado || undefined, sin_correo: t.sinCorreo || undefined });
      guardarSesion(j.token, j.usuario);
      if (codigo) { try { const p = await api('POST', '/api/promo', { codigo }); guardarSesion(j.token, p.usuario); toast(`¡Listo! Tiene ${q(p.monto)} de bono para sus viajes.`, 5000); } catch (e2) { toast(e2.message, 5000); } }
      despuesDeEntrar();
    }
    catch (e) { if (e.codigo === 'sin_verificar') { C.verificacion = true; t.nombre = $('#nom').value; t.apellido = $('#ape').value; if (C.metodo === 'correo') { location.hash = '#/correo'; return; } return pedirCodigo('registro', $('#err')); } errorEn($('#err'), e); }
  }); };
}

// Código de 6 números por WhatsApp: verifica que el número es del usuario (cuenta nueva u olvidó su PIN)
async function pedirCodigo(motivo, errEl, correo) {
  try {
    const j = await api('POST', '/api/codigo/enviar', { telefono: S.tmp.telefono, motivo, correo });
    Object.assign(S.tmp, { motivo, enviado: Date.now(), metodo: j.metodo || 'whatsapp', destino: j.destino || '', correo: correo || S.tmp.correo });
    location.hash = '#/codigo';
  } catch (e) { errEl ? errorEn(errEl, e) : toast(e.message, 5000); }
}
// Cuenta nueva con verificación por correo: primero el correo, luego el código, luego nombre y PIN
function vCorreoNuevo() {
  const t = S.tmp; if (!t || !t.telefono) { location.hash = '#/telefono'; return; }
  app.innerHTML = `<section class="pant">${cab('Su correo electrónico', 'telefono')}<div class="scroll"><form class="pad col" id="f" novalidate>
    <p class="mut">Es opcional. Con su correo confirma su cuenta y puede recuperar su PIN si lo olvida.</p>
    <div class="flot"><input class="inp" id="cor" type="email" inputmode="email" autocomplete="email" maxlength="120" placeholder=" " value="${esc(t.correo || t.email || '')}"><label for="cor">Correo electrónico (opcional)</label></div>
    <div id="err"></div><button class="btn rojo" id="ok">Enviar código</button>
    <button type="button" class="btn borde" id="omitir">Continuar sin correo</button>
    <p class="mut peq" style="text-align:center">Sin correo, si olvida su PIN tendrá que pedir ayuda a soporte.</p>
  </form></div></section>`;
  setTimeout(() => $('#cor') && $('#cor').focus(), 200);
  $('#omitir').onclick = () => { t.sinCorreo = true; t.correo = ''; location.hash = '#/nuevo'; };
  $('#f').onsubmit = e => { e.preventDefault(); conBoton($('#ok'), () => pedirCodigo('registro', $('#err'), $('#cor').value.trim())); };
}
// aviso para pilotos nuevos: cómo funciona el bono de bienvenida de los pasajeros y la comisión
const avisoPiloto = () => {
  const com = leer('geadrive.ajustes')?.comision, pr = C.promo, por = pr && pr.por_viaje || 5;
  return `<div class="aviso-piloto"><b>Aviso para pilotos nuevos</b>
    ${com === 0 ? '<span><b>Por tiempo limitado, 0 % de comisión.</b> Se quedará con todo lo que cobre en cada viaje.</span>' : ''}
    <span>Los pasajeros nuevos tienen un <b>bono de bienvenida</b>: pagan hasta <b>${q(por)} menos</b> en cada viaje. Ese descuento <b>se le abona a su saldo</b> y lo recupera como <b>crédito cuando empiece a pagar comisión</b>.</span></div>`;
};
const AVISO_SPAM = `<div class="aviso-spam"><b>¿No le llegó el código?</b><span>Revise <b>Spam</b> o <b>Correo no deseado</b> y también <b>Promociones</b>. Busque un correo de <b>GEAdrive</b>. Si está en Spam, toque <b>«No es spam»</b> para que los próximos lleguen a su bandeja.</span></div>`;
function vCodigo() {
  const t = S.tmp; if (!t || !t.telefono || !t.motivo) { location.hash = '#/telefono'; return; }
  app.innerHTML = `<section class="pant">${cab('Código de verificación', t.motivo === 'pin' ? 'pin' : 'telefono')}<div class="scroll"><form class="pad col" id="f" novalidate>
    <p class="mut">${t.metodo === 'correo' ? `Le enviamos un código de 6 números a su correo <b style="color:var(--blanco)">${esc(t.destino)}</b>.` : `Le enviamos un código de 6 números por WhatsApp al <b style="color:var(--blanco)">${esc(telTxt(t.telefono))}</b>.`}</p>
    ${t.metodo === 'correo' ? AVISO_SPAM : ''}
    <input class="inp pin codigo6" id="cod" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" aria-label="Código de 6 números">
    <div id="err"></div>
    <button class="btn rojo" id="ok">Verificar</button>
    <button type="button" class="btn borde peq" id="re" disabled>Reenviar código</button>
  </form></div></section>`;
  const cod = $('#cod'); setTimeout(() => cod.focus(), 200);
  const re = $('#re');
  const reloj = () => { const s = Math.max(0, 60 - Math.round((Date.now() - t.enviado) / 1000)); if (!re.isConnected) return; re.disabled = s > 0; re.textContent = s > 0 ? `Reenviar código en ${s} s` : 'Reenviar código'; };
  reloj(); cada(1000, reloj);
  re.onclick = () => conBoton(re, async () => { try { await api('POST', '/api/codigo/enviar', { telefono: t.telefono, motivo: t.motivo, correo: t.motivo === 'registro' ? t.correo : undefined }); t.enviado = Date.now(); toast('Le enviamos un código nuevo.'); } catch (e) { errorEn($('#err'), e); } });
  const enviar = () => conBoton($('#ok'), async () => {
    try {
      const j = await api('POST', '/api/codigo/verificar', { telefono: t.telefono, codigo: cod.value });
      if (t.motivo === 'pin') { t.boletoPin = j.boleto; location.hash = '#/nuevo-pin'; } else { t.verificado = j.boleto; location.hash = '#/nuevo'; }
    } catch (e) { errorEn($('#err'), e); cod.select(); }
  });
  cod.oninput = () => { cod.value = cod.value.replace(/\D/g, ''); if (cod.value.length === 6) enviar(); };
  $('#f').onsubmit = e => { e.preventDefault(); enviar(); };
}
function vNuevoPin() {
  const t = S.tmp; if (!t || !t.boletoPin) { location.hash = '#/telefono'; return; }
  app.innerHTML = `<section class="pant">${cab('Cree un PIN nuevo', 'telefono')}<div class="scroll"><form class="pad col" id="f" novalidate>
    <p class="mut">Número verificado: <b style="color:var(--blanco)">${esc(telTxt(t.telefono))}</b></p>
    <div><label class="l" for="pin" style="margin-top:0">PIN nuevo de 4 a 6 números</label><input class="inp pin" id="pin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6"></div>
    <div><label class="l" for="pin2" style="margin-top:0">Repita el PIN</label><input class="inp pin" id="pin2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6"></div>
    <div id="err"></div><button class="btn rojo" id="ok">Guardar y entrar</button>
  </form></div></section>`;
  $('#f').onsubmit = e => { e.preventDefault(); conBoton($('#ok'), async () => {
    if ($('#pin').value !== $('#pin2').value) return errorEn($('#err'), 'Los dos PIN no coinciden.');
    try { const j = await api('POST', '/api/pin/nuevo', { telefono: t.telefono, boleto: t.boletoPin, pin: $('#pin').value }); guardarSesion(j.token, j.usuario); toast('Listo: su PIN nuevo quedó guardado.'); despuesDeEntrar(); }
    catch (e) { errorEn($('#err'), e); }
  }); };
}

function vHuella() {
  const u = S.sesion.usuario, d = disp(), h = huellaNativa();
  const huellaApp = h && h.disponible, huellaWeb = !h;
  app.innerHTML = `<section class="pant"><div class="presenta">
    <div class="presenta-ilus seg-ilus">${ic('rostro')}${ic('huella')}</div>
    <h1>Entre rápido y seguro</h1>
    <p class="mut">La próxima vez entre con su rostro o su huella, sin escribir su número ni su PIN.</p>
    <div class="ventajas"><div>${ic('candado')}<span>Solo funciona en este teléfono: la llave queda guardada aquí y no se puede copiar.</span></div><div>${ic('escudo')}<span>Su PIN sigue sirviendo si cambia de teléfono.</span></div></div>
    <div id="err"></div>
    <div class="acciones">
      ${u.rostro && rostroPosible() ? `<button class="btn rojo" id="ar" ${d.rostro ? 'disabled' : ''}>${ic('rostro')}${d.rostro ? 'Rostro activado' : 'Entrar con mi rostro'}</button>` : ''}
      ${huellaApp || huellaWeb ? `<button class="btn ${u.rostro && rostroPosible() ? 'borde' : 'rojo'}" id="ah" hidden>${ic('huella')}Entrar con mi huella</button>` : ''}
      <button class="btn gris" id="no">Ahora no</button>
    </div>
  </div></section>`;
  const listo = () => { const quedan = [...app.querySelectorAll('#ar:not([disabled]), #ah:not([hidden]):not([disabled])')]; if (!quedan.length) despuesDeEntrar(true); };
  const ah = $('#ah');
  if (ah) {
    if (huellaApp) { ah.hidden = !!(d.huella && h.llave); }
    else llavesPosibles().then(si => { if (si && !leer('geadrive.huella')) ah.hidden = false; });
    ah.onclick = () => conBoton(ah, async () => {
      try { if (huellaApp) await activarHuella(); else await crearLlave(); ah.disabled = true; ah.innerHTML = `${ic('check')}Huella activada`; toast('Listo: la próxima vez entre con su huella.'); listo(); }
      catch (e) { if (e.codigo !== 'cancelado') errorEn($('#err'), e); }
    });
  }
  $('#ar') && ($('#ar').onclick = () => conBoton($('#ar'), async () => {
    try { await activarRostro(); $('#ar').disabled = true; $('#ar').innerHTML = `${ic('check')}Rostro activado`; toast('Listo: la próxima vez entre con su rostro.'); listo(); }
    catch (e) { errorEn($('#err'), e); }
  }));
  $('#no').onclick = () => { guardar('geadrive.huellaNo', true); despuesDeEntrar(true); };
}

function vPermisoUbicacion() {
  app.innerHTML = `<section class="pant"><div class="presenta">
    <div class="presenta-ilus"><svg viewBox="0 0 200 170" aria-hidden="true"><path d="M24 36 L176 20 L186 142 L36 156Z" fill="#23262A"/><g stroke="#2F3338" stroke-width="9" stroke-linecap="round"><path d="M30 92 L182 76"/><path d="M96 24 L106 150"/></g><circle cx="100" cy="86" r="34" fill="rgba(215,58,46,.18)"/><circle cx="100" cy="86" r="12" fill="#D73A2E" stroke="#F7F8F9" stroke-width="5"/></svg></div>
    <h1>Active su ubicación</h1>
    <p class="mut">${S.sesion && S.sesion.usuario.rol === 'piloto' ? 'Así le llegan las solicitudes más cercanas y el pasajero ve dónde viene usted.' : 'La usamos para marcar dónde lo recogen, sin que tenga que buscar la dirección. El piloto solo la ve mientras lo espera.'}</p>
    <div id="err"></div>
    <div class="acciones"><button class="btn rojo" id="si">Permitir ubicación</button><button class="btn gris" id="no">Ahora no</button></div>
  </div></section>`;
  const seguir = () => { guardar('geadrive.ubicVista', true); location.hash = S.sesion.usuario.rol === 'piloto' ? '#/piloto' : '#/viajar'; };
  $('#si').onclick = () => conBoton($('#si'), async () => { try { await ubicacionActual(); } catch (e) { toast(e.message, 4500); } seguir(); });
  $('#no').onclick = seguir;
}

function vSinServidor() {
  app.innerHTML = `<section class="pant"><div class="bien"><img src="emblema.webp" alt="" width="150" height="150"><h1>GEA<span>drive</span></h1>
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
  app.innerHTML = `<section class="pant">${cab('GEAdrive')}<div class="scroll"><div class="vacio"><b>No pudimos cargar la información</b>${esc(e.message)}</div><div class="sec"><button class="btn borde" id="re">Intentar de nuevo</button></div></div>${nav}</section>`;
  $('#re').onclick = render;
}

// Dirección aproximada del centro del mapa (OpenStreetMap / Nominatim)
let geoT, geoCtrl;
function direccionDe(lat, lng, listo) {
  clearTimeout(geoT);
  const n = ++direccionDe.n;
  geoT = setTimeout(async () => {
    let t = '';
    try { t = await GEAmapa.direccion(lat, lng); } catch {}
    if (n === direccionDe.n) listo(t || 'Punto en el mapa');
  }, 250);
}
direccionDe.n = 0;
let busT;
function buscarLugar(q, listo, cerca) {
  clearTimeout(busT);
  if (q.trim().length < 2) return listo(null);
  busT = setTimeout(async () => {
    try { listo(await GEAmapa.buscar(q, cerca || CENTRO)); } catch { listo([]); }
  }, 120);
}
// dos imágenes: la del tema claro y la del tema oscuro (se muestra una según el tema)
const vLado = k => `<img class="vlado v-cl" src="vehiculos/${k}-lado.webp?v=1" alt="" draggable="false" decoding="async"><img class="vlado v-os" src="vehiculos/${k}-lado-osc.webp?v=1" alt="" draggable="false" decoding="async">`;
const vArriba = (k, cls = '') => `<img class="${cls}" src="vehiculos/${k in VEH_IMG ? k : 'mototaxi'}-arriba.webp?v=1" alt="" draggable="false" decoding="async">`;
const pasajeros = t => /pasajero/.test(t.d) ? t.d : t.d + ' pasajeros';
const tabsVehiculo = sel => tiposOn().length === 1 ? (([k, t]) => `<div class="tipo-unico">${vLado(k)}<span><b>${t.n}</b><small class="mut">${pasajeros(t)} · desde Q${tarifa(k).minimo}</small></span></div>`)(tiposOn()[0]) : `<div class="tabs-v" role="tablist">${tiposOn().map(([k, t]) => `<button type="button" role="tab" aria-selected="${sel === k}" class="tab-v ${sel === k ? 'on' : ''}" data-t="${k}">${vLado(k)}<b>${t.n}</b><small>${ic('usuario')}${(t.d.match(/\d+/) || ['1'])[0]} · <em>Q${tarifa(k).minimo}</em></small></button>`).join('')}</div>`;
function editarReferencia(titulo, valor, guardarTxt) {
  const c = document.createElement('div'); c.className = 'cajon abajo';
  c.innerHTML = `<form class="hoja-modal"><b>${titulo}</b><p class="mut peq">Escriba una referencia para que el piloto lo encuentre: color de la casa, negocio cercano, esquina…</p><input class="inp" id="refm" maxlength="110" value="${esc(valor)}"><button class="btn rojo">Guardar</button></form>`;
  document.body.append(c); requestAnimationFrame(() => c.classList.add('on'));
  const i = $('#refm', c); setTimeout(() => { i.focus(); i.select(); }, 250);
  const cerrar = () => { c.classList.remove('on'); setTimeout(() => c.remove(), 250); };
  c.onclick = e => { if (e.target === c) cerrar(); };
  $('form', c).onsubmit = e => { e.preventDefault(); const v = i.value.trim(); if (v.length >= 2) guardarTxt(v); cerrar(); };
}

function nombreLugar(sugerencia, listo) {
  const c = document.createElement('div'); c.className = 'cajon abajo';
  c.innerHTML = `<form class="hoja-modal"><b>Guardar este destino</b><p class="mut peq">Póngale un nombre corto: Casa, Trabajo, Mamá…</p><input class="inp" id="nl" maxlength="30" placeholder="Nombre del lugar"><button class="btn rojo" type="submit">Guardar</button></form>`;
  document.body.append(c); requestAnimationFrame(() => c.classList.add('on'));
  const i = $('#nl', c); setTimeout(() => i.focus(), 250);
  const cerrar = () => { c.classList.remove('on'); setTimeout(() => c.remove(), 250); };
  c.onclick = e => { if (e.target === c) cerrar(); };
  $('form', c).onsubmit = e => { e.preventDefault(); const n = i.value.trim(); if (n.length >= 2) { listo(n); cerrar(); } };
}
const horaLocal = ms => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
function programarViaje(P) {
  const c = document.createElement('div'); c.className = 'cajon abajo';
  const min = Date.now() + 25 * 60000;
  c.innerHTML = `<form class="hoja-modal"><b>Programar este viaje</b><p class="mut peq">Elija el día y la hora a la que quiere que lo recojan. Diez minutos antes empezamos a buscar piloto y le avisamos para que elija su oferta.</p><input class="inp" id="hp" type="datetime-local" min="${horaLocal(min)}" max="${horaLocal(Date.now() + 47 * 3600000)}" value="${horaLocal(Math.ceil((Date.now() + 3600000) / 900000) * 900000)}"><div id="errp"></div><button class="btn rojo" type="submit">Programar por ${q(P.oferta)}</button></form>`;
  document.body.append(c); requestAnimationFrame(() => c.classList.add('on'));
  const cerrar = () => { c.classList.remove('on'); setTimeout(() => c.remove(), 250); };
  c.onclick = e => { if (e.target === c) cerrar(); };
  $('form', c).onsubmit = e => { e.preventDefault(); const b = $('button', c), hora = new Date($('#hp', c).value).getTime();
    if (!hora || hora < Date.now() + 20 * 60000) return errorEn($('#errp', c), 'Elija una hora al menos 20 minutos desde ahora.');
    conBoton(b, async () => {
      const limpio = x => ({ txt: x.txt, lat: x.lat, lng: x.lng });
      try { await api('POST', '/api/programados', { tipo: P.tipo, origen: limpio(P.origen), destino: limpio(P.destino), oferta: P.oferta, distancia_km: P.distKm || undefined, recoger: P.recoger || 'calle', cuatro: !!P.cuatro, envio: !!P.envio, hora });
        cerrar(); S.pedido = null; toast('Viaje programado. Le avisaremos cuando empiece a buscar piloto.', 5000); location.hash = '#/programados'; }
      catch (er) { if (er.codigo === 'rostro') { cerrar(); S.sesion.usuario.rostro = false; return pedirRegistroFacial('#/viajar'); } errorEn($('#errp', c), er); }
    }); };
}

// viajes de ciudad en ciudad: parque central (las más pedidas desde la costa van primero)
const CIUDADES = [['Ciudad de Guatemala', 14.6418, -90.5133, 1], ['Escuintla', 14.3009, -90.7858, 1], ['Retalhuleu', 14.5372, -91.6776], ['Quetzaltenango', 14.8347, -91.5181], ['Mazatenango', 14.5342, -91.5033], ['Coatepeque', 14.7040, -91.8630], ['San Marcos', 14.9659, -91.7958], ['Totonicapán', 14.9117, -91.3611], ['Sololá', 14.7722, -91.1833], ['Champerico', 14.2945, -91.9142], ['San Felipe Reu', 14.6207, -91.5961], ['Malacatán', 14.9111, -92.0578]];
function elegirCiudad(P, origen) {
  const lista = CIUDADES.map(([n, lat, lng, top]) => ({ n, lat, lng, top: top || 0, km: kmEntre([origen.lat, origen.lng], [lat, lng]) })).filter(x => x.km > 4).sort((a, b) => b.top - a.top || a.km - b.km);
  const c = document.createElement('div'); c.className = 'cajon abajo';
  c.innerHTML = `<div class="hoja-modal"><b>¿A qué ciudad viaja?</b><p class="mut peq">En auto o moto. Usted propone el precio y puede ajustar el punto exacto de llegada.</p><div class="ciudades">${lista.map((x, i) => `<button type="button" data-i="${i}"><b>${x.n}</b><small class="mut">${Math.round(x.km)} km en línea recta</small></button>`).join('')}</div><button type="button" class="btn borde" id="otroM">Otro municipio o aldea</button></div>`;
  document.body.append(c); requestAnimationFrame(() => c.classList.add('on'));
  const cerrar = () => { c.classList.remove('on'); setTimeout(() => c.remove(), 250); };
  c.onclick = e => { if (e.target === c) cerrar(); };
  const seguir = paso => { if (P.tipo === 'mototaxi') P.tipo = tiposOn().some(([k]) => k === 'auto') ? 'auto' : 'moto'; P.oferta = null; P.origen = origen; P.paso = paso; cerrar(); vPedir(); };
  $$('[data-i]', c).forEach(b => b.onclick = () => { const x = lista[+b.dataset.i]; P.destino = { txt: `${x.n}, Parque Central`, lat: x.lat, lng: x.lng, editado: true }; seguir('detalle'); });
  $('#otroM', c).onclick = () => { P.destino = null; seguir('destino'); };
}

// reglas por vehículo (las decide el servidor; aquí se avisa y se marca «4 personas» o «Envío»)
function avisoRegla(P) {
  const r = C.control?.reglas; if (!r || !r.activo) return '';
  const h = new Date(Date.now() - 6 * 3600000).toISOString().slice(11, 16), jornada = h >= r.desde && h < r.hasta;
  const casco = p => kmEntre([r.lat, r.lng], [p.lat, p.lng]) <= r.casco_km, dentro = casco(P.origen) && casco(P.destino);
  if (P.tipo === 'mototaxi' && kmEntre([P.origen.lat, P.origen.lng], [P.destino.lat, P.destino.lng]) > r.mototaxi_km) return `<p class="mut peq">Ese destino es muy lejos para mototaxi. Para ir a otro municipio pida auto o moto.</p>`;
  const marca = (k, t) => `<label class="peq" style="display:flex;gap:8px;align-items:center;min-height:40px"><input type="checkbox" id="marca" data-k="${k}" ${P[k] ? 'checked' : ''}> ${t}</label>`;
  if (P.tipo === 'mototaxi' && !jornada) return `<p class="mut peq">El mototaxi trabaja de ${r.desde} a ${r.hasta}. Ahora puede pedir auto o moto.</p>`;
  if (P.tipo === 'auto' && dentro) return `<p class="mut peq">En el casco urbano, de ${r.desde} a ${r.hasta}, el auto es solo para 4 personas.</p>${marca('cuatro', 'Somos 4 personas (con o sin equipaje)')}`;
  if (P.tipo === 'moto') return marca('envio', 'Es un envío o mensajería');
  return '';
}

function vPedir() {
  const P = S.pedido = S.pedido || { paso: 'origen', tipo: 'mototaxi', origen: null, destino: null, oferta: null };
  if (!TIPOS_ON.includes(P.tipo)) { P.tipo = tiposOn()[0][0]; P.oferta = null; }
  if (P.paso === 'detalle') return vDetalle();
  const esO = P.paso === 'origen';
  const previo = esO ? P.origen : P.destino;
  app.innerHTML = `<section class="pant pant-mapa">
    <div class="mapa-caja mapa-full" id="mapa">
      <div class="mapa-sup2">${esO ? botonPerfil() : `<button class="menu-btn" id="atr" aria-label="Volver">${ic('atras')}</button><div class="buscador"><span class="lupa">${ic('lupa')}</span><input id="bus" placeholder="Buscar destino" autocomplete="off" enterkeyhint="search" aria-label="Buscar destino"></div>`}</div>
      <div id="res" class="resultados" hidden></div>
      <button class="burbuja" id="bur" type="button"><span><small>${esO ? 'Punto de recogida' : 'Destino'}</small><b id="dir">${esc(previo ? previo.txt : 'Buscando dirección…')}</b></span>${ic('derecha')}</button>
      <button class="mapa-btn" id="gps" aria-label="Ir a mi ubicación">${ic('navegar')}</button>
      ${esO ? '<div class="prec" id="prec" role="status" hidden></div>' : ''}
    </div>
    <div class="hoja hoja-pie">${esO
      ? `<div class="saludo"><small>${saludoHora()}, ${esc((S.sesion?.usuario?.nombre || '').split(' ')[0])}</small><b>¿A dónde vamos?</b></div><button class="buscar" id="dest">${ic('lupa')}<span>Destino y su precio</span></button>${tiposOn().some(([k]) => k !== 'mototaxi') ? `<button class="buscar otra" id="otra">${ic('navegar')}<span>Viajar a otra ciudad</span></button>` : ''}<button type="button" class="ser-pil" id="serpil">${ic('volante')}<span><b>Sea piloto GEAdrive</b><small>Regístrese aquí</small></span>${ic('derecha')}</button>${tabsVehiculo(P.tipo)}${bannerPromo()}`
      : `<div id="err"></div><button class="btn rojo" id="ok">Confirmar destino</button>`}</div>
    ${esO ? navP('viajar') : ''}
  </section>`;
  // el botón de GPS siempre queda justo encima de la hoja inferior (su alto cambia con la promoción)
  const altoHoja = () => { const h = $('.hoja-pie'), pm = $('.pant-mapa'); if (h && pm) pm.style.setProperty('--hoja-h', h.offsetHeight + 'px'); };
  altoHoja(); requestAnimationFrame(altoHoja);
  const centro = previo ? [previo.lat, previo.lng] : esO ? CENTRO : [P.origen.lat + .004, P.origen.lng + .004];
  const m = crearMapa($('#mapa'), { centro, zoom: 16, mira: true });
  if (m) { const hp = $('.hoja-pie'), nav = $('.nav-pill'); const fijarRelleno = () => m.relleno(hp ? hp.offsetHeight - (nav ? 0 : 0) - 24 : 0); fijarRelleno(); requestAnimationFrame(fijarRelleno); }
  if (!esO && m) marcar(m, [P.origen.lat, P.origen.lng], 'pin-o', 18);
  let txt = previo ? previo.txt : '', editado = !!(previo && previo.editado);
  const ponerTxt = t => { txt = t; const d = $('#dir'); if (d) d.textContent = t; };
  const actualizarDir = () => { if (!m || editado) return; const c = m.getCenter(); $('#dir') && ($('#dir').textContent = 'Buscando dirección…'); direccionDe(c.lat, c.lng, ponerTxt); };
  if (m) { m.on('movestart', () => $('#bur') && $('#bur').classList.add('mov')); m.on('moveend', () => { $('#bur') && $('#bur').classList.remove('mov'); if (editado && previo && kmEntre([previo.lat, previo.lng], [m.getCenter().lat, m.getCenter().lng]) > .03) editado = false; actualizarDir(); }); }
  if (!previo) actualizarDir();
  // mientras se mueve o acerca el mapa con los dedos, la ventana de abajo se esconde; al soltar, regresa
  if (m) {
    const pant = $('.pant-mapa'); let volver = 0;
    const SOLTAR = ['mouseup', 'touchend', 'touchcancel'];
    const mostrar = () => { SOLTAR.forEach(e => window.removeEventListener(e, mostrar, true)); clearTimeout(volver); volver = setTimeout(() => pant.classList.remove('mini'), 500); };
    // además de «moveend», se escucha cuando se levanta el dedo: así la ventana nunca se queda escondida
    const esconder = () => { clearTimeout(volver); pant.classList.add('mini'); SOLTAR.forEach(e => window.addEventListener(e, mostrar, true)); };
    m.on('dragstart', esconder);
    m.on('zoomstart', e => { if (e && e.originalEvent) esconder(); });
    m.on('moveend', mostrar);
  }
  revisarPiloto();
  $('#serpil') && ($('#serpil').onclick = () => cambiarModo('piloto'));   // si ya es piloto cambia de modo; si no, abre el registro
  $('#bur').onclick = () => editarReferencia(esO ? 'Punto de recogida' : 'Destino', txt, v => { editado = true; ponerTxt(v); });
  // GPS progresivo: centra el mapa con cada lectura mejor, hasta que la persona mueva el mapa a mano
  let tocado = false;
  if (m) m.on('dragstart', () => { tocado = true; const pr = $('#prec'); if (pr) pr.hidden = true; });
  const precision = f => { const pr = $('#prec'); if (!pr || !esO) return; pr.hidden = false;
    pr.className = 'prec ' + (f.acc <= 30 ? 'ok' : f.acc <= 100 ? 'media' : 'mala');
    pr.textContent = f.acc <= 30 ? `Ubicación precisa (±${f.acc} m)` : f.acc <= 100 ? `Precisión ±${f.acc} m · confirme que el pin esté en su punto` : `Señal débil (±${f.acc >= 1000 ? (f.acc / 1000).toFixed(1) + ' km' : f.acc + ' m'}): mueva el mapa hasta su punto exacto`; };
  const irGps = async silencio => {
    tocado = false;
    const pr = $('#prec'); if (pr && esO) { pr.hidden = false; pr.className = 'prec media'; pr.textContent = 'Buscando su ubicación con GPS…'; }
    try { const f = await ubicacionPrecisa({ objetivo: 25, maxMs: 15000, alMejorar: f => { if (!tocado && m) m.setView(f.ll, f.acc > 300 ? 15 : 17); precision(f); } });
      if (!tocado && m) m.setView(f.ll, f.acc > 300 ? 15 : 17); precision(f);
      if (f.viejo && esO) { const p2 = $('#prec'); if (p2) { p2.className = 'prec mala'; p2.textContent = 'Sin señal de GPS: se usa su última ubicación. Mueva el mapa hasta su punto.'; } } }
    catch (e) { const p2 = $('#prec'); if (p2 && esO) { p2.className = 'prec mala'; p2.textContent = 'No se encontró su ubicación: mueva el mapa hasta su punto.'; } if (!silencio) toast(e.message, 4500); }
  };
  $('#gps').onclick = () => irGps(false);
  if (esO && !previo) irGps(true);
  const fijar = () => { const c = m.getCenter(); return { txt: (txt || 'Punto en el mapa').slice(0, 110), lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6), editado }; };
  if (esO) {
    $$('.tab-v', app).forEach(b => b.onclick = () => { P.tipo = b.dataset.t; P.oferta = null; $$('.tab-v', app).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); }); });
    $('#dest').onclick = () => { if (!m) return toast('El mapa no cargó. Revise su conexión.'); P.origen = fijar(); P.paso = 'destino'; vPedir(); };
    if ($('#otra')) $('#otra').onclick = () => { if (!m) return toast('El mapa no cargó. Revise su conexión.'); elegirCiudad(P, fijar()); };
    return;
  }
  $('#atr').onclick = () => { P.paso = 'origen'; vPedir(); };
  const bus = $('#bus'), res = $('#res');
  const elegir = x => { res.hidden = true; bus.value = ''; bus.blur(); editado = true; ponerTxt(x.txt.slice(0, 110)); m && m.setView([x.lat, x.lng], 17); };
  const atajos = () => {
    const L = lugares(), items = [...L.guardados.map((x, g) => ({ ...x, g })), ...L.recientes];
    if (!items.length) { res.hidden = true; return; }
    res.hidden = false;
    res.innerHTML = items.map((x, i) => `<button data-i="${i}">${ic(x.g != null ? 'estrella' : 'reloj2')}<span><b>${esc(x.n || x.txt)}</b><small>${esc(x.g != null ? x.txt : 'Reciente')}</small></span>${x.g != null ? `<i class="quita" data-qg="${x.g}" aria-label="Quitar lugar">×</i>` : ''}</button>`).join('');
    $$('button', res).forEach(b => b.onclick = e => { const qq = e.target.closest('[data-qg]'); if (qq) { e.stopPropagation(); quitarLugar(+qq.dataset.qg); return atajos(); } elegir(items[+b.dataset.i]); });
  };
  bus.onfocus = () => { if (!bus.value.trim()) atajos(); };
  bus.oninput = () => buscarLugar(bus.value, l => {
    if (!l) { if (bus.value.trim()) res.hidden = true; else atajos(); return; }
    res.hidden = false;
    res.innerHTML = l.length ? l.map((x, i) => `<button data-i="${i}">${ic('pin')}<span><b>${esc(x.txt)}</b><small>${esc(x.sub)}</small></span></button>`).join('') : '<p class="mut peq" style="padding:14px">Sin resultados. Mueva el mapa hasta el lugar.</p>';
    $$('button', res).forEach(b => b.onclick = () => { const x = l[+b.dataset.i]; res.hidden = true; bus.value = ''; bus.blur(); editado = true; ponerTxt(x.txt.slice(0, 110)); m && m.setView([x.lat, x.lng], 17); });
  }, m ? [m.getCenter().lat, m.getCenter().lng] : null);
  $('#ok').onclick = () => {
    if (!m) return errorEn($('#err'), 'El mapa no cargó. Revise su conexión.');
    const pt = fijar();
    if (kmEntre([P.origen.lat, P.origen.lng], [pt.lat, pt.lng]) < 0.1) return errorEn($('#err'), 'El destino está demasiado cerca del punto de recogida.');
    P.destino = pt; P.paso = 'detalle'; P.oferta = null; vPedir();
  };
}

function vDetalle() {
  const P = S.pedido;
  app.innerHTML = `<section class="pant">
    <div class="mapa-caja mapa-alto" id="mapa"><div class="mapa-sup2"><button class="menu-btn" id="atr" aria-label="Volver">${ic('atras')}</button></div></div>
    <div class="hoja"><div class="asa"></div><div class="scroll"><div class="sec col" id="paso"></div></div></div></section>`;
  const m = crearMapa($('#mapa'));
  const o = [P.origen.lat, P.origen.lng], d = [P.destino.lat, P.destino.lng];
  let dist = kmEntre(o, d) * 1.3, rc = null;
  if (m) { marcar(m, o, 'pin-o', 18); marcar(m, d, 'pin-d', 18); encuadrar(m, [o, d]); }
  $('#atr').onclick = () => { P.paso = 'destino'; vPedir(); };
  P.distKm = null;
  trazador(m)(o, d).then(r => {
    if (!r || !$('#ok')) return;
    const sugAntes = conRecogida(P.tipo, sugerido(P.tipo, dist), P.recoger);
    rc = r; dist = r.km; P.distKm = Math.round(r.km * 100) / 100;
    // burbuja con el tiempo estimado en la mitad de la ruta
    if (m && r.linea && r.linea.length > 1) m.marca(r.linea[Math.floor(r.linea.length / 2)], `<div class="burbuja-t">${ic('reloj')}${Math.max(1, Math.round(r.min * 1.15))} min</div>`, { z: 4 });
    if (P.oferta === sugAntes) P.oferta = null;
    pinta();
  });
  const paso = $('#paso');
  const pinta = () => {
    const sug = conRecogida(P.tipo, sugerido(P.tipo, dist), P.recoger), T = tarifa(P.tipo), casa = P.recoger === 'casa', rq = casa ? sug - sugerido(P.tipo, dist) : 0;
    if (P.oferta == null || P.oferta < T.minimo || (P.oferta - T.minimo) % T.paso) P.oferta = Math.max(sug, P.oferta == null ? 0 : T.minimo + Math.ceil(Math.max(0, P.oferta - T.minimo) / T.paso) * T.paso);
    paso.innerHTML = `
      <div class="ruta-res ruta-btn"><button id="camO"><i class="punto" style="background:var(--blanco)"></i><span>${esc(P.origen.txt)}</span></button><button id="camD"><i class="punto" style="background:var(--rojo2);border-radius:3px"></i><span>${esc(P.destino.txt)}</span></button><span class="mut peq" style="font-weight:500">${rc ? `${dist.toFixed(1)} km por calles · ${minutos(rc)}` : `Aprox. ${dist.toFixed(1)} km`}</span></div>
      ${tabsVehiculo(P.tipo)}
      ${avisoRegla(P)}
      ${selectorRecoger(P)}
      <div class="tarifa-card"><p class="tarifa-t">¿Cuánto quiere pagar?</p><p class="etq">Sugerido ${q(sug)}${rq ? ` (incluye ${q(rq)} por recogerlo en casa)` : ''}</p>
        <div class="precio"><button id="menos" aria-label="Bajar Q${T.paso}" ${P.oferta <= T.minimo ? 'disabled' : ''}>−</button><div class="monto">${q(P.oferta)}<small>Pago en efectivo</small></div><button id="mas" aria-label="Subir Q${T.paso}">+</button></div>
        <input type="range" class="desliza" id="desl" min="${T.minimo}" max="${Math.max(sug * 3, T.minimo + T.paso * 10)}" step="${T.paso}" value="${P.oferta}" aria-label="Su oferta" style="--p:${Math.round((P.oferta - T.minimo) / (Math.max(sug * 3, T.minimo + T.paso * 10) - T.minimo) * 100)}%">
        <div class="desliza-l"><span>${q(T.minimo)}</span><span>${q(Math.max(sug * 3, T.minimo + T.paso * 10))}</span></div>
        <p class="mut peq" style="margin-top:8px">${P.oferta < sug ? `Por debajo de lo sugerido: puede tardar más en encontrar piloto${casa ? '. El piloto decide si acepta o le contraoferta' : ''}.` : P.oferta > sug ? 'Buena oferta: los pilotos cercanos responden más rápido.' : rq ? `Precio sugerido para ${dist ? dist.toFixed(1) + ' km' : 'esta distancia'} con ${q(rq)} por recogerlo en la puerta de su casa. Puede ofrecer menos: el piloto decide si acepta o le contraoferta.` : `Precio justo para ${dist ? dist.toFixed(1) + ' km' : 'esta distancia'}. Dentro de la misma zona ${q(T.minimo)}; cruzar la ciudad desde ${q(T.minimo + T.paso)}.`}</p></div>
      <div class="compromiso">${ic('alerta')}<p><b>El piloto sale por usted en cuanto acepte.</b> Si cancela cuando ya va en camino o no se presenta, recibe una falta: la 2.ª lo bloquea 24 h y la 3.ª suspende su cuenta.</p></div>
      <div id="err"></div>
      <button class="btn rojo" id="ok">Buscar piloto por ${q(P.oferta)}</button>
      <button class="btn borde" id="prog">${ic('reloj2')}Programar para más tarde</button>
      ${lugares().guardados.some(x => mismoLugar(x, P.destino)) ? '' : `<button class="btn borde" id="gd">${ic('estrella')}Guardar este destino</button>`}`;
    const faltaRecoger = () => { if (P.recoger) return false; const r = $('#recoger'); r.classList.add('falta'); r.scrollIntoView({ block: 'center', behavior: 'smooth' }); errorEn($('#err'), 'Elija dónde lo recogemos: en la calle o en la puerta de su casa.'); return true; };
    $$('.rec', paso).forEach(b => b.onclick = () => { const antes = conRecogida(P.tipo, sugerido(P.tipo, dist), P.recoger); P.recoger = b.dataset.r; if (P.oferta === antes) P.oferta = null; pinta(); });
    $('#prog').onclick = () => { if (faltaRecoger()) return; if (faltaRostro()) return pedirRegistroFacial('#/viajar'); programarViaje(P); };
    $('#gd') && ($('#gd').onclick = () => nombreLugar(P.destino.txt, n => { guardarLugar(n, P.destino); toast('Destino guardado.'); pinta(); }));
    $$('.tab-v', paso).forEach(b => b.onclick = () => { P.tipo = b.dataset.t; P.oferta = null; pinta(); });
    $('#marca') && ($('#marca').onchange = e => { P[e.target.dataset.k] = e.target.checked; $('#err').innerHTML = ''; });
    $('#menos').onclick = () => { P.oferta = Math.max(T.minimo, P.oferta - T.paso); pinta(); };
    $('#mas').onclick = () => { P.oferta = Math.min(1000, P.oferta + T.paso); pinta(); };
    // deslizador: mueve el precio en vivo y vuelve a calcular los avisos al soltarlo
    const dl = $('#desl'); dl.oninput = () => { P.oferta = +dl.value; const mx = +dl.max, mn = +dl.min; dl.style.setProperty('--p', Math.round((P.oferta - mn) / (mx - mn) * 100) + '%'); const mo = $('.monto', paso); if (mo && mo.firstChild) mo.firstChild.nodeValue = q(P.oferta); $('#ok').textContent = 'Buscar piloto por ' + q(P.oferta); }; dl.onchange = () => pinta();
    $('#camO').onclick = () => { P.paso = 'origen'; vPedir(); };
    $('#camD').onclick = () => { P.paso = 'destino'; vPedir(); };
    $('#ok').onclick = async () => { if (faltaRecoger()) return; if (faltaRostro()) return pedirRegistroFacial('#/viajar'); if (!(await aceptarCompromiso())) return; conBoton($('#ok'), async () => {
      if (avisosEstado() === 'default') activarAvisos(true).then(r => { if (r === 'granted') avisosActivados(); });
      const limpio = x => ({ txt: x.txt, lat: x.lat, lng: x.lng });
      try { const j = await api('POST', '/api/viajes', { tipo: P.tipo, origen: limpio(P.origen), destino: limpio(P.destino), oferta: P.oferta, distancia_km: P.distKm || undefined, recoger: P.recoger, cuatro: !!P.cuatro, envio: !!P.envio }); recordarDestino(P.destino); S.vistos = new Set(); vOfertas(j.viaje); }
      catch (e) { if (e.codigo === 'en_curso') return render(); if (e.codigo === 'rostro') { S.sesion.usuario.rostro = false; return pedirRegistroFacial('#/viajar'); } errorEn($('#err'), e); }
    }); };
  };
  pinta();
}

function vOfertas(v) {
  app.innerHTML = `<section class="pant">
    <div class="mapa-caja mapa-medio" id="mapa"><div class="mapa-sup2">${botonMenu()}</div></div>
    <div class="hoja"><div class="asa"></div><div class="scroll"><div class="sec col">
      <div class="buscando"><span class="pulso"></span><span style="flex:1">Buscando piloto · su oferta <b>${q(v.oferta)}</b> · ${TIPOS[v.tipo].n}${v.recoger === 'casa' ? ' · en su casa' : ''}</span><span class="mut peq" id="vence"></span></div>
      <div id="ofs" class="col"></div>
      <p class="mut peq" id="nada">Avisamos a los pilotos cercanos. Las ofertas aparecen aquí; usted elige cuál aceptar.</p>
      <div class="subir-t"><div><small>Su oferta</small><b id="ofv">${q(v.oferta)}</b></div><div class="subir-b"><button id="sm" aria-label="Bajar">−</button><button id="sp" aria-label="Subir">+</button></div><button class="btn rojo peq" id="subir" disabled>Subir tarifa</button></div>
      <p class="mut peq" style="margin-top:-4px">Si nadie responde, suba un poco su precio: los pilotos cercanos reciben el aviso otra vez.</p>
      <div id="err"></div>
      <button class="btn borde peq" id="can">Cancelar solicitud</button>
    </div></div></div>${navP('')}</section>`;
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
      const html = `<div class="of-cab">${ic('auto')}<span>${TIPOS[v.tipo].n} · ${esc(o.piloto.vehiculo || '')}</span>${o.piloto.favorito ? '<b class="fav">★ Favorito</b>' : ''}</div>
        <div class="fila">${avatar(o.piloto)}<div style="flex:1;min-width:0"><b>${esc(o.piloto.nombre)}</b><div class="mut peq">${calif(o.piloto)}${o.piloto.km != null ? ` · a ${o.piloto.km} km · ${Math.max(1, Math.round(o.piloto.km * 3))} min` : ''}</div><span class="placa" style="font-size:11px;padding:0 6px;margin-top:4px">${esc(o.piloto.placa || '')}</span></div><div class="monto-of">${q(o.monto)}<small>${o.monto > v.oferta ? 'contraoferta' : 'acepta su precio'}</small></div></div>
        <div class="of-bot"><button class="btn borde peq" data-no>Rechazar</button><button class="btn rojo peq" data-ok>Aceptar ${q(o.monto)}</button></div>`;
      if (!el) { el = document.createElement('div'); el.className = 'oferta'; el.dataset.id = o.id; caja.appendChild(el); if (!S.vistos.has(o.id)) { nuevas++; S.vistos.add(o.id); } }
      if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html;
        $('[data-no]', el).onclick = e => conBoton(e.currentTarget, async () => { try { await api('POST', `/api/viajes/${v.id}/rechazar`, { oferta_id: o.id }); el.remove(); $('#nada').hidden = !!$('.oferta', caja); } catch (er) { errorEn($('#err'), er); actualizar(); } });
        $('[data-ok]', el).onclick = e => conBoton(e.currentTarget, async () => {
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
  cada(1000, reloj); cada(4000, actualizar, 15000);
  alVivo(m => { if (m.t === 'conectado' || m.t === 'aviso' || (m.t === 'viaje' && m.v === v.id)) actualizar(); });
  // subir la tarifa sin volver a pedir el viaje
  const T = tarifa(v.tipo); let nueva = v.oferta;
  const pintaSubir = () => { $('#ofv').textContent = q(nueva); $('#sm').disabled = nueva <= v.oferta; const b = $('#subir'); b.disabled = nueva <= v.oferta; b.textContent = nueva > v.oferta ? `Subir a ${q(nueva)}` : 'Subir tarifa'; };
  $('#sp').onclick = () => { nueva = Math.min(1000, nueva + T.paso); pintaSubir(); };
  $('#sm').onclick = () => { nueva = Math.max(v.oferta, nueva - T.paso); pintaSubir(); };
  $('#subir').onclick = () => conBoton($('#subir'), async () => {
    try { const j = await api('POST', `/api/viajes/${v.id}/subir`, { oferta: nueva }); v.oferta = j.oferta; nueva = j.oferta; const bo = $('.buscando b'); if (bo) bo.textContent = q(v.oferta); toast('Tarifa subida. Avisamos otra vez a los pilotos cercanos.'); actualizar(); }
    catch (e) { errorEn($('#err'), e); }
  }).then(pintaSubir);
  $('#can').onclick = () => conBoton($('#can'), async () => { try { await api('POST', `/api/viajes/${v.id}/cancelar`); toast('Solicitud cancelada.'); if (S.pedido) S.pedido.paso = 'detalle'; render(); } catch (e) { errorEn($('#err'), e); } });
}

function vSinPiloto(v) {
  limpiar();
  app.innerHTML = `<section class="pant">${cab('Sin piloto disponible')}<div class="scroll"><div class="sec col">
    <div class="tarjeta"><b>Ningún piloto tomó su solicitud a tiempo.</b><p class="mut peq" style="margin-top:6px">Puede intentar de nuevo con una oferta un poco más alta o con otro tipo de vehículo.</p></div>
    <button class="btn rojo" id="re">Intentar de nuevo por ${q(v.oferta + tarifa(v.tipo).paso)}</button><button class="btn borde" id="camb">Cambiar oferta o vehículo</button>
  </div></div>${navP('')}</section>`;
  const base = { tipo: v.tipo, origen: v.origen, destino: v.destino, distancia_km: v.distancia_km, recoger: v.recoger === 'casa' ? 'casa' : 'calle' }, mas = v.oferta + tarifa(v.tipo).paso;
  $('#re').onclick = () => conBoton($('#re'), async () => { try { const j = await api('POST', '/api/viajes', { ...base, oferta: mas }); vOfertas(j.viaje); } catch (e) { toast(e.message); } });
  $('#camb').onclick = () => { S.pedido = { paso: 'detalle', ...base, oferta: mas }; vPedir(); };
}

// Enlace para que un familiar vea el viaje en vivo, sin descargar la app
// «Necesito ayuda»: PNC, contacto de emergencia con el viaje en vivo, o compartirlo con quien quiera
function ayudaUrgente(v) {
  const L = contactos(), c = document.createElement('div'); c.className = 'cajon abajo';
  c.innerHTML = `<div class="hoja-modal"><b>Pida ayuda</b><p class="mut peq">GEAdrive ya recibió su aviso. Si está en peligro, llame a la PNC.</p>
    <a class="btn rojo" href="tel:110">${ic('tel')}Llamar a la PNC (110)</a>
    ${L.length ? `<button class="btn gris" id="ay-c">${ic('chat')}Enviar mi viaje en vivo a ${esc(L[0].n)}</button>` : ''}
    <button class="btn gris" id="ay-s">${ic('compartir')}Compartir mi viaje en vivo</button></div>`;
  const cerrar = () => { c.classList.remove('on'); setTimeout(() => c.remove(), 250); };
  c.onclick = e => { if (e.target === c) cerrar(); };
  document.body.append(c); requestAnimationFrame(() => c.classList.add('on'));
  $('#ay-s', c).onclick = () => { cerrar(); compartirSeguimiento(v); };
  $('#ay-c', c) && ($('#ay-c', c).onclick = () => conBoton($('#ay-c', c), async () => {
    let token; try { token = (await api('POST', `/api/viajes/${v.id}/compartir`)).token; } catch (e) { toast(e.message); return; }
    const p = v.piloto || {};
    const texto = `Necesito ayuda. Voy en GEAdrive con ${p.nombre || 'un piloto'}, placa ${p.placa || ''}. Vea mi viaje en vivo: ${location.origin}/seguir/#${token}`;
    cerrar(); location.href = `https://wa.me/${waTel(L[0].t)}?text=${encodeURIComponent(texto)}`;
  }));
}
async function compartirSeguimiento(v) {
  const p = v.piloto || {};
  let token;
  try { token = (await api('POST', `/api/viajes/${v.id}/compartir`)).token; } catch (e) { toast(e.message); return; }
  const url = `${location.origin}/seguir/#${token}`;
  const texto = `Voy en GEAdrive (${TIPOS[v.tipo].n}) con ${p.nombre || ''}, placa ${p.placa || ''}. Siga mi viaje en vivo aquí:`;
  if (navigator.share) { try { await navigator.share({ title: 'Mi viaje en GEAdrive', text: texto, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  window.open(`https://wa.me/?text=${encodeURIComponent(texto + ' ' + url)}`, '_blank', 'noopener');
}

// La primera vez que pide un viaje, el pasajero acepta el compromiso de no dejar plantado al piloto
function aceptarCompromiso() {
  if (leer('geadrive.compromiso')) return Promise.resolve(true);
  return new Promise(ok => {
    const c = document.createElement('div'); c.className = 'cajon abajo'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Compromiso con su piloto');
    c.innerHTML = `<div class="hoja-modal comp"><span class="comp-ic">${ic('alerta')}</span><b style="font-size:20px">Respete el tiempo de su piloto</b>
      <p>Cuando usted acepta una oferta, el piloto deja otros viajes y sale a buscarlo. Por eso:</p>
      <ul class="comp-l"><li><b>Cancelar es gratis solo en los primeros 3 minutos</b> después de aceptar.</li>
        <li>Si el piloto llega y <b>usted no aparece en 5 minutos</b>, el viaje se cancela.</li>
        <li>Cada vez cuenta como <b>una falta</b>: la 1.ª es un aviso, con la 2.ª en 30 días <b>no podrá usar GEAdrive por 24 horas</b> y con la 3.ª <b>su cuenta se suspende</b>.</li></ul>
      <button class="btn rojo" id="cs">Entendido, me comprometo</button><button class="btn borde peq" id="cn">Ahora no</button></div>`;
    document.body.append(c); requestAnimationFrame(() => c.classList.add('on'));
    const fin = r => { c.classList.remove('on'); setTimeout(() => c.remove(), 250); ok(r); };
    $('#cs', c).onclick = () => { guardar('geadrive.compromiso', Date.now()); fin(true); };
    $('#cn', c).onclick = () => fin(false);
  });
}
// ¿cancelar ahora cuenta como falta? (mismas reglas que el servidor)
const cancelaTarde = v => v.estado === 'llego' || (v.estado === 'aceptado' && v.aceptado_ts && Date.now() - v.aceptado_ts > 3 * 60000);
function avisoFalta(f) {
  if (!f) return;
  const c = document.createElement('div'); c.className = 'cajon abajo'; c.setAttribute('role', 'alertdialog');
  c.innerHTML = `<div class="hoja-modal comp"><span class="comp-ic">${ic('alerta')}</span><b style="font-size:20px">${f.faltas >= 3 ? 'Cuenta suspendida' : f.faltas === 2 ? 'Segunda falta' : 'Recibió una falta'}</b><p>${esc(f.mensaje)}</p><button class="btn rojo" id="ok">Entendido</button></div>`;
  document.body.append(c); requestAnimationFrame(() => c.classList.add('on'));
  $('#ok', c).onclick = () => { c.classList.remove('on'); setTimeout(() => c.remove(), 250); };
}

/* ---------- mensajes y llamadas dentro de la app (pasajero ↔ piloto) ---------- */
const RESP_RAPIDAS = {
  pasajero: ['Ya voy saliendo', 'Estoy en la entrada', '¿Por dónde viene?', 'Espéreme 2 minutos, por favor'],
  piloto: ['Voy en camino', 'Ya llegué, lo espero afuera', 'Hay tráfico, llego en unos minutos', '¿Dónde lo encuentro?']
};
const COM = { viaje: null, otro: null, rol: null, chat: null, ultimoVisto: 0, llamada: null, ice: null, iceTs: 0 };
const botonesCom = () => `<div class="acciones3"><button type="button" id="b-chat">${ic('chat')}Mensaje<i class="badge-com" id="nb" hidden></i></button><button type="button" id="b-llamar">${ic('tel')}Llamar</button><button type="button" class="sos" id="b-sos">${ic('alerta')}Emergencia</button></div>`;
function iniciarCom(v, otro, rol) {
  COM.viaje = v.id; COM.otro = otro; COM.rol = rol;
  $('#b-sos') && ($('#b-sos').onclick = () => emergencia(v));
  $('#b-chat').onclick = () => abrirChat();
  $('#b-llamar').onclick = () => llamar();
  const revisar = async () => {
    try {
      const j = await api('GET', `/api/viajes/${v.id}/com`);
      const nb = $('#nb'); if (nb) { nb.hidden = !j.no_leidos || !!COM.chat; nb.textContent = j.no_leidos > 9 ? '9+' : j.no_leidos; }
      if (j.ultimo > COM.ultimoVisto && !COM.chat) { COM.ultimoVisto = j.ultimo; alertar(); }
      const l = j.llamada;
      if (l && l.entrante && l.estado === 'sonando' && !COM.llamada) llamadaEntrante(l);
    } catch {}
  };
  revisar(); cada(3000, revisar, 15000);
  alVivo(m => { if (m.t === 'conectado' || m.t === 'llamada' || (m.t === 'aviso' && /^(chat|llamada)-/.test(m.tag || ''))) revisar(); });
}

// ----- chat -----
function abrirChat() {
  if (COM.chat) return;
  const c = document.createElement('div'); c.className = 'cajon abajo'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Mensajes');
  c.innerHTML = `<form class="hoja-modal chat" autocomplete="off">
    <div class="chat-cab"><span class="av">${esc(iniciales(COM.otro.nombre))}</span><div style="flex:1;min-width:0"><b>${esc(primerNombre(COM.otro.nombre))}</b><small class="mut">${COM.rol === 'piloto' ? 'Pasajero' : 'Su piloto'}</small></div>
      <button type="button" class="chat-ico" id="ch-tel" aria-label="Llamar">${ic('tel')}</button><button type="button" class="chat-ico" id="ch-x" aria-label="Cerrar">${ic('cerrar')}</button></div>
    <div class="chat-lista" id="ch-l" aria-live="polite"><div class="mut peq" style="text-align:center;padding:20px">Cargando…</div></div>
    <div class="chat-rap">${RESP_RAPIDAS[COM.rol].map(t => `<button type="button" class="chip">${esc(t)}</button>`).join('')}</div>
    <div class="chat-pie"><input class="inp" id="ch-t" maxlength="500" placeholder="Escriba un mensaje" enterkeyhint="send"><button class="chat-env" id="ch-e" aria-label="Enviar">${ic('enviar')}</button></div>
  </form>`;
  document.body.append(c); requestAnimationFrame(() => c.classList.add('on'));
  const nb = $('#nb'); if (nb) nb.hidden = true;
  let ultimo = 0, tic = null;
  const lista = $('#ch-l', c);
  const hora = ts => new Date(ts).toLocaleTimeString('es-GT', { hour: 'numeric', minute: '2-digit' });
  const burbuja = x => x.sistema ? `<div class="msj sis">${ic('tel')}${esc(x.texto)} · ${hora(x.ts)}</div>` : `<div class="msj ${x.mio ? 'mio' : ''}"><span>${esc(x.texto)}</span><small>${hora(x.ts)}</small></div>`;
  const cargar = async () => {
    try {
      const j = await api('GET', `/api/viajes/${COM.viaje}/mensajes?desde=${ultimo}`);
      if (!ultimo) lista.innerHTML = j.mensajes.length ? '' : `<div class="chat-vacio">Escríbale a ${esc(primerNombre(COM.otro.nombre))}. Sus mensajes se guardan solo con este viaje.</div>`;
      if (j.mensajes.length) {
        const v = lista.querySelector('.chat-vacio'); if (v) v.remove();
        const abajo = lista.scrollHeight - lista.scrollTop - lista.clientHeight < 60;
        lista.insertAdjacentHTML('beforeend', j.mensajes.map(burbuja).join(''));
        if (ultimo && j.mensajes.some(x => !x.mio)) alertar();
        ultimo = j.mensajes[j.mensajes.length - 1].id; COM.ultimoVisto = Math.max(COM.ultimoVisto, ultimo);
        if (abajo || j.mensajes.some(x => x.mio)) lista.scrollTop = lista.scrollHeight;
      }
    } catch (e) { if (!ultimo) lista.innerHTML = `<div class="error">${esc(e.message)}</div>`; }
  };
  const enviar = async txt => {
    txt = String(txt || '').trim(); if (!txt) return;
    const t = $('#ch-t', c); t.value = '';
    try { await api('POST', `/api/viajes/${COM.viaje}/mensajes`, { texto: txt }); await cargar(); }
    catch (e) { t.value = txt; toast(e.message); }
  };
  const cerrar = () => { clearInterval(tic); COM.chat = null; c.classList.remove('on'); setTimeout(() => c.remove(), 250); };
  COM.chat = { cerrar };
  c.onclick = e => { if (e.target === c) cerrar(); };
  $('#ch-x', c).onclick = cerrar;
  $('#ch-tel', c).onclick = () => { cerrar(); llamar(); };
  $$('.chat-rap .chip', c).forEach(b => b.onclick = () => enviar(b.textContent));
  $('form', c).onsubmit = e => { e.preventDefault(); enviar($('#ch-t', c).value); };
  cargar(); tic = setInterval(() => { if (!document.hidden) cargar(); }, 2500);
}

// ----- llamadas (WebRTC, solo audio). El servidor solo intercambia los datos de conexión; la voz va directa o por TURN -----
async function servidoresIce() {
  if (COM.ice && Date.now() - COM.iceTs < 50 * 60000) return COM.ice;
  try { const j = await api('GET', '/api/rtc'); COM.ice = j.iceServers; COM.iceTs = Date.now(); } catch { COM.ice = [{ urls: 'stun:stun.l.google.com:19302' }]; }
  return COM.ice;
}
const esperarIce = pc => new Promise(ok => {
  if (pc.iceGatheringState === 'complete') return ok();
  const t = setTimeout(ok, 3500);
  pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } });
});
let timbre = null;
function sonarTimbre(entrante) {
  pararTimbre();
  const uno = () => {
    try { navigator.vibrate && navigator.vibrate(entrante ? [800, 350, 800, 350, 800] : 0); } catch {}
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      const t = audio.currentTime, notas = entrante ? [[0, 784], [.2, 988], [.4, 784], [.6, 988], [1, 784], [1.2, 988], [1.4, 784], [1.6, 988]] : [[0, 440]];
      notas.forEach(([d, f]) => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(entrante ? .7 : .12, t + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t + d + (entrante ? .2 : 1)); o.connect(g).connect(audio.destination); o.start(t + d); o.stop(t + d + (entrante ? .22 : 1.05)); });
    } catch {}
  };
  if (entrante) { try { navigator.wakeLock && navigator.wakeLock.request('screen').then(w => { sonarTimbre.w = w; }).catch(() => {}); } catch {} }
  uno(); timbre = setInterval(uno, entrante ? 3000 : 3000);
}
function pararTimbre() { clearInterval(timbre); timbre = null; try { sonarTimbre.w && sonarTimbre.w.release(); sonarTimbre.w = null; } catch {} try { navigator.vibrate && navigator.vibrate(0); } catch {} }

function pantallaLlamada(nombre, entrante) {
  const p = document.createElement('div'); p.className = 'llamada'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Llamada');
  p.innerHTML = `<div class="ll-arriba"><span class="ll-marca">GEAdrive · llamada por internet</span><span class="av av-ll">${esc(iniciales(nombre))}</span><b>${esc(primerNombre(nombre))}</b><span id="ll-est" aria-live="polite">${entrante ? 'Le está llamando…' : 'Llamando…'}</span></div>
    <div class="ll-botones" id="ll-b"></div>
    <audio id="ll-audio" autoplay playsinline></audio>`;
  document.body.append(p);
  return p;
}
function botonesLlamada(modo) {
  const b = $('#ll-b'); if (!b) return;
  const tel = COM.otro && COM.otro.telefono ? `<a class="ll-normal" href="tel:${esc(COM.otro.telefono)}">¿No se escucha? Llamada normal</a>` : '';
  b.innerHTML = modo === 'entrante'
    ? `<div class="ll-fila"><button class="ll-btn rojo" id="ll-rech" aria-label="Rechazar">${ic('tel')}<span>Rechazar</span></button><button class="ll-btn verde" id="ll-cont" aria-label="Contestar">${ic('tel')}<span>Contestar</span></button></div>`
    : `<div class="ll-fila"><button class="ll-btn gris" id="ll-mic" aria-label="Silenciar micrófono" aria-pressed="false">${ic('mic')}<span>Silenciar</span></button><button class="ll-btn rojo" id="ll-colg" aria-label="Colgar">${ic('tel')}<span>Colgar</span></button></div>${tel}`;
}
function estadoLlamada(t) { const e = $('#ll-est'); if (e) e.textContent = t; }

async function prepararConexion(L) {
  if (!navigator.mediaDevices || !window.RTCPeerConnection) throw Object.assign(new Error('Este teléfono no permite llamadas por internet.'), { sinSoporte: true });
  try { L.micro = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false }); }
  catch (e) { throw Object.assign(new Error('Permita el micrófono para poder llamar por GEAdrive.'), { sinMicro: true }); }
  const pc = new RTCPeerConnection({ iceServers: await servidoresIce() });
  L.pc = pc;
  L.micro.getTracks().forEach(t => pc.addTrack(t, L.micro));
  pc.ontrack = e => { const a = $('#ll-audio'); if (a) { a.srcObject = e.streams[0]; a.play().catch(() => {}); } };
  pc.onconnectionstatechange = () => {
    if (COM.llamada !== L) return;
    if (pc.connectionState === 'connected' && !L.inicio) { L.inicio = Date.now(); pararTimbre(); reloj(); L.reloj = setInterval(reloj, 1000); }
    if (pc.connectionState === 'failed') { estadoLlamada('No se pudo conectar la llamada.'); setTimeout(() => colgar(), 2500); }
  };
  const reloj = () => { const s = Math.round((Date.now() - L.inicio) / 1000); estadoLlamada(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); };
  return pc;
}
function cablearBotones(L) {
  const mic = $('#ll-mic');
  if (mic) mic.onclick = () => { const on = mic.getAttribute('aria-pressed') !== 'true'; mic.setAttribute('aria-pressed', on); mic.classList.toggle('on', on); mic.querySelector('span').textContent = on ? 'Activar mic.' : 'Silenciar'; L.micro && L.micro.getAudioTracks().forEach(t => { t.enabled = !on; }); };
  const cg = $('#ll-colg'); if (cg) cg.onclick = () => colgar();
}
// sigue el estado en el servidor: respuesta, rechazo, llamada perdida o que la otra persona colgó
function vigilar(L) {
  L.vig = setInterval(async () => {
    if (!L.id || COM.llamada !== L) return;
    try {
      const j = (await api('GET', '/api/llamadas/' + L.id)).llamada;
      if (!L.entrante && j.respuesta && L.pc && !L.pc.currentRemoteDescription) { await L.pc.setRemoteDescription({ type: 'answer', sdp: j.respuesta }); pararTimbre(); estadoLlamada('Conectando…'); }
      if (!['sonando', 'en_curso'].includes(j.estado)) {
        const t = { rechazada: L.entrante ? 'Llamada rechazada' : `${primerNombre(COM.otro.nombre)} no puede contestar`, perdida: L.entrante ? 'Llamada perdida' : 'No contestó', cancelada: 'Llamada cancelada', terminada: 'Llamada terminada' }[j.estado] || 'Llamada terminada';
        terminarLlamada(L, t);
      }
    } catch {}
  }, 1200);
}
function terminarLlamada(L, texto) {
  if (L.fin) return; L.fin = true;
  pararTimbre(); clearInterval(L.vig); clearInterval(L.reloj);
  try { L.pc && L.pc.close(); } catch {}
  try { L.micro && L.micro.getTracks().forEach(t => t.stop()); } catch {}
  estadoLlamada(texto || 'Llamada terminada');
  const b = $('#ll-b'); if (b) b.innerHTML = '';
  setTimeout(() => { L.pantalla && L.pantalla.remove(); if (COM.llamada === L) COM.llamada = null; }, 1600);
}
async function colgar() {
  const L = COM.llamada; if (!L) return;
  if (L.id) api('POST', `/api/llamadas/${L.id}/colgar`).catch(() => {});
  terminarLlamada(L, 'Llamada terminada');
}
async function llamar() {
  if (COM.llamada || !COM.viaje) return;
  const L = { entrante: false }; COM.llamada = L;
  if (COM.chat) COM.chat.cerrar();
  L.pantalla = pantallaLlamada(COM.otro.nombre, false); botonesLlamada('saliente'); cablearBotones(L);
  try {
    const pc = await prepararConexion(L);
    await pc.setLocalDescription(await pc.createOffer({ offerToReceiveAudio: true }));
    await esperarIce(pc);
    if (L.fin) return;
    const j = await api('POST', `/api/viajes/${COM.viaje}/llamar`, { oferta: pc.localDescription.sdp });
    L.id = j.id; estadoLlamada('Sonando…'); sonarTimbre(false); vigilar(L);
  } catch (e) {
    toast(e.message, 5000);
    terminarLlamada(L, e.sinMicro || e.sinSoporte ? 'Use la llamada normal' : 'No se pudo llamar');
    if ((e.sinMicro || e.sinSoporte) && COM.otro.telefono) setTimeout(() => { if (confirmar(`¿Llamar a ${primerNombre(COM.otro.nombre)} por teléfono normal?`)) location.href = 'tel:' + COM.otro.telefono; }, 300);
  }
}
function llamadaEntrante(l) {
  const L = { entrante: true, id: l.id }; COM.llamada = L;
  if (COM.chat) COM.chat.cerrar();
  L.pantalla = pantallaLlamada(COM.otro.nombre, true); botonesLlamada('entrante'); sonarTimbre(true); vigilar(L);
  $('#ll-rech').onclick = () => { api('POST', `/api/llamadas/${L.id}/colgar`).catch(() => {}); terminarLlamada(L, 'Llamada rechazada'); };
  $('#ll-cont').onclick = async () => {
    pararTimbre(); botonesLlamada('en_curso'); cablearBotones(L); estadoLlamada('Conectando…');
    try {
      const j = (await api('GET', '/api/llamadas/' + L.id)).llamada;
      if (!j.oferta) return terminarLlamada(L, 'La llamada ya se cortó');
      const pc = await prepararConexion(L);
      await pc.setRemoteDescription({ type: 'offer', sdp: j.oferta });
      await pc.setLocalDescription(await pc.createAnswer());
      await esperarIce(pc);
      await api('POST', `/api/llamadas/${L.id}/contestar`, { respuesta: pc.localDescription.sdp });
    } catch (e) { toast(e.message, 5000); api('POST', `/api/llamadas/${L.id}/colgar`).catch(() => {}); terminarLlamada(L, 'No se pudo contestar'); }
  };
}

const PASOS = ['aceptado', 'llego', 'en_viaje', 'completado'];
function vViajePas(v) {
  const p = v.piloto || {};
  const titulo = { aceptado: 'Su piloto va en camino', llego: 'Su piloto llegó', en_viaje: 'En viaje a su destino' }[v.estado] || '';
  const sub = { aceptado: `Espérelo en: ${esc(v.origen.txt)}`, llego: `Antes de subir, dígale su código: <b>${esc(v.codigo)}</b>`, en_viaje: esc(v.destino.txt) }[v.estado] || '';
  app.innerHTML = `<section class="pant">
    <div class="mapa-caja mapa-medio" id="mapa"><div class="mapa-sup">${botonMenu()}<div class="estado-viaje">${ic('reloj')}<div><b id="tit">${titulo}</b><span class="peq" style="color:#5C5F63" id="sub">${sub}</span></div></div></div></div>
    <div class="hoja"><div class="asa"></div><div class="scroll"><div class="sec col">
      <div class="prog">${PASOS.map(s => `<i class="${PASOS.indexOf(s) <= PASOS.indexOf(v.estado) ? 'on' : ''}"></i>`).join('')}</div>
      <div id="rev"></div>
      <div class="ficha-v"><div class="eta-v" id="eta">${ic('reloj')}<span>${{ aceptado: 'Su piloto va en camino', llego: 'Su piloto llegó: está esperándolo', en_viaje: 'En viaje a su destino' }[v.estado] || ''}</span></div><div class="ficha-in"><div><span class="tipo">${TIPOS[v.tipo]?.n || 'Su viaje'}</span><div class="quien">${avatar(p)}<span><b>${esc(p.nombre)}</b><small>${calif(p)} · ${esc(p.vehiculo || '')}${p.color ? ' ' + esc(p.color.toLowerCase()) : ''}</small></span></div><span class="placa">${esc(p.placa || '')}</span></div>${vArriba(v.tipo, 'arriba')}</div></div>
      ${['aceptado', 'llego'].includes(v.estado) ? `<button type="button" class="enlace-placa" id="placa-no">${ic('escudo')}Antes de subir, revise la placa. ¿No coincide?</button>` : ''}
      <div class="tarjeta fila" style="padding:12px 14px"><div style="flex:1"><div class="mut peq">Código de seguridad</div><div class="codigo">${esc(v.codigo)}</div></div><div style="text-align:right"><div class="mut peq">${v.descuento ? 'Usted paga' : 'Precio acordado'}</div><b style="font-size:22px">${q(v.precio_final - (v.descuento || 0))}</b><div class="mut peq">${v.descuento ? `en efectivo · bono −${q(v.descuento)}` : 'en efectivo'}</div></div></div>
      ${botonesCom()}
      <a href="#" id="seg" class="btn claro peq">${ic('compartir')}Compartir viaje en vivo</a>
      <p class="mut peq" id="comp">${v.estado === 'en_viaje' ? 'Su recorrido queda registrado como respaldo de seguridad.' : 'Su piloto ve su ubicación mientras lo espera, para encontrarlo más fácil.'}</p>
      <div id="err"></div>
      ${v.estado !== 'en_viaje' ? '<button class="btn borde peq" id="can">Cancelar viaje</button>' : ''}
    </div></div></div>${navP('')}</section>`;
  $('#seg').onclick = e => { e.preventDefault(); compartirSeguimiento(v); };
  $('#placa-no') && ($('#placa-no').onclick = () => placaNoCoincide(v));
  iniciarCom(v, { nombre: p.nombre, telefono: p.telefono }, 'pasajero');
  // revisión de seguridad: si el vehículo se detuvo mucho o se aleja del destino, preguntamos «¿Todo bien?»
  const pintarRevision = x => {
    const caja = $('#rev'); if (!caja) return;
    if (!x.revision) { caja.innerHTML = ''; delete caja.dataset.ts; return; }
    if (caja.dataset.ts === String(x.revision.ts)) return;
    caja.dataset.ts = x.revision.ts; alertar();
    caja.innerHTML = `<div class="revision">${ic('escudo')}<div><b>¿Todo bien con su viaje?</b><span>${x.revision.motivo === 'parada' ? 'El vehículo lleva varios minutos detenido.' : 'El vehículo se está alejando de su destino.'}</span>
      <div class="fila"><button class="btn rojo peq" id="rev-ok">Estoy bien</button><button class="btn borde peq" id="rev-ayuda">Necesito ayuda</button></div></div></div>`;
    $('#rev-ok').onclick = () => conBoton($('#rev-ok'), async () => { try { await api('POST', `/api/viajes/${v.id}/revision`, { ayuda: false }); caja.innerHTML = ''; toast('Gracias. Seguimos pendientes de su viaje.'); } catch (e) { toast(e.message, 4500); } });
    $('#rev-ayuda').onclick = () => { api('POST', `/api/viajes/${v.id}/revision`, { ayuda: true }).catch(() => {}); caja.innerHTML = ''; ayudaUrgente(v); };
  };
  pintarRevision(v);
  const m = crearMapa($('#mapa'));
  let mp = null, my = null, yo = null;
  const o = [v.origen.lat, v.origen.lng], d = [v.destino.lat, v.destino.lng];
  if (m) { marcar(m, o, 'pin-o', 18); marcar(m, d, 'pin-d', 18); }
  const ruta = trazador(m);
  const llPil = x => { const u = x.piloto?.ubicacion; return u ? [u.lat, u.lng] : null; };
  const posPil = x => { const ll = llPil(x); if (!m || !ll) return; if (mp) mp.setLatLng(ll); else mp = marcar(m, ll, 'pin-p', 22, v.tipo); };
  // en camino: ruta del piloto al punto de partida; en viaje: desde donde va el pasajero (o el piloto) hasta el destino
  const actualizar = async x => {
    posPil(x);
    if (x.estado === 'aceptado') {
      const a = llPil(x); if (!a) return;
      const r = await ruta(a, o);
      const k = r ? r.km : kmEntre(a, o) * 1.3;
      $('#tit') && ($('#tit').textContent = k < .15 ? 'Su piloto está por llegar' : `Su piloto llega en ${r ? minutos(r) : enMin(Math.round(k / 25 * 60))}`);
      const et = $('#eta span'); if (et) et.textContent = k < .15 ? 'Su piloto está por llegar' : `Llega en ${r ? minutos(r).replace('unos ', '') : enMin(Math.round(k / 25 * 60)).replace('unos ', '')} · ${k.toFixed(1)} km`;
    } else if (x.estado === 'en_viaje') {
      const a = yo || llPil(x) || o;
      const r = await ruta(a, d);
      if (r && $('#sub')) $('#sub').textContent = `${v.destino.txt} · faltan ${minutos(r)}`;
      const et = $('#eta span'); if (r && et) et.textContent = `Faltan ${minutos(r).replace('unos ', '')} · ${r.km.toFixed(1)} km para llegar`;
    } else await ruta(o, d);
  };
  encuadrar(m, [v.estado === 'en_viaje' ? null : o, d, llPil(v)]);
  actualizar(v);
  const miUbicVivo = ubicVivo(v.id);
  compartirUbicacion(v.id, ll => { yo = ll; miUbicVivo(ll); if (!m) return; if (my) my.setLatLng(ll); else my = marcar(m, ll, 'pin-yo', 16); },
    e => { if ($('#comp')) $('#comp').textContent = e && e.code === 1 ? 'Permita la ubicación en el navegador para que su piloto lo encuentre más fácil.' : ''; });
  const refrescar = async () => {
    try { const j = await api('GET', '/api/viajes/' + v.id); const x = j.viaje; pintarRevision(x);
      if (x.estado !== v.estado) { if (x.estado === 'llego') alertar(); if (x.estado === 'cancelado') { if (x.cancelado_por === 'no_presento') { toast('El piloto lo esperó 5 minutos y canceló el viaje.', 6000); api('GET', '/api/faltas').then(f => f.faltas && avisoFalta({ ...f, mensaje: f.faltas >= 2 ? 'Recibió una falta por no presentarse. Con 2 faltas en 30 días no puede usar GEAdrive por 24 horas; con 3, su cuenta se suspende.' : 'Recibió una falta por no presentarse. Es un aviso: a la 2.ª en 30 días no podrá usar GEAdrive por 24 horas.' })).catch(() => {}); } else toast('El piloto canceló el viaje. Puede pedir otro.', 5000); } return render(); }
      actualizar(x);
    } catch {}
  };
  cada(5000, refrescar, 15000);
  alVivo(m => {
    if (m.t === 'ubic' && m.v === v.id && m.de === 'piloto') return posPil({ piloto: { ubicacion: { lat: m.lat, lng: m.lng } } });
    if (m.t === 'conectado' || m.t === 'aviso' || (m.t === 'viaje' && m.v === v.id)) refrescar();
  });
  $('#can') && ($('#can').onclick = () => { if (!confirmar(cancelaTarde(v) ? 'Su piloto ya va en camino (o ya llegó). Si cancela ahora recibirá una FALTA: la 2.ª lo bloquea 24 horas y la 3.ª suspende su cuenta.\n\n¿Cancelar de todos modos?' : '¿Cancelar este viaje? Todavía es gratis (primeros 3 minutos).')) return; conBoton($('#can'), async () => { try { const j = await api('POST', `/api/viajes/${v.id}/cancelar`); toast('Viaje cancelado.'); render(); avisoFalta(j.falta); } catch (e) { errorEn($('#err'), e); } }); });
}
function confirmar(m) { try { return window.confirm(m); } catch { return true; } }

function vCalificar(v) {
  let n = 5;
  const p = v.piloto || {};
  app.innerHTML = `<section class="pant">${cab('Llegó a su destino')}<div class="scroll"><div class="sec col" style="padding-bottom:20px">
    <div style="text-align:center">${avatar(p, 'av av-g')}<b style="font-size:17px">¿Cómo fue su viaje con ${esc(primerNombre(p.nombre))}?</b></div>
    <div class="estrellas" id="est">${[1, 2, 3, 4, 5].map(i => `<button data-n="${i}" class="on" aria-label="${i} estrellas"><svg viewBox="0 0 24 24">${I.estrella}</svg></button>`).join('')}</div>
    <textarea class="inp" id="com" maxlength="300" placeholder="Comentario (opcional)" style="height:84px;padding:12px 14px;resize:none"></textarea>
    <div class="tarjeta"><p class="etq">Resumen</p>
      <div class="linea"><span>${esc(v.origen.txt)} → ${esc(v.destino.txt)}</span><span>${TIPOS[v.tipo].n}</span></div>
      <div class="linea"><span>Forma de pago</span><span>Efectivo</span></div>
      ${v.descuento ? `<div class="linea"><span>Bono de bienvenida</span><span style="color:#5fd39a">−${q(v.descuento)}</span></div>` : ''}
      <div class="linea total"><span>${v.descuento ? 'Pagó en efectivo' : 'Total'}</span><span>${q(v.precio_final - (v.descuento || 0))}</span></div></div>
    <label class="chk-fav"><input type="checkbox" id="fav"><span>★ Agregar a mis pilotos favoritos</span></label>
    <div id="err"></div>
    <button class="btn rojo" id="ok">Enviar calificación</button>
  </div></div>${navP('')}</section>`;
  $('#est').onclick = e => { const b = e.target.closest('button'); if (!b) return; n = +b.dataset.n; $$('#est button').forEach(x => x.classList.toggle('on', +x.dataset.n <= n)); };
  $('#ok').onclick = () => conBoton($('#ok'), async () => { try { await api('POST', `/api/viajes/${v.id}/calificar`, { estrellas: n, comentario: $('#com').value.trim() || undefined, favorito: $('#fav').checked }); S.pedido = null; toast('¡Gracias! Su calificación ayuda a mantener el servicio seguro.'); render(); } catch (e) { errorEn($('#err'), e); } });
}

async function vLlamadas() {
  const piloto = S.sesion.usuario.rol === 'piloto';
  app.innerHTML = `<section class="pant">${cab('Llamadas', S.sesion.usuario.rol === 'piloto' ? 'cuenta' : 'opciones')}<div class="scroll"><div class="sec col" id="lista"><div class="cargando" style="padding:40px"><i></i></div></div></div>${piloto ? navC('piloto') : navP('opciones')}</section>`;
  const dur = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`;
  try {
    const ls = (await api('GET', '/api/llamadas')).llamadas;
    $('#lista').innerHTML = ls.length ? ls.map(l => {
      const perdida = !l.saliente && (l.estado === 'perdida' || l.estado === 'cancelada'), cont = l.estado === 'contestada';
      const det = cont ? `${l.saliente ? 'Hecha' : 'Recibida'} · ${dur(l.segundos)}` : l.saliente ? (l.estado === 'rechazada' ? 'No contestó' : l.estado === 'perdida' ? 'Sin respuesta' : 'Cancelada') : perdida ? 'Perdida' : 'Rechazada';
      return `<div class="tarjeta"><div class="fila"><span class="av">${esc(iniciales(l.con))}</span><div style="flex:1;min-width:0"><b>${esc(l.con)}</b><div class="mut peq" style="${perdida ? 'color:#ff8a80' : ''}">${det}</div><div class="mut peq">${esc(fecha(l.ts))} · viaje a ${esc(l.destino)}</div></div></div></div>`; }).join('')
      : '<div class="vacio"><b>Aún no hay llamadas</b>Las llamadas con su piloto o pasajero aparecerán aquí.</div>';
  } catch (e) { $('#lista').innerHTML = `<p class="mut">${esc(e.message)}</p>`; }
}
async function vFavoritos() {
  app.innerHTML = `<section class="pant">${cab('Pilotos favoritos', 'opciones')}<div class="scroll"><div class="sec col" id="lista"><div class="cargando" style="padding:40px"><i></i></div></div></div>${navP('opciones')}</section>`;
  const pinta = fs => {
    $('#lista').innerHTML = fs.length ? `<p class="mut peq">Cuando pida un viaje, estos pilotos reciben el aviso aunque estén un poco más lejos.</p>` + fs.map(f => `<div class="tarjeta"><div class="fila">${avatar(f)}<div style="flex:1;min-width:0"><b>${esc(f.nombre)}</b><div class="mut peq">${calif(f)} · ${esc(f.vehiculo || '')}</div></div><button class="btn borde peq" data-q="${f.id}" style="width:auto">Quitar</button></div></div>`).join('')
      : '<div class="vacio"><b>Aún no tiene favoritos</b>Al calificar un viaje puede agregar a su piloto a favoritos.</div>';
    $$('[data-q]', app).forEach(b => b.onclick = () => conBoton(b, async () => { try { pinta((await api('POST', `/api/favoritos/${b.dataset.q}/quitar`)).favoritos); } catch (e) { toast(e.message); } }));
  };
  try { pinta((await api('GET', '/api/favoritos')).favoritos); } catch (e) { $('#lista').innerHTML = `<p class="mut">${esc(e.message)}</p>`; }
}
async function vProgramados() {
  app.innerHTML = `<section class="pant">${cab('Viajes programados', 'opciones')}<div class="scroll"><div class="sec col" id="lista"><div class="cargando" style="padding:40px"><i></i></div></div></div>${navP('opciones')}</section>`;
  const pinta = ps => {
    $('#lista').innerHTML = ps.length ? ps.map(p => `<div class="tarjeta"><b>${esc(fecha(p.hora))}</b><p class="mut peq" style="margin:4px 0 10px">${esc(p.origen_txt)} → ${esc(p.destino_txt)} · ${TIPOS[p.tipo] ? TIPOS[p.tipo].n : ''} · ${q(p.oferta)}${p.recoger === 'casa' ? ' · lo recogen en su casa' : ''}</p><button class="btn borde peq" data-c="${p.id}">Cancelar viaje programado</button></div>`).join('') + '<p class="mut peq">Diez minutos antes de la hora empezamos a buscar piloto y le avisamos.</p>'
      : '<div class="vacio"><b>No tiene viajes programados</b>Al pedir un viaje elija “Programar para más tarde”.</div>';
    $$('[data-c]', app).forEach(b => b.onclick = () => conBoton(b, async () => { try { pinta((await api('POST', `/api/programados/${b.dataset.c}/cancelar`)).programados); toast('Viaje programado cancelado.'); } catch (e) { toast(e.message); } }));
  };
  try { pinta((await api('GET', '/api/programados')).programados); } catch (e) { $('#lista').innerHTML = `<p class="mut">${esc(e.message)}</p>`; }
}

const ESTADO_TXT = { completado: ['Completado', 'v'], cancelado: ['Cancelado', 'r'], sin_piloto: ['Sin piloto', 'g'], buscando: ['Buscando', 'a'], aceptado: ['En curso', 'a'], llego: ['En curso', 'a'], en_viaje: ['En curso', 'a'] };
const fecha = ts => new Date(ts).toLocaleString('es-GT', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
async function vHistorial() {
  const piloto = S.sesion.usuario.rol === 'piloto';
  app.innerHTML = `<section class="pant">${cab(piloto ? 'Viajes realizados' : 'Mis viajes')}<div class="scroll"><div class="sec" id="lista"><div class="cargando" style="padding:40px"><i></i></div></div></div>${piloto ? navC('historial') : navP('viajes')}</section>`;
  try {
    const j = await api('GET', '/api/viajes');
    // tarjetas agrupadas por día: vehículo, estrellas, precio, recorrido y estado
    let dia = '';
    const est = n => n ? `<span class="estrellas" aria-label="${n} de 5">${[1, 2, 3, 4, 5].map(k => `<i class="${k <= n ? 'on' : ''}">★</i>`).join('')}</span>` : '';
    $('#lista').innerHTML = j.viajes.length ? j.viajes.map(v => { const [t, c] = ESTADO_TXT[v.estado] || [v.estado, 'g'];
      const d = new Date(v.creado).toLocaleDateString('es-GT', { weekday: 'long', day: 'numeric', month: 'long' }), cabd = d !== dia ? `<p class="dia-h">${esc(d)}</p>` : ''; dia = d;
      return `${cabd}<div class="viaje-c"><div class="vc-cab"><span class="vc-ic">${vArriba(v.tipo, 'vc-img')}</span><div style="flex:1;min-width:0">${est(v.calificacion)}<span class="mut peq">${new Date(v.creado).toLocaleTimeString('es-GT', { hour: 'numeric', minute: '2-digit' })}${v.otro ? ' · ' + esc(v.otro) : ''}</span></div><div class="der"><b>${q(v.precio_final ?? v.oferta)}</b><span class="est ${c}">${t}</span></div></div>
        <div class="vc-ruta"><span><i class="punto" style="background:var(--blanco)"></i>${esc(v.origen_txt)}</span><span>${ic('navegar')}${esc(v.destino_txt)}</span></div>${['completado', 'cancelado'].includes(v.estado) && Date.now() - v.creado < 30 * 864e5 ? `<a class="rep-v" href="#/reportar/${v.id}">Reportar un problema</a>` : ''}</div>`; }).join('')
      : `<div class="vacio"><b>Todavía no hay viajes</b>${piloto ? 'Conéctese para recibir solicitudes.' : 'Cuando pida su primer viaje aparecerá aquí.'}</div>`;
  } catch (e) { errorEn($('#lista'), e); }
}

/* ---------- promociones ---------- */
function saludoHora() { const h = new Date().getHours(); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; }
function bannerPromo() {
  const u = S.sesion && S.sesion.usuario; if (!u) return '';
  if (u.bono > 0) return `<a class="promo-chip" href="#/promociones">${ic('regalo')}<span>Tiene <b>${q(u.bono)}</b> de bono: se descuenta al aceptar un piloto</span></a>`;
  if (C.promo && !u.promo) return `<a class="promo-chip" href="#/promociones">${ic('regalo')}<span>Gane <b>Q${C.promo.pasajero}</b> de bienvenida · código <b>${esc(C.promo.codigo)}</b></span></a>`;
  return '';
}
async function vPromo() {
  try { const y = await api('GET', '/api/yo'); S.sesion.usuario = y.usuario; guardar('geadrive.sesion', S.sesion); } catch {}
  const u = S.sesion.usuario, piloto = u.rol === 'piloto', pr = C.promo;
  const monto = pr ? (piloto ? pr.piloto : pr.pasajero) : 0;
  const vence = pr ? new Date(pr.vence + 'T12:00:00').toLocaleDateString('es-GT', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  app.innerHTML = `<section class="pant">${cab('Promociones', 'cuenta')}<div class="scroll"><div class="sec col" style="padding-bottom:24px">
    ${u.promo ? `<div class="avi-estado on">${CAMPANA_OK.replace('campana-ok', 'campana-ok')}<b>${piloto ? 'Bono de bienvenida recibido' : u.bono > 0 ? `Tiene ${q(u.bono)} de bono` : 'Ya usó su bono de bienvenida'}</b><span>${piloto ? 'El bono se sumó a su saldo: sus primeros viajes no pagan comisión.' : u.bono > 0 ? `Se descuenta solo al aceptar un piloto${pr ? `, hasta ${q(pr.por_viaje)} por viaje` : ''}. Usted paga la diferencia en efectivo.` : 'Gracias por viajar con GEAdrive.'}</span></div>`
      : pr ? `<div class="promo-g"><p>Únase a GEAdrive y gane</p><b>Q${monto}</b><p>de bienvenida</p></div>
      <div class="tarjeta"><p class="etq">Ingrese el código</p><div class="fila"><input class="inp" id="cod" maxlength="20" value="${esc(pr.codigo)}" style="text-transform:uppercase;font-size:20px;font-weight:800;letter-spacing:.06em"><button class="btn rojo" id="can" style="width:auto;flex:none">Canjear</button></div><div id="err"></div>
        <p class="mut peq" style="margin-top:10px">${piloto ? `Recibe ${q(monto)} de saldo: sus primeros viajes sin pagar comisión.` : `Recibe ${q(monto)} de bono. Se descuenta hasta ${q(pr.por_viaje)} en cada viaje.`}</p></div>`
      : '<div class="vacio"><b>No hay promociones activas</b>Le avisaremos cuando haya una nueva.</div>'}
    ${piloto ? avisoPiloto() : ''}
    ${pr ? `<button class="btn borde" data-compartir>${ic('compartir')}Invitar a un amigo</button>
    <p class="mut peq">*Aplican términos y condiciones. Solo para usuarios nuevos, un uso por número. Válido hasta el ${vence} o hasta agotar existencias.</p>` : ''}
  </div></div></section>`;
  $('#can') && ($('#can').onclick = () => conBoton($('#can'), async () => {
    try { const j = await api('POST', '/api/promo', { codigo: $('#cod').value }); guardarSesion(S.sesion.token, j.usuario); sonidoListo(); toast(`¡Listo! Recibió ${q(j.monto)} de ${j.rol === 'piloto' ? 'saldo' : 'bono'}.`, 5000); vPromo(); }
    catch (e) { errorEn($('#err'), e); }
  }));
}

/* ---------- soporte: mensajes listos por WhatsApp ---------- */
const TEMAS_SOPORTE = {
  pasajero: [
    ['alerta', 'Problema con mi viaje', 'Tuve un problema con mi viaje.', true],
    ['bandera', 'Olvidé un objeto en el vehículo', 'Olvidé un objeto en el vehículo. Es: ', true],
    ['usuario', 'Queja sobre un piloto', 'Quiero reportar al piloto de mi viaje por: ', true],
    ['dinero', 'Me cobraron un precio distinto', 'El piloto me cobró un precio distinto al acordado en la app.', true],
    ['huella', 'No puedo entrar a mi cuenta', 'No puedo entrar a mi cuenta. Necesito ayuda con mi PIN o mi acceso.', false],
    ['estrella', 'Sugerencia para GEAdrive', 'Tengo una sugerencia: ', false]
  ],
  piloto: [
    ['billetera', 'Ya hice mi recarga de saldo', 'Ya hice una recarga de saldo de Q___. Le envío la foto del comprobante.', false],
    ['lista', 'Revisión de mis documentos', 'Quiero coordinar la revisión de mis documentos y mi vehículo para activar mi cuenta.', false],
    ['alerta', 'Problema con un viaje', 'Tuve un problema con un viaje.', true],
    ['usuario', 'El pasajero no apareció o no pagó', 'El pasajero no apareció o no pagó el viaje.', true],
    ['campana', 'La alarma o la ubicación no funcionan', 'La alarma de solicitudes o la ubicación no funcionan bien en mi teléfono.', false],
    ['auto', 'Cambiar datos de mi vehículo', 'Necesito cambiar los datos de mi vehículo: ', false]
  ]
};
async function vSoporte() {
  const u = S.sesion.usuario, piloto = u.rol === 'piloto';
  const sop = String(C.soporte || '').replace(/\D/g, '');
  app.innerHTML = `<section class="pant">${cab('Soporte', 'ayuda')}<div class="scroll"><div class="sec col" style="padding-bottom:24px">
    <a class="aviso-saldo" href="tel:110"><b>¿Está en peligro?</b><span>Llame ya a la PNC al 110. Después avísenos aquí.</span></a>
    ${sop ? `<p class="mut">Elija su caso. Le preparamos el mensaje con sus datos para enviarlo por WhatsApp a soporte de GEAdrive${sop ? ` (${sop.slice(0, 4)}-${sop.slice(4)})` : ''}.</p>
    <div class="temas">${TEMAS_SOPORTE[piloto ? 'piloto' : 'pasajero'].map(([i, t], k) => `<button class="op" data-k="${k}"><span class="ic">${ic(i)}</span><span><b>${t}</b></span>${ic('derecha')}</button>`).join('')}
      <button class="op" data-k="otro"><span class="ic">${ic('chat')}</span><span><b>Otro asunto</b></span>${ic('derecha')}</button></div>`
    : '<div class="tarjeta"><b>Soporte en configuración</b><p class="mut peq" style="margin-top:6px">GEAdrive todavía no ha publicado su número de soporte. Intente más tarde.</p></div>'}
  </div></div></section>`;
  if (!sop) return;
  let ultimo = null;
  const traerViaje = async () => { if (ultimo !== null) return ultimo; try { const j = await api('GET', '/api/viajes'); ultimo = j.viajes[0] || false; } catch { ultimo = false; } return ultimo; };
  traerViaje();
  $$('.temas [data-k]', app).forEach(b => b.onclick = () => conBoton(b, async () => {
    const tema = b.dataset.k === 'otro' ? ['chat', 'Otro asunto', '', false] : TEMAS_SOPORTE[piloto ? 'piloto' : 'pasajero'][+b.dataset.k];
    const v = tema[3] ? await traerViaje() : null;
    const datos = `Hola GEAdrive, soy ${u.nombre} (${piloto ? `piloto${u.placa ? ', placa ' + u.placa : ''}` : 'pasajero'}, tel. ${telTxt(u.telefono)}).`;
    const viaje = v ? `\nViaje del ${fecha(v.creado)}: ${v.origen_txt} → ${v.destino_txt}, ${q(v.precio_final ?? v.oferta)}${v.otro ? ', con ' + v.otro : ''}.` : '';
    editarMensaje(tema[1], `${datos}${viaje}\n${tema[2]}`, sop);
  }));
}
function editarMensaje(titulo, texto, sop) {
  const c = document.createElement('div'); c.className = 'cajon abajo';
  c.innerHTML = `<form class="hoja-modal"><b>${esc(titulo)}</b><p class="mut peq">Revise o complete el mensaje antes de enviarlo.</p>
    <textarea class="inp" id="msj" maxlength="900" style="height:170px;padding:12px 14px;resize:vertical;font-weight:500;line-height:1.45">${esc(texto)}</textarea>
    <button class="btn verde">${ic('chat')}Enviar por WhatsApp</button></form>`;
  document.body.append(c); requestAnimationFrame(() => c.classList.add('on'));
  const t = $('#msj', c); setTimeout(() => { t.focus(); t.setSelectionRange(t.value.length, t.value.length); }, 250);
  const cerrar = () => { c.classList.remove('on'); setTimeout(() => c.remove(), 250); };
  c.onclick = e => { if (e.target === c) cerrar(); };
  $('form', c).onsubmit = e => { e.preventDefault(); const m = t.value.trim() + `\n— App GEAdrive ${VERSION_APP}`; cerrar(); location.href = `https://wa.me/502${sop}?text=${encodeURIComponent(m)}`; };
}

/* ---------- comentarios y sugerencias ---------- */
const TIPOS_COM = [['sugerencia', 'idea', 'Sugerencia'], ['comentario', 'chat', 'Comentario'], ['problema', 'alerta', 'Problema'], ['felicitacion', 'estrella', 'Felicitación']];
async function vComentarios() {
  const u = S.sesion.usuario, piloto = u.rol === 'piloto';
  let tipo = 'sugerencia', estrellas = 0;
  const ayuda = { sugerencia: piloto ? '¿Qué le ayudaría a conseguir más viajes o trabajar mejor?' : '¿Qué le gustaría que GEAdrive tuviera o hiciera mejor?', comentario: 'Cuéntenos lo que quiera sobre GEAdrive.', problema: 'Describa qué pasó y cuándo. Si es urgente, use Soporte por WhatsApp.', felicitacion: piloto ? '¿Qué le gusta de trabajar con GEAdrive?' : '¿Qué le gustó? Si fue un piloto, díganos su nombre o placa.' };
  app.innerHTML = `<section class="pant">${cab('Comentarios y sugerencias', 'cuenta')}<div class="scroll"><div class="sec col" style="padding-bottom:24px">
    <p class="mut">Su opinión nos ayuda a mejorar GEAdrive. Leemos cada mensaje y le respondemos aquí mismo.</p>
    <form class="col" id="f" style="gap:14px">
      <div class="tipos-com" role="radiogroup" aria-label="Tipo de mensaje">${TIPOS_COM.map(([k, i, t]) => `<button type="button" role="radio" class="tipo-com${k === tipo ? ' on' : ''}" data-t="${k}" aria-checked="${k === tipo}">${ic(i)}<span>${t}</span></button>`).join('')}</div>
      <div><label class="etq-campo" for="txt" id="ay">${ayuda[tipo]}</label>
      <textarea class="inp" id="txt" maxlength="1000" placeholder="Escriba aquí…" style="height:140px;padding:12px 14px;resize:vertical;font-weight:500;line-height:1.45;margin-top:8px"></textarea>
      <div class="mut peq" style="text-align:right;margin-top:4px"><span id="cnt">0</span>/1000</div></div>
      <div><span class="etq-campo">¿Cómo califica GEAdrive? <span class="mut">(opcional)</span></span>
      <div class="estrellas-com" id="est">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}" aria-label="${n} estrella${n > 1 ? 's' : ''}">★</button>`).join('')}</div></div>
      <div id="err"></div>
      <button class="btn rojo" id="env">Enviar</button>
    </form>
    <div id="mios"></div>
  </div></div></section>`;
  const txt = $('#txt');
  txt.oninput = () => { $('#cnt').textContent = txt.value.length; };
  $$('.tipo-com', app).forEach(b => b.onclick = () => { tipo = b.dataset.t; $$('.tipo-com', app).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); $('#ay').textContent = ayuda[tipo]; });
  const pintarEst = () => $$('#est button', app).forEach(b => b.classList.toggle('on', +b.dataset.n <= estrellas));
  $$('#est button', app).forEach(b => b.onclick = () => { estrellas = estrellas === +b.dataset.n ? 0 : +b.dataset.n; pintarEst(); });
  $('#f').onsubmit = e => { e.preventDefault(); $('#err').innerHTML = '';
    if (txt.value.trim().length < 5) { $('#err').innerHTML = '<div class="error">Escriba su mensaje (al menos unas palabras).</div>'; txt.focus(); return; }
    conBoton($('#env'), async () => {
      try { await api('POST', '/api/comentarios', { tipo, texto: txt.value.trim(), calificacion: estrellas || null });
        txt.value = ''; $('#cnt').textContent = '0'; estrellas = 0; pintarEst(); toast('¡Gracias! Recibimos su mensaje.'); cargar(); }
      catch (er) { $('#err').innerHTML = `<div class="error">${esc(er.message)}</div>`; }
    });
  };
  const nombreTipo = k => (TIPOS_COM.find(x => x[0] === k) || [, , 'Mensaje'])[2];
  async function cargar() {
    try {
      const j = await api('GET', '/api/comentarios');
      if (!j.comentarios.length) { $('#mios').innerHTML = ''; return; }
      $('#mios').innerHTML = `<p class="etq" style="margin-top:8px">Mis mensajes</p>${j.comentarios.map(c => `<div class="tarjeta com-item">
        <div class="fila" style="justify-content:space-between"><b>${nombreTipo(c.tipo)}</b><span class="mut peq">${fecha(c.creado)}</span></div>
        <p style="margin-top:6px;white-space:pre-wrap">${esc(c.texto)}</p>
        ${c.respuesta ? `<div class="com-resp"><b>Respuesta de GEAdrive</b><p>${esc(c.respuesta)}</p></div>` : `<p class="mut peq" style="margin-top:8px">${c.estado === 'nuevo' ? 'Enviado' : 'Leído por GEAdrive'}</p>`}
      </div>`).join('')}`;
    } catch { }
  }
  cargar();
}

/* ---------- actualizaciones ---------- */
const APK_URL = 'https://github.com/gea-drive/gea-drive.github.io/releases/latest/download/gea-drive.apk';
const verNum = v => { const p = String(v || '0').split('.').map(n => +n || 0); while (p.length < 5) p.push(0); return p.slice(0, 5).reduce((a, n) => a * 1000 + n, 0); };
const versionApk = () => { try { return localStorage.getItem('geadrive.apkv'); } catch { return null; } };
async function buscarVersion() {
  const r = await fetch(`novedades.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error('No se pudo revisar. Revise su conexión.');
  const n = await r.json();
  const web = verNum(n.version) > verNum(VERSION_APP);
  const apk = enApk() && verNum(versionApk() || '0') < verNum(n.apk_minima || n.version) && verNum(versionApk() || '0') < verNum(n.version);
  S.nueva = web || apk ? n : null;
  return { n, web, apk };
}
async function actualizarContenido() {
  try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) await reg.update(); } catch {}
  try { for (const k of await caches.keys()) await caches.delete(k); } catch {}
  location.reload();
}
function descargarApk() {
  // instalada desde Google Play: se actualiza en la tienda
  if (dePlay()) {
    try { if (window.GEAnativo && GEAnativo.instalarApk) { GEAnativo.instalarApk(''); return; } } catch {}
    location.href = 'https://play.google.com/store/apps/details?id=com.geadrive.app'; return;
  }
  // En la app Android la actualización se descarga e instala sin salir de la app
  if (window.GEAnativo && GEAnativo.instalarApk) {
    window.__apkProg = p => { const b = $('#apk'); if (b) b.textContent = p < 0 ? 'No se pudo descargar. Toque para reintentar' : p < 100 ? `Descargando ${p}%…` : 'Abriendo el instalador…'; };
    window.__apkProg(0);
    try { GEAnativo.instalarApk(APK_URL); return; } catch {}
  }
  location.href = APK_URL;
}
async function vActualizar() {
  app.innerHTML = `<section class="pant">${cab('Actualizar app', 'cuenta')}<div class="scroll"><div class="sec col" id="g"><div class="cargando" style="padding:40px"><i></i></div></div></div></section>`;
  let x; try { x = await buscarVersion(); } catch (e) { return errorEn($('#g'), e); }
  const { n, web, apk } = x, al = !web && !apk;
  $('#g').innerHTML = `
    <div class="avi-estado ${al ? 'on' : ''}" style="margin-top:4px">${al ? CAMPANA_OK.replace('campana-ok', 'campana-ok ok-ver') : `<svg class="campana-ok" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I.descargar}</svg>`}
      <b>${al ? 'Tiene la última versión' : `Versión ${esc(n.version)} disponible`}</b>
      <span>Instalada: ${esc(VERSION_APP)}${enApk() ? ` · app Android ${esc(versionApk() || 'anterior a 2.4')}` : ''}</span></div>
    ${apk && dePlay() ? `<button class="btn rojo" id="apk">${ic('descargar')}Actualizar en Play Store</button>
      <div class="pasos-act"><b>Se abre Google Play</b><ol><li>Toque <strong>Actualizar</strong>. No pierde su sesión ni sus datos.</li><li>Si todavía no aparece, la tienda la publicará en unas horas.</li></ol></div>`
      : apk ? `<button class="btn rojo" id="apk">${ic('descargar')}Descargar actualización</button>
      <div class="pasos-act"><b>Al terminar la descarga</b><ol><li>Toque <strong>Abrir</strong> en el aviso, o abra <strong>gea-drive.apk</strong> desde Descargas.</li><li>Toque <strong>Actualizar</strong>. No pierde su sesión ni sus datos.</li><li>Si Play Protect avisa, toque <strong>Más detalles → Instalar de todas formas</strong>.</li></ol></div>`
      : web ? '<button class="btn rojo" id="web">Actualizar ahora</button>' : '<button class="btn borde" id="bus">Buscar actualizaciones</button>'}
    <p class="etq" style="margin-top:8px">Novedades de la versión ${esc(n.version)}</p>
    <div>${(n.cambios || []).map(c => `<div class="linea"><span>${esc(c)}</span>${ic('check')}</div>`).join('')}</div>
    <p class="version">GEAdrive versión ${VERSION_APP}</p>`;
  $('#apk') && ($('#apk').onclick = descargarApk);
  $('#web') && ($('#web').onclick = () => conBoton($('#web'), actualizarContenido));
  $('#bus') && ($('#bus').onclick = () => conBoton($('#bus'), async () => { await vActualizar(); toast('Ya tiene la última versión.'); }));
}
// Al abrir: si hay versión nueva, aviso con botón (una vez por sesión)
async function revisarActualizacion() {
  try { if (sessionStorage.getItem('gd.revisado')) return; sessionStorage.setItem('gd.revisado', '1'); } catch {}
  let x; try { x = await buscarVersion(); } catch { return; }
  if (!x.web && !x.apk) return;
  if (x.web && !x.apk) {   // solo cambió el contenido: se aplica sin descargar nada
    const c = document.createElement('div'); c.className = 'aviso-act'; c.setAttribute('role', 'status');
    c.innerHTML = `<span>${ic('descargar')}<b>Versión ${esc(x.n.version)} disponible</b></span><button class="btn rojo peq">Actualizar</button>`;
    document.body.append(c); requestAnimationFrame(() => c.classList.add('on'));
    $('button', c).onclick = () => conBoton($('button', c), actualizarContenido);
    return;
  }
  const c = document.createElement('div'); c.className = 'aviso-act'; c.setAttribute('role', 'status');
  c.innerHTML = `<span>${ic('descargar')}<b>Nueva versión ${esc(x.n.version)} de la app</b></span><a class="btn rojo peq" href="#/actualizar">Ver</a><button class="x" aria-label="Cerrar">×</button>`;
  document.body.append(c); requestAnimationFrame(() => c.classList.add('on'));
  c.onclick = e => { if (e.target.closest('a,.x')) { c.classList.remove('on'); setTimeout(() => c.remove(), 300); } };
}

// Actualización automática: si el sitio ya publicó archivos nuevos, la app se recarga sola.
// Nunca durante un viaje, con el piloto conectado ni mientras la persona está escribiendo o armando un pedido.
const firmaDe = html => (html.match(/(?:app\.js|app\.css|mapa\.js|config\.js)\?v=\d+/g) || []).sort().join();
let autoRevisado = 0;
async function autoActualizar() {
  try {
    if (document.hidden || Date.now() - autoRevisado < 60000) return;
    autoRevisado = Date.now();
    const libre = () => !S.online && !S.pedido?.destino && ['', 'viajar', 'piloto', 'cuenta'].includes(ruta())
      && !document.querySelector('.cajon, .hoja-modal, #anuncio') && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    if (!libre()) return;
    const r = await fetch('index.html', { cache: 'no-store' });
    if (!r.ok) return;
    const nueva = firmaDe(await r.text()), actual = firmaDe(document.documentElement.innerHTML);
    if (!nueva || nueva === actual || sessionStorage.getItem('gd.auto') === nueva) return;
    if (S.sesion && ['pasajero', 'piloto'].includes(S.sesion.usuario?.rol) && (await api('GET', '/api/viaje/actual')).viaje) return;
    await fetch(location.pathname + location.search, { cache: 'reload' });
    if (!libre()) return;
    sessionStorage.setItem('gd.auto', nueva);   // una sola recarga por versión
    location.reload();
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) autoActualizar(); });
setTimeout(autoActualizar, 5000);
setInterval(autoActualizar, 20 * 60000);

const sonidoOn = () => { try { return localStorage.getItem('gd.sonido') !== '0'; } catch { return true; } };
function correoRecuperacion() {
  const c = document.createElement('div'); c.className = 'cajon abajo';
  const pinta = paso => {
    c.innerHTML = `<form class="hoja-modal"><b>Correo de recuperación</b>${paso === 1
      ? `<p class="mut peq">Le enviaremos un código para confirmarlo.</p><input class="inp" id="cc" type="email" inputmode="email" autocomplete="email" maxlength="120" placeholder="nombre@gmail.com" value="${esc(S.sesion.usuario.correo || '')}"><div id="ce"></div><button class="btn rojo">Enviar código</button>`
      : `<p class="mut peq">Escriba el código que le llegó a ${esc(c.dataset.dest)}. Revise también Spam o Promociones.</p><input class="inp pin codigo6" id="cc" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••"><div id="ce"></div><button class="btn rojo">Confirmar</button>`}</form>`;
    const i = $('#cc', c); setTimeout(() => i.focus(), 250);
    $('form', c).onsubmit = e => { e.preventDefault(); conBoton($('.btn', c), async () => {
      try {
        if (paso === 1) { const j = await api('POST', '/api/correo/enviar', { correo: i.value.trim() }); c.dataset.dest = j.destino; pinta(2); }
        else { const j = await api('POST', '/api/correo/confirmar', { codigo: i.value }); S.sesion.usuario.correo = j.correo; guardar('geadrive.sesion', S.sesion); cerrar(); toast('Listo: su correo quedó confirmado.'); vCuenta(); }
      } catch (er) { errorEn($('#ce', c), er); }
    }); };
  };
  const cerrar = () => { c.classList.remove('on'); setTimeout(() => c.remove(), 250); };
  c.onclick = e => { if (e.target === c) cerrar(); };
  document.body.append(c); pinta(1); requestAnimationFrame(() => c.classList.add('on'));
}
// Campanita con cheque: confirmación visual y sonora de que las notificaciones quedaron activas
const CAMPANA_OK = `<svg class="campana-ok" viewBox="0 0 64 64" aria-hidden="true"><path d="M18 44V30a14 14 0 0 1 28 0v14l5 5H13z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M26 53a6 6 0 0 0 12 0" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><g class="co-cheque"><circle cx="48" cy="17" r="13" fill="#2FA36B" stroke="#141517" stroke-width="3"/><path d="M42 17l4.5 4.5L54.5 13" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`;
function sonidoListo() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const t = audio.currentTime;
    [[1046.5, 0], [1568, .11]].forEach(([f, d]) => { const o = audio.createOscillator(), g = audio.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(.22, t + d + .015); g.gain.exponentialRampToValueAtTime(.0001, t + d + .5); o.connect(g).connect(audio.destination); o.start(t + d); o.stop(t + d + .55); });
  } catch {}
  try { navigator.vibrate && navigator.vibrate(60); } catch {}
}
function avisosActivados() {
  sonidoListo();
  document.querySelectorAll('.avi-ok').forEach(x => x.remove());
  const c = document.createElement('div'); c.className = 'avi-ok'; c.setAttribute('role', 'status');
  c.innerHTML = `${CAMPANA_OK}<b>Notificaciones activadas</b><span>Le avisaremos aunque la app esté cerrada.</span>`;
  document.body.append(c);
  requestAnimationFrame(() => c.classList.add('on'));
  setTimeout(() => { c.classList.remove('on'); setTimeout(() => c.remove(), 350); }, 2600);
}
function vNotificaciones() {
  const piloto = S.sesion.usuario.rol === 'piloto';
  const enLaApp = /GEAdriveApp/.test(navigator.userAgent);
  const campanaOff = `<svg class="campana-ok" viewBox="0 0 64 64" aria-hidden="true"><path d="M18 44V30a14 14 0 0 1 28 0v14l5 5H13z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M26 53a6 6 0 0 0 12 0" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>`;
  const pinta = () => {
    const falla = pushFalla(), e = avisosEstado(), on = e === 'granted' && !falla;
    const viejaApp = enLaApp && !avisosApp();   // app instalada de antes: no puede pedir el permiso desde aquí
    const texto = on ? 'Le avisaremos aunque la app esté cerrada o el teléfono bloqueado.'
      : viejaApp ? 'Actualice la app para activar las notificaciones desde aquí. Mientras tanto: Ajustes del teléfono → Aplicaciones → GEAdrive → Notificaciones → Permitir.'
      : avisosApp() ? 'Toque «Activar notificaciones» y permita los avisos de GEAdrive. Si el teléfono abre sus ajustes, active «Mostrar notificaciones» y regrese a la app.'
      : falla ? AYUDA_PUSH() : e === 'denied' ? 'Abra Ajustes del teléfono → Aplicaciones → GEAdrive (o Chrome) → Notificaciones, y actívelas.'
      : e === 'no' ? 'Instale la app GEAdrive para recibir avisos de sus viajes y llamadas.' : 'Active las notificaciones para enterarse de sus viajes aunque la app esté cerrada.';
    const boton = on ? '<button class="btn borde" id="pru">Enviar notificación de prueba</button>'
      : viejaApp ? '<a class="btn rojo" href="#/actualizar">Actualizar app</a>'
      : avisosApp() ? '<button class="btn rojo" id="act">Activar notificaciones</button>'
      : e === 'no' ? '<a class="btn rojo" href="instalar/">Instalar GEAdrive</a>' : e === 'denied' ? '' : `<button class="btn rojo" id="act">${falla ? 'Intentar de nuevo' : 'Activar notificaciones'}</button>`;
    app.innerHTML = `<section class="pant">${cab('Notificaciones', 'ajustes')}<div class="scroll"><div class="sec col">
      ${piloto ? '' : `<button type="button" class="ser-pil" id="invpil">${ic('volante')}<span><b>Invitación: sea piloto GEAdrive</b><small>Regístrese con su moto, mototaxi o auto y gane dinero</small></span>${ic('derecha')}</button>`}
      <div class="avi-estado ${on ? 'on' : ''}">${on ? CAMPANA_OK : campanaOff}
        <b>${on ? 'Notificaciones activadas' : falla ? 'Su navegador bloquea los avisos' : e === 'denied' ? 'Notificaciones bloqueadas' : 'Notificaciones desactivadas'}</b>
        <span>${texto}</span></div>
      ${boton}
      ${avisosApp() ? `<div class="tarjeta"><b style="font-size:14.5px">¿No le llegan con la app cerrada?</b><p class="mut peq" style="margin-top:4px">En algunos teléfonos (Xiaomi, Redmi, Oppo, Samsung) hay que permitir que GEAdrive funcione en segundo plano: en la información de la app ponga <b>Ahorro de batería → Sin restricciones</b> y active <b>Inicio automático</b> si aparece.</p><button class="btn borde peq" id="ajs" style="margin-top:10px">Abrir ajustes de GEAdrive</button></div>` : ''}
      <p class="etq" style="margin-top:8px">Le avisamos cuando</p>
      <div>${(piloto ? ['Hay una solicitud nueva cerca de usted', 'El pasajero acepta su oferta', 'El pasajero cancela el viaje', 'Su cuenta de piloto es aprobada', 'Su saldo está bajo o recibe una recarga'] : ['Un piloto le hace una oferta', 'Su piloto llega al punto de recogida', 'Llega a su destino', 'El piloto cancela el viaje', 'Le escriben o le llaman durante el viaje']).map(t => `<div class="linea"><span>${t}</span>${ic('check')}</div>`).join('')}</div>
    </div></div></section>`;
    revisarPiloto();
    $('#invpil') && ($('#invpil').onclick = () => cambiarModo('piloto'));
    $('#act') && ($('#act').onclick = () => conBoton($('#act'), async () => {
      const r = await activarAvisos(true);
      if (r === 'granted') { pinta(); avisosActivados(); }
      else if (r === 'error') toast('No se pudieron activar. Revise su conexión e intente de nuevo.');
      else { pinta(); if (avisosApp()) toast('Las notificaciones siguen apagadas. Actívelas en los ajustes del teléfono.', 4500); }
    }));
    $('#ajs') && ($('#ajs').onclick = () => { try { GEAnativo.ajustesApp(); } catch {} window.__avisosNativos = () => { window.__avisosNativos = null; pinta(); }; });
    $('#pru') && ($('#pru').onclick = () => conBoton($('#pru'), async () => {
      try { await activarAvisos(false); await registrarFcm(); const j = await api('POST', '/api/push/prueba'); toast(j.enviados ? 'Prueba enviada. Debe llegarle en unos segundos.' : 'No se pudo entregar la prueba. Intente de nuevo.', 4500); } catch (er) { toast(er.message, 4500); }
    }));
  };
  pinta();
}

/* ---------- quiero ser piloto: presentación, vehículo y registro en 3 pasos ---------- */
function vElegirVehiculo() {
  app.innerHTML = `<section class="pant">${cab('Elija su vehículo', 'ser-piloto')}<div class="scroll"><div class="sec col">
    ${tiposOn().map(([k, t]) => `<a class="opcion-veh" href="#/ser-piloto/datos" data-t="${k}"><span class="ic-veh">${icV(t.ic)}</span><span><b>${t.n}</b><small>${t.d}</small></span>${ic('derecha')}</a>`).join('')}
  </div></div></section>`;
  $$('.opcion-veh', app).forEach(a => a.onclick = () => { S.reg = { tipo: a.dataset.t, paso: 1, fotos: {} }; });
}
// Reduce la foto en el teléfono antes de enviarla (máx. 1280 px, JPEG)
function comprimir(archivo) {
  return new Promise((ok, mal) => {
    const img = new Image(), url = URL.createObjectURL(archivo);
    img.onload = () => {
      let w = img.naturalWidth, h = img.naturalHeight; const k = Math.min(1, 1280 / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      let q = .74, d = c.toDataURL('image/jpeg', q); while (d.length > 850000 && q > .3) { q -= .12; d = c.toDataURL('image/jpeg', q); }
      ok(d);
    };
    img.onerror = () => { URL.revokeObjectURL(url); mal(new Error('No se pudo leer la foto. Intente con otra.')); };
    img.src = url;
  });
}
// Foto de perfil: centra la cara y deja fondo blanco suave (si no se ve la cara, queda la foto tal cual)
async function fotoPerfil(archivo) {
  const original = await comprimir(archivo);
  try {
    toast('Ajustando su foto…', 2500);
    const R = await moduloRostro(); const e = await R.encuadrarPerfil(archivo);
    if (e) return e;
    toast('No vimos su cara en la foto. Tómela de frente, con buena luz.', 5000);
  } catch { /* si no se puede ajustar, se usa la foto normal */ }
  return original;
}
// Registro de piloto en 3 pasos. Campos: [clave, etiqueta, tipo, autocompletar]; tipos: text, date (nacimiento), fecha, dpi, placa, sel:valor=texto|…
const pasosReg = () => [
  { t: 'Información personal', fotos: [['perfil', 'Foto de perfil', 'user']], campos: [['nombre', 'Nombre', 'text', 'given-name'], ['apellido', 'Apellido', 'text', 'family-name'], ['nacimiento', 'Fecha de nacimiento', 'date', 'bday'], ['cui', 'Número de DPI (13 números)', 'dpi', 'off']] },
  { t: 'Su vehículo', fotos: [['vehiculo', 'Vehículo completo, con la placa', 'environment'], ['placa', 'La placa, de cerca', 'environment']], campos: [['marca', 'Marca', 'text', ''], ['modelo', 'Modelo y año', 'text', ''], ['color', 'Color', 'text', ''], ['placa', 'Placa (ej. M123ABC)', 'placa', '']] },
  { t: 'Documentos', fotos: [['dpi', 'DPI (frente)', 'environment'], ['dpi_atras', 'DPI (reverso)', 'environment'], ['licencia', 'Licencia de conducir', 'environment'], ['tarjeta', 'Tarjeta de circulación', 'environment'], ...(C.pedir_antecedentes ? [['antecedentes', 'Antecedentes penales y policíacos', 'environment']] : [])],
    campos: [['lic_tipo', 'Tipo de licencia', 'sel:A=A|B=B|C=C|M=M (moto)|E=E', ''], ['lic_vence', 'Su licencia vence el', 'fecha', ''], ['propio', '¿El vehículo está a su nombre?', 'sel:si=Sí, a mi nombre|no=No, es de otra persona', ''], ...(C.pedir_antecedentes ? [['emitido', 'Fecha de sus antecedentes', 'fecha', '']] : [])],
    nota: 'GEAdrive revisa cada documento y su vehículo antes de activar su cuenta. Las fotos solo las ve la administración.' }
];
function campoReg(R, [k, t, tipo, ac]) {
  if (tipo.startsWith('sel:')) {
    const ops = tipo.slice(4).split('|').map(o => o.split('='));
    return `<div class="flot"><select class="inp" id="c_${k}"><option value="" ${!R[k] ? 'selected' : ''}></option>${ops.map(([v, n]) => `<option value="${v}" ${R[k] === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select><label for="c_${k}">${t}</label></div>`;
  }
  const tipoInp = tipo === 'fecha' || tipo === 'date' ? 'date' : 'text';
  const extra = tipo === 'date' ? `max="${new Date(Date.now() - 18 * 365.25 * DIA_MS).toISOString().slice(0, 10)}"` : tipo === 'fecha' && k === 'lic_vence' ? `min="${new Date().toISOString().slice(0, 10)}"` : tipo === 'dpi' ? 'inputmode="numeric" maxlength="15"' : tipo === 'placa' ? 'style="text-transform:uppercase" autocapitalize="characters" maxlength="10"' : 'maxlength="30"';
  return `<div class="flot"><input class="inp" id="c_${k}" type="${tipoInp}" ${ac ? `autocomplete="${ac}"` : ''} ${extra} placeholder=" " value="${esc(R[k] || '')}"><label for="c_${k}">${t}</label></div>${tipo === 'placa' ? '<p class="mut peq" style="margin-top:-6px">La letra del inicio va incluida: M para motos y mototaxis, P para carros particulares.</p>' : ''}`;
}
// revisa cada paso antes de seguir (mismo criterio que el servidor)
function revisarPasoReg(R, P) {
  const falta = P.fotos.find(([k]) => !R.fotos[k]) || P.campos.find(([k]) => !R[k]);
  if (falta) return `Falta: ${falta[1].toLowerCase()}.`;
  if (P.campos.some(([k]) => k === 'cui') && !cuiOk(R.cui)) return 'Revise el número de DPI: son los 13 números de su DPI. Parece que alguno no está bien.';
  if (P.campos.some(([k]) => k === 'placa') && !placaOk(R.placa)) return 'Revise la placa: escríbala como en la tarjeta de circulación, con la letra del inicio (ej. M123ABC).';
  if (R.lic_vence && P.campos.some(([k]) => k === 'lic_vence') && R.lic_vence < new Date().toISOString().slice(0, 10)) return 'Su licencia ya venció. Renuévela para registrarse.';
  return null;
}
function vRegistroPiloto() {
  const R = S.reg; if (!R || !R.tipo) { location.hash = '#/ser-piloto/vehiculo'; return; }
  const PASOS = pasosReg(), P = PASOS[R.paso - 1];
  if (R.paso === 1 && !R.nombre && S.sesion) { const n = S.sesion.usuario.nombre.split(' '); R.nombre = n[0]; R.apellido = n.slice(1).join(' '); }
  app.innerHTML = `<section class="pant">${cab(P.t, R.paso === 1 ? 'ser-piloto/vehiculo' : '')}<div class="scroll"><form class="pad col" id="f" novalidate>
    <div class="fotos">${P.fotos.map(([k, t, cam]) => `<label class="foto-in ${R.fotos[k] ? 'con' : ''}" ${k === 'perfil' ? 'data-redonda' : ''}>${R.fotos[k] ? `<img src="${R.fotos[k]}" alt="">` : `<span>${ic('camara')}</span>`}<small>${t}</small><input type="file" accept="image/*" capture="${cam}" data-f="${k}" hidden></label>`).join('')}</div>
    ${P.campos.map(c => campoReg(R, c)).join('')}
    ${P.nota ? `<p class="mut peq">${P.nota}</p>` : ''}
    ${R.paso === 1 ? avisoPiloto() : ''}
    <div id="err"></div>
  </form></div>
  <div class="pie-pasos"><div><b>${R.paso} de 3</b><i><s style="width:${R.paso / 3 * 100}%"></s></i></div><button class="btn gris cuadro" id="ant" aria-label="Paso anterior" ${R.paso === 1 ? 'disabled' : ''}>${ic('atras')}</button><button class="btn rojo" id="sig">${R.paso === 3 ? 'Enviar' : 'Siguiente'}${ic('derecha')}</button></div></section>`;
  if (R.paso > 1) $('.atras', app).onclick = e => { e.preventDefault(); guardarCampos(); R.paso--; vRegistroPiloto(); };
  $$('[data-f]', app).forEach(i => i.onchange = async () => {
    const f = i.files && i.files[0]; if (!f) return;
    try { guardarCampos(); R.fotos[i.dataset.f] = i.dataset.f === 'perfil' ? await fotoPerfil(f) : await comprimir(f); vRegistroPiloto(); } catch (e) { errorEn($('#err'), e); }
  });
  function guardarCampos() { P.campos.forEach(([k]) => { R[k] = $('#c_' + k).value.trim(); }); if (R.placa) R.placa = R.placa.toUpperCase().replace(/[\s.-]/g, ''); if (R.cui) R.cui = R.cui.replace(/\D/g, ''); }
  $('#ant').onclick = () => { guardarCampos(); R.paso--; vRegistroPiloto(); };
  $('#sig').onclick = () => {
    guardarCampos();
    const malo = revisarPasoReg(R, P);
    if (malo) return errorEn($('#err'), malo);
    if (R.paso < 3) { R.paso++; return vRegistroPiloto(); }
    enviarRegistroPiloto();
  };
}
async function enviarRegistroPiloto() {
  const R = S.reg;
  vRevisando('Revisando sus datos, ya casi está listo…');
  const espera = new Promise(r => setTimeout(r, 2200));
  try {
    const j = await api('POST', '/api/piloto/registro', { tipo: R.tipo, nombre: R.nombre, apellido: R.apellido, nacimiento: R.nacimiento, cui: R.cui, marca: R.marca, modelo: R.modelo, color: R.color, placa: R.placa,
      lic_tipo: R.lic_tipo, lic_vence: R.lic_vence, propio: R.propio === 'si' ? true : R.propio === 'no' ? false : undefined, emitido: R.emitido || undefined, fotos: R.fotos });
    await espera; S.reg = null; guardarSesion(j.token, j.usuario);
    location.hash = '#/piloto'; render();
  } catch (e) {
    await espera;
    if (e.codigo === 'existe') { S.reg = null; toast(e.message, 5000); return cambiarModo('piloto'); }
    // el servidor dice en qué paso está el dato que hay que revisar
    if (e.codigo === 'cui') R.paso = 1; else if (e.codigo === 'placa') R.paso = 2;
    vRegistroPiloto(); errorEn($('#err'), e);
  }
}
function vRevisando(texto) {
  limpiar();
  app.innerHTML = `<section class="pant revisando"><svg viewBox="0 0 200 200" class="rv-g" aria-hidden="true"><defs><linearGradient id="rvA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F1F3F5"/><stop offset="1" stop-color="#8C959F"/></linearGradient></defs><circle cx="100" cy="100" r="66" fill="none" stroke="#23262A" stroke-width="14"/><g class="rv-giro"><path d="M166 100A66 66 0 0 1 34 100" fill="none" stroke="url(#rvA)" stroke-width="14" stroke-linecap="round"/><path d="M34 100 l-12 -8 l12 22 l12 -22 z" fill="#D73A2E"/></g></svg><p>${esc(texto)}</p></section>`;
}

/* ---------- piloto ---------- */
async function vPiloto() {
  app.innerHTML = `<section class="pant"><div class="cargando"><i></i></div>${navC('piloto')}</section>`;
  let yo; try { yo = await api('GET', '/api/yo'); } catch (e) { return vFalla(e, navC('piloto')); }
  S.sesion.usuario = yo.usuario; guardar('geadrive.sesion', S.sesion);
  const u = yo.usuario;
  if (u.estado === 'pendiente') {
    app.innerHTML = `<section class="pant">${cab('Registro en revisión')}<div class="scroll"><div class="sec col">
      ${avisoPiloto()}
      <div class="tarjeta"><b>Gracias, ${esc(primerNombre(u.nombre))}.</b><p class="mut" style="margin-top:6px">GEAdrive revisa cada uno de sus documentos y su vehículo. Le avisaremos cuando su cuenta esté activa.</p></div>
      <div class="tarjeta" id="docsP"><p class="etq">Sus documentos</p><div class="cargando" style="padding:16px"><i></i></div></div>
      ${u.rostro ? '' : `<a class="aviso-saldo ambar" href="#/rostro"><b>Haga su registro facial</b><span>Lo necesita para conectarse. Toma menos de un minuto.</span></a>`}
      ${avisosEstado() === 'granted' ? '<p class="mut peq" style="text-align:center">Le enviaremos una notificación cuando su cuenta esté aprobada.</p>' : avisosEstado() === 'default' ? '<button class="btn rojo" id="av">Avisarme cuando me aprueben</button>' : ''}
      <button class="btn borde" id="re">Revisar si ya fue aprobada</button>
    </div></div>${navC('piloto')}</section>`;
    $('#re').onclick = () => conBoton($('#re'), async () => { await vPiloto(); });
    api('GET', '/api/piloto/documentos').then(r => { const c = $('#docsP'); if (!c) return;
      c.innerHTML = `<p class="etq">Sus documentos</p>${r.docs.map(d => { const [et, ec] = EST_DOC[d.estado] || [d.estado, 'g']; return `<div class="linea"><span>${esc((DOC_INFO[d.tipo] || [d.nombre])[0])}</span><span class="est ${ec}">${et}</span></div>`; }).join('')}
        ${r.faltan.length ? `<a class="btn rojo peq" href="#/documentos" style="margin-top:12px">Subir lo que falta</a>` : `<a class="btn borde peq" href="#/documentos" style="margin-top:12px">Ver mis documentos</a>`}`; }).catch(() => {});
    $('#av') && ($('#av').onclick = () => conBoton($('#av'), async () => { const r = await activarAvisos(true); if (r === 'granted') avisosActivados(); else toast('No se activaron las notificaciones. Puede hacerlo en Menú → Notificaciones.', 4500); vPiloto(); }));
    return;
  }
  let j; try { j = await api('GET', '/api/viaje/actual'); } catch (e) { return vFalla(e, navC('piloto')); }
  if (j.viaje) { iniciarGeo(); return vViajePil(j.viaje); }
  S.online = !!u.online;
  if (S.online) iniciarGeo(); else detenerGeo();
  app.innerHTML = `<section class="pant">${cab('Modo piloto')}<div class="scroll"><div class="sec col" style="padding-bottom:20px">
    <div class="conectar2"><button class="seg-on ${S.online ? 'on' : ''}" id="sw" role="switch" aria-checked="${S.online}" aria-label="${S.online ? 'Desconectarse' : 'Conectarse'}"><span>Desconectado</span><span>Conectado</span><i></i></button><p class="mut peq" id="estS">${S.online ? 'Recibiendo solicitudes cerca de usted' : 'Conéctese para recibir viajes'}</p></div>
    <div class="kpis" id="kp"><div class="kpi"><small>Hoy</small><b>—</b></div><div class="kpi"><small>Viajes</small><b>—</b></div><div class="kpi"><small>Calificación</small><b>—</b></div></div>
    ${S.online && enApk() ? `<div class="fondo-card"><div>${ic('campana')}<span><b>${leer('geadrive.fondo') ? 'Alarma activa con pantalla apagada' : 'Reciba solicitudes con la pantalla apagada'}</b><small>${leer('geadrive.fondo') ? 'Le sonará una alarma con cada solicitud nueva cerca de usted.' : 'Active la alarma para no perder viajes aunque guarde el teléfono.'}</small></span></div><a class="btn ${leer('geadrive.fondo') ? 'borde' : 'rojo'} peq" id="fondo" href="${intentoPiloto('encender', S.sesion.token)}">${leer('geadrive.fondo') ? 'Reactivar' : 'Activar alarma'}</a></div>` : ''}
    <div id="aviDocs"></div>
    <div id="aviSaldo"></div>
    <div id="sol" class="col"></div>
  </div></div>${navC('piloto')}</section>`;
  avisoDocs($('#aviDocs'));
  api('GET', '/api/piloto/resumen').then(r => { $('#kp') && ($('#kp').innerHTML = `<div class="kpi"><small>Hoy (neto)</small><b>${q(r.hoy.neto)}</b></div><div class="kpi"><small>Viajes hoy</small><b>${r.hoy.viajes}</b></div><div class="kpi"><small>Calificación</small><b>${r.calificacion ? r.calificacion.toFixed(1) : '—'}</b></div>`); }).catch(() => {});
  const pintar = async () => {
    const caja = $('#sol'); if (!caja) return;
    if (!S.online) { caja.dataset.h = ''; caja.innerHTML = '<div class="tarjeta mut peq" style="text-align:center">Sin solicitudes mientras esté desconectado.</div>'; return; }
    let r; try { r = await api('GET', '/api/piloto/solicitudes'); } catch (e) { if (e.codigo !== 'red') caja.innerHTML = `<div class="error">${esc(e.message)}</div>`; return; }
    if (r.ocupado) return render();
    const av = $('#aviSaldo');
    if (av && r.cuenta) av.innerHTML = r.cuenta.bloqueado ? `<a class="aviso-saldo" href="#/saldo"><b>Recargue su saldo para tomar viajes</b><span>Su saldo es ${q(r.cuenta.saldo)}. Toque aquí para ver cómo recargar.</span></a>` : r.cuenta.disponible < 10 ? `<a class="aviso-saldo ambar" href="#/saldo"><b>Saldo bajo: ${q(r.cuenta.saldo)}</b><span>Recargue pronto para no quedarse sin poder tomar viajes.</span></a>` : '';
    const aviso = r.con_ubicacion ? '' : '<p class="mut peq">Active su ubicación para ver primero las solicitudes más cercanas.</p>';
    if (!r.solicitudes.length) { const h = aviso + '<div class="buscando"><span class="pulso"></span>Esperando solicitudes cerca de usted…</div>'; if (caja.dataset.h !== h) { caja.dataset.h = h; caja.innerHTML = h; } return; }
    let nuevas = 0;
    const html = r.solicitudes.map(s => {
      if (!S.vistos.has(s.id)) { nuevas++; S.vistos.add(s.id); }
      const ofrecido = s.mi_oferta && s.mi_oferta.estado === 'pendiente';
      return `<div class="solicitud" data-id="${s.id}">
        <div class="sol-cab">${s.km_a_origen != null ? `<span class="dist">${ic('pin')}A ${s.km_a_origen} km</span>` : '<span></span>'}<div class="of">${q(s.oferta)}</div></div>
        <div class="fila"><span class="av" style="width:40px;height:40px;font-size:14px">${esc(iniciales(s.pasajero))}</span><div style="flex:1;min-width:0"><b>${esc(s.pasajero)}</b><div class="peq gris">Viaje de ${s.distancia_km} km · ${TIPOS[s.tipo]?.n || ''}</div></div><a class="ver-mapa" href="${navegarA(s.origen.lat, s.origen.lng)}" target="_blank" rel="noopener" aria-label="Ver punto de partida en el mapa">${ic('navegar')}</a></div>
        <div class="ruta-res"><span><i class="punto" style="background:var(--blanco)"></i>${esc(s.origen.txt)}</span><span><i class="punto" style="background:var(--rojo);border-radius:3px"></i>${esc(s.destino.txt)}</span></div>
        ${s.recoger === 'casa' ? `<div class="chip-casa">${ic('casa')}Recoger en la puerta de la casa</div>` : ''}
        ${ofrecido ? `<div class="buscando" style="background:#E4E7EA;color:#141517"><span class="pulso"></span>Ofreció ${q(s.mi_oferta.monto)}. Esperando al pasajero…</div>` : `
        <div><div class="peq gris" style="margin-bottom:6px;font-weight:600">Contraoferta</div><div class="contra">${[1, 2, 3].map(x => s.oferta + x * tarifa(s.tipo).paso).map(m => `<button data-m="${m}">${q(m)}</button>`).join('')}</div></div>
        <div class="desl-ok" data-ok="${s.oferta}" role="button" tabindex="0" aria-label="Deslice para aceptar ${q(s.oferta)}"><i>${ic('derecha')}</i><span>Deslice para aceptar ${q(s.oferta)}</span></div>`}
      </div>`;
    }).join('');
    if (caja.dataset.h === aviso + html) return;
    caja.dataset.h = aviso + html; caja.innerHTML = aviso + html;
    if (nuevas) alertar();
    // deslizar para aceptar: evita aceptar viajes con un toque accidental
    $$('.desl-ok', caja).forEach(d => deslizarParaAceptar(d, () => { const b = document.createElement('button'); b.dataset.m = d.dataset.ok; d.closest('.solicitud').append(b); b.hidden = true; b.onclick = ofrecer; b.click(); }));
    function ofrecer() { const b = this; return conBoton(b, async () => {
      const id = b.closest('.solicitud').dataset.id;
      try { await api('POST', `/api/viajes/${id}/ofertar`, { monto: +b.dataset.m }); toast(`Oferta de ${q(+b.dataset.m)} enviada.`); pintar(); } catch (e) { toast(e.message, 5000); $$('.desl-ok', caja).forEach(x => x.classList.remove('hecho')); if (e.codigo === 'saldo') { location.hash = '#/saldo'; return; } if (e.codigo === 'documentos') { location.hash = '#/documentos'; return; } }
    }); }
    $$('[data-m]', caja).forEach(b => b.onclick = () => conBoton(b, async () => {
      const id = b.closest('.solicitud').dataset.id;
      try { await api('POST', `/api/viajes/${id}/ofertar`, { monto: +b.dataset.m }); toast(`Oferta de ${q(+b.dataset.m)} enviada.`); } catch (e) { toast(e.message, 5000); if (e.codigo === 'saldo') { location.hash = '#/saldo'; return; } if (e.codigo === 'documentos') { location.hash = '#/documentos'; return; } } caja.dataset.h = ''; pintar();
    }));
  };
  pintar();
  cada(5000, pintar, 20000);
  alVivo(m => { if (m.t === 'conectado' || m.t === 'aviso' || m.t === 'viaje') pintar(); });
  $('#fondo') && ($('#fondo').onclick = () => guardar('geadrive.fondo', true));
  $('#sw').onclick = () => conBoton($('#sw'), async () => {
    const quiere = !S.online, b = { online: quiere };
    if (quiere && faltaRostro()) return pedirRegistroFacial('#/piloto');
    if (quiere) { try { const p = await ubicacionActual(); b.lat = p[0]; b.lng = p[1]; S.ultimaUbic = p; } catch (e) { toast(e.message + ' Igual verá las solicitudes, sin distancia.', 5000); } }
    try { await api('POST', '/api/piloto/estado', b); S.online = quiere; quiere ? iniciarGeo() : detenerGeo(); } catch (e) { if (e.codigo === 'rostro') { S.sesion.usuario.rostro = false; return pedirRegistroFacial('#/piloto'); } if (e.codigo === 'documentos') { toast(e.message, 6500); location.hash = '#/documentos'; return; } toast(e.message); return; }
    if (enApk()) { guardar('geadrive.fondo', quiere ? true : null); location.href = intentoPiloto(quiere ? 'encender' : 'apagar', S.sesion.token); }
    vPiloto();
    if (quiere && avisosEstado() === 'default') activarAvisos(true).then(r => { if (r === 'granted') avisosActivados(); });
  });
}

/* ================= navegación dentro de la app (piloto) =================
   Ruta por calles del mapa propio, vista inclinada que gira hacia donde avanza, indicaciones giro a giro con voz,
   velocímetro, rutas alternas al empezar y recálculo si se sale de la ruta. */
const FLECHAS = {
  der: '<path d="M7 20v-7a4 4 0 0 1 4-4h8"/><path d="M15 5l4 4-4 4"/>',
  izq: '<path d="M17 20v-7a4 4 0 0 0-4-4H5"/><path d="M9 5L5 9l4 4"/>',
  'leve-der': '<path d="M8 20v-6l8-8"/><path d="M11 6h5v5"/>',
  'leve-izq': '<path d="M16 20v-6L8 6"/><path d="M13 6H8v5"/>',
  vuelta: '<path d="M8 20V9a4 4 0 0 1 8 0v4"/><path d="M12 10l4 4 4-4"/>',
  recto: '<path d="M12 20V5"/><path d="M7 10l5-5 5 5"/>',
  meta: '<path d="M6 21V4"/><path d="M6 4h12l-2.5 4L18 12H6"/>'
};
const flecha = t => `<svg viewBox="0 0 24 24" class="nav-svg">${FLECHAS[t] || FLECHAS.recto}</svg>`;
const rumboEntre = (a, b) => (Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI + 360) % 360;
const difAng = (a, b) => ((b - a + 540) % 360) - 180;
// Convierte la línea de la ruta en maniobras: cada curva fuerte (>30°) es un giro; las rectas largas se agrupan
function maniobras(linea) {
  const acum = [0]; for (let i = 1; i < linea.length; i++) acum.push(acum[i - 1] + kmEntre(linea[i - 1], linea[i]) * 1000);
  const out = [];
  for (let i = 1; i < linea.length - 1; i++) {
    // rumbo de entrada y de salida medidos sobre ~15 m para no confundir el ruido de la línea con un giro
    let a = i - 1; while (a > 0 && acum[i] - acum[a] < 15) a--;
    let b = i + 1; while (b < linea.length - 1 && acum[b] - acum[i] < 15) b++;
    const g = difAng(rumboEntre(linea[a], linea[i]), rumboEntre(linea[i], linea[b])), ag = Math.abs(g);
    if (ag < 30) continue;
    const tipo = ag > 150 ? 'vuelta' : ag < 55 ? (g > 0 ? 'leve-der' : 'leve-izq') : (g > 0 ? 'der' : 'izq');
    const u = out[out.length - 1];
    if (u && acum[i] - u.m < 12) { if (ag > Math.abs(u.g)) Object.assign(u, { i, m: acum[i], g, tipo, ll: linea[i] }); continue; }
    out.push({ i, m: acum[i], g, tipo, ll: linea[i] });
  }
  out.push({ i: linea.length - 1, m: acum[acum.length - 1], tipo: 'meta', ll: linea[linea.length - 1] });
  return { lista: out, acum, total: acum[acum.length - 1] };
}
const TXT_MAN = { der: 'Gire a la derecha', izq: 'Gire a la izquierda', 'leve-der': 'Manténgase a la derecha', 'leve-izq': 'Manténgase a la izquierda', vuelta: 'Dé la vuelta', recto: 'Siga recto', meta: 'Llegó a su destino' };
const enMetros = m => m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`;
// punto de la ruta más cercano a la posición (busca alrededor del último para no saltar a otra parte de la ruta)
function sobreRuta(ll, linea, acum, desde) {
  let mejor = null; const cos = Math.cos(ll[0] * Math.PI / 180);
  for (let i = Math.max(0, desde - 3); i < Math.min(linea.length - 1, desde + 60); i++) {
    const a = linea[i], b = linea[i + 1];
    const ax = (a[1] - ll[1]) * 111320 * cos, ay = (a[0] - ll[0]) * 110574, bx = (b[1] - ll[1]) * 111320 * cos, by = (b[0] - ll[0]) * 110574;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (!mejor || d < mejor.d) mejor = { i, d, m: acum[i] + t * Math.sqrt(L2), rumbo: rumboEntre(a, b) };
  }
  return mejor;
}
let vozNav = null;
function hablarNav(txt) {
  if (leer('gd.navMudo') || !window.speechSynthesis) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(txt), vs = speechSynthesis.getVoices().filter(x => /^es/i.test(x.lang));
    vozNav = vozNav || vs.filter(x => /US/i.test(x.lang))[1] || vs.find(x => /US|419|MX/i.test(x.lang)) || vs[0];
    if (vozNav) { u.voice = vozNav; u.lang = vozNav.lang; } else u.lang = 'es-US';
    u.rate = .98; speechSynthesis.speak(u);
  } catch {}
}
async function avisoNavegacion() {
  if (leer('gd.navAviso')) return true;
  return new Promise(ok => {
    const c = document.createElement('div'); c.className = 'cajon abajo';
    c.innerHTML = `<div class="hoja-modal"><b>Antes de navegar</b>
      <ul class="aviso-nav"><li>Las leyes de tránsito, las señales y lo que usted ve en la calle siempre van primero que las indicaciones de la app.</li>
      <li>El mapa puede tener errores y la ruta es solo una sugerencia: puede no ser siempre el mejor camino.</li>
      <li>No escriba ni toque el teléfono mientras maneja: la app le indica los giros con voz.</li></ul>
      <button class="btn rojo" id="ac">Entendido, empezar</button><button class="btn borde" id="no">Ahora no</button></div>`;
    document.body.append(c); requestAnimationFrame(() => c.classList.add('on'));
    const cerrar = r => { c.classList.remove('on'); setTimeout(() => c.remove(), 250); ok(r); };
    $('#ac', c).onclick = () => { guardar('gd.navAviso', true); cerrar(true); }; $('#no', c).onclick = () => cerrar(false);
  });
}
async function vNavegar(v, meta, metaTxt) {
  if (!(await avisoNavegacion())) return;
  limpiar(); window._marcaYo = null; iniciarGeo();
  let bloqueo = null;
  const salir = () => { S.alMover = null; try { speechSynthesis.cancel(); } catch {} try { bloqueo && bloqueo.release(); } catch {} render(); };
  app.innerHTML = `<section class="pant nav-pant">
    <div class="mapa-caja mapa-full" id="mapa"></div>
    <div class="nav-cartel" id="ncart" hidden><div class="nav-fl" id="nfl"></div><div class="nav-tx"><b id="ndist"></b><span id="ntxt"></span><small id="ncalle"></small></div></div>
    <div class="nav-luego" id="nlue" hidden></div>
    <div class="nav-vel" id="nvelc" hidden><b id="nvel">0</b><small>km/h</small></div>
    <div class="nav-lat"><button class="mapa-btn nav-b" id="nvoz" aria-label="Voz">${ic(leer('gd.navMudo') ? 'micno' : 'sonido')}</button><button class="mapa-btn nav-b" id="ncen" aria-label="Centrar" hidden>${ic('navegar')}</button></div>
    <div class="nav-pie" id="npie"><div class="nav-res"><b id="nmin">Calculando ruta…</b><span id="nkm">${esc(metaTxt || '')}</span></div><div id="nalt" class="nav-alt"></div><div class="nav-bot"><button class="btn borde" id="nsal">Salir</button><button class="btn rojo" id="ncom" disabled>Comenzar</button></div></div>
  </section>`;
  $('#nsal').onclick = salir;
  $('#nvoz').onclick = () => { const mudo = !leer('gd.navMudo'); guardar('gd.navMudo', mudo || null); $('#nvoz').innerHTML = ic(mudo ? 'micno' : 'sonido'); if (mudo) try { speechSynthesis.cancel(); } catch {} };
  const m = crearMapa($('#mapa'), { centro: S.ultimaUbic || meta, zoom: 15 });
  if (!m) return;
  m.marca(meta, `<div class="meta-nav">${flecha('meta')}</div>`, { z: 3 });
  // sin GPS todavía: se espera la primera lectura sin salir de la pantalla
  let yo = S.ultimaUbic;
  if (!yo) { $('#nmin').textContent = 'Esperando señal de GPS…'; yo = await Promise.race([ubicacionActual().catch(() => null), new Promise(ok => { S.alMover = ll => { S.alMover = null; ok(ll); }; })]); if (!yo) yo = await new Promise(ok => { S.alMover = ll => { S.alMover = null; ok(ll); }; }); }
  if (!document.querySelector('.nav-pant')) return;
  const tipo = S.sesion.usuario.tipo in VEH_IMG ? S.sesion.usuario.tipo : 'mototaxi';
  const veh = m.marca(yo, `<div class="veh-arriba ${tipo} nav-veh">${vArriba(tipo)}</div>`, { z: 5 });
  // 1) rutas: la más rápida y hasta 2 alternas para elegir antes de comenzar
  let ops = [];
  try { ops = await GEAmapa.rutas(yo, meta, 3); } catch {}
  if (!ops.length) { $('#nmin').textContent = 'No se encontró una ruta por calles'; $('#nkm').textContent = 'Use Google Maps para este viaje.'; return; }
  let sel = 0, capas = [];
  const llegada = min => new Date(Date.now() + min * 60000).toLocaleTimeString('es-GT', { hour: 'numeric', minute: '2-digit' });
  const pintarOps = () => {
    capas.forEach(c => c.remove()); capas = [];
    ops.forEach((r, k) => { if (k !== sel) capas.push(m.linea(r.linea, { color: '#7d8799', ancho: 5 })); });
    capas.push(m.linea(ops[sel].linea, { ancho: 7 }));
    ops.forEach((r, k) => capas.push(m.marca(r.linea[Math.floor(r.linea.length * (.35 + k * .15))], `<div class="burbuja-t ${k === sel ? '' : 'alt'}" data-k="${k}">${ic('reloj')}${Math.max(1, Math.round(r.min * 1.15))} min</div>`, { z: 4 })));
    const r = ops[sel];
    $('#nmin').textContent = `${Math.max(1, Math.round(r.min * 1.15))} min · ${r.km.toFixed(1)} km`;
    $('#nkm').textContent = `Llegada ${llegada(r.min * 1.15)} · ${metaTxt || ''}`;
    $('#nalt').innerHTML = ops.length > 1 ? ops.map((x, k) => `<button class="chip ${k === sel ? 'on' : ''}" data-k="${k}">${k ? 'Alterna ' + k : 'Más rápida'} · ${Math.max(1, Math.round(x.min * 1.15))} min</button>`).join('') : '';
    $$('#nalt [data-k]').forEach(b => b.onclick = () => { sel = +b.dataset.k; pintarOps(); });
    $('#ncom').disabled = false;
  };
  pintarOps(); encuadrar(m, [yo, meta]); m.relleno($('#npie').offsetHeight + 10);
  // 2) navegación
  $('#ncom').onclick = async () => {
    try { bloqueo = await navigator.wakeLock?.request('screen'); } catch {}
    $('#nalt').remove(); $('#ncom').remove(); $('#ncart').hidden = false; $('#nvelc').hidden = false; $('#npie').classList.add('activa');
    let r = ops[sel], man = maniobras(r.linea), idx = 0, fuera = 0, dicho = {}, rumbo = rumboEntre(r.linea[0], r.linea[Math.min(3, r.linea.length - 1)]), siguiendo = true, llego = false;
    capas.forEach(c => c.remove()); capas = [m.linea(r.linea, { ancho: 8 })];
    const flechasRuta = () => man.lista.filter(x => x.tipo !== 'meta').slice(0, 12).map(x => m.marca(x.ll, `<div class="giro-ruta" data-abs="${rumboEntre(r.linea[x.i], r.linea[Math.min(r.linea.length - 1, x.i + 1)]).toFixed(0)}">${flecha('recto')}</div>`, { z: 2 }));
    capas.push(...flechasRuta());
    m.edificios3d(true); m.libre(true);
    const alto = document.querySelector('.nav-pant').offsetHeight;
    m.relleno($('#npie').offsetHeight, alto * .35);
    m.on('dragstart', () => { siguiendo = false; $('#ncen').hidden = false; });
    $('#ncen').onclick = () => { siguiendo = true; $('#ncen').hidden = true; mover(yo, true); };
    const recalcular = async () => {
      $('#ntxt').textContent = 'Recalculando ruta…'; hablarNav('Recalculando ruta');
      const nr = await GEAmapa.ruta(yo, meta).catch(() => null); if (!nr) return;
      r = nr; man = maniobras(r.linea); idx = 0; fuera = 0; dicho = {};
      capas.forEach(c => c.remove()); capas = [m.linea(r.linea, { ancho: 8 }), ...flechasRuta()];
    };
    const mover = async (ll, forzar) => {
      if (llego) return;
      const antes = yo; yo = ll; veh.setLatLng(ll);
      const p = sobreRuta(ll, r.linea, man.acum, idx);
      if (p) idx = p.i;
      // fuera de la ruta: 3 lecturas seguidas a más de 45 m
      if (p && p.d > 45) { if (++fuera >= 3) { await recalcular(); return; } } else fuera = 0;
      // rumbo: GPS si va en movimiento; si no, el de la calle en la que está
      const vel = S.ultimaVel != null && S.ultimaVel >= 0 ? S.ultimaVel * 3.6 : antes ? kmEntre(antes, ll) * 3600 / 1.5 : 0;
      if (S.ultimoRumbo != null && !isNaN(S.ultimoRumbo) && vel > 6) rumbo = S.ultimoRumbo; else if (p) rumbo = p.rumbo;
      $('#nvel').textContent = Math.round(Math.max(0, vel || 0));
      if (siguiendo || forzar) m.camara({ ll, rumbo, inclinacion: 58, zoom: vel > 45 ? 16.6 : 17.6, dur: 900 });
      // el vehículo siempre apunta hacia arriba porque el mapa gira con él
      veh.el.style.setProperty('--rumbo', (siguiendo ? 0 : (rumbo - m.rumbo() + 360) % 360).toFixed(0) + 'deg');
      // flechas de giro sobre la ruta: apuntan hacia la calle de salida, corregidas por el giro del mapa
      const vista = siguiendo ? rumbo : m.rumbo();
      $$('.giro-ruta').forEach(f => f.style.setProperty('--g', ((+f.dataset.abs - vista + 360) % 360).toFixed(0) + 'deg'));
      const recorrido = p ? p.m : 0, falta = Math.max(0, man.total - recorrido);
      const sig = man.lista.find(x => x.m > recorrido + 5) || man.lista[man.lista.length - 1];
      const dSig = Math.max(0, sig.m - recorrido);
      $('#nfl').innerHTML = flecha(sig.tipo); $('#ndist').textContent = sig.tipo === 'meta' && dSig < 30 ? '' : enMetros(dSig);
      $('#ntxt').textContent = TXT_MAN[sig.tipo];
      const k = man.lista.indexOf(sig);
      if (!sig.calle && sig.tipo !== 'meta') { sig.calle = '…'; const pos = r.linea[Math.min(r.linea.length - 1, sig.i + 3)]; GEAmapa.calle(pos[0], pos[1]).then(n => { sig.calle = n || ''; }).catch(() => { sig.calle = ''; }); }
      $('#ncalle').textContent = sig.tipo === 'meta' ? (metaTxt || '') : sig.calle && sig.calle !== '…' ? 'hacia ' + sig.calle : '';
      const luego = man.lista[k + 1]; const lu = $('#nlue');
      if (luego && luego.m - sig.m < 120 && luego.tipo !== 'meta') { lu.hidden = false; lu.innerHTML = `Luego ${flecha(luego.tipo)}`; } else lu.hidden = true;
      const min = Math.max(1, Math.round(falta / 1000 / Math.max(15, vel || 25) * 60));
      $('#nmin').textContent = `${min} min · ${enMetros(falta)}`; $('#nkm').textContent = `Llegada ${llegada(min)}`;
      // voz: aviso a ~250 m y al llegar al giro (una sola vez cada uno)
      const clave = sig.i + sig.tipo;
      if (sig.tipo === 'meta' && dSig < 25) { llego = true; hablarNav('Llegó a su destino'); $('#ntxt').textContent = 'Llegó a su destino'; $('#ndist').textContent = ''; setTimeout(salir, 4000); return; }
      if (dSig < 280 && dSig > 120 && !dicho[clave + 'a']) { dicho[clave + 'a'] = 1; hablarNav(`En ${enMetros(dSig).replace('m', 'metros')}, ${TXT_MAN[sig.tipo].toLowerCase()}${sig.calle && sig.calle !== '…' ? ', hacia ' + sig.calle : ''}`); }
      if (dSig <= 40 && !dicho[clave + 'b']) { dicho[clave + 'b'] = 1; hablarNav(sig.tipo === 'meta' ? 'Su destino está adelante' : TXT_MAN[sig.tipo]); }
    };
    S.alMover = ll => mover(ll);
    hablarNav('Comenzamos. ' + (man.lista[0].tipo === 'meta' ? 'Siga recto hasta su destino.' : `${TXT_MAN[man.lista[0].tipo]} en ${enMetros(man.lista[0].m).replace('m', 'metros')}`));
    mover(yo, true);
    // si el viaje cambia (el pasajero cancela, etc.) se sale de la navegación
    if (v) cada(10000, async () => { try { const j = await api('GET', '/api/viajes/' + v.id); if (j.viaje.estado !== v.estado) { toast('El viaje cambió de estado.'); salir(); } } catch {} });
  };
}

function vViajePil(v) {
  const pa = v.pasajero || {};
  const titulo = { aceptado: 'Vaya al punto de partida', llego: 'Pida el código al pasajero', en_viaje: 'Lleve al pasajero a su destino' }[v.estado];
  const destinoNav = v.estado === 'en_viaje' ? v.destino : v.origen;
  app.innerHTML = `<section class="pant">
    <div class="mapa-caja mapa-medio" id="mapa"><div class="mapa-sup">${botonMenu()}<div class="estado-viaje">${ic('volante')}<div><b>${titulo}</b><span class="peq" style="color:#5C5F63">${esc(v.estado === 'en_viaje' ? v.destino.txt : v.origen.txt)}<span id="eta"></span></span></div></div></div></div>
    <div class="hoja"><div class="asa"></div><div class="scroll"><div class="sec col">
      <div class="prog">${PASOS.map(s => `<i class="${PASOS.indexOf(s) <= PASOS.indexOf(v.estado) ? 'on' : ''}"></i>`).join('')}</div>
      <div class="fila"><span class="av">${esc(iniciales(pa.nombre))}</span><div style="flex:1;min-width:0"><b>${esc(pa.nombre)}</b><div class="mut peq">${TIPOS[v.tipo].n} · ${v.distancia_km} km</div></div><div class="monto-of">${q(v.precio_final - (v.descuento || 0))}<small>cobrar en efectivo</small></div></div>
      ${v.descuento ? `<div class="aviso-saldo ambar" style="padding:10px 14px"><b style="font-size:14px">El pasajero usa su bono de ${q(v.descuento)}</b><span>Cobre ${q(v.precio_final - v.descuento)} en efectivo. GEAdrive le abona ${q(v.descuento)} a su saldo al terminar.</span></div>` : ''}
      <div class="ruta-res"><span><i class="punto" style="background:var(--blanco)"></i>${esc(v.origen.txt)}</span><span><i class="punto" style="background:var(--rojo2);border-radius:3px"></i>${esc(v.destino.txt)}</span></div>
      ${v.recoger === 'casa' && v.estado !== 'en_viaje' ? `<div class="chip-casa">${ic('casa')}Recoger en la puerta de la casa</div>` : ''}
      <button class="btn claro" id="navegar">${ic('navegar')}${v.estado === 'en_viaje' ? 'Navegar al destino' : 'Navegar al punto de partida'}</button>
      <a class="enlace-gm" href="${navegarA(destinoNav.lat, destinoNav.lng)}" target="_blank" rel="noopener">Abrir en Google Maps</a>
      ${v.estado === 'aceptado' ? '<button class="btn rojo" id="llegue">Ya llegué</button>' : ''}
      ${v.estado === 'llego' || v.estado === 'aceptado' ? `<div ${v.estado === 'aceptado' ? 'hidden' : ''} id="cod" class="col"><label class="l" for="c" style="margin:0">Código de 4 números del pasajero</label><input class="inp pin" id="c" inputmode="numeric" maxlength="4" autocomplete="off"><button class="btn rojo" id="ini">Iniciar viaje</button></div>` : ''}
      ${v.estado === 'en_viaje' ? '<button class="btn verde" id="fin">Terminar viaje</button>' : ''}
      <div id="err"></div>
      ${botonesCom()}
      ${v.estado === 'llego' ? '<button class="btn borde peq" id="nopres" disabled>El pasajero no se presentó</button>' : ''}
      ${v.estado !== 'en_viaje' ? '<button class="btn borde peq" id="can">Cancelar viaje</button>' : ''}
    </div></div></div>${navC('piloto')}</section>`;
  iniciarCom(v, { nombre: pa.nombre, telefono: pa.telefono }, 'piloto');
  $('#navegar').onclick = () => vNavegar(v, [destinoNav.lat, destinoNav.lng], v.estado === 'en_viaje' ? v.destino.txt : v.origen.txt);
  // tras 5 min de espera en el punto de recogida, el piloto puede liberar el viaje sin falta (la falta es para el pasajero)
  if ($('#nopres')) {
    const np = $('#nopres'), lista = () => v.llego_ts + 5 * 60000 - Date.now();
    const tic = () => { const r = lista(); np.disabled = r > 0; np.textContent = r > 0 ? `El pasajero no se presentó (espere ${Math.floor(r / 60000)}:${String(Math.ceil(r / 1000) % 60).padStart(2, '0')})` : 'El pasajero no se presentó'; };
    tic(); cada(1000, tic);
    np.onclick = () => { if (!confirmar('¿Esperó 5 minutos y el pasajero no apareció? El viaje se cancela sin falta para usted y el pasajero recibe una falta. Llámelo antes por la app.')) return;
      conBoton(np, async () => { try { await api('POST', `/api/viajes/${v.id}/no_se_presento`); toast('Viaje liberado. Ya puede recibir otras solicitudes.', 4500); render(); } catch (e) { errorEn($('#err'), e); } }); };
  }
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
  $('#can') && ($('#can').onclick = () => { if (!confirmar(cancelaTarde(v) ? 'El pasajero ya lo está esperando. Cancelar ahora cuenta como FALTA para usted (2.ª: bloqueo 24 h; 3.ª: cuenta suspendida). Si el pasajero no aparece, espere 5 min y use «El pasajero no se presentó».\n\n¿Cancelar de todos modos?' : '¿Cancelar este viaje? Úselo solo si no puede llegar.')) return; conBoton($('#can'), async () => { try { const jc = await api('POST', `/api/viajes/${v.id}/cancelar`); avisoFalta(jc.falta); toast('Viaje cancelado.'); render(); } catch (e) { errorEn($('#err'), e); } }); });
  const refrescarPil = async () => { try { const j = await api('GET', '/api/viajes/' + v.id); if (j.viaje.estado !== v.estado && j.viaje.estado === 'cancelado') { toast('El pasajero canceló el viaje.', 5000); alertar(); return render(); } posPas(j.viaje); } catch {} };
  cada(6000, refrescarPil, 20000);
  const miUbicVivo = ubicVivo(v.id);
  cada(4000, () => miUbicVivo(S.ultimaUbic));
  alVivo(m => {
    if (m.t === 'ubic' && m.v === v.id && m.de === 'pasajero') return posPas({ pasajero: { ubicacion: { lat: m.lat, lng: m.lng } } });
    if (m.t === 'conectado' || m.t === 'aviso' || (m.t === 'viaje' && m.v === v.id)) refrescarPil();
  });
}

// copiar al portapapeles (con respaldo para navegadores y ventanas de app sin permiso)
function copiarTexto(t, aviso) {
  const viejo = () => { const i = document.createElement('textarea'); i.value = t; i.style.cssText = 'position:fixed;opacity:0'; document.body.append(i); i.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {} i.remove(); toast(ok ? aviso : `Número: ${t}`); };
  try { if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(t).then(() => toast(aviso), viejo); return; } } catch {}
  viejo();
}
async function vSaldo() {
  app.innerHTML = `<section class="pant">${cab('Saldo', 'cuenta')}<div class="scroll"><div class="sec col" id="g" style="padding-bottom:24px"><div class="cargando" style="padding:40px"><i></i></div></div></div></section>`;
  let r; try { r = await api('GET', '/api/piloto/saldo'); } catch (e) { return errorEn($('#g'), e); }
  const c = r.cuenta, u = S.sesion.usuario, sop = String(r.soporte || '').replace(/\D/g, '');
  const color = c.bloqueado ? '#ff8a80' : c.saldo < 0 ? '#f1c25a' : '#5fd39a';
  const msj = encodeURIComponent(`Hola GEAdrive, soy ${u.nombre} (placa ${u.placa || ''}). Hice una recarga de saldo de Q___. Le envío la foto del comprobante.`);
  const rc = r.recarga || {};
  const instrRecarga = rc.instrucciones || (rc.transferencia || rc.zigi ? `Transfiera su recarga a ${rc.titular || 'GEA Grupo Empresarial Armas'} (${rc.banco || 'Banco Industrial'}): con el botón, escaneando el código QR desde la app de su banco${rc.zigi ? ' o enviando a su Zigi' : ''}. Después envíe la foto del comprobante por WhatsApp y su saldo se acredita al confirmarlo.` : '');
  const zigiTxt = rc.zigi ? `${rc.zigi.slice(0, 4)}-${rc.zigi.slice(4)}` : '';
  $('#g').innerHTML = `
    <div class="tarjeta saldo-g"><div class="mut peq">Su saldo</div><b style="color:${color}">${q(c.saldo)}</b>
      <div class="mut peq">${c.bloqueado ? 'Sin saldo: recargue para volver a tomar viajes.' : c.saldo < 0 ? `Puede seguir trabajando hasta −${q(c.limite_credito)}. Le quedan ${q(c.disponible)}.` : r.comision_pct === 0 ? (r.comision_promo ? `Al día. Hasta el ${fechaLarga(r.comision_promo.hasta)}, sus viajes no pagan comisión.` : 'Al día. Por tiempo limitado, sus viajes no pagan comisión.') : 'Al día. Cada viaje completado descuenta la comisión de su saldo.'}</div></div>
    <div class="tarjeta"><p class="etq">Cómo funciona</p><p class="peq" style="color:var(--acero3)">Usted cobra el viaje completo en efectivo. ${r.comision_pct === 0 ? `<b>${r.comision_promo ? 'Hasta el ' + fechaLarga(r.comision_promo.hasta) : 'Por tiempo limitado'}, la comisión es de 0 %</b>: todo lo que cobre es para usted. ${r.comision_promo && r.comision_normal ? `Después, cada viaje completado descontará de su saldo la comisión del ${r.comision_normal} %` : 'Cuando termine la promoción, cada viaje completado descontará de su saldo la comisión vigente'}; tenga saldo para trabajar sin interrupciones.` : `GEAdrive descuenta de su saldo la comisión del ${r.comision_pct} % de cada viaje completado. Recargue por adelantado para trabajar sin interrupciones.`}</p></div>
    <div class="tarjeta"><p class="etq">Recargar saldo</p>
      ${instrRecarga ? `<p class="peq" style="color:var(--acero3);white-space:pre-line">${esc(instrRecarga)}</p>` : '<p class="peq mut">Pague en efectivo a GEAdrive o pregunte por WhatsApp la cuenta para depositar.</p>'}
      <div class="col" style="margin-top:12px">
        ${rc.transferencia ? `<a class="btn rojo" href="${esc(rc.transferencia)}" target="_blank" rel="noopener">${ic('billetera')}Transferir con Banco Industrial</a>` : ''}
        ${rc.qr || zigiTxt ? `<div class="cobro">${rc.qr ? `<img src="${esc(rc.qr)}" alt="Código QR para transferir a ${esc(rc.titular || 'GEA')}" width="148" height="148">` : ''}<div><small>${esc(rc.titular || 'GEA Grupo Empresarial Armas')}</small>${zigiTxt ? `<span>Zigi · ${esc(rc.banco || 'Banco Industrial')}</span><b>${esc(zigiTxt)}</b><button type="button" class="btn borde peq" id="cz">Copiar número</button>` : ''}</div></div>` : ''}
        ${rc.titular_banco ? `<p class="mut peq">Al confirmar la transferencia, su banco mostrará como titular a ${esc(rc.titular_banco)}.</p>` : ''}
        ${rc.enlace ? `<a class="btn ${rc.transferencia ? 'borde' : 'rojo'}" href="${esc(rc.enlace)}" target="_blank" rel="noopener">${ic('billetera')}Pagar con tarjeta</a>` : ''}
        <button type="button" class="btn rojo" id="yaRec">${ic('check')}Ya hice mi recarga</button>
        ${sop ? `<a class="btn borde" href="https://wa.me/502${sop}?text=${msj}" target="_blank" rel="noopener">${ic('chat')}Preguntar por WhatsApp</a>` : ''}
      </div><p class="mut peq" style="margin-top:10px">Después de transferir, toque «Ya hice mi recarga» y escriba la referencia. Cuando GEAdrive la confirme, le llega una notificación con su nuevo saldo.</p></div>
    ${(r.reportes || []).length ? `<p class="etq" style="margin:6px 0 0">Recargas reportadas</p>${r.reportes.map(x => { const [et, ec] = EST_REC[x.estado] || [x.estado, 'g']; return `<div class="mov"><span class="ic recarga">${ic('mas')}</span><div><b>${q(x.monto)} · ${esc(METODOS_REC[x.metodo] || x.metodo)}</b><small>${x.referencia ? 'Ref. ' + esc(x.referencia) + ' · ' : ''}${fecha(x.creado)}${x.motivo ? ' · ' + esc(x.motivo) : ''}</small></div><span class="est ${ec}">${et}</span></div>`; }).join('')}` : ''}
    <p class="etq" style="margin:6px 0 0">Movimientos</p>
    ${r.movimientos.length ? r.movimientos.map(m => `<div class="mov"><span class="ic ${m.tipo}">${ic(m.tipo === 'comision' ? 'porcentaje' : m.tipo === 'recarga' ? 'mas' : 'regalo')}</span><div><b>${m.tipo === 'comision' && !m.monto ? 'Comisión 0 % · por tiempo limitado' : { recarga: 'Recarga', comision: 'Comisión', bono: 'Bono de bienvenida', abono: 'Abono por bono del pasajero' }[m.tipo] || 'Movimiento'}</b><small>${esc(m.detalle)} · ${fecha(m.ts)}</small></div><b class="${m.monto >= 0 ? 'pos' : 'neg'}">${m.monto >= 0 ? '+' : '−'}${q(Math.abs(m.monto))}</b></div>`).join('') : '<p class="mut peq">Todavía no hay movimientos.</p>'}`;
  $('#cz') && ($('#cz').onclick = () => copiarTexto(rc.zigi, 'Número Zigi copiado.'));
  $('#yaRec').onclick = () => reportarRecarga(r.recarga_minima || 10);
}

async function vGanancias() {
  app.innerHTML = `<section class="pant">${cab('Ganancias')}<div class="scroll"><div class="sec col" id="g" style="padding-bottom:20px"><div class="cargando" style="padding:40px"><i></i></div></div></div>${navC('ganancias')}</section>`;
  try {
    const r = await api('GET', '/api/piloto/resumen');
    const max = Math.max(1, ...r.por_dia.map(d => d.total));
    const dias = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
    const yo = S.sesion.usuario, tk = yo.tipo in VEH_IMG ? yo.tipo : 'mototaxi';
    $('#g').innerHTML = `
      <div class="mosaico">
        ${r.cuenta ? `<a class="mo mo-rojo mo-ancho" href="#/saldo"><small>Su saldo</small><b>${q(r.cuenta.saldo)}</b><span class="mo-btn">Recargar ${ic('derecha')}</span></a>` : ''}
        <div class="mo mo-osc"><small>Calificación</small><b>${r.calificacion ? Number(r.calificacion).toFixed(1) : '—'}</b></div>
        <div class="mo"><small>Viajes hoy</small><b>${r.hoy.viajes}</b></div>
        <div class="mo mo-veh"><small>Su vehículo</small>${vLado(tk)}<span>${esc(yo.vehiculo || TIPOS[tk].n)}${yo.placa ? ' · ' + esc(yo.placa) : ''}</span></div>
        <div class="mo mo-osc"><small>Hoy para usted</small><b>${q(r.hoy.neto)}</b></div>
      </div>
      <div class="tarjeta"><div class="mut peq">Últimos 7 días (neto para usted)</div><b style="font-size:34px;font-weight:800">${q(r.semana.neto)}</b><div class="mut peq">${r.semana.viajes} ${r.semana.viajes === 1 ? "viaje completado" : "viajes completados"}</div>
        <div class="barras">${r.por_dia.map((d, i) => `<div class="${i === 6 ? 'hoy' : ''}"><i style="height:${Math.round(d.total / max * 100)}%" title="${q(d.total)}"></i><small>${dias[new Date(d.dia + 6 * 3600e3).getUTCDay()]}</small></div>`).join('')}</div></div>
      <div class="tarjeta"><p class="etq">Detalle de la semana</p>
        <div class="linea"><span>Cobrado a pasajeros</span><b>${q(r.semana.cobrado)}</b></div>
        <div class="linea"><span>Comisión GEAdrive (${textoComision(r.comision_pct, r.comision_promo)})</span><b style="color:#ff8a80">−${q(r.semana.comision)}</b></div>
        <div class="linea total"><span>Para usted</span><span>${q(r.semana.neto)}</span></div></div>
      <div class="tarjeta" id="comb"></div>
      <div class="tarjeta"><p class="etq">Hoy</p>
        <div class="linea"><span>Viajes</span><b>${r.hoy.viajes}</b></div><div class="linea"><span>Cobrado</span><b>${q(r.hoy.cobrado)}</b></div><div class="linea"><span>Comisión</span><b>${q(r.hoy.comision)}</b></div></div>
      ${r.cuenta ? `<a class="tarjeta fila" href="#/saldo" style="text-decoration:none"><div style="flex:1"><div class="mut peq">Su saldo GEAdrive</div><b style="font-size:24px;color:${r.cuenta.bloqueado ? '#ff8a80' : r.cuenta.saldo < 0 ? '#f1c25a' : '#5fd39a'}">${q(r.cuenta.saldo)}</b></div><span class="btn rojo peq" style="width:auto">Recargar</span></a>` : ''}
      <a class="btn borde" href="#/historial">Ver viajes realizados</a>`;
    // rentabilidad: cuánto le queda después del combustible (estimado con el gasto por km que el piloto escribe)
    const comb = () => {
      const k = Number(leer('geadrive.combustible')) || 0, c = $('#comb'); if (!c) return;
      const g = r.semana.km * k, gh = r.hoy.km * k;
      c.innerHTML = `<p class="etq">Ganancia después del combustible</p>
        <div class="fila" style="gap:8px;align-items:center"><span class="peq" style="flex:1">Gasto de combustible por km</span><input class="inp" id="ck" inputmode="decimal" style="width:96px;height:44px;text-align:right" placeholder="Q0.00" value="${k ? k : ''}"></div>
        ${k ? `<div class="linea"><span>Semana: ${r.semana.km.toLocaleString('es-GT', { maximumFractionDigits: 1 })} km con pasajero</span><b style="color:#ff8a80">−${q(g)}</b></div><div class="linea total"><span>Le queda en la semana</span><span>${q(r.semana.neto - g)}</span></div>
          <div class="linea"><span>Hoy</span><b>${q(r.hoy.neto - gh)}</b></div><p class="mut peq">Estimado con los km de cada viaje (sin contar lo que maneja para llegar al pasajero).</p>`
          : '<p class="mut peq">Escriba cuánto gasta en combustible por kilómetro (por ejemplo, Q0.60) para ver cuánto le queda de verdad por cada viaje.</p>'}`;
      $('#ck').onchange = () => { const v = Number(String($('#ck').value).replace(',', '.')); guardar('geadrive.combustible', v > 0 && v < 20 ? v : null); comb(); };
    };
    comb();
  } catch (e) { errorEn($('#g'), e); }
}

/* ---------- enrutador ---------- */
/* ---------- v5: vista (claro/oscuro), barra inferior, cuenta, ajustes y más ---------- */
const flag = k => !!leer('gd.' + k);
const poner = (k, v) => { guardar('gd.' + k, v ? true : null); aplicarVista(); };
function aplicarVista() {
  const d = document.documentElement, t = leer('gd.tema') || 'sistema';
  const osc = t === 'oscuro' || (t === 'sistema' && matchMedia('(prefers-color-scheme: dark)').matches);
  d.dataset.t = osc ? 'oscuro' : 'claro';
  [['grande', 'g'], ['simple', 's'], ['contraste', 'c'], ['quieto', 'm']].forEach(([k, a]) => { if (flag(k)) d.dataset[a] = '1'; else delete d.dataset[a]; });
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = osc ? '#1b1b1b' : '#ffffff';
  // en la app instalada, las barras del sistema toman el mismo color
  try { window.GEAnativo && GEAnativo.tema && GEAnativo.tema(osc ? 'oscuro' : 'claro'); } catch {}
}
aplicarVista();
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', aplicarVista); } catch {}
if (S.sesion) { setTimeout(() => { try { window.GEAmapa && GEAmapa.precargar(); } catch {} }, 600); try { window.GEAnativo && GEAnativo.usuario && GEAnativo.usuario(S.sesion.usuario.id); } catch {} }
if (S.sesion) fetch('novedades.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(n => { if (n) S.nov = n; }).catch(() => {});

const bandejaNueva = () => { const l = leer('gd.bandeja') || {}, u = S.sesion && S.sesion.usuario; return !!(S.nov && l.nov !== S.nov.version) || !!(C.promo && u && !u.promo && !l.promo); };
const puntoCuenta = () => bandejaNueva() || !!S.nueva;
const NAV_P = [['viajar', '#/viajar', 'casa', 'Inicio'], ['opciones', '#/opciones', 'cuadricula', 'Opciones'], ['viajes', '#/viajes', 'recibo', 'Actividad'], ['cuenta', '#/cuenta', 'usuario', 'Cuenta']];
const NAV_C = [['piloto', '#/piloto', 'bandera', 'Solicitudes'], ['ganancias', '#/ganancias', 'dinero', 'Ganancias'], ['historial', '#/historial', 'recibo', 'Actividad'], ['cuenta', '#/cuenta', 'usuario', 'Cuenta']];
const navDe = (L, act) => `<nav class="nav-pill" aria-label="Principal">${L.map(([k, h, i, t]) => `<a href="${h}" class="${k === act ? 'on' : ''}"${k === act ? ' aria-current="page"' : ''}>${ic(i)}<span>${t}</span>${k === 'cuenta' && puntoCuenta() ? '<i></i>' : ''}</a>`).join('')}</nav>`;
const navP = a => a === '' ? '' : navDe(NAV_P, a);
const navC = a => a === '' ? '' : navDe(NAV_C, a);
const pag = (t, cuerpo, atras = 'cuenta', nav = '') => { app.innerHTML = `<section class="pant">${cab(t, atras)}<div class="scroll"><div class="sec" style="padding-bottom:24px">${cuerpo}</div></div>${nav}</section>`; };
const liA = (h, i, t, s, punto) => `<a class="li" href="${h}">${ic(i)}<span><b>${t}</b>${s ? `<small>${s}</small>` : ''}</span>${punto ? '<i class="punto-nuevo"></i>' : ''}${ic('derecha')}</a>`;
const liInfo = (i, t, s) => `<div class="li">${ic(i)}<span><b>${t}</b>${s ? `<small>${s}</small>` : ''}</span></div>`;
const liSw = (id, i, t, s, on) => `<button class="li" id="${id}">${ic(i)}<span><b>${t}</b>${s ? `<small>${s}</small>` : ''}</span><i class="sw ${on ? 'on' : ''}"></i></button>`;
const botonPerfil = () => { const u = S.sesion && S.sesion.usuario; return `<a class="menu-btn" href="#/cuenta" aria-label="Mi cuenta">${u ? avatar(u) : ic('usuario')}</a>`; };
const soporteTel = () => String(C.soporte || '').replace(/\D/g, '');
function hojaAbajo(titulo, cuerpo, boton, listo) {
  const c = document.createElement('div'); c.className = 'cajon abajo';
  c.innerHTML = `<form class="hoja-modal"><b>${titulo}</b>${cuerpo}<div id="he"></div><button class="btn rojo">${boton}</button></form>`;
  const cerrar = () => { c.classList.remove('on'); setTimeout(() => c.remove(), 250); };
  c.onclick = e => { if (e.target === c) cerrar(); };
  $('form', c).onsubmit = e => { e.preventDefault(); try { if (listo(c) !== false) cerrar(); } catch (er) { $('#he', c).innerHTML = `<div class="error">${esc(er.message)}</div>`; } };
  document.body.append(c); requestAnimationFrame(() => c.classList.add('on'));
  return c;
}
const fijarLugar = (n, d) => { const L = lugares(); L.guardados = [{ n, txt: d.txt, lat: d.lat, lng: d.lng }, ...L.guardados.filter(x => x.n !== n && !mismoLugar(x, d))].slice(0, 8); guardar('geadrive.lugares', L); };
function elegirLugar(nombre, hecho) {
  const c = document.createElement('div'); c.className = 'cajon abajo';
  c.innerHTML = `<div class="hoja-modal"><b>${esc(nombre)}</b><input class="inp" id="lq" placeholder="Buscar dirección o lugar" autocomplete="off" enterkeyhint="search"><div id="lr" style="max-height:38vh;overflow:auto"></div><button type="button" class="btn gris" id="lgps">${ic('navegar')}Usar mi ubicación actual</button></div>`;
  const cerrar = () => { c.classList.remove('on'); setTimeout(() => c.remove(), 250); };
  c.onclick = e => { if (e.target === c) cerrar(); };
  document.body.append(c); requestAnimationFrame(() => c.classList.add('on'));
  const guardarYa = d => { fijarLugar(nombre, d); cerrar(); toast(`${nombre} guardado.`); hecho && hecho(); };
  $('#lq', c).oninput = e => buscarLugar(e.target.value, l => {
    const r = $('#lr', c); if (!l) { r.innerHTML = ''; return; }
    r.innerHTML = l.length ? l.map((x, i) => `<button type="button" class="li" data-i="${i}">${ic('pin')}<span><b>${esc(x.txt)}</b><small>${esc(x.sub)}</small></span></button>`).join('') : '<p class="mut peq" style="padding:10px 0">Sin resultados.</p>';
    $$('button', r).forEach(b => b.onclick = () => guardarYa(l[+b.dataset.i]));
  });
  $('#lgps', c).onclick = () => conBoton($('#lgps', c), async () => { try { const ll = await ubicacionActual(); direccionDe(ll[0], ll[1], txt => guardarYa({ txt: txt || 'Mi ubicación', lat: ll[0], lng: ll[1] })); } catch (e) { toast(e.message, 4500); } });
}

/* Inicio de pantallas de la barra inferior */
function vOpciones() {
  const pr = C.promo && !S.sesion.usuario.promo ? C.promo : null;
  const tile = (h, i, t, tag) => `<a href="${h}">${tag ? `<em>${tag}</em>` : ''}${i in VEH_IMG ? vLado(i) : icV(i)}<span>${t}</span></a>`;
  pag('Opciones', `<p class="sub-g">Todo en GEAdrive, vaya a donde vaya</p>
    <div class="tiles">${tile('#/viajar', 'auto', 'Viaje', pr ? 'Oferta' : '')}${tile('#/programados', 'reloj2', 'Reserva', '')}${tile('#/favoritos', 'estrella', 'Favoritos', '')}${tile('#/llamadas', 'tel', 'Llamadas', '')}</div>
    <p class="sh">Elija su vehículo</p>
    <div class="cuad">${tiposOn().map(([k, x]) => `<button data-v="${k}">${x.ic in VEH_IMG ? vLado(x.ic) : icV(x.ic)}<span>${x.n}</span></button>`).join('')}</div>
    <p class="sh">Más</p>
    <div>${liA('#/promociones', 'etiqueta', 'Ofertas', 'Promociones y bonos')}${liA('#/soporte', 'chat', 'Soporte', 'Escríbanos por WhatsApp')}<a class="li" href="#" data-compartir>${ic('compartir')}<span><b>Invitar a un amigo</b><small>Comparta GEAdrive</small></span>${ic('derecha')}</a></div>`, null, navP('opciones'));
  $$('[data-v]', app).forEach(b => b.onclick = () => { const P = S.pedido = S.pedido || { paso: 'origen', origen: null, destino: null }; P.tipo = b.dataset.v; P.oferta = null; if (P.paso !== 'detalle') P.paso = 'origen'; location.hash = '#/viajar'; });
}

/* Cuenta (menú principal) */
function vCuenta() {
  const u = S.sesion.usuario, piloto = u.rol === 'piloto', pr = C.promo && !u.promo ? C.promo : null;
  app.innerHTML = `<section class="pant"><div class="scroll"><div class="sec" style="padding-bottom:24px">
    <div class="perfil-cab"><div><h1>${esc(u.nombre)}</h1><p class="mut">${piloto ? 'Piloto' : 'Pasajero'}</p>
      <div class="fila" style="gap:8px;margin-top:12px;flex-wrap:wrap"><span class="chip-i"><span class="estrella">★</span> ${u.calificacion ? u.calificacion.toFixed(2) : 'Nuevo'}</span>${piloto ? `<span class="chip-i">${u.estado === 'activo' ? 'Verificado' : 'En revisión'}</span>` : ''}</div></div>${avatar(u, 'av av-g2')}</div>
    <div class="rap"><a href="${piloto ? '#/saldo' : '#/billetera'}">${ic('billetera')}Billetera</a><a href="#/ayuda">${ic('ayuda')}Ayuda</a><a href="#/seguridad">${ic('escudo')}Seguridad</a><a href="#/promociones">${ic('etiqueta')}Ofertas</a></div>
    ${pr ? `<a class="card-g" href="#/promociones"><b>Gane Q${piloto ? pr.piloto : pr.pasajero} de bienvenida</b><span>Canjee el código ${esc(pr.codigo)}</span></a>` : `<a class="card-g" href="#" data-compartir><b>Invite a un amigo</b><span>Comparta GEAdrive por WhatsApp</span></a>`}
    <p class="sh">Administrar</p>
    <div>${liA('#/ajustes', 'ajustes', 'Ajustes')}${liA('#/bandeja', 'sobre', 'Bandeja de entrada', '', bandejaNueva())}${liA('#/familia', 'familia', 'Familia', 'Cuide a sus seres queridos mientras viajan')}${liA('#/contactos', 'grupo', 'Contactos', 'Administre sus contactos de emergencia')}
    ${piloto ? liA('#/documentos', 'lista', 'Mis documentos', 'DPI, licencia, tarjeta de circulación y placa') + liA('#/ganancias', 'dinero', 'Ganancias') + liA('#/historial', 'reloj2', 'Viajes realizados') + liA('#/llamadas', 'tel', 'Llamadas') : liA('#/programados', 'reloj2', 'Viajes programados') + liA('#/favoritos', 'estrella', 'Pilotos favoritos') + liA('#/llamadas', 'tel', 'Llamadas')}
    ${liA('#/reportes', 'alerta', 'Mis reportes', 'Problemas o incidentes que nos ha contado')}</div>
    <p class="sh">Más formas de usar GEAdrive</p>
    <div>${liA('#/empresas', 'maletin', 'GEAdrive para Empresas')}${piloto ? `<button class="li" id="modo">${ic('usuario')}<span><b>Cambiar a modo pasajero</b></span>${ic('derecha')}</button>` : liA('#/ser-piloto', 'volante', 'Conviértase en piloto')}${liA('#/recompensas', 'trofeo', 'Recompensas')}</div>
    <div class="sep"></div>
    <div>${liA('#/legal', 'info', 'Departamento Legal')}${liA('#/comentarios', 'idea', 'Comentarios y sugerencias')}${liA('#/actualizar', 'descargar', 'Actualizar app', '', !!S.nueva)}<a class="li" href="#" data-compartir>${ic('compartir')}<span><b>Compartir GEAdrive</b></span>${ic('derecha')}</a>${enApp() ? '' : liA('instalar/', 'descargar', 'Instalar la app')}</div>
    <p class="version">GEAdrive versión ${VERSION_APP}</p>
  </div></div>${piloto ? navC('cuenta') : navP('cuenta')}</section>`;
  $('#modo') && ($('#modo').onclick = () => cambiarModo('pasajero'));
  revisarPiloto();
}

/* Ajustes (configuración) */
function vAjustes() {
  const u = S.sesion.usuario, piloto = u.rol === 'piloto', L = lugares();
  const lugar = (n, i) => { const x = L.guardados.find(g => g.n === n); return `<button class="li" data-lg="${n}">${ic(i)}<span><b>${n}</b><small>${x ? esc(x.txt) : 'Agregar ' + n.toLowerCase()}</small></span>${ic('derecha')}</button>`; };
  const prox = (i, t, s) => `<button class="li" data-prox>${ic(i)}<span><b>${t}<em class="pronto">Próximamente</em></b><small>${s}</small></span></button>`;
  app.innerHTML = `<section class="pant">${cab('Configuración', 'cuenta')}<div class="scroll"><div class="sec" style="padding-bottom:30px">
    <div class="perfil-card">${avatar(u)}<span><b>${esc(u.nombre)}</b><small>${esc(telTxt(u.telefono))}${u.correo ? ' · ' + esc(u.correo) : ''}</small></span><div class="perfil-pie">${u.rostro ? `<em class="verif">${ic('check')}Verificado</em>` : `<a class="verif no" href="#/rostro">${ic('rostro')}Verificar</a>`}<a href="#/cuenta">Ver perfil</a></div></div>
    <p class="sh">Lugares</p>
    ${piloto ? `<div class="li">${ic(TIPOS[u.tipo]?.ic || 'moto')}<span><b>${esc(u.vehiculo || '')}${u.color ? ' · ' + esc(u.color) : ''}</b><small>Placa ${esc(u.placa || '')}</small></span></div>` : ''}
    ${lugar('Casa', 'casa')}${lugar('Trabajo', 'maletin')}${liA('#/lugares', 'estrella', 'Ubicaciones guardadas')}
    <p class="sh">Administrar</p>
    ${liA('#/seguridad', 'escudo', 'Seguridad', 'Contactos de emergencia, consejos y ayuda')}
    ${liA('#/seguridad-cuenta', 'candado', 'Seguridad de la cuenta', 'Teléfonos con su sesión abierta, actividad y cambiar PIN')}
    ${liA('#/rostro', 'rostro', 'Registro facial', u.rostro ? 'Completo · toque para actualizar su foto' : 'Pendiente · toque para hacerlo')}
    ${u.rostro && rostroPosible() ? liSw('swRostro', 'rostro', 'Entrar con mi rostro', disp().rostro ? 'Activado en este teléfono' : 'Entre sin escribir número ni PIN', !!disp().rostro) : ''}
    ${(h => h && (h.disponible || h.motivo === 'sin_huella') ? liSw('swHuella', 'huella', 'Entrar con mi huella', disp().huella && h.llave ? 'Activado en este teléfono' : h.disponible ? 'Use el lector de huella de su teléfono' : 'Registre una huella en su teléfono para usarla', !!(disp().huella && h.llave)) : '')(huellaNativa())}
    <button class="li" id="hu" hidden>${ic('huella')}<span><b>Ingreso con huella</b><small id="huT">${leer('geadrive.huella') ? 'Activado en este teléfono' : 'Entre sin escribir número ni PIN'}</small></span></button>
    ${C.metodo === 'correo' ? `<button class="li" id="corr">${ic('chat')}<span><b>Correo de recuperación</b><small>${u.correo ? esc(u.correo) + ' · toque para cambiarlo' : 'Agréguelo para recuperar su PIN usted mismo'}</small></span>${ic('derecha')}</button>` : ''}
    ${liA('#/privacidad', 'candado', 'Privacidad', 'Administre la información que comparte con nosotros')}
    ${liA('#/notificaciones', 'campana', 'Comunicación', 'Notificaciones y avisos')}
    ${liSw('simple', 'celular', 'Modo simple', 'Letra más grande y menos avisos', flag('simple'))}
    ${liA('#/apariencia', 'brillo', 'Apariencia', ({ sistema: 'Usar la configuración del teléfono', claro: 'Claro', oscuro: 'Oscuro' })[leer('gd.tema') || 'sistema'])}
    ${liA('#/accesibilidad', 'accesib', 'Accesibilidad', 'Texto, contraste y movimiento')}
    ${liA('#/factura', 'recibo', 'Información de la factura', 'Sus datos para solicitar factura')}
    <p class="sh">Preferencias de viaje</p>
    ${prox('regalo', 'Propina automática', 'Deje un monto de propina predeterminado en cada viaje')}
    ${prox('pin', 'Preferencias de recogida', 'Cómo le encuentran los pilotos en el punto de recogida')}
    ${prox('campana', 'Alertas de traslado diario', 'Reciba avisos para pedir su viaje a la hora indicada')}
    <div class="sep"></div>
    <button class="li" id="cambiar"><span><b>Cambiar de cuenta</b></span></button>
    <button class="li" id="salir" style="color:#d73a2e"><span><b>Cerrar sesión</b></span></button>
    <p class="version">GEAdrive versión ${VERSION_APP}</p>
  </div></div></section>`;
  $$('[data-lg]', app).forEach(b => b.onclick = () => elegirLugar(b.dataset.lg, vAjustes));
  $$('[data-prox]', app).forEach(b => b.onclick = () => toast('Estará disponible en una próxima versión.'));
  $('#simple').onclick = () => { poner('simple', !flag('simple')); vAjustes(); };
  $('#salir').onclick = () => { if (confirmar('¿Cerrar sesión?')) cerrarSesion(); };
  $('#cambiar').onclick = () => { if (confirmar('Se cerrará la sesión para entrar con otra cuenta. ¿Continuar?')) cerrarSesion(false); };
  $('#corr') && ($('#corr').onclick = () => correoRecuperacion());
  // entrar con el rostro o la huella en este teléfono
  const sw = (id, tipo, activar, ok, quitado) => $(id) && ($(id).onclick = () => conBoton($(id), async () => {
    try { if (disp()[tipo]) { await desactivarDisp(tipo); toast(quitado); } else { await activar(); toast(ok); } vAjustes(); }
    catch (e) { if (e.codigo !== 'cancelado') toast(e.message, 5000); }
  }));
  sw('#swRostro', 'rostro', activarRostro, 'Listo: la próxima vez entre con su rostro.', 'Ya no entrará con su rostro en este teléfono.');
  sw('#swHuella', 'huella', activarHuella, 'Listo: la próxima vez entre con su huella.', 'Ya no entrará con su huella en este teléfono.');
  llavesPosibles().then(si => { if (!si || !$('#hu')) return; $('#hu').hidden = false; $('#hu').onclick = () => conBoton($('#hu'), async () => { try { await crearLlave(); $('#huT').textContent = 'Activado en este teléfono'; toast('Listo: ya puede entrar con su huella.'); } catch (e) { toast(e.message, 4500); } }); });
}
function vLugares() {
  const L = lugares();
  pag('Ubicaciones guardadas', L.guardados.length ? L.guardados.map((x, i) => `<div class="li">${ic(x.n === 'Casa' ? 'casa' : x.n === 'Trabajo' ? 'maletin' : 'estrella')}<span><b>${esc(x.n || x.txt)}</b><small>${esc(x.txt)}</small></span><button class="quita-l" data-q="${i}" aria-label="Quitar">${ic('cerrar')}</button></div>`).join('') : '<div class="vacio"><b>Aún no tiene lugares guardados</b>Agregue su casa o su trabajo en Configuración.</div>', 'ajustes');
  $$('[data-q]', app).forEach(b => b.onclick = () => { quitarLugar(+b.dataset.q); vLugares(); });
}
function vApariencia() {
  const t = leer('gd.tema') || 'sistema';
  const op = (k, tt, s) => `<button class="li" data-t="${k}"><span><b>${tt}</b>${s ? `<small>${s}</small>` : ''}</span><i class="rad ${t === k ? 'on' : ''}"></i></button>`;
  pag('Apariencia', op('sistema', 'Usar la configuración del teléfono', 'Cambia solo entre claro y oscuro') + op('claro', 'Claro', '') + op('oscuro', 'Oscuro', ''), 'ajustes');
  $$('[data-t]', app).forEach(b => b.onclick = () => { guardar('gd.tema', b.dataset.t); aplicarVista(); vApariencia(); });
}
function vAccesibilidad() {
  pag('Accesibilidad', `${liSw('a-g', 'accesib', 'Texto grande', 'Agranda las letras y botones', flag('grande'))}${liSw('a-c', 'brillo', 'Alto contraste', 'Textos y bordes más marcados', flag('contraste'))}${liSw('a-m', 'reloj2', 'Reducir animaciones', 'Menos movimiento en pantalla', flag('quieto'))}${liSw('a-s', 'sonido', 'Sonido al abrir la app', 'Reproduce el sonido de inicio', sonidoOn())}`, 'ajustes');
  [['a-g', 'grande'], ['a-c', 'contraste'], ['a-m', 'quieto']].forEach(([id, k]) => $('#' + id).onclick = () => { poner(k, !flag(k)); vAccesibilidad(); });
  $('#a-s').onclick = () => { try { localStorage.setItem('gd.sonido', sonidoOn() ? '0' : '1'); } catch {} vAccesibilidad(); };
}
function vPrivacidad() {
  const u = S.sesion.usuario, sop = soporteTel();
  pag('Privacidad', `<p class="sub-s">Usted decide qué comparte con GEAdrive.</p>
    ${liInfo('pin', 'Ubicación', u.rol === 'piloto' ? 'Se envía solo mientras está conectado o en un viaje. Al desconectarse, se borra la última ubicación guardada.' : 'Se usa para encontrar su punto de recogida y, solo durante un viaje, para que su piloto le encuentre. Al terminar el viaje se borra.')}
    ${liInfo('tel', 'Su teléfono', 'La otra persona del viaje lo ve solo mientras el viaje está en curso. Use las llamadas y mensajes de la app.')}
    ${liInfo('chat', 'Mensajes y llamadas', 'Se guardan con el viaje 90 días. De las llamadas no se graba el audio.')}
    ${liInfo('reloj2', 'Recorrido de los viajes', 'Se guarda como respaldo ante reclamos y se borra a los 90 días. Si hay un reporte de seguridad, se conserva hasta resolverlo.')}
    ${liInfo('rostro', 'Registro facial y documentos', 'Solo los ve la administración de GEAdrive, para su seguridad. Se borran si elimina su cuenta.')}
    ${liA('#/seguridad-cuenta', 'candado', 'Seguridad de la cuenta', 'Teléfonos con su sesión abierta y actividad')}
    ${liA('privacidad/', 'candado', 'Política de privacidad', 'Qué datos guardamos y para qué')}
    ${liA('terminos/', 'lista', 'Términos de uso', 'Reglas del servicio')}
    <button class="li" id="borrar" style="color:#d73a2e">${ic('cerrar')}<span><b>Eliminar mi cuenta</b><small>Borra sus datos personales de GEAdrive</small></span>${ic('derecha')}</button>`, 'ajustes');
  $('#borrar').onclick = () => eliminarCuenta();
}
function vFactura() {
  const u = S.sesion.usuario, F = leer('geadrive.factura') || {}, sop = soporteTel();
  pag('Información de la factura', `<p class="sub-s">Guarde sus datos en este teléfono para pedir factura más rápido.</p>
    <form class="col" id="ff" style="gap:6px"><label class="l" for="fn">Nombre completo o razón social</label><input class="inp" id="fn" maxlength="90" value="${esc(F.n || u.nombre || '')}"><label class="l" for="fnit">NIT</label><input class="inp" id="fnit" maxlength="14" inputmode="text" value="${esc(F.nit || '')}" placeholder="CF"><button class="btn rojo" style="margin-top:14px">Guardar</button>${sop ? '<button type="button" class="btn gris" id="fw">Pedir mi factura por WhatsApp</button>' : ''}</form>`, 'ajustes');
  const datos = () => ({ n: $('#fn').value.trim(), nit: $('#fnit').value.trim().toUpperCase() });
  $('#ff').onsubmit = e => { e.preventDefault(); guardar('geadrive.factura', datos()); toast('Datos de factura guardados.'); };
  $('#fw') && ($('#fw').onclick = () => { const d = datos(); editarMensaje('Pedir factura', `Hola GEAdrive, soy ${u.nombre} (tel. ${telTxt(u.telefono)}). Necesito factura. Nombre: ${d.n || u.nombre}. NIT: ${d.nit || 'CF'}.`, sop); });
}

/* Billetera, ofertas y recompensas */
function vBilletera() {
  const u = S.sesion.usuario;
  pag('Billetera', `<div class="saldo-cab"><small>Bono GEAdrive</small><b>${q(u.bono || 0)}</b><a class="btn claro peq" href="#/promociones" style="background:#fff;color:#000;width:auto;display:inline-flex">${ic('mas')}Agregar código promo</a></div>
    <p class="sh">Métodos de pago</p>
    <div class="li sin-linea">${ic('efectivo')}<span><b>Efectivo</b><small>Pague directamente a su piloto al terminar el viaje</small></span><i class="rad on"></i></div>
    <div class="li">${ic('billetera')}<span><b>Otros métodos<em class="pronto">Próximamente</em></b><small>Tarjeta y billeteras digitales</small></span></div>
    <p class="sh">Promociones</p>
    ${liA('#/promociones', 'etiqueta', 'Promociones', C.promo && !u.promo ? 'Tiene una promoción disponible' : 'Código de bienvenida y bonos', C.promo && !u.promo)}`, 'cuenta');
}
async function vRecompensas() {
  const u = S.sesion.usuario, piloto = u.rol === 'piloto';
  pag('Recompensas', `<p class="sub-s">${piloto ? 'Su actividad como piloto en GEAdrive.' : 'Su actividad en GEAdrive.'}</p><div class="saldo-cab"><small>${piloto ? 'Viajes completados' : 'Viajes completados'}</small><b id="rv">…</b></div>
    ${C.promo ? `<a class="card-g" href="#/promociones"><b>Código ${esc(C.promo.codigo)}</b><span>Q${piloto ? C.promo.piloto : C.promo.pasajero} de bienvenida para usuarios nuevos</span></a>` : ''}
    <p class="sh">Invite y comparta</p>${`<a class="li" href="#" data-compartir>${ic('compartir')}<span><b>Invitar a un amigo</b><small>Comparta el enlace de GEAdrive</small></span>${ic('derecha')}</a>`}${liA('#/comentarios', 'estrella', 'Califique GEAdrive', 'Cuéntenos cómo le fue')}`, 'cuenta');
  try { const j = await api('GET', '/api/viajes'); const el = $('#rv'); if (el) el.textContent = j.viajes.filter(v => v.estado === 'completado').length; } catch { const el = $('#rv'); if (el) el.textContent = '—'; }
}
async function vBandeja() {
  const u = S.sesion.usuario;
  if (!S.nov) { try { const r = await fetch('novedades.json', { cache: 'no-store' }); if (r.ok) S.nov = await r.json(); } catch {} }
  let resp = []; try { const j = await api('GET', '/api/comentarios'); resp = (j.comentarios || []).filter(c => c.respuesta); } catch {}
  guardar('gd.bandeja', { nov: S.nov ? S.nov.version : null, promo: 1 });
  const it = [];
  if (C.promo && !u.promo) it.push(['ofertas', `<div class="bandeja-i"><span class="ic">${ic('etiqueta')}</span><div><b>¡Gane Q${u.rol === 'piloto' ? C.promo.piloto : C.promo.pasajero} de bienvenida!</b><small>Código ${esc(C.promo.codigo)} · Válido hasta el ${esc(new Date(C.promo.vence + 'T12:00:00').toLocaleDateString('es-GT', { day: 'numeric', month: 'long' }))}</small><div class="acc"><a href="#/promociones">Canjear</a></div></div></div>`]);
  if (u.bono > 0) it.push(['ofertas', `<div class="bandeja-i"><span class="ic">${ic('regalo')}</span><div><b>Tiene ${q(u.bono)} de bono</b><small>Se descuenta al aceptar un piloto en su próximo viaje.</small><div class="acc"><a href="#/viajar">Pedir viaje</a></div></div></div>`]);
  if (S.nov) it.push(['novedades', `<div class="bandeja-i"><span class="ic az">${ic('idea')}</span><div><b>Novedades de la versión ${esc(S.nov.version)}</b><small>${(S.nov.cambios || []).slice(0, 2).map(esc).join(' · ')}</small><div class="acc"><a href="#/actualizar">Ver versión</a></div></div></div>`]);
  resp.forEach(c => it.push(['soporte', `<div class="bandeja-i"><span class="ic gr">${ic('chat')}</span><div><b>Respuesta de GEAdrive</b><small>${esc(c.respuesta)}</small><small>${fecha(c.respondido_ts || c.creado)}</small></div></div>`]));
  let tab = 'todos';
  const pinta = () => { $('#bl').innerHTML = it.filter(x => tab === 'todos' || x[0] === tab).map(x => x[1]).join('') || '<div class="vacio"><b>No hay mensajes</b>Aquí verá ofertas, novedades y respuestas de soporte.</div>'; $$('.chips-h .chip', app).forEach(c => c.classList.toggle('on', c.dataset.t === tab)); };
  pag('Bandeja de entrada', `<div class="chips-h">${[['todos', 'Todos'], ['ofertas', 'Ofertas'], ['soporte', 'Soporte'], ['novedades', 'Novedades']].map(([k, t]) => `<button class="chip" data-t="${k}">${t}</button>`).join('')}</div><div id="bl"></div>`, 'cuenta');
  $$('.chips-h .chip', app).forEach(c => c.onclick = () => { tab = c.dataset.t; pinta(); });
  pinta();
}

/* Familia, contactos y seguridad */
function vFamilia() {
  pag('Familia', `<div class="heroe">${icV('familia')}</div><p class="sh" style="margin-top:0">Cuide a sus seres queridos mientras viajan</p><p class="sub-s">Apoye a su familia y ayúdela a trasladarse.</p>
    ${liInfo('escudo', 'Seguimiento en vivo', 'Durante un viaje, comparta un enlace para que un familiar vea por dónde va, sin que necesite la app.')}
    ${liInfo('usuario', 'Pilotos verificados', 'Revisamos en persona DPI, licencia y vehículo antes de activar a cada piloto.')}
    ${liInfo('tel', 'Contactos de emergencia', 'Guarde a sus familiares para avisarles con un toque.')}
    <div class="col" style="margin-top:20px;gap:10px"><a class="btn rojo" href="#/contactos">Agregar contactos de emergencia</a><button class="btn gris" data-compartir>${ic('compartir')}Invitar a mi familia a GEAdrive</button></div>`, 'cuenta');
}
const contactos = () => leer('geadrive.contactos') || [];
const waTel = t => '502' + String(t).replace(/\D/g, '').slice(-8);
function vContactos() {
  const L = contactos();
  pag('Contactos', `<p class="sub-s">Personas a quienes puede avisar si necesita ayuda o quiere compartir su ubicación.</p>
    <button class="li" id="nuevoc">${ic('mas')}<span><b>Agregar nuevo contacto</b></span></button>
    <p class="sh">Contactos de emergencia</p>
    ${L.length ? L.map((c, i) => `<div class="contacto"><span class="av">${esc(iniciales(c.n))}</span><div><b>${esc(c.n)}</b><small>${esc(telTxt(c.t))}</small></div><a class="btn peq" style="width:auto;background:var(--carbon2);color:var(--blanco)" href="tel:+${waTel(c.t)}">${ic('tel')}</a><button data-q="${i}" aria-label="Quitar">${ic('cerrar')}</button></div>`).join('') : '<div class="vacio"><b>Todavía no hay contactos</b>Agregue al menos uno de confianza.</div>'}`, 'cuenta');
  $('#nuevoc').onclick = () => hojaAbajo('Nuevo contacto', '<input class="inp" id="cn" maxlength="40" placeholder="Nombre" autocomplete="off"><input class="inp" id="ct" inputmode="tel" maxlength="12" placeholder="Teléfono (8 números)">', 'Guardar', c => {
    const n = $('#cn', c).value.trim(), t = $('#ct', c).value.replace(/\D/g, '').slice(-8);
    if (n.length < 2) throw new Error('Escriba el nombre.'); if (t.length !== 8) throw new Error('El teléfono debe tener 8 números.');
    guardar('geadrive.contactos', [...contactos(), { n, t }].slice(0, 5)); vContactos();
  });
  $$('[data-q]', app).forEach(b => b.onclick = () => { const A = contactos(); A.splice(+b.dataset.q, 1); guardar('geadrive.contactos', A); vContactos(); });
}
function vSeguridad() {
  const piloto = S.sesion.usuario.rol === 'piloto', n = contactos().length;
  pag('Centro de seguridad', `<p class="sh" style="margin-top:6px">Preferencias de seguridad</p><p class="sub-s">Administre las funciones de seguridad.</p>
    ${liInfo('huella', 'Código de seguridad', piloto ? 'Pida el código de 4 números antes de iniciar cada viaje. Sin código, no inicie.' : 'Se genera en cada viaje. Dígalo solo al piloto asignado, al subir.')}
    ${liA('#/contactos', 'grupo', 'Contactos de emergencia', n ? `${n} contacto${n > 1 ? 's' : ''} guardado${n > 1 ? 's' : ''}` : 'Agregue a alguien de confianza', !n)}
    <button class="li" id="ubi">${ic('compartir')}<span><b>Compartir mi ubicación</b><small>Envíe su punto actual a un contacto por WhatsApp</small></span>${ic('derecha')}</button>
    <p class="sh">Soporte de seguridad adicional</p>
    ${liA('#/consejos', 'escudo', 'Consejos de seguridad', 'Tome el control de su seguridad')}${liA('#/guias', 'lista', 'Guías comunitarias', 'Seguridad y respeto para todos')}
    ${liA('#/reportar', 'alerta', 'Reportar un problema', 'Algo pasó en un viaje: cuéntenos')}${liA('#/reportes', 'lista', 'Mis reportes', 'Vea la respuesta de GEAdrive')}
    ${liA('#/seguridad-cuenta', 'candado', 'Seguridad de la cuenta', 'Teléfonos con su sesión abierta y actividad')}
    <p class="sh">Números de emergencia</p>
    ${TELS_EMERG.map(([n, t]) => `<a class="li" href="tel:${n}">${ic('tel')}<span><b>${t}: ${n}</b><small>${n === '110' ? 'Llame si se siente en peligro.' : 'Llamada gratuita'}</small></span>${ic('derecha')}</a>`).join('')}
    <p class="mut peq" style="margin-top:8px">Durante un viaje, el botón «Emergencia» le deja llamar a la PNC y avisar a GEAdrive con su ubicación.</p>`, 'cuenta');
  $('#ubi').onclick = () => conBoton($('#ubi'), async () => {
    let ll; try { ll = await ubicacionActual(); } catch (e) { return toast(e.message, 4500); }
    const texto = `Estoy aquí: https://www.openstreetmap.org/?mlat=${ll[0].toFixed(6)}&mlon=${ll[1].toFixed(6)}#map=17/${ll[0].toFixed(6)}/${ll[1].toFixed(6)} (enviado desde GEAdrive)`;
    const L = contactos();
    if (L.length === 1) { location.href = `https://wa.me/${waTel(L[0].t)}?text=${encodeURIComponent(texto)}`; return; }
    try { if (navigator.share) { await navigator.share({ title: 'Mi ubicación', text: texto }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    location.href = 'https://wa.me/?text=' + encodeURIComponent(texto);
  });
}
function vConsejos() {
  const piloto = S.sesion.usuario.rol === 'piloto';
  pag('Consejos de seguridad', `${liInfo('escudo', 'Código de seguridad', piloto ? 'Pida el código de 4 números antes de iniciar cada viaje. Sin código, no inicie.' : 'Dé su código de 4 números solo al piloto asignado, al subir. Revise que la placa coincida.')}
    ${liInfo('usuario', 'Pilotos verificados en persona', 'GEAdrive revisa DPI, licencia, tarjeta de circulación y vehículo antes de activar a cada piloto.')}
    ${liInfo('compartir', 'Compartir el viaje en vivo', 'Envíe a un familiar un enlace para que vea en el mapa, en tiempo real, por dónde va su viaje. No necesita tener la app.')}
    ${liInfo('pin', 'Recorrido registrado', 'Cada viaje guarda su recorrido como respaldo ante cualquier reclamo. Se borra a los 90 días.')}
    <a class="li" href="tel:110">${ic('alerta')}<span><b>Emergencia: PNC 110</b><small>Llame si se siente en peligro.</small></span></a>`, 'seguridad');
}
function vGuias() {
  app.innerHTML = `<section class="pant">${cab('', 'ayuda')}<div class="scroll"><div class="sec"><div class="heroe">${icV('escudo')}</div>
    <h2 style="font-size:24px;font-weight:800">Guías comunitarias de GEAdrive</h2>
    <p class="sh" style="margin-top:22px">Seguridad y respeto para todos</p><p class="sub-s">Nos comprometemos, junto con los pilotos y pasajeros, a:</p>
    <div class="chequeo">${ic('check')}<span>Tratar a todos con amabilidad y respeto</span></div><div class="chequeo">${ic('check')}<span>Ayudar a otros a mantenerse a salvo</span></div><div class="chequeo">${ic('check')}<span>Respetar la ley</span></div>
    <p class="mut" style="margin-top:14px">Todas las personas que usan GEAdrive deben seguir estas guías.</p><p style="margin-top:14px">Consulte los <a href="terminos/" style="text-decoration:underline">Términos de uso</a>.</p></div></div>
    <div class="pie-fijo"><a class="btn rojo" href="#/ayuda">Entendido</a></div></section>`;
}

/* Ayuda */
const AYUDA = {
  cuenta: ['Cuenta', [['No puedo entrar a mi cuenta', 'Si activó la huella, úsela en la pantalla de entrada. Si olvidó su PIN, use la recuperación con su correo en esa misma pantalla o escríbanos a soporte.'], ['Cómo agregar mi correo de recuperación', 'Entre a Cuenta → Ajustes → Correo de recuperación y confirme el código que le enviamos.'], ['Cómo cambio de cuenta', 'Entre a Cuenta → Ajustes → Cambiar de cuenta.']]],
  pagos: ['Pagos y precios', [['Cómo se define el precio', 'Usted propone el precio de su viaje y los pilotos aceptan o responden con otro precio. Elija el que más le convenga.'], ['Cómo se paga', 'El pago es en efectivo, directamente al piloto, al terminar el viaje.'], ['Qué es el bono', 'Es un descuento de bienvenida que se aplica cuando acepta un piloto. Véalo en Billetera.']]],
  mapa: ['Problemas con el mapa', [['El pin no está en mi punto exacto', 'Mueva el mapa hasta que el pin quede en su punto. También puede escribir una referencia en la burbuja de dirección.'], ['No encuentra mi ubicación', 'Active el GPS del teléfono y permita la ubicación a GEAdrive. En lugares cerrados la señal puede tardar.'], ['El mapa no carga', 'Revise su conexión a internet y vuelva a abrir la app.']]]
};
function vAyuda() {
  const c = (h, t) => `<a href="${h}">${t}${ic('derecha')}</a>`;
  app.innerHTML = `<section class="pant"><header class="cab">${`<a class="atras" href="#/cuenta" aria-label="Atrás">${ic('atras')}</a>`}<a class="chip-i" href="#/bandeja" style="margin-left:auto;order:1;text-decoration:none;gap:8px;padding:10px 16px;border-radius:22px">${ic('sobre')}Mensajes</a><h1>Ayuda</h1></header><div class="scroll"><div class="sec" style="padding-bottom:24px">
    <p class="sh" style="margin-top:14px">Explore todos los temas de ayuda</p>
    <div class="ayg">${c('#/soporte', 'Ayuda con un viaje')}${c('#/ayuda/cuenta', 'Cuenta')}${c('#/ayuda/pagos', 'Pagos y precios')}${c('#/seguridad', 'Seguridad')}${c('#/guias', 'Guías')}${c('#/ayuda/mapa', 'Problemas con el mapa')}</div>
    <p class="sh">¿Pasó algo en un viaje?</p>${liA('#/reportar', 'alerta', 'Reportar un problema', 'Accidente, cobro, trato, objeto olvidado…')}${liA('#/reportes', 'lista', 'Mis reportes', 'Vea la respuesta de GEAdrive')}
    <p class="sh">¿Necesita más ayuda?</p>${liA('#/soporte', 'chat', 'Escribir a soporte', 'Le respondemos por WhatsApp')}<a class="li" href="tel:110">${ic('alerta')}<span><b>Emergencia: PNC 110</b></span>${ic('derecha')}</a>
  </div></div></section>`;
}
function vAyudaTema(k) {
  const t = AYUDA[k]; if (!t) return vAyuda();
  pag(t[0], t[1].map(([p, r]) => `<div class="faq"><b>${p}</b><p>${r}</p></div>`).join('') + `<div style="margin-top:20px"><a class="btn gris" href="#/soporte">${ic('chat')}Hablar con soporte</a></div>`, 'ayuda');
}

/* Empresas, legal y conviértase en piloto */
function vEmpresas() {
  const u = S.sesion.usuario, sop = soporteTel();
  app.innerHTML = `<section class="pant">${cab('', 'cuenta')}<div class="scroll"><div class="sec"><div class="heroe">${icV('maletin')}</div>
    <h2 style="font-size:26px;font-weight:800;line-height:1.2">Viajes de GEAdrive para su empresa</h2>
    <p class="sub-s" style="margin-top:10px">Cuéntenos qué necesita su empresa y le preparamos una propuesta.</p>
    ${liInfo('usuario', 'Traslado de personal', 'Viajes para sus colaboradores en Retalhuleu y Quetzaltenango.')}${liInfo('bandera', 'Visitas y clientes', 'Movilice a sus invitados con pilotos verificados.')}${liInfo('recibo', 'Orden y facturación', 'Coordinamos con usted la forma de factura y el pago.')}</div></div>
    <div class="pie-fijo">${sop ? '<button class="btn rojo" id="emp">Comenzar</button>' : '<p class="mut peq" style="text-align:center">El contacto de soporte aún no está publicado.</p>'}</div></section>`;
  $('#emp') && ($('#emp').onclick = () => editarMensaje('GEAdrive para Empresas', `Hola GEAdrive, soy ${u.nombre} (tel. ${telTxt(u.telefono)}). Quiero información de GEAdrive para mi empresa: `, sop));
}
function vLegal() {
  pag('Departamento Legal', `${liA('terminos/', 'lista', 'Términos de uso', 'Reglas del servicio')}${liA('privacidad/', 'candado', 'Política de privacidad', 'Qué datos guardamos y para qué')}${liA('#/guias', 'escudo', 'Guías comunitarias')}${liInfo('pin', 'Mapas', 'Datos de mapa © colaboradores de OpenStreetMap. Mapa interactivo con Leaflet.')}<p class="version">GEAdrive versión ${VERSION_APP}</p>`, 'cuenta');
}
function vSerPiloto() {
  const com = leer('geadrive.ajustes')?.comision;
  app.innerHTML = `<section class="pant">${cab('Genere ganancias a su manera', 'cuenta')}<div class="scroll"><div class="sec" style="padding-bottom:110px">
    ${liInfo('reloj2', 'Maneje cuando quiera', '')}${liInfo('billetera', 'Usted decide qué viajes acepta y a qué precio', '')}${com === 0 ? liInfo('porcentaje', C.comision_promo ? `0 % de comisión hasta el ${fechaLarga(C.comision_promo.hasta).replace(/ de \d{4}$/, '')}` : '0 % de comisión por tiempo limitado', 'Promoción temporal. El pasajero le paga en efectivo.') : liInfo('porcentaje', `Comisión baja${com != null ? ': solo ' + com + ' %' : ''}`, 'El pasajero le paga en efectivo.')}${C.promo ? liInfo('regalo', `Q${C.promo.piloto} de saldo de regalo`, `Con el código ${esc(C.promo.codigo)}`) : ''}
    <label class="l" style="margin-top:20px">¿Dónde quiere generar ganancias?</label><div class="inp" style="display:flex;align-items:center">Retalhuleu y Quetzaltenango, Guatemala</div>
    <p class="mut" style="margin-top:28px;font-size:14.5px;line-height:1.5">Al continuar, acepto que GEAdrive o sus representantes pueden ponerse en contacto conmigo por teléfono o WhatsApp para completar mi registro y activar mi cuenta.</p>
  </div></div>
  <div class="pie-fijo" style="background:none;display:flex;justify-content:flex-end;position:fixed;right:0;left:0;bottom:0"><a class="btn rojo" href="#/ser-piloto/vehiculo" style="width:auto;border-radius:30px;padding:0 26px;min-height:58px">Únase ahora ${ic('derecha')}</a></div></section>`;
}

/* ---------- 5.2: emergencia, incidentes, seguridad de la cuenta, documentos del piloto ---------- */
// hoja que sube desde abajo (se cierra tocando afuera o al cambiar de pantalla)
function abrirHoja(html, etiqueta) {
  const c = document.createElement('div'); c.className = 'cajon abajo'; c.setAttribute('role', 'dialog'); if (etiqueta) c.setAttribute('aria-label', etiqueta);
  c.innerHTML = `<div class="hoja-modal">${html}</div>`;
  c.cerrar = () => { c.classList.remove('on'); setTimeout(() => c.remove(), 250); };
  c.onclick = e => { if (e.target === c) c.cerrar(); };
  document.body.append(c); requestAnimationFrame(() => c.classList.add('on'));
  return c;
}
// en una emergencia no se espera la mejor precisión: a los 4 s se usa la mejor lectura que haya (o la última guardada)
const ubicRapida = () => ubicacionPrecisa({ objetivo: 100, maxMs: 4000 }).then(r => r.ll).catch(() => null);
const TELS_EMERG = [['110', 'Policía Nacional Civil'], ['122', 'Bomberos Voluntarios'], ['123', 'Bomberos Municipales'], ['125', 'Cruz Roja']];
// Emergencia durante un viaje: llamar a la PNC, avisar a GEAdrive (con la ubicación y el viaje) y compartir el viaje en vivo
function emergencia(v) {
  const piloto = S.sesion.usuario.rol === 'piloto';
  const c = abrirHoja(`<b>Emergencia</b><p class="mut peq">Si está en peligro, llame primero a la PNC. «Avisar a GEAdrive» envía su ubicación y los datos de este viaje a nuestro equipo, que le llamará.</p>
    <a class="btn rojo" href="tel:110">${ic('tel')}Llamar a la PNC (110)</a>
    <div id="sos-caja"><button class="btn gris" id="sos-ok">${ic('alerta')}Avisar a GEAdrive ahora</button></div>
    ${piloto ? '' : `<button class="btn gris" id="sos-comp">${ic('compartir')}Compartir mi viaje en vivo</button>`}
    <div class="tels-emerg">${TELS_EMERG.slice(1).map(([n, t]) => `<a href="tel:${n}"><span>${t}</span><b>${n}</b></a>`).join('')}</div>`, 'Emergencia');
  $('#sos-ok', c).onclick = () => conBoton($('#sos-ok', c), async () => {
    const ll = await ubicRapida();
    try {
      await api('POST', '/api/incidentes', { tipo: 'sos', viaje_id: v.id, ...(ll ? { lat: ll[0], lng: ll[1] } : {}) });
      $('#sos-caja', c).innerHTML = `<div class="aviso-ok">${ic('check')}<span><b>GEAdrive recibió su alerta</b>Le llamaremos enseguida. Si puede, mantenga la app abierta.</span></div>`;
    } catch (e) { toast(e.message, 5000); }
  });
  $('#sos-comp', c) && ($('#sos-comp', c).onclick = () => { c.cerrar(); compartirSeguimiento(v); });
}
// el pasajero ve otro vehículo u otra placa: no sube, cancela sin falta y GEAdrive recibe el reporte
function placaNoCoincide(v) {
  const p = v.piloto || {};
  const c = abrirHoja(`<b>¿El vehículo o la placa no coinciden?</b><p class="mut peq">Su piloto es ${esc(p.nombre || '')} y debe llegar en ${esc(p.vehiculo || 'su vehículo')}${p.color ? ' ' + esc(String(p.color).toLowerCase()) : ''}, placa <span class="placa" style="font-size:13px;padding:1px 8px">${esc(p.placa || '')}</span>. Si llegó otro vehículo u otra persona, no suba.</p>
    <button class="btn rojo" id="pn-ok">No coincide: cancelar y avisar a GEAdrive</button><button class="btn gris" id="pn-x">Sí coincide</button>`, 'Placa');
  $('#pn-x', c).onclick = c.cerrar;
  $('#pn-ok', c).onclick = () => conBoton($('#pn-ok', c), async () => {
    try { await api('POST', '/api/incidentes', { tipo: 'placa', viaje_id: v.id, cancelar: true }); c.cerrar(); toast('Cancelamos el viaje sin falta y avisamos a GEAdrive. Ya puede pedir otro.', 6000); render(); }
    catch (e) { toast(e.message, 5000); }
  });
}

// ----- reportes de incidentes -----
const TIPOS_INC = { accidente: 'Accidente de tránsito', agresion: 'Agresión, acoso o amenaza', robo: 'Robo o asalto', placa: 'El vehículo o la placa no coincidía', conduccion: 'Manejo peligroso', cobro: 'Cobro distinto al acordado', ruta: 'Desvío o ruta más larga', trato: 'Mal trato o falta de respeto', objeto: 'Objeto olvidado', otro: 'Otro problema' };
const GRAVES = ['accidente', 'agresion', 'robo'];
const EST_INC = { nuevo: ['Recibido', 'a'], en_atencion: ['En atención', 'a'], resuelto: ['Resuelto', 'v'], cerrado: ['Cerrado', 'g'] };
async function vReportar(viajeId) {
  const piloto = S.sesion.usuario.rol === 'piloto';
  pag('Reportar un problema', '<div id="rp"><div class="cargando" style="padding:40px"><i></i></div></div>', 'reportes');
  let viajes = []; try { viajes = (await api('GET', '/api/viajes?limite=15')).viajes; } catch {}
  const R = { viaje: viajeId || (viajes[0] && viajes[0].id) || '', tipo: '' };
  $('#rp').innerHTML = `<form class="col" id="f" novalidate>
    <p class="mut peq">Cuéntenos qué pasó. Lo revisa el equipo de GEAdrive y le responde en «Mis reportes». ${piloto ? '' : 'Si está en peligro ahora, '}<a href="tel:110">llame a la PNC al 110</a>.</p>
    <label class="l" for="rv">¿En qué viaje?</label>
    <select class="inp" id="rv">${viajes.length ? viajes.map(v => `<option value="${v.id}" ${v.id === R.viaje ? 'selected' : ''}>${esc(new Date(v.creado).toLocaleDateString('es-GT', { day: 'numeric', month: 'short' }))} · ${esc(v.origen_txt)} → ${esc(v.destino_txt)}</option>`).join('') : ''}<option value="" ${!R.viaje ? 'selected' : ''}>No es sobre un viaje</option></select>
    <label class="l">¿Qué pasó?</label>
    <div class="opciones-inc">${Object.entries(TIPOS_INC).filter(([k]) => k !== 'placa' || !piloto).map(([k, t]) => `<label class="op-inc"><input type="radio" name="ti" value="${k}"><span>${t}</span></label>`).join('')}</div>
    <div id="grave"></div>
    <label class="l" for="rd">Cuéntenos con detalle</label>
    <textarea class="inp" id="rd" maxlength="1000" rows="5" style="height:auto;padding:12px 14px" placeholder="Qué pasó, a qué hora y cualquier dato que nos ayude"></textarea>
    <div id="err"></div><button class="btn rojo" id="env">Enviar reporte</button></form>`;
  $$('[name=ti]', app).forEach(r => r.onchange = () => { R.tipo = r.value; $('#grave').innerHTML = GRAVES.includes(R.tipo) ? `<div class="aviso-saldo" style="padding:10px 14px"><b style="font-size:14px">¿Sigue en peligro?</b><span>Llame ya a la PNC: <a href="tel:110" style="color:inherit;font-weight:800">110</a>. Su reporte llega a GEAdrive como urgente.</span></div>` : ''; });
  $('#f').onsubmit = e => { e.preventDefault(); };
  $('#env').onclick = () => conBoton($('#env'), async () => {
    const desc = $('#rd').value.trim();
    if (!R.tipo) return errorEn($('#err'), 'Elija qué pasó.');
    if (desc.length < 5) return errorEn($('#err'), 'Escriba qué pasó (al menos unas palabras).');
    try { await api('POST', '/api/incidentes', { tipo: R.tipo, viaje_id: $('#rv').value || undefined, descripcion: desc }); toast('Recibimos su reporte. Le responderemos aquí.', 4500); location.hash = '#/reportes'; }
    catch (e) { errorEn($('#err'), e); }
  });
}
async function vReportes() {
  pag('Mis reportes', '<div id="rl"><div class="cargando" style="padding:40px"><i></i></div></div>', 'ayuda');
  let j; try { j = await api('GET', '/api/incidentes'); } catch (e) { return errorEn($('#rl'), e); }
  $('#rl').innerHTML = `<a class="btn rojo" href="#/reportar" style="margin:6px 0 16px">${ic('alerta')}Reportar un problema</a>` + (j.incidentes.length ? j.incidentes.map(x => { const [et, ec] = EST_INC[x.estado] || [x.estado, 'g']; return `<div class="tarjeta inc-c">
      <div class="fila"><b style="flex:1">${esc(x.nombre)}</b><span class="est ${ec}">${et}</span></div>
      <div class="mut peq">${fecha(x.creado)}${x.origen_txt ? ` · ${esc(x.origen_txt)} → ${esc(x.destino_txt)}` : ''}</div>
      ${x.descripcion ? `<p class="peq" style="margin-top:8px">${esc(x.descripcion)}</p>` : ''}
      <div class="hilo">${x.notas.map(n => `<div class="${n.de === 'Usted' ? 'yo' : ''}"><small>${esc(n.de)} · ${fecha(n.ts)}</small><span>${esc(n.texto)}</span></div>`).join('')}</div>
      ${x.estado !== 'cerrado' ? `<form class="fila" data-inc="${x.id}" style="margin-top:10px;gap:8px"><input class="inp" maxlength="1000" placeholder="Agregar información" style="height:46px"><button class="btn gris peq" style="width:auto">Enviar</button></form>` : ''}</div>`; }).join('')
    : '<div class="vacio"><b>No tiene reportes</b>Si algo sale mal en un viaje, cuéntenos aquí.</div>');
  $$('[data-inc]', app).forEach(f => f.onsubmit = e => { e.preventDefault(); const i = f.querySelector('input'), b = f.querySelector('button');
    if (i.value.trim().length < 2) return; conBoton(b, async () => { try { await api('POST', `/api/incidentes/${f.dataset.inc}/nota`, { texto: i.value.trim() }); toast('Enviado.'); vReportes(); } catch (er) { toast(er.message, 4500); } }); });
}

// ----- seguridad de la cuenta: teléfonos con la sesión abierta, actividad y cambiar PIN -----
const METODO_TXT = { pin: 'con PIN', llave: 'con huella', huella: 'con huella', rostro: 'con su rostro', google: 'con Google', codigo: 'con código', registro: 'al crear la cuenta', modo: 'al cambiar de modo', registro_piloto: 'al registrarse como piloto' };
async function vSeguridadCuenta() {
  pag('Seguridad de la cuenta', '<div id="sc"><div class="cargando" style="padding:40px"><i></i></div></div>', 'ajustes');
  let s, a; try { [s, a] = await Promise.all([api('GET', '/api/sesiones'), api('GET', '/api/actividad')]); } catch (e) { return errorEn($('#sc'), e); }
  const otras = s.sesiones.filter(x => !x.actual).length;
  $('#sc').innerHTML = `
    <p class="sh" style="margin-top:6px">Teléfonos con su cuenta abierta</p>
    ${s.sesiones.map(x => `<div class="li">${ic('celular')}<span><b>${esc(x.disp)}</b><small>${x.actual ? '<em class="esta">Este teléfono</em> · ' : ''}Último uso: ${fecha(x.ultimo)}${x.ip ? ' · conexión ' + esc(x.ip) : ''}${x.metodo && METODO_TXT[x.metodo] ? ' · entró ' + METODO_TXT[x.metodo] : ''}</small></span>${x.actual ? '' : `<button class="btn borde peq" style="width:auto" data-ses="${x.id}">Cerrar</button>`}</div>`).join('')}
    ${otras ? `<button class="btn gris" id="todas" style="margin-top:10px">Cerrar sesión en los otros ${otras} teléfonos</button>` : ''}
    <p class="mut peq" style="margin-top:8px">Si ve un teléfono que no conoce, ciérrelo y cambie su PIN.</p>
    <p class="sh">Cambiar PIN</p>
    <form class="col" id="fp" novalidate autocomplete="off">
      <input class="inp" id="pa" type="password" inputmode="numeric" maxlength="6" placeholder="PIN actual">
      <input class="inp" id="pn" type="password" inputmode="numeric" maxlength="6" placeholder="PIN nuevo (4 a 6 números)">
      <input class="inp" id="pn2" type="password" inputmode="numeric" maxlength="6" placeholder="Repita el PIN nuevo">
      <div id="perr"></div><button class="btn rojo" id="pok">Cambiar PIN</button></form>
    <p class="sh">Actividad reciente</p>
    ${a.actividad.length ? a.actividad.map(x => `<div class="li act ${x.alerta ? 'alerta' : ''}">${ic(x.alerta ? 'alerta' : x.tipo === 'entrar' ? 'usuario' : 'escudo')}<span><b>${esc(x.texto)}</b><small>${fecha(x.ts)}${x.detalle ? ' · ' + esc(x.detalle) : ''}</small></span></div>`).join('') : '<p class="mut peq">Sin actividad registrada.</p>'}
    <p class="sh">Más seguridad</p>
    ${liA('#/rostro', 'rostro', 'Registro facial', S.sesion.usuario.rostro ? 'Completo' : 'Pendiente')}
    ${liA('#/ajustes', 'huella', 'Entrar con huella o rostro', 'Actívelo en Configuración')}`;
  $$('[data-ses]', app).forEach(b => b.onclick = () => conBoton(b, async () => { try { await api('POST', '/api/sesiones/cerrar', { id: b.dataset.ses }); toast('Sesión cerrada en ese teléfono.'); vSeguridadCuenta(); } catch (e) { toast(e.message, 4500); } }));
  $('#todas') && ($('#todas').onclick = () => { if (!confirmar('¿Cerrar su sesión en todos los demás teléfonos? Tendrán que entrar de nuevo con su PIN.')) return; conBoton($('#todas'), async () => { try { const j = await api('POST', '/api/sesiones/cerrar', { todas: true }); toast(`Listo: se cerraron ${j.cerradas} sesiones.`); vSeguridadCuenta(); } catch (e) { toast(e.message, 4500); } }); });
  $('#fp').onsubmit = e => e.preventDefault();
  $('#pok').onclick = () => conBoton($('#pok'), async () => {
    const pa = $('#pa').value.trim(), pn = $('#pn').value.trim();
    if (!/^\d{4,6}$/.test(pa) || !/^\d{4,6}$/.test(pn)) return errorEn($('#perr'), 'El PIN debe tener de 4 a 6 números.');
    if (pn !== $('#pn2').value.trim()) return errorEn($('#perr'), 'Los dos PIN nuevos no son iguales.');
    try { const j = await api('POST', '/api/pin/cambiar', { actual: pa, nuevo: pn }); toast(j.cerradas ? `PIN cambiado. Se cerraron ${j.cerradas} sesiones en otros teléfonos.` : 'PIN cambiado.', 5000); vSeguridadCuenta(); }
    catch (er) { errorEn($('#perr'), er); }
  });
}
// eliminar la cuenta (con el PIN): borra datos personales, registro facial y documentos
function eliminarCuenta() {
  const u = S.sesion.usuario;
  const c = abrirHoja(`<b>Eliminar mi cuenta</b>
    <p class="mut peq">Se borran su nombre, teléfono, correo, registro facial, documentos, contactos guardados y sesiones, en su cuenta de pasajero y en la de piloto si la tiene. Sus viajes quedan solo como registro contable, sin sus datos. No se puede deshacer.</p>
    <input class="inp" id="ep" type="password" inputmode="numeric" maxlength="6" placeholder="Escriba su PIN para confirmar" autocomplete="off">
    <label class="fila peq" style="gap:10px;align-items:flex-start"><input type="checkbox" id="ec" style="margin-top:3px"><span>Entiendo que no podré recuperar mi cuenta.</span></label>
    <div id="eerr"></div><button class="btn rojo" id="eok">Eliminar mi cuenta</button><button class="btn gris" id="ex">Cancelar</button>`, 'Eliminar cuenta');
  $('#ex', c).onclick = c.cerrar;
  $('#eok', c).onclick = () => conBoton($('#eok', c), async () => {
    if (!$('#ec', c).checked) return errorEn($('#eerr', c), 'Marque la casilla para confirmar.');
    try { await api('POST', '/api/cuenta/eliminar', { pin: $('#ep', c).value.trim() }); c.cerrar(); guardar('geadrive.contactos', null); guardar('geadrive.lugares', null); guardar('geadrive.disp', null); toast('Su cuenta fue eliminada. Gracias por usar GEAdrive.', 6000); cerrarSesion(false); }
    catch (e) { errorEn($('#eerr', c), e); }
  });
}

// ----- documentos del piloto -----
const DOC_INFO = {
  perfil: ['Foto de perfil', 'Su cara de frente, sin lentes oscuros ni gorra. Los pasajeros la ven.', 'user'],
  dpi: ['DPI (frente)', 'Que se lean su nombre, su foto y el número.', 'environment'],
  dpi_atras: ['DPI (reverso)', 'La parte de atrás del DPI, completa.', 'environment'],
  licencia: ['Licencia de conducir', 'Vigente. Que se lean el tipo y la fecha de vencimiento.', 'environment'],
  tarjeta: ['Tarjeta de circulación', 'La del vehículo con el que va a trabajar.', 'environment'],
  vehiculo: ['Foto del vehículo', 'El vehículo completo, con la placa visible.', 'environment'],
  placa: ['Foto de la placa', 'La placa de cerca, que se lean todas las letras y números.', 'environment'],
  antecedentes: ['Antecedentes penales y policíacos', 'Certificados vigentes.', 'environment']
};
const EST_DOC = { aprobado: ['Aprobado', 'v'], pendiente: ['En revisión', 'a'], rechazado: ['Suba de nuevo', 'r'], vencido: ['Vencido', 'r'], falta: ['Falta', 'r'] };
// CUI del DPI: 13 números; el 9.º es el verificador (módulo 11) y los últimos 4, departamento (01-22) y municipio
function cuiOk(v) { const d = String(v || '').replace(/\D/g, ''); if (d.length !== 13) return false; const dep = +d.slice(9, 11), mun = +d.slice(11, 13); if (dep < 1 || dep > 22 || mun < 1) return false; let s = 0; for (let i = 0; i < 8; i++) s += +d[i] * (i + 2); return s % 11 === +d[8]; }
const placaOk = v => /^[A-Z]{1,3}\d{3}[A-Z]{3}$/.test(String(v || '').toUpperCase().replace(/[\s.-]/g, ''));
const fechaLarga = f => f ? new Date(f + 'T12:00:00Z').toLocaleDateString('es-GT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
function camposDoc(tipo, d) {
  const x = (d && d.dato) || {};
  if (tipo === 'dpi') return `<input class="inp" data-c="cui" inputmode="numeric" maxlength="15" placeholder="Número de DPI (13 números)" value="${esc(x.cui || '')}">`;
  if (tipo === 'licencia') return `<div class="fila" style="gap:8px"><select class="inp" data-c="lic_tipo" style="flex:0 0 112px"><option value="">Tipo</option>${['A', 'B', 'C', 'M', 'E'].map(t => `<option ${x.tipo === t ? 'selected' : ''}>${t}</option>`).join('')}</select><input class="inp" data-c="lic_vence" type="date" value="${esc(x.vence || '')}" aria-label="Vence el"></div><small class="mut peq">Tipo y fecha de vencimiento, como dice su licencia.</small>`;
  if (tipo === 'antecedentes') return `<label class="l" style="margin:4px 0">Fecha en que se los dieron</label><input class="inp" data-c="emitido" type="date" value="${esc(x.emitido || '')}">`;
  if (tipo === 'tarjeta') return `<select class="inp" data-c="propio"><option value="">¿El vehículo está a su nombre?</option><option value="si" ${x.propio === true ? 'selected' : ''}>Sí, está a mi nombre</option><option value="no" ${x.propio === false ? 'selected' : ''}>No, es de otra persona</option></select>`;
  return '';
}
function datosCampos(caja) {
  const o = {};
  caja.querySelectorAll('[data-c]').forEach(i => { o[i.dataset.c] = i.value.trim(); });
  if ('cui' in o) { if (!cuiOk(o.cui)) throw new Error('Revise el número de DPI: son los 13 números de su DPI.'); o.cui = o.cui.replace(/\D/g, ''); }
  if ('lic_tipo' in o && !o.lic_tipo) throw new Error('Elija el tipo de su licencia.');
  if ('lic_vence' in o && !o.lic_vence) throw new Error('Escriba la fecha de vencimiento de su licencia.');
  if ('emitido' in o && !o.emitido) throw new Error('Escriba la fecha de sus antecedentes.');
  if ('propio' in o) { if (!o.propio) throw new Error('Diga si el vehículo está a su nombre.'); o.propio = o.propio === 'si'; }
  return o;
}
async function vDocumentos() {
  app.innerHTML = `<section class="pant">${cab('Mis documentos', 'cuenta')}<div class="scroll"><div class="sec col" id="dc" style="padding-bottom:24px"><div class="cargando" style="padding:40px"><i></i></div></div></div>${navC('')}</section>`;
  let r; try { r = await api('GET', '/api/piloto/documentos'); } catch (e) { return errorEn($('#dc'), e); }
  const nom = k => (DOC_INFO[k] || [k])[0];
  const res = r.bloquea ? `<div class="aviso-saldo"><b>${r.licencia_vencida ? 'Su licencia venció' : 'No puede conectarse todavía'}</b><span>${r.licencia_vencida ? 'Suba la licencia renovada para volver a trabajar.' : 'Complete: ' + r.faltan.map(nom).join(', ') + '.'}</span></div>`
    : r.faltan.length ? `<div class="aviso-saldo ambar"><b>${r.estado === 'activo' && r.plazo ? 'Tiene hasta el ' + fechaLarga(r.plazo) : 'Faltan documentos'}</b><span>${r.estado === 'activo' ? 'Suba: ' + r.faltan.map(nom).join(', ') + '. Después de esa fecha no podrá conectarse sin ellos.' : 'Suba: ' + r.faltan.map(nom).join(', ') + '.'}</span></div>`
    : r.revision.length ? `<div class="aviso-ok">${ic('reloj2')}<span><b>GEAdrive está revisando ${r.revision.length === 1 ? 'un documento' : r.revision.length + ' documentos'}</b>Le avisaremos cuando estén aprobados.</span></div>`
    : `<div class="aviso-ok">${ic('check')}<span><b>Sus documentos están al día</b>Gracias por mantener su información vigente.</span></div>`;
  $('#dc').innerHTML = res + `<p class="mut peq">Las fotos solo las ve la administración de GEAdrive para verificar su identidad y su vehículo.</p>` + r.docs.map(d => {
    const [et, ec] = EST_DOC[d.estado] || [d.estado, 'g'], info = DOC_INFO[d.tipo] || [d.nombre, '', 'environment'];
    const renovable = ['licencia', 'antecedentes'].includes(d.tipo);
    const editable = d.estado !== 'aprobado' || renovable;
    const det = [d.vence ? `Vence el ${fechaLarga(d.vence)}` : '', d.dato && d.dato.cui ? 'DPI ' + d.dato.cui.replace(/^(\d{4})(\d{5})(\d{4})$/, '$1 $2 $3') : '', d.dato && d.dato.tipo ? 'Tipo ' + d.dato.tipo : ''].filter(Boolean).join(' · ');
    return `<div class="tarjeta doc-c" data-doc="${d.tipo}">
      <div class="fila"><b style="flex:1">${esc(info[0])}${d.requerido ? '' : ' <small class="mut">(opcional)</small>'}</b><span class="est ${ec}">${et}</span></div>
      ${det ? `<div class="mut peq">${esc(det)}</div>` : ''}
      ${d.motivo && d.estado === 'rechazado' ? `<div class="motivo">${ic('alerta')}<span>${esc(d.motivo)}</span></div>` : ''}
      ${editable ? `<div class="doc-form" hidden><p class="mut peq">${esc(info[1])}</p>
        <label class="foto-in"><span>${ic('camara')}</span><small>Tomar o elegir foto</small><input type="file" accept="image/*" capture="${info[2]}" hidden></label>
        ${camposDoc(d.tipo, d)}<div class="err"></div><button class="btn rojo" data-env>Enviar a revisión</button></div>
        <button class="btn ${['falta', 'rechazado', 'vencido'].includes(d.estado) ? 'rojo' : 'borde'} peq" data-abrir>${d.estado === 'falta' ? 'Subir' : d.estado === 'aprobado' ? 'Renovar' : 'Subir de nuevo'}</button>` : ''}
    </div>`;
  }).join('');
  $$('[data-doc]', app).forEach(caja => {
    const tipo = caja.dataset.doc, ab = caja.querySelector('[data-abrir]'), f = caja.querySelector('.doc-form'); let foto = null;
    if (!ab) return;
    ab.onclick = () => { f.hidden = false; ab.hidden = true; };
    caja.querySelector('input[type=file]').onchange = async ev => {
      const fl = ev.target.files && ev.target.files[0]; if (!fl) return;
      try { foto = tipo === 'perfil' ? await fotoPerfil(fl) : await comprimir(fl); const l = caja.querySelector('.foto-in'); l.classList.add('con'); l.querySelector('span').outerHTML = `<img src="${foto}" alt="">`; } catch (e) { errorEn(caja.querySelector('.err'), e); }
    };
    caja.querySelector('[data-env]').onclick = () => conBoton(caja.querySelector('[data-env]'), async () => {
      if (!foto) return errorEn(caja.querySelector('.err'), 'Primero tome o elija la foto.');
      let extra; try { extra = datosCampos(caja); } catch (e) { return errorEn(caja.querySelector('.err'), e); }
      try { await api('POST', '/api/piloto/documentos', { tipo, foto, ...extra }); toast('Enviado. GEAdrive lo revisará pronto.'); vDocumentos(); }
      catch (e) { errorEn(caja.querySelector('.err'), e); }
    });
  });
}
// aviso arriba en Modo piloto cuando faltan documentos o vence la licencia
async function avisoDocs(caja) {
  if (!caja) return;
  let r; try { r = await api('GET', '/api/piloto/documentos'); } catch { return; }
  const lic = r.docs.find(d => d.tipo === 'licencia');
  const diasLic = lic && lic.vence ? Math.round((Date.parse(lic.vence + 'T12:00:00Z') - Date.now()) / 864e5) : null;
  caja.innerHTML = r.bloquea ? `<a class="aviso-saldo" href="#/documentos"><b>${r.licencia_vencida ? 'Su licencia venció' : 'Complete sus documentos'}</b><span>${r.licencia_vencida ? 'Suba la licencia renovada para conectarse.' : 'Sin ellos no puede conectarse. Toque aquí.'}</span></a>`
    : r.faltan.length ? `<a class="aviso-saldo ambar" href="#/documentos"><b>Suba sus documentos${r.plazo ? ' antes del ' + fechaLarga(r.plazo) : ''}</b><span>Le falta: ${r.faltan.map(k => (DOC_INFO[k] || [k])[0]).join(', ')}.</span></a>`
    : diasLic != null && diasLic <= 30 ? `<a class="aviso-saldo ambar" href="#/documentos"><b>Su licencia vence ${diasLic <= 0 ? 'hoy' : 'en ' + diasLic + ' días'}</b><span>Renuévela y súbala para no quedarse sin poder conectarse.</span></a>` : '';
}

// ----- saldo: reportar una recarga -----
const METODOS_REC = { transferencia: 'Transferencia bancaria', zigi: 'Zigi', deposito: 'Depósito en el banco', efectivo: 'Efectivo a GEAdrive' };
const EST_REC = { pendiente: ['Por confirmar', 'a'], aprobada: ['Acreditada', 'v'], rechazada: ['No confirmada', 'r'] };
function reportarRecarga(minimo = 10) {
  let comp = null;
  const c = abrirHoja(`<b>Ya hice mi recarga</b><p class="mut peq">Escriba los datos de su transferencia o depósito. GEAdrive la confirma y su saldo sube.</p>
    <input class="inp" id="rm" inputmode="decimal" placeholder="Monto en quetzales (mínimo Q${minimo})">
    <select class="inp" id="rme">${Object.entries(METODOS_REC).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>
    <input class="inp" id="rr" maxlength="40" placeholder="Número de referencia o autorización" autocapitalize="characters">
    <label class="foto-in ancha"><span>${ic('camara')}</span><small>Foto del comprobante (recomendada)</small><input type="file" accept="image/*" hidden></label>
    <div id="rerr"></div><button class="btn rojo" id="rok">Enviar para confirmar</button>`, 'Reportar recarga');
  $('#rme', c).onchange = () => { $('#rr', c).placeholder = $('#rme', c).value === 'efectivo' ? 'Nota (opcional)' : 'Número de referencia o autorización'; };
  c.querySelector('input[type=file]').onchange = async ev => { const f = ev.target.files && ev.target.files[0]; if (!f) return; try { comp = await comprimir(f); const l = c.querySelector('.foto-in'); l.classList.add('con'); l.querySelector('span').outerHTML = `<img src="${comp}" alt="">`; } catch (e) { errorEn($('#rerr', c), e); } };
  $('#rok', c).onclick = () => conBoton($('#rok', c), async () => {
    const monto = Number(String($('#rm', c).value).replace(',', '.'));
    if (!(monto >= minimo)) return errorEn($('#rerr', c), `La recarga mínima es de Q${minimo}.`);
    try { await api('POST', '/api/piloto/recargas', { monto, metodo: $('#rme', c).value, referencia: $('#rr', c).value.trim(), comprobante: comp || undefined }); c.cerrar(); toast('Recibimos su reporte. Le avisaremos cuando su saldo suba.', 5000); vSaldo(); }
    catch (e) { errorEn($('#rerr', c), e); }
  });
}
// texto de la comisión: «0 % hasta el 31 de enero» o «0 %, por tiempo limitado»
function textoComision(pct, promo) {
  if (promo) return `${promo.pct} % hasta el ${fechaLarga(promo.hasta).replace(/ de \d{4}$/, '')}`;
  return pct === 0 ? '0 %, por tiempo limitado' : pct + ' %';
}

function ruta() { return location.hash.replace(/^#\/?/, ''); }
function render() {
  limpiar(); window._marcaYo = null;
  document.querySelectorAll('.cajon').forEach(c => c.remove());
  const r = ruta(), u = S.sesion?.usuario;
  if (!u) {
    if (!API && r) return vSinServidor();
    if (r === 'telefono' || r === 'entrar' || r.startsWith('registro')) return vTelefono();
    if (r === 'pin') return vPin();
    if (r === 'nuevo') return vNuevo();
    if (r === 'codigo') return vCodigo();
    if (r === 'codigo-google') return vCodigoGoogle();
    if (r === 'correo') return vCorreoNuevo();
    if (r === 'nuevo-pin') return vNuevoPin();
    return vBienvenida();
  }
  if (r === 'elegir-modo') return vElegirModo();
  if (r === 'huella') return vHuella();
  if (r === 'rostro') return vRostro();
  if (r === 'ubicacion') return vPermisoUbicacion();
  if (r === 'cuenta') return vCuenta();
  if (r === 'ajustes') return vAjustes();
  if (r === 'lugares') return vLugares();
  if (r === 'apariencia') return vApariencia();
  if (r === 'accesibilidad') return vAccesibilidad();
  if (r === 'privacidad') return vPrivacidad();
  if (r === 'factura') return vFactura();
  if (r === 'billetera') return vBilletera();
  if (r === 'recompensas') return vRecompensas();
  if (r === 'bandeja') return vBandeja();
  if (r === 'familia') return vFamilia();
  if (r === 'contactos') return vContactos();
  if (r === 'consejos') return vConsejos();
  if (r === 'guias') return vGuias();
  if (r === 'ayuda') return vAyuda();
  if (r.startsWith('ayuda/')) return vAyudaTema(r.slice(6));
  if (r === 'empresas') return vEmpresas();
  if (r === 'legal') return vLegal();
  if (r === 'opciones' && u.rol !== 'piloto') return vOpciones();
  if (r === 'actualizar') return vActualizar();
  if (r === 'soporte') return vSoporte();
  if (r === 'comentarios') return vComentarios();
  if (r === 'promociones') return vPromo();
  if (r === 'favoritos') return vFavoritos();
  if (r === 'llamadas') return vLlamadas();
  if (r === 'programados') return vProgramados();
  if (r === 'seguridad') return vSeguridad();
  if (r === 'seguridad-cuenta') return vSeguridadCuenta();
  if (r === 'reportes') return vReportes();
  if (r === 'reportar' || r.startsWith('reportar/')) return vReportar(r.slice(9) || null);
  if (r === 'notificaciones') return vNotificaciones();
  if (u.rol === 'piloto') {
    if (r === 'documentos') return vDocumentos();
    if (r === 'ganancias') return vGanancias();
    if (r === 'saldo') return vSaldo();
    if (r === 'historial') return vHistorial();
    if (r !== 'piloto') { history.replaceState(null, '', '#/piloto'); }
    return vPiloto();
  }
  if (r === 'ser-piloto') return vSerPiloto();
  if (r === 'ser-piloto/vehiculo') return vElegirVehiculo();
  if (r === 'ser-piloto/datos') return vRegistroPiloto();
  if (r === 'viajes') return vHistorial();
  if (r !== 'viajar') history.replaceState(null, '', '#/viajar');
  return vViajar();
}
window.addEventListener('hashchange', render);
if (S.sesion) setTimeout(conectarVivo, 500);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.sesion && ['viajar', 'piloto'].includes(ruta())) render(); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
// Instalaciones y uso: avisa que la app se abrió, con un código al azar del teléfono (sin nombre ni número)
let usoT = 0, usoRol = null;
function contarUso() {
  try {
    if (!API) return;
    const rol = S.sesion?.usuario?.rol || '';
    if (Date.now() - usoT < 30 * 60000 && rol === usoRol) return;
    let id = leer('geadrive.equipo');
    if (!id) { if (!crypto.randomUUID) return; id = crypto.randomUUID(); guardar('geadrive.equipo', id); }
    usoT = Date.now(); usoRol = rol;
    const suelta = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const origen = dePlay() ? 'play' : enApk() ? 'apk' : suelta ? (/iPhone|iPad|iPod/.test(navigator.userAgent) ? 'iphone' : 'pwa') : 'web';
    const h = { 'Content-Type': 'application/json' };
    if (S.sesion?.token) h.Authorization = 'Bearer ' + S.sesion.token;
    fetch(API + '/api/uso', { method: 'POST', headers: h, body: JSON.stringify({ id, origen, version: enApk() ? versionApk() || undefined : undefined }) }).catch(() => {});
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) contarUso(); });
addEventListener('hashchange', contarUso);
// Tarifas y WhatsApp de soporte vienen del panel de administración; si no hay conexión se usan los últimos conocidos
// color, mensaje de mantenimiento y anuncio que se ponen desde la pestaña «Control» del panel
function pintarColor() {
  const c = C.control?.textos?.color, s = document.documentElement.style;
  for (const v of ['--rojo', '--rojo2']) /^#[0-9a-fA-F]{6}$/.test(c || '') ? s.setProperty(v, c) : s.removeProperty(v);
}
function avisoControl() {
  const c = C.control; if (!c) return;
  const an = c.anuncio, rol = S.sesion?.usuario?.rol;
  let d = null;
  if (c.mantenimiento) d = { titulo: 'En mantenimiento', texto: c.mensaje_mantenimiento || 'GEAdrive está en mantenimiento. Intente más tarde.' };
  else if (an?.activo && leer('geadrive.anuncio') !== an.id && (an.para === 'todos' || an.para === rol)) d = an;
  if (!d || $('#anuncio')) return;
  const caja = document.createElement('div'); caja.id = 'anuncio';
  caja.setAttribute('style', 'position:fixed;inset:0;z-index:5000;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;padding:22px');
  caja.innerHTML = `<div class="tarjeta col" role="dialog" aria-modal="true" style="max-width:360px;width:100%;max-height:85vh;overflow:auto">
    ${d.imagen ? `<img src="${esc(d.imagen)}" alt="" style="width:100%;border-radius:12px">` : ''}
    <b style="font-size:19px">${esc(d.titulo)}</b><p class="mut" style="white-space:pre-line">${esc(d.texto)}</p><button class="btn rojo">Entendido</button></div>`;
  caja.querySelector('button').onclick = () => { if (d.id) guardar('geadrive.anuncio', d.id); caja.remove(); };
  document.body.append(caja);
}
function aplicarAjustes(a) { if (!a) return; if ('pedir_antecedentes' in a) C.pedir_antecedentes = !!a.pedir_antecedentes; if (a.antecedentes_meses) C.antecedentes_meses = a.antecedentes_meses; if ('comision_promo' in a) C.comision_promo = a.comision_promo; if (a.tarifas) TARIFAS = a.tarifas; if (typeof a.soporte === 'string') C.soporte = a.soporte; if (typeof a.verificacion === 'boolean') C.verificacion = a.verificacion; if ('metodo_verificacion' in a) C.metodo = a.metodo_verificacion; if ('promo' in a) C.promo = a.promo; if (a.control) { C.control = a.control; pintarColor(); } if (Array.isArray(a.tipos) && a.tipos.length) TIPOS_ON = a.tipos.filter(k => TIPOS[k]); }
aplicarAjustes(leer('geadrive.ajustes'));
if (API) fetch(API + '/api/ajustes').then(r => r.json()).then(a => { if (a && a.ok) { const antes = TIPOS_ON.join(); aplicarAjustes(a); guardar('geadrive.ajustes', { tarifas: a.tarifas, recargo_casa: a.recargo_casa, rostro_obligatorio: a.rostro_obligatorio, soporte: a.soporte, comision: a.comision, comisiones: a.comisiones, comision_promo: a.comision_promo, pedir_antecedentes: a.pedir_antecedentes, antecedentes_meses: a.antecedentes_meses, verificacion: a.verificacion, metodo_verificacion: a.metodo_verificacion, promo: a.promo, tipos: a.tipos, control: a.control && { ...a.control, anuncio: { ...a.control.anuncio, imagen: '' } } }); avisoControl(); if (!S.sesion && !ruta()) render(); if (antes !== TIPOS_ON.join() && S.sesion && !(S.pedido && S.pedido.destino)) render(); } }).catch(() => {});
if (S.sesion && avisosEstado() === 'granted') activarAvisos(false);
registrarFcm();
render(); setTimeout(cargarMiRostro, 600); setTimeout(contarUso, 1500);
setTimeout(revisarActualizacion, 4000);
})();

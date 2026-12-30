/* GEAdrive · mapa propio de Retalhuleu y alrededores.
   - Mapa vectorial (MapLibre) con datos de OpenStreetMap guardados en este mismo sitio (mapa/retalhuleu.pmtiles)
   - Buscador de lugares y direcciones a partir de mapa/lugares.json
   - Rutas por calles calculadas en el teléfono con mapa/rutas.bin.gz
   Nada de esto depende de servidores de mapas externos. Si el teléfono no tiene WebGL, se usa Leaflet. */
(() => {
'use strict';
const BASE = new URL('./', (document.currentScript && document.currentScript.src) || location.href).href;
const URLS = {
  ml: BASE + 'vendor/maplibre/maplibre-gl.mjs', css: BASE + 'vendor/maplibre/maplibre-gl.css',
  pm: BASE + 'vendor/pmtiles.js', bm: BASE + 'vendor/basemaps.js',
  tiles: BASE + 'mapa/retalhuleu.pmtiles?v=3', glyphs: BASE + 'vendor/mapa/fonts/{fontstack}/{range}.pbf', sprite: BASE + 'vendor/mapa/sprites/',
  lugares: BASE + 'mapa/lugares.json?v=3', rutas: BASE + 'mapa/rutas2.bin.gz?v=3',
  lfcss: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css', lfjs: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
};
const AREA = [[-92.25, 14.05], [-90.38, 15.35]];   // suroccidente, Escuintla y Ciudad de Guatemala; el mapa nacional queda pendiente
const R = Math.PI / 180;
const metros = (a, b) => { const x = (b[1] - a[1]) * 111320 * Math.cos((a[0] + b[0]) / 2 * R), y = (b[0] - a[0]) * 110574; return Math.hypot(x, y); }; // a, b: [lat, lng]

/* ---------- carga de librerías ---------- */
const scripts = {};
function cargarScript(src) {
  return scripts[src] || (scripts[src] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.async = true; s.onload = ok; s.onerror = () => { delete scripts[src]; no(new Error('No cargó ' + src)); }; document.head.append(s); }));
}
function cargarCss(href) { if (!document.querySelector(`link[href="${href}"]`)) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.append(l); } }
function hayWebgl() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } }
let motorML = null;
function motor() {
  if (motorML) return motorML;
  motorML = (async () => {
    if (!hayWebgl() || !window.fetch || !window.Promise) throw new Error('sin webgl');
    cargarCss(URLS.css);
    const importar = u => import(u);   // carga directa (sin «new Function»: la política de seguridad de la página no permite código armado con texto)
    const [ml] = await Promise.all([importar(URLS.ml), cargarScript(URLS.pm), cargarScript(URLS.bm)]);
    const protocolo = new window.pmtiles.Protocol();
    ml.addProtocol('pmtiles', protocolo.tile);
    return ml;
  })();
  motorML.catch(() => {});
  return motorML;
}
function motorLeaflet() { cargarCss(URLS.lfcss); return window.L ? Promise.resolve(window.L) : cargarScript(URLS.lfjs).then(() => window.L); }
const oscuro = () => document.documentElement.dataset.t === 'oscuro';
// colores propios de GEAdrive sobre la base de Protomaps: noche grafito-azul y día gris claro, calles nítidas
const GEA_NOCHE = { background: '#141c2a', earth: '#17202f', park_a: '#15302a', park_b: '#173528', wood_a: '#142a24', wood_b: '#142a24', scrub_a: '#111a1a', scrub_b: '#111a1a',
  hospital: '#1d1418', industrial: '#141922', school: '#161a24', pedestrian: '#141a24', aerodrome: '#141922', water: '#0e2c44', sand: '#16181c', beach: '#16181c',
  buildings: '#222d40', other: '#2f3b50', minor_service: '#2f3b50', minor_a: '#3a4862', minor_b: '#35435b', link: '#4a5d80', major: '#52678e', highway: '#6178a6',
  minor_service_casing: '#0b0f16', minor_casing: '#0b0f16', link_casing: '#0b0f16', major_casing_early: '#0b0f16', major_casing_late: '#0b0f16', highway_casing_early: '#0b0f16', highway_casing_late: '#0b0f16',
  bridges_minor: '#3a4862', bridges_link: '#4a5d80', bridges_major: '#52678e', bridges_highway: '#6178a6', bridges_other: '#2f3b50',
  roads_label_minor: '#a3aec2', roads_label_minor_halo: '#141c2a', roads_label_major: '#c2cbda', roads_label_major_halo: '#141c2a',
  subplace_label: '#a3aec2', subplace_label_halo: '#141c2a', city_label: '#e6ebf2', city_label_halo: '#141c2a', address_label: '#8590a6', address_label_halo: '#141c2a', boundaries: '#3a4357' };
const GEA_DIA = { background: '#e9ecf1', earth: '#eef0f4', park_a: '#dcefe0', park_b: '#d3ead8', wood_a: '#d9ecdc', wood_b: '#d9ecdc', water: '#b9d3ea',
  buildings: '#dfe3ea', other: '#ffffff', minor_service: '#ffffff', minor_a: '#ffffff', minor_b: '#ffffff', link: '#ffffff', major: '#ffffff', highway: '#fde9e7',
  minor_service_casing: '#d6dbe3', minor_casing: '#d6dbe3', link_casing: '#cdd3dc', major_casing_early: '#c9cfd9', major_casing_late: '#c9cfd9', highway_casing_early: '#f0b7b2', highway_casing_late: '#f0b7b2',
  roads_label_minor: '#6b7385', roads_label_major: '#4f5767', subplace_label: '#6b7385', city_label: '#2c3240' };
function estilo(osc) {
  const bm = window.basemaps;
  const base = bm.namedFlavor(osc ? 'dark' : 'light'), sabor = { ...base, ...(osc ? GEA_NOCHE : GEA_DIA) };
  return {
    version: 8, glyphs: URLS.glyphs, sprite: URLS.sprite + (osc ? 'dark' : 'light'),
    sources: { protomaps: { type: 'vector', url: 'pmtiles://' + URLS.tiles, attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a> · Protomaps' } },
    layers: bm.layers('protomaps', sabor, { lang: 'es' })
  };
}
// precargar la librería del mapa mientras la persona entra a la app
function precargar() { motor().catch(() => {}); }

/* ---------- mapa ---------- */
let nLinea = 0;
class Mapa {
  constructor(div, centro, zoom) {
    this.div = div; this.c = { lat: centro[0], lng: centro[1] }; this.z = zoom;
    this.eventos = []; this.cola = []; this.marcas = new Set(); this.lineas = new Set(); this.vivo = true; this.listo = false;
    motor().then(ml => this.conML(ml)).catch(() => motorLeaflet().then(L => this.conLeaflet(L)).catch(() => this.falla()));
  }
  conML(ml) {
    if (!this.vivo) return;
    this.mlib = ml;
    let m;
    try {
      m = this.ml = new ml.Map({
        container: this.div, style: estilo(oscuro()), center: [this.c.lng, this.c.lat], zoom: this.z - 1,
        attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, touchPitch: false,
        maxBounds: [[AREA[0][0] - .25, AREA[0][1] - .25], [AREA[1][0] + .25, AREA[1][1] + .25]], minZoom: 8, maxZoom: 19, fadeDuration: 120
      });
    } catch (e) { this.ml = null; return motorLeaflet().then(L => this.conLeaflet(L)).catch(() => this.falla()); }
    m.touchZoomRotate.disableRotation();
    let fallas = 0;
    m.on('error', e => {
      if (e && e.error && /glyph|font|sprite/i.test(String(e.error.message || ''))) return;
      // las calles no cargaron (señal débil o corte): se reintenta unas veces sin que la persona haga nada
      if (e && e.sourceId === 'protomaps' && fallas < 4) { fallas++; clearTimeout(this.reintento); this.reintento = setTimeout(() => { try { m.setStyle(estilo(oscuro())); } catch {} }, 1500 * fallas); }
    });
    this.eventos.forEach(([e, f]) => m.on(e, f));
    m.once('load', () => {
      this.listo = true;
      // si a los 12 s las calles siguen sin aparecer, se vuelven a pedir
      setTimeout(() => { try { if (this.ml === m && !m.isSourceLoaded('protomaps')) m.setStyle(estilo(oscuro())); } catch {} }, 12000);
      // créditos del mapa: botón (i) cerrado para no tapar la vista
      const at = this.div.querySelector('.maplibregl-ctrl-attrib'); if (at) at.classList.remove('maplibregl-compact-show');
      this.cola.splice(0).forEach(f => { try { f(); } catch {} }); this.emitirFin();
    });
    this.marcas.forEach(k => k.montar());
  }
  conLeaflet(L) {
    if (!this.vivo || !L) return;
    const m = this.lf = L.map(this.div, { zoomControl: false, attributionControl: true }).setView([this.c.lat, this.c.lng], this.z);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    m.attributionControl.setPrefix(false);
    this.eventos.forEach(([e, f]) => m.on(e, f));
    this.listo = true;
    this.marcas.forEach(k => k.montar());
    this.cola.splice(0).forEach(f => { try { f(); } catch {} });
    setTimeout(() => { try { m.invalidateSize(); } catch {} }, 60);
    this.emitirFin();
  }
  falla() { if (this.vivo) this.div.insertAdjacentHTML('beforeend', '<div class="mapa-falla">No se pudo cargar el mapa. Revise su conexión y vuelva a abrir la app.</div>'); }
  // si la persona movió el mapa (o el GPS lo centró) antes de que cargara, avisa a quien espera «moveend»
  emitirFin() { this.eventos.filter(([e]) => e === 'moveend').forEach(([, f]) => { try { f(); } catch {} }); }
  cuandoListo(f) { if (this.listo) f(); else this.cola.push(f); }
  on(e, f) { this.eventos.push([e, f]); if (this.ml) this.ml.on(e, f); else if (this.lf) this.lf.on(e, f); return this; }
  getCenter() {
    if (this.ml) { const c = this.ml.getCenter(); return { lat: c.lat, lng: c.lng }; }
    if (this.lf) { const c = this.lf.getCenter(); return { lat: c.lat, lng: c.lng }; }
    return { ...this.c };
  }
  // deja libre la parte de abajo (la hoja con botones): el centro del mapa, la mira y la burbuja quedan en la parte visible
  relleno(px, arriba = 0) {
    this.pad = Math.max(0, Math.round(px || 0)); const top = Math.max(0, Math.round(arriba || 0));
    this.cuandoListo(() => { if (!this.ml) return; try { this.ml.setPadding({ top, left: 0, right: 0, bottom: this.pad }); } catch {} if (this.div.parentElement) this.div.parentElement.style.setProperty('--relleno', this.pad + 'px'); });
  }
  // permitir girar e inclinar con los dedos (solo en navegación)
  libre(on) { if (!this.ml) return; try { on ? (this.ml.dragRotate.enable(), this.ml.touchZoomRotate.enableRotation(), this.ml.touchPitch.enable()) : (this.ml.dragRotate.disable(), this.ml.touchZoomRotate.disableRotation()); } catch {} }
  // vista de navegación: inclinada, girada hacia donde avanza el vehículo y con edificios en 3D
  camara({ ll, rumbo = 0, inclinacion = 0, zoom, dur = 800 } = {}) {
    if (this.ml) this.ml.easeTo({ center: ll ? [ll[1], ll[0]] : undefined, bearing: rumbo, pitch: inclinacion, zoom: zoom != null ? zoom - 1 : undefined, duration: dur, essential: true });
    else if (this.lf && ll) this.lf.setView(ll, zoom || this.lf.getZoom());
  }
  rumbo() { return this.ml ? this.ml.getBearing() : 0; }
  edificios3d(on = true) {
    this.cuandoListo(() => {
      const m = this.ml; if (!m) return;
      try {
        if (!on) { if (m.getLayer('gea-3d')) m.removeLayer('gea-3d'); return; }
        if (m.getLayer('gea-3d')) return;
        const osc = oscuro();
        m.addLayer({ id: 'gea-3d', type: 'fill-extrusion', source: 'protomaps', 'source-layer': 'buildings', minzoom: 15,
          paint: { 'fill-extrusion-color': osc ? '#1e2737' : '#dcdfe6', 'fill-extrusion-height': ['coalesce', ['get', 'height'], 7], 'fill-extrusion-base': 0, 'fill-extrusion-opacity': osc ? .92 : .85 } });
      } catch {}
    });
  }
  getZoom() { return this.ml ? this.ml.getZoom() + 1 : this.lf ? this.lf.getZoom() : this.z; }
  setView(ll, z) {
    this.c = { lat: ll[0], lng: ll[1] }; if (z != null) this.z = z;
    if (this.ml) this.ml.easeTo({ center: [ll[1], ll[0]], zoom: (z != null ? z : this.getZoom()) - 1, duration: 450 });
    else if (this.lf) this.lf.setView(ll, z != null ? z : this.lf.getZoom());
    return this;
  }
  panTo(ll) { if (this.ml) this.ml.easeTo({ center: [ll[1], ll[0]], duration: 600 }); else if (this.lf) this.lf.panTo(ll); else this.c = { lat: ll[0], lng: ll[1] }; }
  // ¿el punto se ve en pantalla, dejando un margen (0.15 = 15 %) a los lados?
  contiene(ll, margen = .15) {
    let b;
    if (this.ml) { const x = this.ml.getBounds(); b = [x.getSouth(), x.getWest(), x.getNorth(), x.getEast()]; }
    else if (this.lf) { const x = this.lf.getBounds(); b = [x.getSouth(), x.getWest(), x.getNorth(), x.getEast()]; }
    else return true;
    const dy = (b[2] - b[0]) * margen, dx = (b[3] - b[1]) * margen;
    return ll[0] > b[0] + dy && ll[0] < b[2] - dy && ll[1] > b[1] + dx && ll[1] < b[3] - dx;
  }
  encuadrar(puntos, { arriba = 70, abajo = 70, lados = 48, zmax = 16 } = {}) {
    const p = puntos.filter(Boolean);
    if (!p.length) return;
    if (p.length === 1 || p.every(q => metros(q, p[0]) < 30)) return this.setView(p[0], Math.min(16, zmax));
    const s = Math.min(...p.map(q => q[0])), n = Math.max(...p.map(q => q[0])), w = Math.min(...p.map(q => q[1])), e = Math.max(...p.map(q => q[1]));
    this.c = { lat: (s + n) / 2, lng: (w + e) / 2 };
    if (this.ml) {
      const alto = this.div.clientHeight || 300, ancho = this.div.clientWidth || 300;
      const pad = { top: Math.min(arriba, alto / 4), bottom: Math.min(abajo, alto / 4), left: Math.min(lados, ancho / 4), right: Math.min(lados, ancho / 4) };
      this.ml.fitBounds([[w, s], [e, n]], { padding: pad, maxZoom: zmax - 1, duration: 500 });
    } else if (this.lf) this.lf.fitBounds([[s, w], [n, e]], { padding: [lados, arriba], maxZoom: zmax });
    else this.cola.push(() => this.encuadrar(p, { arriba, abajo, lados, zmax }));
  }
  invalidateSize() { try { this.ml && this.ml.resize(); this.lf && this.lf.invalidateSize(); } catch {} }
  marca(ll, html, { rotar = false, animar = false, z = 0 } = {}) { return new Marca(this, ll, html, rotar, animar, z); }
  linea(puntos, { color, ancho = 5, punteada = false, borde = true } = {}) { return new Linea(this, puntos, color, ancho, punteada, borde); }
  remove() { this.vivo = false; try { this.ml && this.ml.remove(); } catch {} try { this.lf && this.lf.remove(); } catch {} this.ml = this.lf = null; }
}

class Marca {
  constructor(mapa, ll, html, rotar, animar, z) {
    this.mapa = mapa; this.ll = ll; this.rotar = rotar; this.animar = animar;
    const el = this.el = document.createElement('div');
    el.className = 'marca-mapa'; el.innerHTML = html; el.style.zIndex = String(z);
    mapa.marcas.add(this);
    if (mapa.ml || mapa.lf) this.montar();
  }
  montar() {
    if (this.mk || !this.mapa.vivo) return;
    const ll = this.ll;
    if (this.mapa.ml) this.mk = new this.mapa.mlib.Marker({ element: this.el, anchor: 'center' }).setLngLat([ll[1], ll[0]]).addTo(this.mapa.ml);
    else if (this.mapa.lf) {
      const L = window.L;
      this.mk = L.marker(ll, { icon: L.divIcon({ className: '', html: '', iconSize: null }), interactive: false, zIndexOffset: Number(this.el.style.zIndex) * 100 }).addTo(this.mapa.lf);
      const caja = this.mk.getElement(); if (caja) { caja.style.cssText += ';width:0;height:0;overflow:visible'; caja.append(this.el); this.el.style.transform = 'translate(-50%,-50%)'; }
    }
  }
  poner(ll) { if (!this.mk) return; if (this.mapa.ml) this.mk.setLngLat([ll[1], ll[0]]); else this.mk.setLatLng(ll); }
  setLatLng(ll) {
    const antes = this.ll; this.ll = ll;
    if (!ll || !antes) { this.poner(ll); return this; }
    const d = metros(antes, ll);
    if (this.rotar && d > 3) {
      // íconos de vehículo vistos de lado: miran a la derecha y se voltean si avanzan hacia el oeste
      const rumbo = Math.atan2((ll[1] - antes[1]) * Math.cos(ll[0] * R), ll[0] - antes[0]) / R;
      this.el.classList.toggle('izq', rumbo < -5 && rumbo > -175);
      // vehículos vistos desde arriba: giran hacia donde avanzan (por el camino más corto, sin dar la vuelta entera)
      const prev = this.giro == null ? rumbo : this.giro;
      this.giro = prev + ((((rumbo - prev) % 360) + 540) % 360 - 180);
      this.el.style.setProperty('--rumbo', this.giro.toFixed(1) + 'deg');
    }
    cancelAnimationFrame(this.anim);
    if (!this.animar || d < 1 || d > 2000 || document.hidden) { this.poner(ll); return this; }
    const t0 = performance.now(), dur = Math.min(1600, 400 + d * 8);
    const paso = t => {
      const k = Math.min(1, (t - t0) / dur), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      this.poner([antes[0] + (ll[0] - antes[0]) * e, antes[1] + (ll[1] - antes[1]) * e]);
      if (k < 1) this.anim = requestAnimationFrame(paso);
    };
    this.anim = requestAnimationFrame(paso);
    return this;
  }
  getLatLng() { return this.ll; }
  remove() { cancelAnimationFrame(this.anim); this.mapa.marcas.delete(this); try { this.mk && this.mk.remove(); } catch {} this.mk = null; }
}

class Linea {
  constructor(mapa, puntos, color, ancho, punteada, borde) {
    this.mapa = mapa; this.p = puntos; this.id = 'gea-linea-' + (++nLinea);
    this.color = color || '#e2302a'; this.ancho = ancho; this.punteada = punteada; this.borde = borde && !punteada;
    mapa.lineas.add(this);
    mapa.cuandoListo(() => this.montar());
  }
  geo() { return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: this.p.map(q => [q[1], q[0]]) } }; }
  montar() {
    const mp = this.mapa;
    if (!mp.vivo || this.quitada) return;
    if (mp.ml) {
      const m = mp.ml;
      m.addSource(this.id, { type: 'geojson', data: this.geo() });
      if (this.borde) m.addLayer({ id: this.id + '-b', type: 'line', source: this.id, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': oscuro() ? '#3b0b09' : '#ffffff', 'line-width': this.ancho + 5, 'line-opacity': .95 } });
      m.addLayer({ id: this.id, type: 'line', source: this.id, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': this.color, 'line-width': this.ancho, 'line-opacity': this.punteada ? .75 : .95, ...(this.punteada ? { 'line-dasharray': [1.2, 1.6] } : {}) } });
    } else if (mp.lf) this.capa = window.L.polyline(this.p, { color: this.color, weight: this.ancho, opacity: .9, dashArray: this.punteada ? '6 8' : null }).addTo(mp.lf);
  }
  setLatLngs(puntos) {
    this.p = puntos;
    const mp = this.mapa;
    try { if (mp.ml && mp.listo && mp.ml.getSource(this.id)) mp.ml.getSource(this.id).setData(this.geo()); else if (this.capa) this.capa.setLatLngs(puntos); } catch {}
    return this;
  }
  remove() {
    this.quitada = true; const mp = this.mapa; mp.lineas.delete(this);
    try { if (mp.ml && mp.ml.getLayer(this.id)) { mp.ml.removeLayer(this.id); if (mp.ml.getLayer(this.id + '-b')) mp.ml.removeLayer(this.id + '-b'); mp.ml.removeSource(this.id); } } catch {}
    try { this.capa && this.capa.remove(); } catch {}
  }
}

function crear(caja, { centro, zoom = 15 } = {}) {
  const div = document.createElement('div'); div.style.cssText = 'position:absolute;inset:0'; caja.prepend(div);
  const mp = new Mapa(div, centro, zoom);
  if (location.hostname === '127.0.0.1') (window.__mapas = window.__mapas || []).push(mp);   // solo pruebas locales
  return mp;
}

/* ---------- buscador y direcciones ---------- */
const normal = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
let datosL = null;
function lugares() {
  if (!datosL) datosL = fetch(URLS.lugares).then(r => { if (!r.ok) throw new Error('lugares'); return r.json(); }).then(d => {
    d.norm = d.lugares.map(l => normal(l[0]));
    const [x0, y0] = d.origen, e = d.esc;
    d.segs = d.tramos.map(t => { const pts = []; for (let i = 1; i < t.length; i += 2) pts.push([y0 + t[i + 1] * e, x0 + t[i] * e]); return { n: d.calles[t[0]], pts }; });
    d.polis = d.municipios.map(m => ({ n: m.n, anillos: m.p.map(a => { const pts = []; for (let i = 0; i < a.length; i += 2) pts.push([y0 + a[i + 1] * e, x0 + a[i] * e]); return pts; }) }));
    return d;
  });
  datosL.catch(() => { datosL = null; });
  return datosL;
}
async function buscar(q, cerca) {
  const d = await lugares(), pal = normal(q).split(' ').filter(Boolean);
  if (!pal.length) return [];
  const exacto = pal.join(' '), res = [];
  for (let i = 0; i < d.norm.length; i++) {
    const n = d.norm[i]; let p = 0, ok = true;
    for (const w of pal) { const k = n.indexOf(w); if (k < 0) { ok = false; break; } p += k === 0 || n[k - 1] === ' ' ? 3 : 1; }
    if (!ok) continue;
    const l = d.lugares[i], km = cerca ? metros(cerca, [l[2], l[3]]) / 1000 : 0;
    p += d.pesos[l[1]] * .6 - Math.min(km, 60) * .22 + (n === exacto ? 5 : n.startsWith(exacto) ? 2 : 0) + (n === exacto && d.pesos[l[1]] >= 8 ? 9 : 0);   // una cabecera escrita completa va primero
    res.push([p, l]);
  }
  res.sort((a, b) => b[0] - a[0]);
  const vistos = new Set(), out = [];
  for (const [, l] of res) {
    const k = normal(l[0]) + '|' + l[4];
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push({ txt: l[0], sub: `${d.tipos[l[1]]} · ${d.munis[l[4]]}`, lat: l[2], lng: l[3] });
    if (out.length >= 8) break;
  }
  return out;
}
function distSegmento(p, a, b) {   // metros de p al segmento ab (puntos [lat, lng])
  const c = Math.cos(p[0] * R), ax = (a[1] - p[1]) * 111320 * c, ay = (a[0] - p[0]) * 110574, bx = (b[1] - p[1]) * 111320 * c, by = (b[0] - p[0]) * 110574;
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}
function enPoligono(p, anillo) {
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [yi, xi] = anillo[i], [yj, xj] = anillo[j];
    if ((yi > p[0]) !== (yj > p[0]) && p[1] < (xj - xi) * (p[0] - yi) / ((yj - yi) || 1e-12) + xi) dentro = !dentro;
  }
  return dentro;
}
const ZONAS = { Colonia: 700, Barrio: 700, Zona: 900, Residencial: 500, Caserío: 1500, Aldea: 2500, Finca: 900 };
async function direccion(lat, lng) {
  const d = await lugares(), p = [lat, lng];
  let calle = null, dc = 45;
  for (const s of d.segs) for (let i = 0; i < s.pts.length - 1; i++) { const x = distSegmento(p, s.pts[i], s.pts[i + 1]); if (x < dc) { dc = x; calle = s.n; } }
  let lugar = null, dl = 90, zona = null, dz = Infinity, cab = null, dcab = Infinity;
  for (const l of d.lugares) {
    if (Math.abs(l[2] - lat) > .03 || Math.abs(l[3] - lng) > .03) { if (d.tipos[l[1]] === 'Ciudad' || d.tipos[l[1]] === 'Municipio') { const x = metros(p, [l[2], l[3]]); if (x < dcab) { dcab = x; cab = l[0]; } } continue; }
    const t = d.tipos[l[1]], x = metros(p, [l[2], l[3]]);
    if (t === 'Ciudad' || t === 'Municipio') { if (x < dcab) { dcab = x; cab = l[0]; } continue; }
    if (ZONAS[t]) { if (x < ZONAS[t] && x < dz) { dz = x; zona = l[0]; } continue; }
    if (t === 'Calle') continue;
    if (x < dl) { dl = x; lugar = l[0]; }
  }
  let muni = null;
  for (const m of d.polis) if (m.anillos.some(a => enPoligono(p, a))) { muni = m.n; break; }
  muni = muni || cab || 'Retalhuleu';
  const partes = [];
  if (lugar && dl < 25) partes.push(lugar);
  else if (calle) partes.push(calle);
  else if (lugar) partes.push('Cerca de ' + lugar);
  if (zona && !partes.some(x => normal(x).includes(normal(zona)))) partes.push(zona);
  if (!partes.length) partes.push(muni);
  else if (!partes.some(x => normal(x).includes(normal(muni)))) partes.push(muni);
  return partes.join(', ').slice(0, 110);
}

/* ---------- rutas por calles (A* sobre la red de mapa/rutas.bin.gz) ---------- */
let redP = null;
function red() {
  if (!redP) redP = (async () => {
    const r = await fetch(URLS.rutas);
    if (!r.ok) throw new Error('rutas');
    let buf = await r.arrayBuffer();
    const b0 = new Uint8Array(buf, 0, 2);
    if (b0[0] === 0x1f && b0[1] === 0x8b) {
      if (typeof DecompressionStream !== 'function') throw new Error('sin descompresor');
      buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }
    const dv = new DataView(buf);
    if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'GEAR') throw new Error('red inválida');
    const V = dv.getUint32(8, true), E = dv.getUint32(12, true), G = dv.getUint32(16, true), A = dv.getUint32(20, true), ancho = dv.getUint32(24, true);
    const x0 = dv.getFloat64(28, true), y0 = dv.getFloat64(36, true), esc = 3e-5;
    let o = 48;
    const tomar = (T, n) => { const a = new T(buf, o, n); o += a.byteLength; o += (4 - o % 4) % 4; return a; };
    const g = {
      V, E, x0, y0, esc,
      vx: tomar(Uint16Array, V), vy: tomar(Uint16Array, V), ea: tomar(Uint32Array, E), eb: tomar(Uint32Array, E),
      ed: tomar(Uint16Array, E), et: tomar(Uint16Array, E), ef: tomar(Uint8Array, E), off: tomar(Uint32Array, V + 1),
      ady: tomar(ancho ? Uint32Array : Uint16Array, A), goff: tomar(Uint32Array, E + 1), geo: tomar(Uint16Array, 2 * G)
    };
    // cuadrícula para encontrar rápido el tramo de calle más cercano a un punto
    g.celda = .005; g.cols = Math.ceil((AREA[1][0] - AREA[0][0]) / g.celda) + 1;
    g.grid = new Map();
    for (let e = 0; e < E; e++) {
      const pts = puntosTramo(g, e);
      let s = 90, n = -90, w = 180, ee = -180;
      for (const q of pts) { if (q[0] < s) s = q[0]; if (q[0] > n) n = q[0]; if (q[1] < w) w = q[1]; if (q[1] > ee) ee = q[1]; }
      const c0 = Math.floor((w - AREA[0][0]) / g.celda), c1 = Math.floor((ee - AREA[0][0]) / g.celda), f0 = Math.floor((s - AREA[0][1]) / g.celda), f1 = Math.floor((n - AREA[0][1]) / g.celda);
      for (let f = f0; f <= f1; f++) for (let c = c0; c <= c1; c++) { const k = f * g.cols + c; const l = g.grid.get(k); if (l) l.push(e); else g.grid.set(k, [e]); }
    }
    return g;
  })();
  redP.catch(() => { redP = null; });
  return redP;
}
const vertice = (g, v) => [g.y0 + g.vy[v] * g.esc, g.x0 + g.vx[v] * g.esc];
function puntosTramo(g, e) {
  const pts = [vertice(g, g.ea[e])];
  for (let i = g.goff[e]; i < g.goff[e + 1]; i++) pts.push([g.y0 + g.geo[2 * i + 1] * g.esc, g.x0 + g.geo[2 * i] * g.esc]);
  pts.push(vertice(g, g.eb[e]));
  return pts;
}
function acercar(g, p) {
  const c = Math.floor((p[1] - AREA[0][0]) / g.celda), f = Math.floor((p[0] - AREA[0][1]) / g.celda);
  let mejor = null;
  for (let radio = 1; radio <= 4 && !mejor; radio += 3) {
    const vistos = new Set();
    for (let df = -radio; df <= radio; df++) for (let dc = -radio; dc <= radio; dc++) {
      const l = g.grid.get((f + df) * g.cols + (c + dc)); if (!l) continue;
      for (const e of l) {
        if (vistos.has(e)) continue; vistos.add(e);
        const pts = puntosTramo(g, e), cos = Math.cos(p[0] * R);
        let acum = 0;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1];
          const ax = (a[1] - p[1]) * 111320 * cos, ay = (a[0] - p[0]) * 110574, bx = (b[1] - p[1]) * 111320 * cos, by = (b[0] - p[0]) * 110574;
          const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, lseg = Math.sqrt(L2);
          const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
          const dist = Math.hypot(ax + t * dx, ay + t * dy);
          if (!mejor || dist < mejor.dist) mejor = { e, i, t, dist, antes: acum + t * lseg, punto: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] };
          acum += lseg;
        }
        if (mejor && mejor.e === e) mejor.total = acum;
      }
    }
  }
  if (!mejor || mejor.dist > 1500) return null;
  if (mejor.total == null) { const pts = puntosTramo(g, mejor.e); mejor.total = 0; for (let i = 0; i < pts.length - 1; i++) mejor.total += metros(pts[i], pts[i + 1]); }
  mejor.r = mejor.total ? Math.min(1, Math.max(0, mejor.antes / mejor.total)) : 0;   // fracción del tramo desde su vértice a
  return mejor;
}
// cola de prioridad simple (montículo binario)
class Monticulo {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(k, v) { const K = this.k, A = this.v; let i = K.length; K.push(k); A.push(v); while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; A[i] = A[p]; i = p; } K[i] = k; A[i] = v; }
  pop() {
    const K = this.k, A = this.v, top = A[0], k = K.pop(), v = A.pop(), n = K.length;
    if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; A[i] = A[c]; i = c; } K[i] = k; A[i] = v; }
    return top;
  }
}
async function ruta(a, b, opc = {}) {
  const g = await red(), penal = opc.penal || null;
  const s = acercar(g, a), t = acercar(g, b);
  if (!s || !t) return null;
  const VMAX = 75 / 3.6;   // m/s, para la estimación (A*)
  const h = v => metros(vertice(g, v), t.punto) / VMAX * 10;
  const dist = new Float64Array(g.V).fill(Infinity), prev = new Int32Array(g.V).fill(-1), cerrado = new Uint8Array(g.V);
  const cola = new Monticulo();
  const es = s.e, et_ = t.e;
  const ini = (v, costo) => { if (costo < dist[v]) { dist[v] = costo; prev[v] = -2; cola.push(costo + h(v), v); } };
  if (g.ef[es] & 2) ini(g.ea[es], g.et[es] * s.r);         // del punto hacia el vértice a (sentido b→a)
  if (g.ef[es] & 1) ini(g.eb[es], g.et[es] * (1 - s.r));   // del punto hacia el vértice b (sentido a→b)
  let mejor = Infinity, fin = null;
  if (es === et_) {
    if (t.r >= s.r && (g.ef[es] & 1)) { mejor = g.et[es] * (t.r - s.r); fin = { directo: true }; }
    else if (t.r < s.r && (g.ef[es] & 2)) { mejor = g.et[es] * (s.r - t.r); fin = { directo: true }; }
  }
  const llegar = v => {
    if (v === g.ea[et_] && (g.ef[et_] & 1)) { const c = dist[v] + g.et[et_] * t.r; if (c < mejor) { mejor = c; fin = { v, desde: 'a' }; } }
    if (v === g.eb[et_] && (g.ef[et_] & 2)) { const c = dist[v] + g.et[et_] * (1 - t.r); if (c < mejor) { mejor = c; fin = { v, desde: 'b' }; } }
  };
  let pasos = 0;
  while (cola.size) {
    const v = cola.pop();
    if (cerrado[v]) continue;
    cerrado[v] = 1;
    if (dist[v] + h(v) >= mejor) break;
    llegar(v);
    if (++pasos > 400000) break;
    for (let i = g.off[v]; i < g.off[v + 1]; i++) {
      const e = g.ady[i], w = g.ea[e] === v ? g.eb[e] : g.ea[e], c = dist[v] + g.et[e] * (penal && penal.has(e) ? penal.get(e) : 1);
      if (c < dist[w]) { dist[w] = c; prev[w] = e; cola.push(c + h(w), w); }
    }
  }
  if (!fin) return null;
  // armar la línea y la distancia
  const linea = [], add = pts => { for (const q of pts) { const u = linea[linea.length - 1]; if (!u || u[0] !== q[0] || u[1] !== q[1]) linea.push(q); } };
  let m = 0, seg = 0;
  const ejes = [es], ptsS = puntosTramo(g, es);
  if (fin.directo) {
    add([a, s.punto]);
    if (t.r >= s.r) add(ptsS.slice(s.i + 1, t.i + 1)); else add(ptsS.slice(t.i + 1, s.i + 1).reverse());
    add([t.punto, b]);
    m = g.ed[es] * Math.abs(t.r - s.r);
  } else {
    const tramos = [];
    let v = fin.v;
    while (prev[v] >= 0) { const e = prev[v]; tramos.push([e, v]); v = g.ea[e] === v ? g.eb[e] : g.ea[e]; }
    tramos.reverse();
    add([a, s.punto]);
    if (v === g.ea[es]) { add(ptsS.slice(0, s.i + 1).reverse()); m += g.ed[es] * s.r; } else { add(ptsS.slice(s.i + 1)); m += g.ed[es] * (1 - s.r); }
    for (const [e, hacia] of tramos) { const pts = puntosTramo(g, e); add(g.eb[e] === hacia ? pts : pts.reverse()); m += g.ed[e]; seg += g.et[e]; ejes.push(e); }
    ejes.push(et_);
    const ptsT = puntosTramo(g, et_);
    if (fin.desde === 'a') { add(ptsT.slice(0, t.i + 1)); m += g.ed[et_] * t.r; } else { add(ptsT.slice(t.i + 1).reverse()); m += g.ed[et_] * (1 - t.r); }
    add([t.punto, b]);
  }
  // con penalizaciones (rutas alternas) el tiempo se vuelve a sumar con el costo real de cada calle
  return { km: m / 1000, min: penal ? estimarMin(g, ejes, s, t, es, et_, fin) : mejor / 600, linea, ejes };
}
function estimarMin(g, ejes, s, t, es, et_, fin) {
  let c = 0; for (let i = 1; i < ejes.length - 1; i++) c += g.et[ejes[i]];
  c += g.et[es] * (fin.directo ? Math.abs(t.r - s.r) : .5) + (fin.directo ? 0 : g.et[et_] * .5);
  return c / 600;
}
// hasta 3 rutas distintas: la más rápida y alternas que no repitan más del 70 % de sus calles ni tarden mucho más
async function rutas(a, b, max = 3) {
  const base = await ruta(a, b); if (!base) return [];
  const out = [base], penal = new Map();
  for (let k = 0; k < 4 && out.length < max; k++) {
    for (const r of out) for (const e of r.ejes) penal.set(e, (penal.get(e) || 1) * 1.6);
    const r = await ruta(a, b, { penal });
    if (!r) break;
    const usados = new Set(r.ejes), comun = out.map(x => x.ejes.filter(e => usados.has(e)).length / Math.max(1, Math.min(x.ejes.length, r.ejes.length)));
    if (Math.max(...comun) > .7 || r.min > base.min * 1.45 + 2) continue;
    out.push(r);
  }
  return out;
}
// nombre de la calle más cercana (para las indicaciones de navegación)
async function calle(lat, lng, maxM = 30) {
  const d = await lugares(), p = [lat, lng];
  let n = null, dm = maxM;
  for (const sg of d.segs) for (let i = 0; i < sg.pts.length - 1; i++) { const x = distSegmento(p, sg.pts[i], sg.pts[i + 1]); if (x < dm) { dm = x; n = sg.n; } }
  return n;
}

window.GEAmapa = { crear, buscar, direccion, ruta, rutas, calle, precargar, metros, red, lugares };
})();

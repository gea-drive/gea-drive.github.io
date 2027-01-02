// GEAdrive · panel de administración (va en su propio archivo para que la política de seguridad de la página no permita código en línea)
(() => {
'use strict';
const API = String((window.GEA_DRIVE || {}).api || '').replace(/\/+$/, '');
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const q = n => { const x = Math.round((n || 0) * 100) / 100; return (x < 0 ? '-Q' : 'Q') + Math.abs(x).toLocaleString('es-GT', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); };
const fecha = ts => ts ? new Date(ts).toLocaleString('es-GT', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—';
const dia = ts => ts ? new Date(ts).toLocaleDateString('es-GT', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const tel = t => t ? `${String(t).slice(0, 4)}-${String(t).slice(4)}` : '';
const wa = (t, txt) => `https://wa.me/502${t}${txt ? '?text=' + encodeURIComponent(txt) : ''}`;
const leer = () => { try { return localStorage.getItem('geadrive.admin'); } catch { return null; } };
const guardar = v => { try { v ? localStorage.setItem('geadrive.admin', v) : localStorage.removeItem('geadrive.admin'); } catch {} };
let token = leer(), timer = null, mapaVivo = null;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3500); }
async function api(metodo, ruta, cuerpo) {
  const h = { 'Content-Type': 'application/json' }; if (token) h.Authorization = 'Bearer ' + token;
  let r; try { r = await fetch(API + ruta, { method: metodo, headers: h, body: cuerpo ? JSON.stringify(cuerpo) : undefined }); } catch { throw new Error('Sin conexión con el servidor.'); }
  let j = {}; try { j = await r.json(); } catch {}
  if (r.status === 401 && j.codigo === 'sesion') { token = null; guardar(null); login(); throw new Error('Sesión terminada.'); }
  if (!r.ok || j.ok === false) throw new Error(j.error || 'Error del servidor.');
  return j;
}
const EST = { completado: ['Completado', 'v'], cancelado: ['Cancelado', 'r'], sin_piloto: ['Sin piloto', 'g'], buscando: ['Buscando', 'a'], aceptado: ['Aceptado', 'a'], llego: ['Piloto llegó', 'a'], en_viaje: ['En viaje', 'a'] };
const EP = { activo: ['Activo', 'v'], pendiente: ['Por revisar', 'a'], suspendido: ['Suspendido', 'r'], rechazado: ['Rechazado', 'r'] };
const TIPO = { moto: 'Moto', mototaxi: 'Mototaxi', auto: 'Auto' };
const DOCS = { dpi: 'DPI', licencia: 'Licencia', tarjeta: 'Tarjeta de circulación', vehiculo: 'Vehículo revisado' };
const ACTIVOS = ['buscando', 'aceptado', 'llego', 'en_viaje'];
const chip = (m, k) => { const [t, c] = m[k] || [k, 'g']; return `<span class="est ${c}">${t}</span>`; };
const pl = (n, s, p = s + 's') => `${n} ${n === 1 ? s : p}`;
const confirmar = m => { try { return confirm(m); } catch { return true; } };
const cargando = () => { $('#m').innerHTML = '<div class="cargando" style="padding:60px"><i></i></div>'; };
const falloEn = e => { $('#m').innerHTML = `<div class="error">${esc(e.message)}</div>`; };
async function accion(btn, fn) { if (btn) btn.disabled = true; try { await fn(); } catch (e) { toast(e.message); } finally { if (btn && btn.isConnected) btn.disabled = false; } }

/* ---------- ventana emergente ---------- */
function modal(titulo, html, ancho) {
  const caja = document.createElement('div'); caja.className = 'modal' + (ancho ? ' ancho' : '');
  caja.innerHTML = `<div role="dialog" aria-modal="true"><header><b>${esc(titulo)}</b><button aria-label="Cerrar">×</button></header>${html}</div>`;
  document.body.append(caja);
  const tecla = e => { if (e.key === 'Escape') cerrar(); };
  const cerrar = () => { if (caja.mapa) { try { caja.mapa.remove(); } catch {} } caja.remove(); document.removeEventListener('keydown', tecla); };
  document.addEventListener('keydown', tecla);
  caja.onclick = e => { if (e.target === caja) cerrar(); };
  caja.querySelector('header button').onclick = cerrar;
  caja.cerrar = cerrar;
  return caja;
}

/* ---------- entrada ---------- */
function login() {
  clearInterval(timer);
  app.innerHTML = `<form class="login col" id="f"><img src="../emblema.webp" alt="" width="80" style="margin:0 auto"><h1 style="text-align:center;font-size:24px">Administración <span style="color:var(--rojo2)">GEAdrive</span></h1>
    ${API ? '' : '<div class="error">Falta conectar el servidor en config.js.</div>'}
    <label class="l" for="c">Clave de administración</label><input class="inp" id="c" type="password" autocomplete="current-password">
    <div id="err"></div><button class="btn rojo" id="ok">Entrar</button><button type="button" class="btn borde" id="olv">Olvidé mi clave</button></form>`;
  $('#olv').onclick = olvide;
  $('#f').onsubmit = async e => { e.preventDefault(); try { const j = await api('POST', '/api/admin/entrar', { clave: $('#c').value }); token = j.token; guardar(token); panel(); } catch (er) { $('#err').innerHTML = `<div class="error">${esc(er.message)}</div>`; } };
}

function olvide() {
  app.innerHTML = `<form class="login col" id="f" novalidate><h1 style="text-align:center;font-size:22px">Olvidé mi clave</h1>
    <p id="txt" style="text-align:center">Le enviaremos un código de 6 números al correo de soporte de GEAdrive.</p>
    <div id="paso" class="col" hidden>
      <label class="l" for="cod">Código del correo</label><input class="inp" id="cod" inputmode="numeric" autocomplete="one-time-code" maxlength="6">
      <label class="l" for="n1">Clave nueva (mínimo 10 caracteres)</label><input class="inp" id="n1" type="password" autocomplete="new-password">
      <label class="l" for="n2">Repita la clave nueva</label><input class="inp" id="n2" type="password" autocomplete="new-password">
    </div>
    <div id="err"></div><button class="btn rojo" id="ok">Enviar código</button><button type="button" class="btn borde" id="vol">Volver</button></form>`;
  let enviado = false;
  const error = t => { $('#err').innerHTML = `<div class="error">${esc(t)}</div>`; };
  $('#vol').onclick = login;
  $('#f').onsubmit = async e => {
    e.preventDefault(); $('#err').innerHTML = '';
    if (enviado && $('#n1').value !== $('#n2').value) return error('Las dos claves no son iguales.');
    $('#ok').disabled = true;
    try {
      if (!enviado) {
        const j = await api('POST', '/api/admin/olvide', {});
        enviado = true; $('#paso').hidden = false; $('#ok').textContent = 'Guardar clave nueva';
        $('#txt').textContent = `Enviamos el código a ${j.destino}. Vence en 10 minutos. Revise también Spam.`;
      } else {
        await api('POST', '/api/admin/clave-nueva', { codigo: $('#cod').value, clave: $('#n1').value });
        login(); $('#err').innerHTML = '<p style="text-align:center">Clave cambiada. Entre con la clave nueva.</p>';
      }
    } catch (er) { error(er.message); }
    const b = $('#ok'); if (b) b.disabled = false;
  };
}

/* ---------- estructura y pestañas ---------- */
const PEST = [['resumen', 'Resumen'], ['uso', 'Instalaciones'], ['envivo', 'En vivo'], ['incidentes', 'Incidentes'], ['pilotos', 'Pilotos'], ['pasajeros', 'Pasajeros'], ['viajes', 'Viajes'], ['comisiones', 'Saldos'], ['finanzas', 'Finanzas'], ['comentarios', 'Comentarios'], ['seguridad', 'Registro facial'], ['auditoria', 'Auditoría'], ['errores', 'Errores'], ['ajustes', 'Ajustes'], ['control', 'Control']];
const VISTAS = {};
let pendientes = 0, comNuevos = 0, incAbiertos = 0, incCriticos = 0, recPend = 0;
function panel() {
  app.innerHTML = `<header class="adm-cab"><img src="../emblema.webp" alt=""><h1>GEA<span>drive</span> · Administración</h1><button id="avi" hidden>Activar avisos</button><button id="ref">Actualizar</button><button id="salir">Salir</button></header>
    <nav class="pest" id="pest" aria-label="Secciones"></nav><main id="m"></main>`;
  $('#salir').onclick = () => { api('POST', '/api/salir').catch(() => {}); token = null; guardar(null); login(); };
  $('#ref').onclick = () => mostrar();
  avisosPanel();
  mostrar();
}
/* ---------- avisos al administrador (nuevos pilotos por revisar) ---------- */
function avisosPanel() {
  const b = $('#avi');
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) || location.protocol !== 'https:') return;
  const suscribir = async pedir => {
    let p = Notification.permission;
    if (p === 'default' && pedir) p = await Notification.requestPermission();
    if (p !== 'granted') return p;
    const reg = await (await navigator.serviceWorker.getRegistration('../') || await navigator.serviceWorker.register('../sw.js', { scope: '../' }), navigator.serviceWorker.ready);
    let sub = await reg.pushManager.getSubscription();
    if (!sub) { const { clave } = await api('GET', '/api/push/clave'); let x = clave.replace(/-/g, '+').replace(/_/g, '/'); x += '='.repeat((4 - x.length % 4) % 4); sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(x), c => c.charCodeAt(0)) }); }
    await api('POST', '/api/push/suscribir', sub.toJSON());
    return 'granted';
  };
  if (Notification.permission === 'granted') { suscribir(false).catch(() => {}); b.hidden = false; b.textContent = 'Probar aviso'; }
  else if (Notification.permission === 'default') b.hidden = false;
  b.onclick = () => accion(b, async () => {
    const r = await suscribir(true);
    if (r !== 'granted') { toast('Los avisos quedaron bloqueados en este navegador.'); b.hidden = true; return; }
    b.textContent = 'Probar aviso';
    const j = await api('POST', '/api/push/prueba'); toast(j.enviados ? 'Aviso de prueba enviado.' : 'No se pudo entregar el aviso de prueba.');
  });
}
const actual = () => { const h = location.hash.slice(1); return PEST.some(p => p[0] === h) ? h : 'resumen'; };
function pintarPest() { const a = actual(); $('#pest').innerHTML = PEST.map(([k, n]) => `<a href="#${k}" class="${k === a ? 'on' : ''}">${n}${k === 'pilotos' && pendientes ? `<i>${pendientes}</i>` : ''}${k === 'comentarios' && comNuevos ? `<i>${comNuevos}</i>` : ''}${k === 'incidentes' && incAbiertos ? `<i class="${incCriticos ? 'urg' : ''}">${incAbiertos}</i>` : ''}${k === 'comisiones' && recPend ? `<i>${recPend}</i>` : ''}</a>`).join(''); }
function mostrar() {
  if (!token || !$('#m')) return;
  clearInterval(timer); timer = null;
  if (mapaVivo) { try { mapaVivo.remove(); } catch {} mapaVivo = null; }
  pintarPest();
  const a = $('#pest a.on'); if (a) a.scrollIntoView({ inline: 'center', block: 'nearest' });
  cargando();
  VISTAS[actual()]();
}
window.addEventListener('hashchange', mostrar);
const cada = (ms, fn) => { clearInterval(timer); timer = setInterval(() => { if (!document.hidden) fn(); }, ms); };

/* ---------- resumen ---------- */
function serieSvg(s) {
  const W = 720, H = 170, x0 = 30, y0 = 18, ab = H - 36, max = Math.max(1, ...s.map(d => d.viajes)), bw = (W - x0 - 10) / s.length;
  const barras = s.map((d, i) => { const h = Math.round(d.viajes / max * ab), x = x0 + i * bw + 4, y = y0 + ab - h, f = new Date(d.dia + 6 * 3600e3);
    return `<rect x="${x}" y="${y}" width="${bw - 8}" height="${Math.max(h, 2)}" rx="4" fill="${i === s.length - 1 ? '#D73A2E' : '#3A3E44'}"><title>${d.viajes} viajes · ${q(d.cobrado)}</title></rect>
      ${d.viajes ? `<text x="${x + (bw - 8) / 2}" y="${y - 5}" text-anchor="middle" font-size="11" fill="#B9C0C7">${d.viajes}</text>` : ''}
      <text x="${x + (bw - 8) / 2}" y="${H - 4}" text-anchor="middle" font-size="10.5" fill="#8C959F">${f.getUTCDate()}/${f.getUTCMonth() + 1}</text>`; }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Viajes completados por día, últimos 14 días">${barras}<line x1="${x0}" x2="${W - 6}" y1="${y0 + ab}" y2="${y0 + ab}" stroke="#2A2D31"/></svg>`;
}
VISTAS.resumen = async function resumen(silencio) {
  let R; try { R = await api('GET', '/api/admin/resumen'); } catch (e) { return silencio || falloEn(e); }
  if (actual() !== 'resumen') return;
  pendientes = R.pilotos.pendientes; api('GET', '/api/admin/comentarios').then(c => { comNuevos = c.nuevos; pintarPest(); }).catch(() => {});
  const at = R.atender || {}; incAbiertos = at.incidentes || 0; incCriticos = at.criticos || 0; recPend = at.recargas || 0; pintarPest();
  const rep = R.pasajeros_que_repiten, pctRep = rep.total ? Math.round(rep.repiten / rep.total * 100) : 0;
  const tarea = (h, n, t, sub, urg) => `<a class="tarea ${n ? (urg ? 'urg' : 'pend') : ''}" href="#${h}"><b>${n}</b><span>${t}</span><small>${sub}</small></a>`;
  $('#m').innerHTML = `
    <div class="tareas">${tarea('incidentes', at.incidentes || 0, 'Incidentes abiertos', at.criticos ? `${at.criticos} crítico${at.criticos > 1 ? 's' : ''} sin atender` : 'Reportes de seguridad', at.criticos)}${tarea('pilotos', at.docs || 0, 'Pilotos con documentos por revisar', `${R.pilotos.pendientes} registro${R.pilotos.pendientes === 1 ? '' : 's'} nuevo${R.pilotos.pendientes === 1 ? '' : 's'}`)}${tarea('comisiones', at.recargas || 0, 'Recargas por confirmar', at.recargas ? q(at.recargas_monto) + ' reportados' : 'Saldo prepago')}</div>
    <div class="kp">
      <div><small>Viajes completados hoy</small><b>${R.hoy.completados}</b><em>${R.hoy.pedidos} pedidos · ${R.hoy.sin_piloto} sin piloto</em></div>
      <div><small>Cobrado por pilotos hoy</small><b>${q(R.hoy.cobrado)}</b><em>Semana: ${q(R.semana.cobrado)}</em></div>
      <div><small>Comisión GEA (${R.comision_pct} %) hoy</small><b>${q(R.hoy.comision)}</b><em>Semana: ${q(R.semana.comision)}</em></div>
      <div class="${R.comision_por_cobrar > 0 ? 'alerta' : ''}"><small>Comisión por cobrar</small><b>${q(R.comision_por_cobrar)}</b><em><a href="#comisiones" style="color:inherit">Ver pilotos</a></em></div>
      <div><small>Pilotos conectados</small><b>${R.pilotos.conectados} / ${R.pilotos.activos}</b><em style="color:${R.pilotos.pendientes ? '#f1c25a' : ''}">${R.pilotos.pendientes} por revisar</em></div>
      <div><small>Viajes en curso ahora</small><b>${R.en_curso}</b><em><a href="#envivo" style="color:inherit">Ver en el mapa</a></em></div>
      <div><small>Pasajeros registrados</small><b>${R.pasajeros}</b><em>${pctRep} % repite (${rep.repiten} de ${rep.total})</em></div>
      <div><small>Espera promedio del piloto</small><b>${R.espera_min != null ? R.espera_min + ' min' : '—'}</b><em>Últimos 7 días · ${pl(R.semana.completados, 'viaje')}</em></div>
    </div>
    <div class="caja serie"><h2>Viajes completados · últimos 14 días</h2>${serieSvg(R.serie)}</div>`;
  if (!timer) cada(20000, () => resumen(true));
};

/* ---------- instalaciones y uso ---------- */
VISTAS.uso = async function uso() {
  let U; try { U = await api('GET', '/api/admin/uso'); } catch (e) { return falloEn(e); }
  if (actual() !== 'uso') return;
  const ROL = [['pasajero', 'Pasajeros'], ['piloto', 'Pilotos'], ['sin_cuenta', 'Sin cuenta todavía']];
  const ORI = [['play', 'Google Play'], ['apk', 'APK directo'], ['iphone', 'iPhone (pantalla de inicio)'], ['pwa', 'Instalada desde el navegador'], ['web', 'Solo página web (sin instalar)']];
  const suma = (f, k) => U.grupos.filter(f).reduce((n, g) => n + (g[k] || 0), 0);
  const inst = g => g.origen !== 'web';
  const fila = (nombre, f) => `<tr><td>${nombre}</td>${['total', 'hoy', 'semana', 'act_hoy', 'act_semana', 'act_mes'].map(k => `<td>${suma(f, k)}</td>`).join('')}</tr>`;
  const tabla = (titulo, filas) => `<div class="caja"><h2>${titulo}</h2><div class="tabla"><table><thead><tr><th></th><th>Total</th><th>Nuevas hoy</th><th>Nuevas 7 días</th><th>Activas hoy</th><th>Activas 7 días</th><th>Activas 30 días</th></tr></thead><tbody>${filas}</tbody></table></div></div>`;
  const max = Math.max(1, ...U.serie.map(d => d.equipos));
  const C = U.consumo || { limite: 100000, serie: [] };
  const hoyC = C.serie.length ? C.serie[C.serie.length - 1].n : 0, pico = Math.max(0, ...C.serie.map(d => d.n)), pct = Math.round(pico / C.limite * 100);
  const estadoC = pct >= 80 ? 'Urge pasar al plan de pago' : pct >= 50 ? 'Conviene preparar el plan de pago' : 'Con holgura';
  const cajaC = `<div class="caja"><h2>Consumo del servidor (plan gratuito)</h2>
    <div class="kp"><div><small>Solicitudes hoy</small><b>${hoyC.toLocaleString('es-GT')}</b><em>de ${C.limite.toLocaleString('es-GT')} al día</em></div>
    <div class="${pct >= 80 ? 'alerta' : ''}"><small>Día de mayor consumo · 14 días</small><b>${pct} %</b><em>${estadoC}</em></div></div>
    <div class="tabla"><table><tbody>${C.serie.slice().reverse().map(d => `<tr><td style="width:56px">${Number(d.dia.slice(8))}/${Number(d.dia.slice(5, 7))}</td><td><span style="display:inline-block;height:10px;border-radius:5px;background:var(--rojo2);width:${Math.min(70, Math.round(d.n / C.limite * 70))}%"></span> ${d.n.toLocaleString('es-GT')}</td></tr>`).join('')}</tbody></table></div>
    <p class="mut peq">Cifras aproximadas, contadas desde que se activó el medidor. El día del plan reinicia a las 6:00 p. m. No incluye la revisión automática de cada minuto (1,440 al día) ni los mensajes del mapa en vivo.</p></div>`;
  $('#m').innerHTML = `
    ${cajaC}
    <div class="kp">
      <div><small>Instalaciones</small><b>${suma(inst, 'total')}</b><em>${suma(inst, 'semana')} nuevas en 7 días</em></div>
      <div><small>Pasajeros con la app</small><b>${suma(g => inst(g) && g.rol === 'pasajero', 'total')}</b><em>${suma(g => inst(g) && g.rol === 'pasajero', 'act_semana')} activos en 7 días</em></div>
      <div><small>Pilotos con la app</small><b>${suma(g => inst(g) && g.rol === 'piloto', 'total')}</b><em>${suma(g => inst(g) && g.rol === 'piloto', 'act_semana')} activos en 7 días</em></div>
      <div><small>Viajes completados · 30 días</small><b>${U.viajes.n}</b><em>${U.viajes.pasajeros} pasajeros · ${U.viajes.pilotos} pilotos</em></div>
    </div>
    ${tabla('Instalaciones por tipo de usuario', ROL.map(([r, n]) => fila(n, g => inst(g) && g.rol === r)).join(''))}
    ${tabla('De dónde la usan', ORI.map(([o, n]) => fila(n, g => g.origen === o)).join(''))}
    <div class="caja"><h2>Qué tanto la usan · últimos 30 días</h2><div class="tabla"><table><thead><tr><th></th><th>Teléfonos</th><th>Aperturas</th><th>Días de uso por teléfono</th></tr></thead><tbody>${ROL.map(([r, n]) => { const x = U.uso.find(y => y.rol === r) || { equipos: 0, aperturas: 0, dias: 0 }; return `<tr><td>${n}</td><td>${x.equipos}</td><td>${x.aperturas}</td><td>${x.equipos ? (x.dias / x.equipos).toFixed(1) : '—'}</td></tr>`; }).join('')}</tbody></table></div></div>
    <div class="caja"><h2>Teléfonos que abrieron la app · últimos 14 días</h2><div class="tabla"><table><tbody>${U.serie.map(d => { const f = new Date(d.dia + 6 * 3600e3); return `<tr><td style="width:56px">${f.getUTCDate()}/${f.getUTCMonth() + 1}</td><td><span style="display:inline-block;height:10px;border-radius:5px;background:var(--rojo2);width:${Math.round(d.equipos / max * 80)}%"></span> ${d.equipos}</td></tr>`; }).reverse().join('')}</tbody></table></div></div>
    <p class="mut peq">${U.desde ? 'Se cuenta desde el ' + fecha(U.desde) + '.' : 'Todavía no hay datos: se cuentan a partir de ahora, cuando cada teléfono abra la app.'} Si alguien borra los datos o reinstala, cuenta como nuevo. Las desinstalaciones se ven en Play Console.</p>`;
};

/* ---------- en vivo ---------- */
VISTAS.envivo = async function envivo() {
  $('#m').innerHTML = `<div class="envivo" id="mv"></div>
    <div class="ley"><span><i style="background:#2FA36B"></i>Piloto libre</span><span><i style="background:#D73A2E"></i>Piloto en viaje</span><span><i style="background:#E3A21A"></i>Pasajero esperando piloto</span><span>Se actualiza cada 10 segundos</span></div>
    <div class="caja"><h2>Viajes activos</h2><div id="lv"></div></div>`;
  const capas = window.L ? L.layerGroup() : null;
  if (window.L) {
    mapaVivo = L.map($('#mv')).setView((window.GEA_DRIVE || {}).centro || [14.5372, -91.6776], 14);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap', referrerPolicy: 'origin' }).addTo(mapaVivo);
    capas.addTo(mapaVivo);
  } else $('#mv').innerHTML = '<p class="mut" style="padding:20px">No se pudo cargar el mapa. La lista de abajo sí está al día.</p>';
  let primera = true;
  const pintar = async () => {
    let j; try { j = await api('GET', '/api/admin/envivo'); } catch (e) { $('#lv').innerHTML = `<div class="error">${esc(e.message)}</div>`; return; }
    if (actual() !== 'envivo') return;
    const pts = [];
    if (capas) {
      capas.clearLayers();
      const c = (ll, color, t, r = 8) => { pts.push(ll); L.circleMarker(ll, { radius: r, color: '#fff', weight: 3, fillColor: color, fillOpacity: 1 }).bindTooltip(t).addTo(capas); };
      for (const v of j.viajes) {
        const o = [v.origen_lat, v.origen_lng], d = [v.destino_lat, v.destino_lng];
        if (v.estado === 'buscando') c(o, '#E3A21A', `${esc(v.pasajero)} busca ${TIPO[v.tipo]} · ofrece ${q(v.oferta)}`);
        else { L.polyline([o, d], { color: '#D73A2E', weight: 3, dashArray: '6 8', opacity: .8 }).addTo(capas); L.circleMarker(d, { radius: 5, color: '#fff', weight: 2, fillColor: '#D73A2E', fillOpacity: 1 }).addTo(capas); pts.push(o, d); }
      }
      for (const p of j.pilotos) c([p.lat, p.lng], p.ocupado ? '#D73A2E' : '#2FA36B', `${esc(p.nombre)} · ${TIPO[p.tipo]} ${esc(p.placa)}${p.ocupado ? ' · en viaje' : ' · libre'}`, 9);
      if (primera && pts.length) { mapaVivo.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 16 }); primera = false; }
    }
    $('#lv').innerHTML = j.viajes.length ? `<div class="tabla"><table><thead><tr><th>Pedido</th><th>Pasajero</th><th>Piloto</th><th>Ruta</th><th>Precio</th><th>Estado</th></tr></thead><tbody>${j.viajes.map(v => `<tr><td>${fecha(v.creado)}</td><td>${esc(v.pasajero)}</td><td>${esc(v.piloto || '—')}</td><td>${esc(v.origen_txt)} → ${esc(v.destino_txt)}</td><td>${q(v.precio_final ?? v.oferta)}</td><td>${chip(EST, v.estado)}<div class="acc" style="margin-top:6px"><button class="no" data-cv="${v.id}">Cancelar</button></div></td></tr>`).join('')}</tbody></table></div>`
      : `<div class="vacio-a">No hay viajes activos en este momento. ${j.pilotos.length} piloto${j.pilotos.length === 1 ? '' : 's'} conectado${j.pilotos.length === 1 ? '' : 's'}.</div>`;
    $$('[data-cv]').forEach(b => b.onclick = () => cancelarViaje(b.dataset.cv, b, pintar));
  };
  await pintar();
  cada(10000, pintar);
};
function cancelarViaje(id, btn, luego) {
  if (!confirmar('¿Cancelar este viaje? Úselo solo si quedó abierto por error. El pasajero y el piloto verán que se canceló.')) return;
  accion(btn, async () => { await api('POST', `/api/admin/viajes/${id}/cancelar`); toast('Viaje cancelado.'); luego && luego(); });
}

/* ---------- pilotos ---------- */
VISTAS.pilotos = async function pilotos() {
  let P; try { P = await api('GET', '/api/admin/pilotos'); } catch (e) { return falloEn(e); }
  pendientes = P.pilotos.filter(p => p.estado === 'pendiente').length; pintarPest();
  const M = Object.fromEntries(P.pilotos.map(p => [p.id, p]));
  $('#m').innerHTML = `<div class="filtros"><input class="inp" id="bus" type="search" placeholder="Buscar por nombre, teléfono o placa"><select class="inp" id="fe" style="flex:0 0 auto"><option value="">Todos</option><option value="pendiente">Registros nuevos</option><option value="revisar">Con documentos por revisar</option><option value="faltan">Con documentos faltantes</option><option value="activo">Activos</option><option value="suspendido">Suspendidos</option><option value="rechazado">Rechazados</option></select></div>
    ${P.plazo ? `<p class="nota">Plazo para que los pilotos activos suban sus documentos: <b>${dia(Date.parse(P.plazo + 'T12:00:00-06:00'))}</b>. Después de esa fecha, quien no los tenga no podrá conectarse (se cambia en Ajustes).</p>` : ''}
    <div class="fichas" id="lista"></div>`;
  const pinta = () => {
    const b = $('#bus').value.trim().toLowerCase(), fe = $('#fe').value;
    const l = P.pilotos.filter(p => (!fe || (fe === 'revisar' ? p.revision.length > 0 : fe === 'faltan' ? p.faltan.length > 0 : p.estado === fe)) && (!b || `${p.nombre} ${p.telefono} ${p.placa}`.toLowerCase().includes(b)));
    $('#lista').innerHTML = l.length ? l.map(p => { const docsTxt = p.completos ? '<span class="est v">Documentos aprobados</span>' : `${p.faltan.length ? `<span class="est r">Faltan ${p.faltan.length}</span>` : ''}${p.revision.length ? `<span class="est a">${p.revision.length} por revisar</span>` : ''}${p.bloquea_docs ? '<span class="est r">No puede conectarse</span>' : ''}`; return `<div class="fi">
      <div class="t"><b><span class="punto ${p.conectado ? 'on' : ''}" title="${p.conectado ? 'Conectado' : 'Desconectado'}"></span>${esc(p.nombre)}</b>${chip(EP, p.estado)}${p.faltas ? `<span class="falta">${pl(p.faltas, 'falta')}</span>` : ''}</div>
      <div class="d">${TIPO[p.tipo] || ''} · ${esc(p.vehiculo)} · <span class="placa" style="font-size:11px;padding:0 6px">${esc(p.placa)}</span></div>
      <div class="d"><a href="${wa(p.telefono)}" target="_blank" rel="noopener">${tel(p.telefono)}</a> · registrado ${dia(p.creado)} · ${p.calificacion ? '★ ' + p.calificacion : 'sin calificación'}</div>
      <div class="docs">${docsTxt}${p.verificado ? '<span class="ok">✓ Teléfono verificado</span>' : ''}${p.rostro ? '<span class="ok">✓ Registro facial</span>' : '<span>Sin registro facial</span>'}${p.docs && p.docs.inspeccion ? '<span class="ok">✓ Vehículo revisado en persona</span>' : ''}</div>
      ${(p.alertas || []).length ? `<div class="alertas">${p.alertas.map(a => `<span>⚠ ${esc(a)}</span>`).join('')}</div>` : ''}
      ${p.notas ? `<div class="m">Nota: ${esc(p.notas)}</div>` : ''}
      <div class="m">Esta semana: ${pl(p.semana.viajes, 'viaje')} · ${q(p.semana.cobrado)} · comisión ${q(p.semana.comision)}</div>
      <div class="acc" data-id="${p.id}"><button class="${p.revision.length || p.estado === 'pendiente' ? 'pri' : ''}" data-ver>Revisar documentos</button>${p.estado === 'pendiente' ? '<button class="si" data-e="activo">Habilitar</button><button class="no" data-e="rechazado">Rechazar</button>' : p.estado === 'activo' ? '<button class="no" data-e="suspendido">Suspender</button>' : '<button data-e="activo">Reactivar</button>'}<button data-f>Editar ficha</button><button data-pin>Nuevo PIN</button>${p.faltas ? '<button data-perd>Perdonar faltas</button>' : ''}</div>
    </div>`; }).join('') : '<div class="vacio-a">No hay pilotos con ese filtro.</div>';
    $$('#lista .acc').forEach(a => {
      const p = M[a.dataset.id];
      a.querySelectorAll('[data-e]').forEach(b => b.onclick = () => cambiarEstado(p, b.dataset.e, b, pilotos));
      a.querySelector('[data-f]').onclick = () => fichaPiloto(p);
      a.querySelector('[data-ver]').onclick = () => verificarPiloto(p, pilotos);
      a.querySelector('[data-pin]').onclick = e => nuevoPin(p, e.target);
      const pf = a.querySelector('[data-perd]'); if (pf) pf.onclick = e => accion(e.target, async () => { await api('POST', '/api/admin/usuario', { id: p.id, accion: 'perdonar' }); p.faltas = 0; toast('Faltas perdonadas.'); pinta(); });
    });
  };
  $('#bus').oninput = pinta; $('#fe').onchange = pinta;
  if (pendientes) $('#fe').value = 'pendiente';
  pinta();
};
function cambiarEstado(u, estado, btn, luego) {
  const txt = { suspendido: `¿Suspender a ${u.nombre}? No podrá usar la app hasta que lo reactive.`, rechazado: `¿Rechazar a ${u.nombre}? No podrá usar la app.` }[estado];
  if (txt && !confirmar(txt)) return;
  accion(btn, async () => {
    try { await api('POST', '/api/admin/usuario', { id: u.id, accion: 'estado', estado }); }
    catch (e) { if (/apruebe/i.test(e.message) && u.rol === 'piloto') { toast(e.message, 6000); return verificarPiloto(u, luego); } throw e; }
    toast({ activo: 'Cuenta activada.', suspendido: 'Cuenta suspendida.', rechazado: 'Registro rechazado.' }[estado]); luego();
  });
}
/* ---------- verificación de pilotos: documento por documento ---------- */
const NDOC = { perfil: 'Foto de perfil', dpi: 'DPI (frente)', dpi_atras: 'DPI (reverso)', licencia: 'Licencia de conducir', tarjeta: 'Tarjeta de circulación', vehiculo: 'Vehículo con placa', placa: 'Placa de cerca', antecedentes: 'Antecedentes penales y policíacos' };
const EDOC = { aprobado: ['Aprobado', 'v'], pendiente: ['Por revisar', 'a'], rechazado: ['Pedido de nuevo', 'r'], vencido: ['Vencido', 'r'], falta: ['Falta', 'r'] };
const QUE_REVISAR = { perfil: 'Cara de frente, sin lentes oscuros. Debe ser la misma persona del DPI y del registro facial.', dpi: 'Nombre igual al de la cuenta, foto que coincida y número legible (CUI).', dpi_atras: 'Reverso completo del mismo DPI.',
  licencia: 'Vigente, del mismo nombre, y tipo adecuado al vehículo (M para motos; A, B o C para carros).', tarjeta: 'Misma placa que la registrada. Si el dueño es otra persona, pida su autorización por escrito.', vehiculo: 'El vehículo completo y en buen estado; que se vea la placa.', placa: 'Que se lean letras y números y coincidan con la tarjeta de circulación.', antecedentes: 'Penales y policíacos, sin antecedentes, con fecha reciente.' };
async function verificarPiloto(p0, luego) {
  const c = modal('Revisar documentos · ' + p0.nombre, '<div class="cuerpo"><div class="cargando" style="padding:40px"><i></i></div></div>', true);
  const pinta = async () => {
    let V; try { V = await api('GET', `/api/admin/piloto/${p0.id}/verificacion`); } catch (e) { c.querySelector('.cuerpo').innerHTML = `<div class="error">${esc(e.message)}</div>`; return; }
    const p = V.piloto, edad = p.nacimiento ? Math.floor((Date.now() - Date.parse(p.nacimiento + 'T12:00:00Z')) / 31557600000) : null;
    const dato = d => { const x = d.dato || {}; return [x.cui ? 'CUI ' + x.cui.replace(/^(\d{4})(\d{5})(\d{4})$/, '$1 $2 $3') : '', x.tipo ? 'Tipo ' + x.tipo : '', d.vence ? 'Vence ' + dia(Date.parse(d.vence + 'T12:00:00-06:00')) : '', x.emitido ? 'Emitidos ' + dia(Date.parse(x.emitido + 'T12:00:00-06:00')) : '', x.propio === false ? 'El vehículo NO es suyo' : x.propio === true ? 'Vehículo a su nombre' : ''].filter(Boolean).join(' · '); };
    c.querySelector('.cuerpo').innerHTML = `
      <div class="ver-cab"><div><b>${esc(p.nombre)}</b><div class="mut peq">${TIPO[p.tipo] || ''} · ${esc(p.vehiculo || '')}${p.color ? ' ' + esc(p.color) : ''} · <span class="placa" style="font-size:11px;padding:0 6px">${esc(p.placa || '')}</span> · ${tel(p.telefono)}${edad != null ? ' · ' + edad + ' años' : ''}</div></div>${chip(EP, p.estado)}</div>
      ${V.alertas.length ? `<div class="alertas">${V.alertas.map(a => `<span>⚠ ${esc(a)}</span>`).join('')}${V.placa_repetida.map(o => `<span>⚠ Misma placa: ${esc(o.nombre)} (${o.estado})</span>`).join('')}${V.cui_repetido.map(o => `<span>⚠ Mismo DPI: ${esc(o.nombre)}</span>`).join('')}</div>` : '<p class="nota" style="color:#5fd39a">Sin alertas automáticas. Igual revise cada foto.</p>'}
      ${V.rostro ? `<p class="nota">Registro facial: ${V.rostro.perfil != null ? (V.rostro.perfil > 0.6 ? '<b style="color:#ff8a80">no se parece a su foto de perfil</b>' : V.rostro.perfil > 0.5 ? 'dudoso frente a su foto' : 'coincide con su foto de perfil') + ` (${V.rostro.perfil})` : 'hecho'}${V.rostro.vivo && (!V.rostro.vivo.ojos || !V.rostro.vivo.giro) ? ' · prueba en vivo incompleta' : ''}.</p>` : ''}
      <div class="docs-ver">${V.docs.map(d => { const [et, ec] = EDOC[d.estado] || [d.estado, 'g']; return `<div class="doc-v" data-t="${d.tipo}">
        <a class="ft" href="#" target="_blank" rel="noopener">${d.estado === 'falta' ? '<span>Sin foto</span>' : '<img alt="">'}</a>
        <div><div class="fila-t"><b>${NDOC[d.tipo] || d.nombre}</b>${d.requerido ? '' : ' <small class="mut">opcional</small>'}<span class="est ${ec}">${et}</span></div>
          ${dato(d) ? `<div class="peq">${esc(dato(d))}</div>` : ''}${d.motivo ? `<div class="peq" style="color:#ff8a80">Motivo: ${esc(d.motivo)}</div>` : ''}
          <div class="mut peq">${esc(QUE_REVISAR[d.tipo] || '')}</div>
          ${d.estado !== 'falta' ? `<div class="acc" style="margin-top:6px">${d.estado !== 'aprobado' ? '<button class="si" data-ok>Aprobar</button>' : ''}<button class="no" data-no>Pedir de nuevo</button></div>` : ''}</div></div>`; }).join('')}</div>
      <label class="chk" style="margin-top:12px"><input type="checkbox" id="insp" ${p.inspeccion ? 'checked' : ''}> Revisé el vehículo y los documentos originales en persona</label>
      ${p.estado === 'pendiente' ? `<div class="acc" style="margin-top:14px">${V.completos ? '<button class="pri" id="hab">Habilitar piloto</button>' : `<button id="hab2">Habilitar sin todos los documentos…</button><span class="nota">Faltan por aprobar: ${V.docs.filter(d => d.requerido && d.estado !== 'aprobado').map(d => NDOC[d.tipo]).join(', ')}</span>`}</div>` : ''}`;
    c.querySelectorAll('.doc-v').forEach(async caja => {
      const t = caja.dataset.t, a = caja.querySelector('.ft'), img = a.querySelector('img');
      if (img) { try { const r = await fetch(`${API}/api/admin/doc/${p.id}/${t}`, { headers: { Authorization: 'Bearer ' + token } }); if (!r.ok) throw 0; const u = URL.createObjectURL(await r.blob()); img.src = u; a.href = u; } catch { a.innerHTML = '<span>No cargó</span>'; } }
      const ok = caja.querySelector('[data-ok]'), no = caja.querySelector('[data-no]');
      ok && (ok.onclick = () => accion(ok, async () => { await api('POST', '/api/admin/documento', { usuario_id: p.id, tipo: t, estado: 'aprobado' }); toast(NDOC[t] + ': aprobado.'); pinta(); }));
      no && (no.onclick = () => { const m = prompt(`¿Por qué debe subir de nuevo «${NDOC[t]}»? El piloto verá este mensaje.`, t === 'licencia' ? 'La licencia está vencida o no se lee la fecha.' : 'La foto salió borrosa; tómela de nuevo con buena luz.'); if (!m) return;
        accion(no, async () => { await api('POST', '/api/admin/documento', { usuario_id: p.id, tipo: t, estado: 'rechazado', motivo: m }); toast('Se le pidió de nuevo al piloto.'); pinta(); }); });
    });
    c.querySelector('#insp').onchange = e => accion(null, async () => { const pp = p0; await api('POST', '/api/admin/usuario', { id: p.id, accion: 'datos', nombre: p.nombre, tipo: p.tipo, vehiculo: p.vehiculo, placa: p.placa, docs: { ...(pp.docs || {}), inspeccion: e.target.checked }, notas: p.notas }); pp.docs = { ...(pp.docs || {}), inspeccion: e.target.checked }; toast(e.target.checked ? 'Anotado: revisado en persona.' : 'Quitado.'); });
    const hab = c.querySelector('#hab'), hab2 = c.querySelector('#hab2');
    hab && (hab.onclick = () => accion(hab, async () => { await api('POST', '/api/admin/usuario', { id: p.id, accion: 'estado', estado: 'activo' }); toast('Piloto habilitado. Le avisamos por notificación.'); c.cerrar(); luego && luego(); }));
    hab2 && (hab2.onclick = () => { const m = prompt('Escriba el motivo para habilitar sin todos los documentos aprobados (queda en la auditoría):'); if (!m) return;
      accion(hab2, async () => { await api('POST', '/api/admin/usuario', { id: p.id, accion: 'estado', estado: 'activo', forzar: true, motivo: m }); toast('Piloto habilitado.'); c.cerrar(); luego && luego(); }); });
  };
  pinta();
}
function nuevoPin(u, btn) {
  if (!confirmar(`¿Crear un PIN nuevo para ${u.nombre}? El PIN anterior deja de funcionar y se cierra su sesión en el teléfono.`)) return;
  accion(btn, async () => {
    const j = await api('POST', '/api/admin/usuario', { id: u.id, accion: 'pin' });
    const txt = `Hola ${j.nombre.split(' ')[0]}, su nuevo PIN de GEAdrive es ${j.pin}. Entre con su teléfono ${tel(j.telefono)} y este PIN en https://gea-drive.github.io`;
    modal('PIN nuevo', `<div class="cuerpo"><p class="nota">PIN nuevo de <b style="color:var(--blanco)">${esc(j.nombre)}</b>. Solo se muestra esta vez: envíelo ahora.</p>
      <div class="pin-grande">${j.pin}</div><a class="btn verde" href="${wa(j.telefono, txt)}" target="_blank" rel="noopener">Enviar por WhatsApp</a></div>`);
  });
}
function fichaPiloto(p) {
  const FT = { perfil: 'Foto de perfil', vehiculo: 'Vehículo', dpi: 'DPI', licencia: 'Licencia' };
  const edad = p.nacimiento ? Math.floor((Date.now() - Date.parse(p.nacimiento + 'T12:00:00Z')) / 31557600000) : null;
  const c = modal('Ficha del piloto', `<form class="cuerpo form" id="ff">
    ${(p.archivos || []).length ? `<div><label>Fotos enviadas por el piloto (toque para ampliar)</label><div class="galeria">${Object.keys(FT).filter(k => p.archivos.includes(k)).map(k => `<a data-ft="${k}" href="#" target="_blank" rel="noopener"><img alt="${FT[k]}"><span>${FT[k]}</span></a>`).join('')}</div></div>` : ''}
    ${edad != null ? `<p class="nota">Nació el ${esc(p.nacimiento)} (${edad} años)${p.color ? ' · vehículo color ' + esc(p.color) : ''}</p>` : ''}
    <div><label for="fn">Nombre completo</label><input class="inp" id="fn" value="${esc(p.nombre)}" maxlength="60" required></div>
    <div><label for="ft">Tipo de vehículo</label><select class="inp" id="ft">${Object.entries(TIPO).map(([k, n]) => `<option value="${k}" ${p.tipo === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <div><label for="fv">Marca y modelo</label><input class="inp" id="fv" value="${esc(p.vehiculo)}" maxlength="60" required></div>
    <div><label for="fp">Placa</label><input class="inp" id="fp" value="${esc(p.placa)}" maxlength="12" required style="text-transform:uppercase"></div>
    <div><label>Documentos revisados en persona</label><div class="chk">${Object.entries(DOCS).map(([k, n]) => `<label><input type="checkbox" data-d="${k}" ${p.docs && p.docs[k] ? 'checked' : ''}>${n}</label>`).join('')}</div></div>
    <div><label for="fo">Notas internas</label><textarea class="inp" id="fo" maxlength="500" style="height:84px;padding:10px 14px;resize:vertical">${esc(p.notas)}</textarea></div>
    <p class="nota">Teléfono ${tel(p.telefono)} · el teléfono no se cambia aquí porque es con lo que el piloto entra a la app.</p>
    <div id="fe2"></div><button class="btn rojo" id="fg">Guardar ficha</button></form>`);
  c.querySelectorAll('[data-ft]').forEach(async a => {
    try { const r = await fetch(`${API}/api/admin/archivo/${p.id}/${a.dataset.ft}`, { headers: { Authorization: 'Bearer ' + token } }); if (!r.ok) throw 0; const u = URL.createObjectURL(await r.blob()); a.href = u; a.querySelector('img').src = u; } catch { a.querySelector('span').textContent += ' (no cargó)'; }
  });
  c.querySelector('#ff').onsubmit = e => {
    e.preventDefault();
    const docs = Object.fromEntries([...c.querySelectorAll('[data-d]')].map(x => [x.dataset.d, x.checked]));
    accion(c.querySelector('#fg'), async () => {
      try { await api('POST', '/api/admin/usuario', { id: p.id, accion: 'datos', nombre: c.querySelector('#fn').value.trim(), tipo: c.querySelector('#ft').value, vehiculo: c.querySelector('#fv').value.trim(), placa: c.querySelector('#fp').value.trim(), docs, notas: c.querySelector('#fo').value.trim() }); }
      catch (er) { c.querySelector('#fe2').innerHTML = `<div class="error">${esc(er.message)}</div>`; return; }
      c.cerrar(); toast('Ficha guardada.'); VISTAS.pilotos();
    });
  };
}

/* ---------- pasajeros ---------- */
VISTAS.pasajeros = async function pasajeros() {
  let P; try { P = await api('GET', '/api/admin/pasajeros'); } catch (e) { return falloEn(e); }
  const M = Object.fromEntries(P.pasajeros.map(p => [p.id, p]));
  $('#m').innerHTML = `<div class="filtros"><input class="inp" id="bus" type="search" placeholder="Buscar por nombre o teléfono"><span class="nota">${P.pasajeros.length} pasajeros registrados</span></div><div class="fichas" id="lista"></div>`;
  const pinta = () => {
    const b = $('#bus').value.trim().toLowerCase();
    const l = P.pasajeros.filter(p => !b || `${p.nombre} ${p.telefono}`.toLowerCase().includes(b));
    $('#lista').innerHTML = l.length ? l.map(p => `<div class="fi">
      <div class="t"><b>${esc(p.nombre)}</b>${chip(EP, p.estado)}${p.faltas ? `<span class="falta">${pl(p.faltas, 'falta')}</span>` : ''}</div>
      <div class="d"><a href="${wa(p.telefono)}" target="_blank" rel="noopener">${tel(p.telefono)}</a> · registrado ${dia(p.creado)}</div>
      <div class="m">${pl(p.viajes, 'pedido')} · ${pl(p.completados || 0, 'completado')} · ${pl(p.cancelados || 0, 'cancelado')} por el pasajero${p.ultimo ? ' · último ' + fecha(p.ultimo) : ''}</div>
      <div class="acc" data-id="${p.id}">${p.estado === 'activo' ? '<button class="no" data-e="suspendido">Bloquear</button>' : '<button data-e="activo">Desbloquear</button>'}<button data-pin>Nuevo PIN</button>${p.faltas ? '<button data-perd>Perdonar faltas</button>' : ''}</div>
    </div>`).join('') : `<div class="vacio-a">${P.pasajeros.length ? 'Nadie coincide con la búsqueda.' : 'Todavía no hay pasajeros registrados.'}</div>`;
    $$('#lista .acc').forEach(a => {
      const p = M[a.dataset.id];
      a.querySelector('[data-e]').onclick = e => { const es = e.target.dataset.e; if (es === 'suspendido' && !confirmar(`¿Bloquear a ${p.nombre}? No podrá pedir viajes.`)) return; accion(e.target, async () => { await api('POST', '/api/admin/usuario', { id: p.id, accion: 'estado', estado: es }); toast(es === 'activo' ? 'Pasajero desbloqueado.' : 'Pasajero bloqueado.'); pasajeros(); }); };
      a.querySelector('[data-pin]').onclick = e => nuevoPin(p, e.target);
      const pf = a.querySelector('[data-perd]'); if (pf) pf.onclick = e => accion(e.target, async () => { await api('POST', '/api/admin/usuario', { id: p.id, accion: 'perdonar' }); p.faltas = 0; toast('Faltas perdonadas.'); pinta(); });
    });
  };
  $('#bus').oninput = pinta; pinta();
};

/* ---------- errores de la app (pantallas de la app y de la web) ---------- */
/* ---------- registro facial: archivo interno de seguridad ---------- */
VISTAS.seguridad = async function seguridad() {
  let R; try { R = await api('GET', '/api/admin/rostros'); } catch (e) { return falloEn(e); }
  if (actual() !== 'seguridad') return;
  const alerta = x => (x.parecidos && x.parecidos.length) || (x.perfil != null && x.perfil > 0.6) || (x.vivo && (!x.vivo.ojos || !x.vivo.giro));
  const lista = [...R.rostros].sort((a, b) => (alerta(b) ? 1 : 0) - (alerta(a) ? 1 : 0));
  const sin = R.sin_registro || {};
  $('#m').innerHTML = `<div class="caja"><h2>Registro facial</h2>
    <p class="nota">Archivo interno de seguridad: la selfie en vivo de cada pasajero y piloto. Solo se ve aquí. ${R.obligatorio ? 'Es obligatorio antes de pedir un viaje o conectarse.' : '<b>Ahora no es obligatorio</b> (se cambia en Ajustes).'} Sin registro: ${sin.pasajero || 0} pasajeros y ${sin.piloto || 0} pilotos.</p>
    <p class="nota">Avisos: <b>cara repetida</b> = se parece mucho a la de otra cuenta (posible persona con dos cuentas); <b>no coincide con su foto</b> = el rostro del piloto no se parece a su foto de perfil; <b>prueba incompleta</b> = no se detectó el parpadeo o el giro.</p>
    ${lista.length ? `<div class="rostros">${lista.map(x => `<div class="rostro${alerta(x) ? ' alerta' : ''}" data-id="${x.id}">
      <img alt="Registro facial de ${esc(x.nombre)}" data-rf="${x.id}">
      <div><b>${esc(x.nombre)}</b><div class="mut peq">${x.rol === 'piloto' ? 'Piloto' : 'Pasajero'} · ${esc(x.telefono)} · ${fecha(x.actualizado)}</div>
        ${(x.parecidos || []).map(o => `<div style="margin-top:6px"><span class="est r">Cara repetida: ${esc(o.nombre)} (${o.rol}) · ${o.d}</span></div>`).join('')}
        ${x.perfil != null ? `<div style="margin-top:6px"><span class="est ${x.perfil > 0.6 ? 'r' : x.perfil > 0.5 ? 'a' : 'v'}">${x.perfil > 0.6 ? 'No coincide con su foto' : x.perfil > 0.5 ? 'Dudoso con su foto' : 'Coincide con su foto'} · ${x.perfil}</span></div>` : ''}
        ${x.vivo && (!x.vivo.ojos || !x.vivo.giro) ? `<div style="margin-top:6px"><span class="est a">Prueba incompleta: ${!x.vivo.ojos ? 'sin parpadeo' : ''}${!x.vivo.ojos && !x.vivo.giro ? ' y ' : ''}${!x.vivo.giro ? 'sin giro' : ''}</span></div>` : ''}
        <div class="acc" style="margin-top:8px"><button class="no" data-borra="${x.id}">Borrar registro</button></div></div>
    </div>`).join('')}</div>` : '<p class="nota">Todavía nadie ha hecho su registro facial.</p>'}</div>`;
  // las fotos piden la sesión del panel: se cargan con fetch
  for (const img of $$('[data-rf]')) {
    fetch(`${API}/api/admin/rostro/${img.dataset.rf}/foto`, { headers: { Authorization: 'Bearer ' + token } }).then(r => r.ok ? r.blob() : null).then(b => { if (b) img.src = URL.createObjectURL(b); }).catch(() => {});
  }
  $$('[data-borra]').forEach(b => b.onclick = () => {
    if (!confirm('¿Borrar este registro facial? La persona tendrá que hacerlo de nuevo y ya no podrá entrar con su rostro hasta repetirlo.')) return;
    accion(b, async () => { await api('POST', `/api/admin/rostro/${b.dataset.borra}/borrar`); toast('Registro borrado.'); VISTAS.seguridad(); });
  });
};
VISTAS.errores = async function errores() {
  let E; try { E = await api('GET', '/api/admin/errores'); } catch (e) { return falloEn(e); }
  if (actual() !== 'errores') return;
  $('#m').innerHTML = `<div class="caja"><h2>Errores recientes</h2><p class="nota">Fallas que ocurrieron en los teléfonos de pasajeros y pilotos (últimos 30 días). En la app instalada también quedan en Firebase Crashlytics.</p>
    ${E.errores.length ? `<div class="tabla"><table><thead><tr><th>Último</th><th>Veces</th><th>Error</th><th>Dónde</th><th>Versión</th><th>Pantalla</th></tr></thead><tbody>
    ${E.errores.map(x => `<tr><td>${fecha(x.ultimo)}</td><td>${x.veces}</td><td>${esc(x.mensaje)}</td><td>${esc(x.donde || '')}</td><td>${esc(x.version || '')} · ${esc(x.origen || '')}</td><td>${esc(x.ruta || '')}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="nota">Sin errores registrados. 👍</p>'}</div>`;
};
/* ---------- comentarios y sugerencias ---------- */
const TC = { sugerencia: ['Sugerencia', 'a'], comentario: ['Comentario', 'g'], problema: ['Problema', 'r'], felicitacion: ['Felicitación', 'v'] };
const ECOM = { nuevo: ['Nuevo', 'a'], leido: ['Leído', 'g'], respondido: ['Respondido', 'v'], archivado: ['Archivado', 'g'] };
VISTAS.comentarios = async function comentarios() {
  let C; try { C = await api('GET', '/api/admin/comentarios'); } catch (e) { return falloEn(e); }
  if (actual() !== 'comentarios') return;
  comNuevos = C.nuevos; pintarPest();
  const M = Object.fromEntries(C.comentarios.map(c => [c.id, c]));
  const cal = C.comentarios.filter(c => c.calificacion), prom = cal.length ? (cal.reduce((a, c) => a + c.calificacion, 0) / cal.length).toFixed(1) : null;
  $('#m').innerHTML = `<div class="filtros"><select class="inp" id="ft"><option value="">Todos los tipos</option>${Object.entries(TC).map(([k, [t]]) => `<option value="${k}">${t}</option>`).join('')}</select>
    <select class="inp" id="fe"><option value="activos">Sin archivar</option><option value="nuevo">Solo nuevos</option><option value="">Todos</option></select>
    <span class="nota">${pl(C.comentarios.length, 'mensaje')}${prom ? ` · calificación promedio de la app: ★ ${prom} (${cal.length})` : ''}</span></div><div class="fichas" id="lista"></div>`;
  const pinta = () => {
    const ft = $('#ft').value, fe = $('#fe').value;
    const l = C.comentarios.filter(c => (!ft || c.tipo === ft) && (fe === '' || (fe === 'activos' ? c.estado !== 'archivado' : c.estado === fe)));
    $('#lista').innerHTML = l.length ? l.map(c => `<div class="fi">
      <div class="t"><b>${esc(c.nombre)}</b>${chip(TC, c.tipo)}${chip(ECOM, c.estado)}</div>
      <div class="d">${c.rol === 'piloto' ? 'Piloto' + (c.placa ? ' · placa ' + esc(c.placa) : '') : 'Pasajero'} · <a href="${wa(c.telefono)}" target="_blank" rel="noopener">${tel(c.telefono)}</a> · ${fecha(c.creado)}${c.calificacion ? ' · ' + '★'.repeat(c.calificacion) : ''}</div>
      <div class="m" style="white-space:pre-wrap;color:var(--blanco,#F7F8F9)">${esc(c.texto)}</div>
      ${c.respuesta ? `<div class="m" style="white-space:pre-wrap"><b>Su respuesta:</b> ${esc(c.respuesta)}</div>` : ''}
      <div class="acc" data-id="${c.id}"><button data-r>${c.respuesta ? 'Responder de nuevo' : 'Responder'}</button>${c.estado === 'nuevo' ? '<button data-e="leido">Marcar leído</button>' : ''}${c.estado !== 'archivado' ? '<button class="no" data-e="archivado">Archivar</button>' : '<button data-e="leido">Desarchivar</button>'}</div>
    </div>`).join('') : '<div class="vacio-a">No hay mensajes con ese filtro.</div>';
    $$('#lista .acc').forEach(a => {
      const c = M[a.dataset.id];
      $$('[data-e]', a).forEach(b => b.onclick = () => accion(b, async () => { await api('POST', '/api/admin/comentarios/' + c.id, { estado: b.dataset.e }); c.estado = b.dataset.e; comNuevos = C.comentarios.filter(x => x.estado === 'nuevo').length; pintarPest(); pinta(); }));
      a.querySelector('[data-r]').onclick = () => {
        const w = modal('Responder a ' + c.nombre, `<form class="col" style="gap:12px;padding:16px"><p class="nota" style="white-space:pre-wrap">${esc(c.texto)}</p>
          <textarea class="inp" id="resp" maxlength="1000" style="height:140px;padding:10px 12px" placeholder="Escriba su respuesta. Le llega como notificación y la ve en la app."></textarea>
          <button class="btn rojo" id="envr">Enviar respuesta</button></form>`);
        const f = w.querySelector('form'); setTimeout(() => f.querySelector('#resp').focus(), 50);
        f.onsubmit = e => { e.preventDefault(); const t = f.querySelector('#resp').value.trim(); if (t.length < 2) return;
          accion(f.querySelector('#envr'), async () => { await api('POST', '/api/admin/comentarios/' + c.id, { respuesta: t }); c.respuesta = t; c.estado = 'respondido'; w.cerrar(); toast('Respuesta enviada.'); comNuevos = C.comentarios.filter(x => x.estado === 'nuevo').length; pintarPest(); pinta(); }); };
      };
    });
  };
  $('#ft').onchange = pinta; $('#fe').onchange = pinta; pinta();
};

/* ---------- viajes ---------- */
const hoyGT = () => { const d = new Date(Date.now() - 6 * 3600e3); return d.toISOString().slice(0, 10); };
const tsGT = s => Date.parse(s + 'T00:00:00-06:00');
VISTAS.viajes = async function viajes() {
  let V; try { V = await api('GET', '/api/admin/viajes?limite=100'); } catch (e) { return falloEn(e); }
  const ini = new Date(Date.now() - 6 * 3600e3); ini.setUTCDate(1);
  $('#m').innerHTML = `
    <div class="caja"><h2>Descargar para Excel</h2>
      <div class="filtros"><label class="nota" for="d1">Desde</label><input class="inp" type="date" id="d1" value="${ini.toISOString().slice(0, 10)}"><label class="nota" for="d2">Hasta</label><input class="inp" type="date" id="d2" value="${hoyGT()}"></div>
      <div class="acc" style="margin-top:10px"><button class="pri" id="xv">Viajes y comisiones</button><button id="xp">Pagos de comisión</button></div>
      <p class="nota" style="margin-top:8px">Se descarga un archivo .csv que abre directamente en Excel o Google Sheets.</p></div>
    <div class="caja"><h2>Últimos 100 viajes <select class="inp" id="fe" style="height:38px;width:auto;font-size:13px"><option value="">Todos</option><option value="activos">En curso</option><option value="completado">Completados</option><option value="cancelado">Cancelados</option><option value="sin_piloto">Sin piloto</option></select></h2><div class="tabla" id="tv"></div></div>`;
  const pinta = () => {
    const fe = $('#fe').value;
    const l = V.viajes.filter(v => !fe || (fe === 'activos' ? ACTIVOS.includes(v.estado) : v.estado === fe));
    $('#tv').innerHTML = `<table><thead><tr><th>Fecha</th><th>Pasajero</th><th>Piloto</th><th>Tipo</th><th>Ruta</th><th>Precio</th><th>Estado</th></tr></thead><tbody>${l.length ? l.map(v => `<tr><td>${fecha(v.creado)}</td><td>${esc(v.pasajero)}</td><td>${esc(v.piloto || '—')}</td><td>${TIPO[v.tipo]}</td><td>${esc(v.origen_txt)} → ${esc(v.destino_txt)}<div class="mut peq">${v.distancia_km} km${v.recoger === 'casa' ? ' · recoger en casa' : ''}</div></td><td><b>${q(v.precio_final ?? v.oferta)}</b>${v.precio_final == null ? '<div class="mut peq">oferta</div>' : ''}</td><td>${chip(EST, v.estado)}${v.calificacion ? `<div class="mut peq">★ ${v.calificacion}</div>` : ''}${v.cancelado_por ? `<div class="mut peq">${v.cancelado_por === 'no_presento' ? 'el pasajero no se presentó' : 'por ' + esc(v.cancelado_por)}</div>` : ''}<div class="acc" style="margin-top:6px">${v.piloto ? `<button data-rec="${v.id}">Recorrido</button>` : ''}${ACTIVOS.includes(v.estado) ? `<button class="no" data-cv="${v.id}">Cancelar</button>` : ''}</div></td></tr>`).join('') : '<tr><td colspan="7" class="mut">No hay viajes con ese filtro.</td></tr>'}</tbody></table>`;
    $$('[data-rec]').forEach(b => b.onclick = () => recorrido(b.dataset.rec));
    $$('[data-cv]').forEach(b => b.onclick = () => cancelarViaje(b.dataset.cv, b, viajes));
  };
  $('#fe').onchange = pinta; pinta();
  const rango = () => { const a = tsGT($('#d1').value), b = tsGT($('#d2').value) + 864e5; if (!a || !b || b <= a) throw new Error('Revise las fechas.'); return [a, b]; };
  $('#xv').onclick = e => accion(e.target, async () => { const [a, b] = rango(); const j = await api('GET', `/api/admin/exportar?desde=${a}&hasta=${b}`);
    csv(`gea-drive-viajes-${$('#d1').value}-a-${$('#d2').value}.csv`, ['Fecha', 'Hora', 'Estado', 'Tipo', 'Pasajero', 'Teléfono pasajero', 'Piloto', 'Placa', 'Origen', 'Recoger en', 'Destino', 'Km', 'Oferta (Q)', 'Precio final (Q)', 'Comisión GEA (Q)', 'Para el piloto (Q)', 'Calificación', 'Cancelado por'],
      j.viajes.map(v => { const d = new Date(v.creado); return [d.toLocaleDateString('es-GT'), d.toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit' }), (EST[v.estado] || [v.estado])[0], TIPO[v.tipo], v.pasajero, v.tel_pasajero, v.piloto || '', v.placa || '', v.origen_txt, v.recoger === 'casa' ? 'Puerta de la casa' : 'Calle o lugar público', v.destino_txt, v.distancia_km, v.oferta, v.precio_final ?? '', v.comision ?? '', v.precio_final != null && v.comision != null ? Math.round((v.precio_final - v.comision) * 100) / 100 : '', v.calificacion ?? '', v.cancelado_por || '']; }));
  });
  $('#xp').onclick = e => accion(e.target, async () => { const [a, b] = rango(); const j = await api('GET', `/api/admin/exportar?desde=${a}&hasta=${b}`);
    csv(`gea-drive-pagos-${$('#d1').value}-a-${$('#d2').value}.csv`, ['Fecha', 'Piloto', 'Placa', 'Monto (Q)', 'Nota', 'Anulado'],
      j.pagos.map(p => [new Date(p.creado).toLocaleString('es-GT'), p.piloto, p.placa, p.monto, p.nota || '', p.anulado ? 'Sí' : 'No']));
  });
};
function csv(nombre, cab, filas) {
  if (!filas.length) { toast('No hay datos en esas fechas.'); return; }
  const c = v => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const texto = '﻿' + [cab, ...filas].map(f => f.map(c).join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' })); a.download = nombre;
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast(`Descargado: ${pl(filas.length, 'fila')}.`);
}
async function recorrido(id) {
  const caja = modal('Recorrido del viaje', '<div class="mapa-rec" id="mr"></div><div class="ley" id="ley"><span>Cargando…</span></div>', true);
  let j; try { j = await api('GET', `/api/admin/viajes/${id}/recorrido`); } catch (e) { caja.querySelector('#ley').textContent = e.message; return; }
  const v = j.viaje, pil = j.puntos.filter(p => p.quien === 'piloto'), pas = j.puntos.filter(p => p.quien === 'pasajero');
  const hora = ts => ts ? new Date(ts).toLocaleTimeString('es-GT', { hour: 'numeric', minute: '2-digit' }) : '—';
  caja.querySelector('header b').textContent = `${v.pasajero} con ${v.piloto || '—'}${v.placa ? ' (' + v.placa + ')' : ''} · ${fecha(v.creado)}`;
  caja.querySelector('#ley').innerHTML = `<span><i style="background:#D73A2E"></i>Piloto: ${pil.length} puntos</span><span><i style="background:#C3CAD1"></i>Pasajero: ${pas.length} puntos</span>
    <span>Aceptado ${hora(v.aceptado_ts)} · Llegó ${hora(v.llego_ts)} · Inició ${hora(v.inicio_ts)} · Terminó ${hora(v.fin_ts)}</span>
    ${j.puntos.length ? '' : '<span>Este viaje no tiene puntos registrados (sin ubicación activa, o tiene más de 90 días).</span>'}`;
  if (!window.L) { caja.querySelector('#mr').innerHTML = '<p class="mut" style="padding:20px">No se pudo cargar el mapa.</p>'; return; }
  const mapa = caja.mapa = L.map(caja.querySelector('#mr')).setView([v.origen.lat, v.origen.lng], 15);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap', referrerPolicy: 'origin' }).addTo(mapa);
  const pin = (ll, c, t) => L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: c, fillOpacity: 1 }).bindTooltip(t).addTo(mapa);
  const o = [v.origen.lat, v.origen.lng], d = [v.destino.lat, v.destino.lng];
  pin(o, '#141517', 'Partida: ' + v.origen.txt); pin(d, '#D73A2E', 'Destino: ' + v.destino.txt);
  if (pas.length) L.polyline(pas.map(p => [p.lat, p.lng]), { color: '#C3CAD1', weight: 4, dashArray: '4 6' }).addTo(mapa);
  if (pil.length) L.polyline(pil.map(p => [p.lat, p.lng]), { color: '#D73A2E', weight: 4 }).addTo(mapa);
  mapa.fitBounds(L.latLngBounds([o, d, ...j.puntos.map(p => [p.lat, p.lng])]), { padding: [30, 30], maxZoom: 17 });
}

/* ---------- comisiones ---------- */
VISTAS.comisiones = async function comisiones() {
  let C; try { C = await api('GET', '/api/admin/comisiones'); } catch (e) { return falloEn(e); }
  const M = Object.fromEntries(C.pilotos.map(p => [p.id, p]));
  const tot = C.pilotos.reduce((a, p) => ({ g: a.g + p.generada, p: a.p + p.pagada, d: a.d + Math.max(0, -p.saldo), b: a.b + (p.bloqueado ? 1 : 0) }), { g: 0, p: 0, d: 0, b: 0 });
  const RC = C.recargas || [], pend = RC.filter(r => r.estado === 'pendiente'); recPend = pend.length; pintarPest();
  const ER = { pendiente: ['Por confirmar', 'a'], aprobada: ['Acreditada', 'v'], rechazada: ['No confirmada', 'r'] };
  $('#m').innerHTML = `
    <div class="caja"><h2>Recargas reportadas por los pilotos ${pend.length ? `<span class="est a">${pend.length} por confirmar</span>` : ''}</h2>
      <p class="nota">El piloto transfiere y escribe la referencia en su pantalla Saldo. Revise en su banco que el dinero llegó y confírmela: el saldo sube solo y al piloto le llega una notificación. La misma referencia no se puede usar dos veces.</p>
      ${RC.length ? `<div class="tabla"><table><thead><tr><th>Fecha</th><th>Piloto</th><th>Monto</th><th>Cómo</th><th>Referencia</th><th>Estado</th><th></th></tr></thead><tbody>${RC.map(r => `<tr><td>${fecha(r.creado)}</td><td>${esc(r.nombre)}<div class="mut peq">${esc(r.placa || '')} · ${tel(r.telefono)}</div></td><td><b>${q(r.monto)}</b></td><td>${esc((C.metodos || {})[r.metodo] || r.metodo)}</td><td>${esc(r.referencia || '—')}</td><td>${chip(ER, r.estado)}${r.motivo ? `<div class="mut peq">${esc(r.motivo)}</div>` : ''}</td>
        <td><div class="acc">${r.con_foto ? `<button data-comp="${r.id}">Comprobante</button>` : ''}${r.estado === 'pendiente' ? `<button class="si" data-rok="${r.id}">Confirmar</button><button class="no" data-rno="${r.id}">Rechazar</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>` : '<p class="nota">Todavía ningún piloto ha reportado una recarga desde la app.</p>'}</div>
    <div class="kp"><div><small>Comisión generada</small><b>${q(tot.g)}</b><em>Desde el inicio · ${C.comision_pct} % actual</em></div><div><small>Recargas recibidas</small><b>${q(tot.p)}</b><em>&nbsp;</em></div><div class="${tot.d > 0 ? 'alerta' : ''}"><small>Saldos negativos</small><b>${q(tot.d)}</b><em>Lo que deben los pilotos</em></div><div class="${tot.b ? 'alerta' : ''}"><small>Pilotos bloqueados</small><b>${tot.b}</b><em>Sin saldo para tomar viajes</em></div></div>
    <p class="nota">Saldo prepago: el piloto recarga por adelantado y cada viaje completado descuenta la comisión sola. Puede quedar negativo hasta ${q(C.limite_credito)} (cámbielo en Ajustes); debajo de eso no puede tomar viajes hasta recargar.</p>
    <div class="fichas" id="lista">${C.pilotos.length ? C.pilotos.map(p => `<div class="fi">
      <div class="t"><b>${esc(p.nombre)}</b>${p.bloqueado ? '<span class="est r">Sin saldo</span>' : chip(EP, p.estado)}</div>
      <div class="d">${esc(p.placa)} · ${pl(p.viajes, 'viaje completado', 'viajes completados')}${p.ultimo_pago ? ' · última recarga ' + dia(p.ultimo_pago) : ' · sin recargas aún'}</div>
      <div class="saldo"><div><small>Comisiones</small><b>${q(p.generada)}</b></div><div><small>Recargas</small><b>${q(p.pagada)}</b></div><div class="${p.saldo < 0 ? 'debe' : ''}"><small>Saldo</small><b>${q(p.saldo)}</b></div></div>
      <div class="acc" data-id="${p.id}"><button class="pri" data-pago>Registrar recarga</button>${p.saldo < 0 ? `<a href="${wa(p.telefono, `Hola ${p.nombre.split(' ')[0]}, le saluda GEAdrive. Su saldo es ${q(p.saldo)}. Recargue para seguir tomando viajes${C.recarga && C.recarga.transferencia ? `. Puede transferir aquí: ${C.recarga.transferencia}` : ''}. ¡Gracias por manejar con nosotros!`)}" target="_blank" rel="noopener">Recordar por WhatsApp</a>` : ''}</div>
    </div>`).join('') : '<div class="vacio-a">Todavía no hay pilotos.</div>'}</div>
    <div class="caja"><h2>Recargas recibidas</h2><div class="tabla"><table><thead><tr><th>Fecha</th><th>Piloto</th><th>Monto</th><th>Nota</th><th></th></tr></thead><tbody>${C.pagos.length ? C.pagos.map(g => `<tr style="${g.anulado ? 'opacity:.5' : ''}"><td>${fecha(g.creado)}</td><td>${esc(g.nombre)}</td><td><b>${q(g.monto)}</b></td><td>${g.tipo === 'bono' ? '<span class="est a">Bono</span> ' : g.tipo === 'descuento' ? '<span class="est g">Abono por bono</span> ' : ''}${esc(g.nota || '')}${g.anulado ? ' <span class="est r">Anulada</span>' : ''}</td><td>${g.anulado ? '' : `<div class="acc"><button data-anu="${g.id}">Anular</button></div>`}</td></tr>`).join('') : '<tr><td colspan="5" class="mut">Todavía no hay recargas.</td></tr>'}</tbody></table></div></div>`;
  $$('#lista .acc').forEach(a => { const p = M[a.dataset.id]; a.querySelector('[data-pago]').onclick = () => registrarPago(p); });
  const RM = Object.fromEntries(RC.map(r => [r.id, r]));
  $$('[data-comp]').forEach(b => b.onclick = () => accion(b, async () => { const r = await fetch(`${API}/api/admin/recargas/${b.dataset.comp}/comprobante`, { headers: { Authorization: 'Bearer ' + token } }); if (!r.ok) throw new Error('No se pudo cargar el comprobante.'); const u = URL.createObjectURL(await r.blob()); modal('Comprobante de ' + RM[b.dataset.comp].nombre, `<div class="cuerpo"><img src="${u}" alt="Comprobante" style="max-width:100%;border-radius:12px"></div>`); }));
  $$('[data-rok]').forEach(b => b.onclick = () => { const r = RM[b.dataset.rok]; const m = prompt(`Monto que llegó a la cuenta (Q). El piloto reportó ${q(r.monto)}:`, r.monto); if (m == null) return;
    accion(b, async () => { const j = await api('POST', `/api/admin/recargas/${r.id}`, { accion: 'aprobar', monto: Number(String(m).replace(',', '.')) }); toast(`Recarga confirmada. Nuevo saldo de ${r.nombre.split(' ')[0]}: ${q(j.cuenta.saldo)}.`); comisiones(); }); });
  $$('[data-rno]').forEach(b => b.onclick = () => { const r = RM[b.dataset.rno]; const m = prompt('¿Por qué no se confirma? El piloto verá este mensaje.', 'No encontramos una transferencia con esa referencia.'); if (!m) return;
    accion(b, async () => { await api('POST', `/api/admin/recargas/${r.id}`, { accion: 'rechazar', motivo: m }); toast('Recarga rechazada. Se le avisó al piloto.'); comisiones(); }); });
  $$('[data-anu]').forEach(b => b.onclick = () => { if (!confirmar('¿Anular esta recarga? Se restará del saldo del piloto.')) return; accion(b, async () => { await api('POST', `/api/admin/pagos/${b.dataset.anu}/anular`); toast('Recarga anulada.'); comisiones(); }); });
};
function registrarPago(p) {
  const c = modal('Registrar recarga', `<form class="cuerpo form" id="fpg">
    <p class="nota">${esc(p.nombre)} · saldo actual <b style="color:var(--blanco)">${q(p.saldo)}</b></p>
    <div><label for="pm">Monto recibido (Q)</label><input class="inp" id="pm" type="number" inputmode="decimal" step="0.01" min="0.01" value="${p.saldo < 0 ? -p.saldo : ''}" required></div>
    <div><label for="pn">Nota (opcional)</label><input class="inp" id="pn" maxlength="200" placeholder="Efectivo, depósito, transferencia…"></div>
    <div id="pe"></div><button class="btn rojo" id="pg">Guardar recarga</button></form>`);
  c.querySelector('#fpg').onsubmit = e => {
    e.preventDefault();
    accion(c.querySelector('#pg'), async () => {
      let j; try { j = await api('POST', '/api/admin/pagos', { piloto_id: p.id, monto: Number(c.querySelector('#pm').value), nota: c.querySelector('#pn').value.trim() || undefined }); }
      catch (er) { c.querySelector('#pe').innerHTML = `<div class="error">${esc(er.message)}</div>`; return; }
      c.cerrar(); toast(`Recarga guardada. Nuevo saldo: ${q(j.cuenta.saldo)}. Se le avisó al piloto.`); VISTAS.comisiones();
    });
  };
}

/* ---------- ajustes ---------- */
VISTAS.control = async function control() {
  let A; try { A = await api('GET', '/api/admin/ajustes'); } catch (e) { return falloEn(e); }
  const c = A.control, an = c.anuncio, z = c.zona, h = c.horario, tx = c.textos;
  let imagen = an.imagen || '', color = tx.color;
  const chk = (id, v, t) => `<label class="chk"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}> ${t}</label>`;
  const inp = (id, t, v, extra = '') => `<label class="l" for="${id}">${t}</label><input class="inp" id="${id}" value="${esc(v)}" ${extra}>`;
  const para = (id, v) => `<label class="l" for="${id}">Para quién</label><select class="inp" id="${id}">${[['todos', 'Todos'], ['pasajero', 'Pasajeros'], ['piloto', 'Pilotos']].map(([k, n]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  $('#m').innerHTML = `<form class="caja form" id="fc" style="max-width:640px" novalidate>
    <h2>Encender y apagar</h2>
    <p class="nota">Marcado = funciona. Los viajes que ya están en curso no se interrumpen.</p>
    ${chk('c_pedir_viajes', c.pedir_viajes, 'Pedir viajes')}${chk('c_conectar_pilotos', c.conectar_pilotos, 'Conectarse como piloto')}${chk('c_programados', c.programados, 'Programar viajes')}
    ${chk('c_registro_pasajeros', c.registro_pasajeros, 'Crear cuentas nuevas')}${chk('c_registro_pilotos', c.registro_pilotos, 'Registrar pilotos')}${chk('c_google', c.google, 'Entrar con Google')}
    <h2>Mantenimiento</h2>
    ${chk('mant', c.mantenimiento, 'Activar modo mantenimiento (detiene todo lo anterior)')}
    ${inp('mmsg', 'Mensaje que verán', c.mensaje_mantenimiento, 'maxlength="200"')}
    <h2>Anuncio dentro de la app</h2>
    ${chk('an_on', an.activo, 'Mostrar el anuncio')}${para('an_para', an.para)}
    ${inp('an_t', 'Título', an.titulo, 'maxlength="60"')}
    <label class="l" for="an_x">Texto</label><textarea class="inp" id="an_x" rows="3" maxlength="300" style="height:auto;padding:10px">${esc(an.texto)}</textarea>
    <label class="l" for="an_f">Imagen (opcional)</label><input type="file" id="an_f" accept="image/*">
    <img id="an_v" alt="" style="max-width:220px;border-radius:10px" ${imagen ? `src="${esc(imagen)}"` : 'hidden'}><button type="button" class="btn borde" id="an_q">Quitar imagen</button>
    <h2>Textos y color</h2>
    <p class="nota">Vacío = el texto original.</p>
    ${inp('tx_t', 'Título de la pantalla de bienvenida', tx.titulo, 'maxlength="60" placeholder="Usted pone el precio. Viaje seguro."')}
    ${inp('tx_l', 'Frase debajo del título', tx.lema, 'maxlength="140"')}
    <label class="l" for="tx_c">Color de botones y acentos</label><input type="color" id="tx_c" value="${esc(tx.color || '#D73A2E')}" style="width:80px;height:40px">
    <button type="button" class="btn borde" id="tx_r">Usar el color original</button>
    <h2>Zona de servicio</h2>
    ${chk('z_on', z.activa, 'Solo permitir recoger dentro de la zona')}
    ${inp('z_lat', 'Centro: latitud', z.lat, 'inputmode="decimal"')}${inp('z_lng', 'Centro: longitud', z.lng, 'inputmode="text"')}
    <button type="button" class="btn borde" id="z_yo">Usar mi ubicación como centro</button>
    ${inp('z_r', 'Radio en kilómetros', z.radio_km, 'inputmode="decimal"')}
    <h2>Horario</h2>
    ${chk('h_on', h.activo, 'Limitar el horario del servicio')}
    ${inp('h_d', 'Desde', h.desde, 'type="time"')}${inp('h_h', 'Hasta', h.hasta, 'type="time"')}
    <h2>Reglas por vehículo</h2>
    <p class="nota">Auto: en el casco urbano y durante la jornada, solo para 4 personas. Mototaxi: solo en su jornada. Moto: sin límite.</p>
    ${chk('r_on', c.reglas.activo, 'Aplicar las reglas')}
    ${inp('r_km', 'Casco urbano: radio en kilómetros', c.reglas.casco_km, 'inputmode="decimal"')}
    ${inp('r_mk', 'Mototaxi: distancia máxima en km', c.reglas.mototaxi_km, 'inputmode="decimal"')}
    ${inp('r_lat', 'Casco urbano: latitud del centro', c.reglas.lat, 'inputmode="decimal"')}${inp('r_lng', 'Casco urbano: longitud del centro', c.reglas.lng, 'inputmode="text"')}
    ${inp('r_d', 'Jornada del mototaxi: desde', c.reglas.desde, 'type="time"')}${inp('r_h', 'Hasta', c.reglas.hasta, 'type="time"')}
    <button class="btn rojo" id="gc">Guardar control</button>
  </form>
  <form class="caja form" id="fv" style="max-width:640px;margin-top:14px" novalidate>
    <h2>Enviar notificación al teléfono</h2>
    <p class="nota">Llega a quienes tienen los avisos activados. Máximo 10 al día.</p>
    ${para('av_para', 'todos')}${inp('av_t', 'Título', '', 'maxlength="60"')}${inp('av_x', 'Mensaje', '', 'maxlength="180"')}
    <button class="btn rojo" id="av">Enviar notificación</button>
  </form>`;
  const v = id => $('#' + id).value, on = id => $('#' + id).checked;
  const verImg = () => { const i = $('#an_v'); i.hidden = !imagen; if (imagen) i.src = imagen; };
  $('#an_q').onclick = () => { imagen = ''; $('#an_f').value = ''; verImg(); };
  $('#an_f').onchange = async () => {
    const f = $('#an_f').files[0]; if (!f) return;
    try {
      const m = await createImageBitmap(f), k = Math.min(1, 800 / Math.max(m.width, m.height));
      const l = document.createElement('canvas'); l.width = m.width * k; l.height = m.height * k;
      l.getContext('2d').drawImage(m, 0, 0, l.width, l.height);
      for (let q = 0.8; q > 0.2; q -= 0.15) { imagen = l.toDataURL('image/jpeg', q); if (imagen.length <= 140000) break; }
      verImg();
    } catch { toast('No se pudo leer esa imagen.'); }
  };
  $('#tx_c').oninput = () => { color = v('tx_c'); };
  $('#tx_r').onclick = () => { color = ''; $('#tx_c').value = '#D73A2E'; toast('Toque Guardar para aplicar el color original.'); };
  $('#z_yo').onclick = () => navigator.geolocation.getCurrentPosition(p => { $('#z_lat').value = p.coords.latitude.toFixed(5); $('#z_lng').value = p.coords.longitude.toFixed(5); }, () => toast('No se pudo leer su ubicación.'));
  $('#fc').onsubmit = e => { e.preventDefault();
    if (on('mant') && !c.mantenimiento && !confirm('¿Activar mantenimiento? Nadie podrá pedir viajes hasta que lo apague.')) return;
    accion($('#gc'), async () => {
      const body = { mantenimiento: on('mant'), mensaje_mantenimiento: v('mmsg'),
        anuncio: { activo: on('an_on'), para: v('an_para'), titulo: v('an_t'), texto: v('an_x'), imagen },
        textos: { titulo: v('tx_t'), lema: v('tx_l'), color },
        zona: { activa: on('z_on'), lat: Number(v('z_lat')), lng: Number(v('z_lng')), radio_km: Number(v('z_r')) },
        horario: { activo: on('h_on'), desde: v('h_d'), hasta: v('h_h') },
        reglas: { activo: on('r_on'), casco_km: Number(v('r_km')), mototaxi_km: Number(v('r_mk')), lat: Number(v('r_lat')), lng: Number(v('r_lng')), desde: v('r_d'), hasta: v('r_h') } };
      for (const k of ['pedir_viajes', 'conectar_pilotos', 'programados', 'registro_pasajeros', 'registro_pilotos', 'google']) body[k] = on('c_' + k);
      await api('POST', '/api/admin/control', body);
      c.mantenimiento = body.mantenimiento; toast('Guardado.');
    });
  };
  $('#fv').onsubmit = e => { e.preventDefault(); if (!confirm('¿Enviar esta notificación?')) return;
    accion($('#av'), async () => { const j = await api('POST', '/api/admin/aviso', { para: v('av_para'), titulo: v('av_t'), texto: v('av_x') }); toast(`Enviando a ${j.cuentas} cuentas.`); $('#av_t').value = ''; $('#av_x').value = ''; });
  };
};
VISTAS.ajustes = async function ajustes() {
  let A, PR; try { [A, PR] = await Promise.all([api('GET', '/api/admin/ajustes'), api('GET', '/api/admin/promo')]); } catch (e) { return falloEn(e); }
  const T = A.tarifas, P = PR.promo, CP = A.comision_promo_cfg, CT = A.comision_tipos || {};
  $('#m').innerHTML = `<form class="caja form" id="fa" style="max-width:640px">
    <h2>Vehículos con servicio</h2>
    <p class="nota" style="margin-top:-6px">Solo los tipos marcados aparecen en la app para pedir viaje y para registrarse como piloto. Puede activar los demás cuando tenga pilotos suficientes.</p>
    <div class="tipos-on">${Object.entries(TIPO).map(([k, n]) => `<label class="chk"><input type="checkbox" data-tipo="${k}" ${(A.tipos || ['mototaxi']).includes(k) ? 'checked' : ''}> ${n}</label>`).join('')}</div>
    <h2 style="margin-top:8px">Tarifas sugeridas</h2>
    <p class="nota" style="margin-top:-6px">Precio por tramos: el <b>mínimo</b> cubre los primeros km (viajes dentro de la misma zona) y luego sube el <b>aumento</b> cada tantos km. El pasajero y el piloto solo pueden ofrecer precios que suban de ese aumento en ese aumento (Q10, Q15, Q20…).</p>
    <div class="tar tar4"><span></span><span class="h">Mínimo (Q)</span><span class="h">Cubre (km)</span><span class="h">Aumento (Q)</span><span class="h">Cada (km)</span>
      ${Object.entries(TIPO).map(([k, n]) => `<b>${n}</b>${['minimo', 'incluye_km', 'paso', 'cada_km'].map(c => `<input class="inp" type="number" inputmode="decimal" step="${c === 'minimo' || c === 'paso' ? 1 : 0.5}" min="0" data-t="${k}" data-c="${c}" value="${(T[k] || {})[c] ?? ''}" aria-label="${n} ${c}">`).join('')}`).join('')}</div>
    <div class="nota" id="ej"></div>
    <div><label for="arc">Recargo por recoger en la puerta de la casa (Q)</label><input class="inp" id="arc" type="number" inputmode="numeric" step="1" min="0" max="100" value="${A.recargo_casa ?? 5}"><p class="nota" style="margin-top:6px">Al pedir, el pasajero elige si lo recogen en la calle o lugar público, o en la puerta de su casa. Con casa, la app le sugiere el precio con este recargo. Puede ofrecer menos y el piloto decide si acepta o contraoferta. Use un múltiplo del aumento de la tarifa. Q0 = sin recargo; el piloto igual ve que es en la casa.</p></div>
    <h2 style="margin-top:8px">Registro facial</h2>
    <div class="chk" style="grid-template-columns:1fr"><label><input type="checkbox" id="arf" ${A.rostro_obligatorio !== false ? 'checked' : ''}>Obligatorio antes de pedir un viaje o conectarse</label></div>
    <p class="nota" style="margin-top:-6px">Pasajeros y pilotos se toman una selfie en vivo que queda en el archivo interno (pestaña Registro facial). Apáguelo solo si hay problemas con la cámara de muchos teléfonos.</p>
    <h2 style="margin-top:8px">Comisión de GEAdrive</h2>
    <div><label for="ac">Comisión general (%)</label><input class="inp" id="ac" type="number" inputmode="decimal" step="0.5" min="0" max="50" value="${A.comision_general}"><p class="nota" style="margin-top:6px">Se aplica a los viajes que terminen desde ahora; los anteriores conservan la suya. Con 0 % y sin promoción con fecha, la app se lo muestra a los pilotos como «por tiempo limitado».</p></div>
    <div class="tar" style="grid-template-columns:repeat(3,1fr)">${Object.entries(TIPO).map(([k, n]) => `<span class="h">${n} (%)</span>`).join('')}${Object.keys(TIPO).map(k => `<input class="inp" type="number" inputmode="decimal" step="0.5" min="0" max="50" data-ct="${k}" value="${CT[k] ?? ''}" placeholder="General">`).join('')}</div>
    <p class="nota" style="margin-top:-6px">Comisión por tipo de vehículo. Vacío = usa la general.</p>
    <div><label for="acm">Comisión mínima por viaje (Q)</label><input class="inp" id="acm" type="number" inputmode="decimal" step="0.25" min="0" max="50" value="${A.comision_min || ''}" placeholder="Sin mínimo"><p class="nota" style="margin-top:6px">Si el porcentaje da menos, se cobra este mínimo (nunca más que el precio). Solo cuando la comisión es mayor que 0 %.</p></div>
    <div class="chk" style="grid-template-columns:1fr"><label><input type="checkbox" id="apa" ${CP && CP.activa ? 'checked' : ''}>Promoción de comisión con fecha de fin</label></div>
    <div class="tar" style="grid-template-columns:1fr 1fr"><span class="h">Comisión durante la promoción (%)</span><span class="h">Hasta (incluido)</span>
      <input class="inp" id="apct" type="number" inputmode="decimal" step="0.5" min="0" max="50" value="${CP ? CP.pct : 0}"><input class="inp" id="aph" type="date" value="${esc(CP ? CP.hasta : '')}" style="color-scheme:dark"></div>
    <p class="nota" style="margin-top:-6px">Mientras dure, todos los viajes pagan esta comisión y la app les dice a los pilotos hasta qué fecha. Al día siguiente rige la comisión normal sin tocar nada.</p>
    <h2 style="margin-top:8px">Verificación de registro</h2>
    <div class="chk" style="grid-template-columns:1fr"><label><input type="checkbox" id="vpa" ${A.verificacion_pausada ? 'checked' : ''}>Pausar el código de verificación por correo (registro y recuperar PIN)</label></div>
    <p class="nota" style="margin-top:-6px">Úselo solo durante las pruebas con verificadores. Mientras esté marcado, cualquiera puede registrarse sin confirmar su correo. Desmárquelo y guarde antes del lanzamiento público para volver a exigir el código.</p>
    <h2 style="margin-top:8px">Documentos de los pilotos</h2>
    <p class="nota" style="margin-top:-6px">Siempre se piden: foto de perfil, DPI (frente y reverso), licencia vigente, tarjeta de circulación, foto del vehículo y foto de la placa. Usted aprueba cada uno en Pilotos → Revisar documentos.</p>
    <div class="chk" style="grid-template-columns:1fr"><label><input type="checkbox" id="pant" ${A.pedir_antecedentes ? 'checked' : ''}>Pedir también antecedentes penales y policíacos</label></div>
    <div class="tar" style="grid-template-columns:1fr 1fr"><span class="h">Vigencia de los antecedentes (meses)</span><span class="h">Plazo para los pilotos que ya trabajan</span>
      <input class="inp" id="pam" type="number" min="1" max="24" step="1" value="${A.antecedentes_meses || 6}"><input class="inp" id="dpl" type="date" value="${esc(A.docs_plazo || '')}" style="color-scheme:dark"></div>
    <p class="nota" style="margin-top:-6px">Hasta el plazo, los pilotos activos siguen trabajando mientras suben lo que les falta; después, sin un documento obligatorio no pueden conectarse. Sin fecha, a los que ya trabajan no se les exige todavía. Con la licencia vencida no se conectan en ningún caso. Si activa los antecedentes, ponga un plazo nuevo.</p>
    <h2 style="margin-top:8px">Soporte</h2>
    <div><label for="as">WhatsApp de soporte (8 números)</label><input class="inp" id="as" inputmode="numeric" maxlength="9" value="${esc(A.soporte)}" placeholder="Ej. 42790000"><p class="nota" style="margin-top:6px">Aparece en la pantalla Cuenta de pasajeros y pilotos. Vacío = no se muestra.</p></div>
    <h2 style="margin-top:8px">Saldo prepago de pilotos</h2>
    <div><label for="al">Límite de crédito (Q)</label><input class="inp" id="al" type="number" inputmode="decimal" step="1" min="0" max="1000" value="${A.limite_credito}"><p class="nota" style="margin-top:6px">Cuánto puede quedar debiendo un piloto antes de que se bloquee. Con Q0 solo trabaja con saldo a favor.</p></div>
    <div><label for="ai">Cómo recargar (lo ve el piloto)</label><textarea class="inp" id="ai" maxlength="600" style="height:96px;padding:10px 14px;resize:vertical" placeholder="Ej. Deposite o transfiera a Banco Industrial, cuenta monetaria 000-000000-0 a nombre de GEA Grupo Empresarial Armas, y envíe la foto del comprobante por WhatsApp.">${esc(A.recarga.instrucciones)}</textarea></div>
    <div><label for="at2">Enlace de transferencia · Banco Industrial (GEA Grupo Empresarial Armas)</label><input class="inp" id="at2" inputmode="url" maxlength="300" value="${esc(A.recarga.transferencia || '')}" placeholder="https://belappgt.bi.com.gt/qr?…"><p class="nota" style="margin-top:6px">El piloto ve el botón «Transferir con Banco Industrial» en su pantalla Saldo. Vacío = no se muestra.</p></div>
    <div><label for="az">Número Zigi para recargas (8 números)</label><input class="inp" id="az" inputmode="numeric" maxlength="9" value="${esc(A.recarga.zigi || '')}" placeholder="Ej. 55876303"><p class="nota" style="margin-top:6px">El piloto lo ve junto al código QR y lo puede copiar. Vacío = no se muestra.</p></div>
    <div><label for="ae2">Enlace de pago con tarjeta (opcional)</label><input class="inp" id="ae2" inputmode="url" maxlength="300" value="${esc(A.recarga.enlace)}" placeholder="https://… (link de cobro de su banco)"><p class="nota" style="margin-top:6px">Si su banco le da un link de cobro, péguelo aquí y el piloto verá el botón "Pagar con tarjeta".</p></div>
    <h2 style="margin-top:8px">Promoción de bienvenida</h2>
    <p class="nota" style="margin-top:-6px">Usos: ${PR.usos.pasajero} pasajeros y ${PR.usos.piloto} pilotos${P.usos_max ? ` de ${P.usos_max}` : ''}. Costo hasta hoy: ${q(PR.gastado.descuentos_viajes)} en descuentos de viajes y ${q(PR.gastado.bonos_pilotos)} en saldo regalado a pilotos. Bonos de pasajeros sin usar: ${q(PR.bono_pendiente)}.</p>
    <div class="chk" style="grid-template-columns:1fr"><label><input type="checkbox" id="pa" ${P.activa ? 'checked' : ''}>Promoción activa</label></div>
    <div><label for="pc">Código</label><input class="inp" id="pc" maxlength="20" value="${esc(P.codigo)}" style="text-transform:uppercase"></div>
    <div class="tar" style="grid-template-columns:repeat(3,1fr)"><span class="h">Bono pasajero (Q)</span><span class="h">Máx. por viaje (Q)</span><span class="h">Saldo piloto (Q)</span>
      <input class="inp" id="pp" type="number" min="0" step="1" value="${P.pasajero}"><input class="inp" id="pv" type="number" min="0" step="1" value="${P.por_viaje}"><input class="inp" id="pi" type="number" min="0" step="1" value="${P.piloto}"></div>
    <div class="tar" style="grid-template-columns:1fr 1fr"><span class="h">Vence</span><span class="h">Límite de usos</span>
      <input class="inp" id="pf" type="date" value="${esc(P.vence)}" style="color-scheme:dark"><input class="inp" id="pu" type="number" min="0" step="1" value="${P.usos_max}"></div>
    <p class="nota">El bono del pasajero se descuenta al aceptar un piloto; GEAdrive le abona ese descuento al saldo del piloto. Solo cuentas nuevas, un uso por número.</p>
    <div id="ae"></div><button class="btn rojo" id="ag">Guardar ajustes</button></form>`;
  const leerT = () => Object.fromEntries(Object.keys(TIPO).map(k => [k, Object.fromEntries(['minimo', 'incluye_km', 'paso', 'cada_km'].map(c => [c, Number($(`[data-t="${k}"][data-c="${c}"]`).value)]))]));
  const ejemplo = () => { const t = leerT().mototaxi, p = d => t.minimo + t.paso * Math.ceil(Math.max(0, d - t.incluye_km) / t.cada_km); $('#ej').textContent = `Mototaxi: 2 km ${q(p(2))} · 4 km ${q(p(4))} · 6 km ${q(p(6))} · 8 km ${q(p(8))} · 10 km ${q(p(10))}`; };
  $$('[data-t]').forEach(i => i.oninput = ejemplo); ejemplo();
  $('#fa').onsubmit = e => {
    e.preventDefault();
    accion($('#ag'), async () => {
      try { await api('POST', '/api/admin/ajustes', { tipos: [...document.querySelectorAll('[data-tipo]')].filter(x => x.checked).map(x => x.dataset.tipo), tarifas: leerT(), recargo_casa: Number($('#arc').value), rostro_obligatorio: $('#arf').checked, comision: Number($('#ac').value), comision_tipos: Object.fromEntries($$('[data-ct]').map(i => [i.dataset.ct, i.value])), comision_min: $('#acm').value,
        comision_promo: $('#apa').checked ? { activa: true, pct: Number($('#apct').value), hasta: $('#aph').value } : { activa: false }, pedir_antecedentes: $('#pant').checked, verificacion_pausada: $('#vpa').checked, antecedentes_meses: Number($('#pam').value), docs_plazo: $('#dpl').value || null, soporte: $('#as').value, limite_credito: Number($('#al').value), recarga: { instrucciones: $('#ai').value, enlace: $('#ae2').value, transferencia: $('#at2').value, zigi: $('#az').value }, promo: { activa: $('#pa').checked, codigo: $('#pc').value, pasajero: Number($('#pp').value), por_viaje: Number($('#pv').value), piloto: Number($('#pi').value), vence: $('#pf').value, usos_max: Number($('#pu').value) } }); }
      catch (er) { $('#ae').innerHTML = `<div class="error">${esc(er.message)}</div>`; return; }
      $('#ae').innerHTML = ''; toast('Ajustes guardados. Ya se aplican en la app.');
    });
  };
};

/* ---------- incidentes: atención y procedimiento ---------- */
const GRAV = { critica: ['Crítica', 'r'], alta: ['Alta', 'a'], media: ['Media', 'g'], baja: ['Baja', 'g'] };
const EINC = { nuevo: ['Nuevo', 'r'], en_atencion: ['En atención', 'a'], resuelto: ['Resuelto', 'v'], cerrado: ['Cerrado', 'g'] };
const META_TXT = { critica: '5 minutos', alta: '30 minutos', media: '24 horas', baja: '3 días' };
const PROCEDIMIENTO = `<details class="proc"><summary>Procedimiento para incidentes de GEAdrive</summary><ol>
  <li><b>Recibir.</b> Todo reporte llega aquí y como notificación. Los críticos (SOS, accidente, agresión, robo) llegan como «EMERGENCIA».</li>
  <li><b>Atender a tiempo.</b> Primera atención: crítica en 5 minutos, alta en 30 minutos, media en 24 horas y baja en 3 días. Los atrasados se marcan en rojo.</li>
  <li><b>Contactar.</b> Llame o escriba por WhatsApp a quien reportó. Si hay peligro: que llame a la PNC al 110 (o llame usted). En accidentes con heridos: Bomberos 122 o 123 y Cruz Roja 125. Dé a la PNC el enlace de seguimiento en vivo, la placa y los datos del piloto.</li>
  <li><b>Proteger.</b> Si se señala a alguien por agresión, robo, acoso o vehículo distinto, suspenda su cuenta de forma preventiva mientras investiga.</li>
  <li><b>Investigar.</b> Revise el viaje (recorrido, mensajes, llamadas y horas), los reportes anteriores y las faltas de ambas partes. Escuche también a la otra persona. Lo del viaje se conserva mientras exista el reporte.</li>
  <li><b>Decidir.</b> Advertencia, suspensión temporal, baja definitiva, ajuste del cobro o acompañar la denuncia ante el Ministerio Público o la PNC.</li>
  <li><b>Responder.</b> Escriba una respuesta visible para quien reportó (le llega como notificación). Las notas internas no las ve.</li>
  <li><b>Cerrar.</b> Marque «Resuelto» explicando qué se hizo. Cada mes, revise los reportes para encontrar pilotos con reportes repetidos y zonas u horas de riesgo.</li></ol></details>`;
VISTAS.incidentes = async function incidentes() {
  let I; try { I = await api('GET', '/api/admin/incidentes'); } catch (e) { return falloEn(e); }
  if (actual() !== 'incidentes') return;
  incAbiertos = I.abiertos; incCriticos = I.criticos; pintarPest();
  $('#m').innerHTML = `<div class="kp"><div class="${I.criticos ? 'alerta' : ''}"><small>Críticos abiertos</small><b>${I.criticos}</b><em>Meta: atender en 5 min</em></div><div><small>Abiertos</small><b>${I.abiertos}</b><em>Nuevos o en atención</em></div><div class="${I.atrasados ? 'alerta' : ''}"><small>Atrasados</small><b>${I.atrasados}</b><em>Pasaron su tiempo meta</em></div><div><small>Total</small><b>${I.incidentes.length}</b><em>Últimos 300</em></div></div>
    ${PROCEDIMIENTO}
    <div class="filtros"><select class="inp" id="fe" style="flex:0 0 auto"><option value="abiertos">Abiertos</option><option value="">Todos</option><option value="resuelto">Resueltos</option><option value="cerrado">Cerrados</option></select></div>
    <div class="fichas" id="lista"></div>`;
  const pinta = () => {
    const fe = $('#fe').value, l = I.incidentes.filter(x => !fe || (fe === 'abiertos' ? ['nuevo', 'en_atencion'].includes(x.estado) : x.estado === fe));
    $('#lista').innerHTML = l.length ? l.map(x => `<div class="fi ${x.atrasado ? 'atrasado' : ''} ${x.gravedad === 'critica' && x.estado === 'nuevo' ? 'critico' : ''}">
      <div class="t"><b>${esc(x.nombre)}</b>${chip(GRAV, x.gravedad)}${chip(EINC, x.estado)}${x.atrasado ? '<span class="est r">Atrasado</span>' : ''}</div>
      <div class="d">${fecha(x.creado)} · reporta ${esc(x.reporta_nombre)} (${x.rol === 'piloto' ? 'piloto' : 'pasajero'}, <a href="${wa(x.reporta_tel)}" target="_blank" rel="noopener">${tel(x.reporta_tel)}</a>)${x.contra_nombre ? ` · sobre ${esc(x.contra_nombre)}${x.contra_placa && x.contra_rol === 'piloto' ? ' (' + esc(x.contra_placa) + ')' : ''}${x.contra_estado === 'suspendido' ? ' <span class="est r">suspendido</span>' : ''}` : ''}</div>
      ${x.origen_txt ? `<div class="d">Viaje: ${esc(x.origen_txt)} → ${esc(x.destino_txt)}</div>` : ''}
      ${x.descripcion ? `<div class="m" style="white-space:pre-wrap;color:var(--blanco,#F7F8F9)">${esc(x.descripcion)}</div>` : ''}
      <div class="acc"><button class="pri" data-inc="${x.id}">Atender</button><a href="tel:${esc(x.reporta_tel)}">Llamar</a><a href="${wa(x.reporta_tel, 'Hola, le saluda GEAdrive por su reporte.')}" target="_blank" rel="noopener">WhatsApp</a></div></div>`).join('') : '<div class="vacio-a">No hay reportes con ese filtro.</div>';
    $$('[data-inc]').forEach(b => b.onclick = () => atenderIncidente(b.dataset.inc, incidentes));
  };
  $('#fe').onchange = pinta; pinta();
  cada(30000, () => { if (!document.querySelector('.modal')) incidentes(); });
};
async function atenderIncidente(id, luego) {
  const c = modal('Reporte', '<div class="cuerpo"><div class="cargando" style="padding:40px"><i></i></div></div>', true);
  let D; try { D = await api('GET', `/api/admin/incidentes/${id}`); } catch (e) { c.querySelector('.cuerpo').innerHTML = `<div class="error">${esc(e.message)}</div>`; return; }
  const i = D.incidente, v = D.viaje, per = (x, t) => x ? `<div class="persona"><small>${t}</small><b>${esc(x.nombre)}</b><span>${x.rol === 'piloto' ? 'Piloto' : 'Pasajero'} · <a href="${wa(x.telefono)}" target="_blank" rel="noopener">${tel(x.telefono)}</a>${x.placa && x.rol === 'piloto' ? ' · ' + esc(x.placa) : ''} · ${chip(EP, x.estado)}</span><span class="mut peq">${x.calificacion ? '★ ' + x.calificacion + ' · ' : ''}${pl(x.reportes_en_contra, 'reporte anterior en su contra', 'reportes anteriores en su contra')} · ${pl(x.faltas, 'falta')}</span></div>` : '';
  const hora = ts => ts ? new Date(ts).toLocaleTimeString('es-GT', { hour: 'numeric', minute: '2-digit' }) : '—';
  const seguir = v && v.seguir ? `${location.origin}/seguir/#${v.seguir}` : '';
  c.querySelector('header b').textContent = `${i.nombre} · ${fecha(i.creado)}`;
  c.querySelector('.cuerpo').innerHTML = `
    <div class="fila-t">${chip(GRAV, i.gravedad)}${chip(EINC, i.estado)}<span class="nota">Meta de atención: ${META_TXT[i.gravedad]}${i.atendido ? ' · atendido ' + fecha(i.atendido) : ''}</span></div>
    ${i.descripcion ? `<p style="white-space:pre-wrap;margin:10px 0">${esc(i.descripcion)}</p>` : ''}
    ${i.lat != null ? `<p class="nota">Ubicación al reportar: <a href="https://www.google.com/maps?q=${i.lat},${i.lng}" target="_blank" rel="noopener">${i.lat}, ${i.lng}</a></p>` : ''}
    <div class="personas">${per(D.reporta, 'Reporta')}${per(D.contra, 'Sobre')}</div>
    ${v ? `<div class="caja-int"><div><b>Viaje</b> ${chip(EST, v.estado)} ${esc(v.origen_txt)} → ${esc(v.destino_txt)} · ${q(v.precio_final ?? v.oferta)}</div>
      <div class="nota">Pedido ${fecha(v.creado)} · aceptado ${hora(v.aceptado_ts)} · llegó ${hora(v.llego_ts)} · inició ${hora(v.inicio_ts)} · terminó ${hora(v.fin_ts)}${v.cancelado_por ? ' · cancelado por ' + esc(v.cancelado_por) : ''}${v.rev_motivo ? ' · alerta de ' + esc(v.rev_motivo) + (v.rev_resp ? ' (respondió: ' + esc(v.rev_resp) + ')' : '') : ''}</div>
      <div class="acc" style="margin-top:6px"><button data-rec>Ver recorrido</button>${seguir ? `<button data-seg>Copiar enlace en vivo (para la PNC)</button>` : ''}</div>
      ${D.chat.length ? `<details style="margin-top:8px"><summary>Mensajes del viaje (${D.chat.length})</summary><div class="hilo-a">${D.chat.map(m => `<div><small>${m.rol === 'sistema' ? 'Sistema' : m.rol === 'piloto' ? 'Piloto' : 'Pasajero'} · ${hora(m.ts)}</small>${esc(m.texto)}</div>`).join('')}</div></details>` : ''}
      ${D.llamadas.length ? `<div class="nota" style="margin-top:6px">Llamadas: ${D.llamadas.map(l => `${hora(l.creado)} ${l.estado}${l.inicio_ts && l.fin_ts ? ' (' + Math.round((l.fin_ts - l.inicio_ts) / 1000) + ' s)' : ''}`).join(' · ')}</div>` : ''}</div>` : ''}
    <b style="display:block;margin-top:12px">Seguimiento</b>
    <div class="hilo-a">${D.notas.map(n => `<div class="${n.visible ? 'vis' : ''}"><small>${n.autor === 'sistema' ? 'Sistema' : n.autor === 'admin' ? 'GEAdrive' : 'Usuario'} · ${fecha(n.ts)}${n.visible ? ' · visible para el usuario' : ' · interna'}</small>${esc(n.texto)}</div>`).join('')}</div>
    <form class="col" id="fi" style="gap:10px;margin-top:12px">
      <textarea class="inp" id="nota" maxlength="1000" style="height:90px;padding:10px 12px" placeholder="Nota o respuesta"></textarea>
      <label class="chk"><input type="checkbox" id="vis"> Enviarla al usuario como respuesta (le llega una notificación)</label>
      <div class="fila-t"><label class="nota" for="est">Estado</label><select class="inp" id="est" style="width:auto">${Object.entries(EINC).map(([k, [t]]) => `<option value="${k}" ${i.estado === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <label class="nota" for="gr">Gravedad</label><select class="inp" id="gr" style="width:auto">${Object.entries(GRAV).map(([k, [t]]) => `<option value="${k}" ${i.gravedad === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div id="ferr"></div>
      <div class="acc"><button class="pri" id="gi">Guardar</button>${D.contra ? (D.contra.estado === 'suspendido' ? `<button data-med="reactivar">Reactivar a ${esc(D.contra.nombre.split(' ')[0])}</button>` : `<button class="no" data-med="suspender">Suspender a ${esc(D.contra.nombre.split(' ')[0])} (preventivo)</button>`) : ''}</div></form>`;
  const r = c.querySelector('[data-rec]'); r && (r.onclick = () => recorrido(v.id));
  const sg = c.querySelector('[data-seg]'); sg && (sg.onclick = async () => { try { await navigator.clipboard.writeText(seguir); toast('Enlace copiado.'); } catch { prompt('Copie el enlace:', seguir); } });
  const guardarInc = async extra => {
    const b = { estado: c.querySelector('#est').value, gravedad: c.querySelector('#gr').value, ...extra };
    const n = c.querySelector('#nota').value.trim();
    if (n) { b.nota = n; b.visible = c.querySelector('#vis').checked; }
    if (['resuelto', 'cerrado'].includes(b.estado) && b.estado !== i.estado) { if (!n) throw new Error('Escriba en la nota cómo se resolvió.'); b.resolucion = n; }
    if (b.estado === i.estado) delete b.estado; if (b.gravedad === i.gravedad) delete b.gravedad;
    await api('POST', `/api/admin/incidentes/${i.id}`, b);
  };
  c.querySelector('#fi').onsubmit = e => { e.preventDefault(); accion(c.querySelector('#gi'), async () => { try { await guardarInc({}); } catch (er) { c.querySelector('#ferr').innerHTML = `<div class="error">${esc(er.message)}</div>`; return; } toast('Guardado.'); c.cerrar(); luego && luego(); }); };
  c.querySelectorAll('[data-med]').forEach(b => b.onclick = () => { const s = b.dataset.med === 'suspender'; if (!confirmar(s ? `¿Suspender la cuenta de ${D.contra.nombre}? No podrá usar la app mientras investiga.` : `¿Reactivar la cuenta de ${D.contra.nombre}?`)) return;
    accion(b, async () => { try { await guardarInc({ medida: b.dataset.med }); } catch (er) { c.querySelector('#ferr').innerHTML = `<div class="error">${esc(er.message)}</div>`; return; } toast(s ? 'Cuenta suspendida.' : 'Cuenta reactivada.'); c.cerrar(); atenderIncidente(id, luego); }); });
}

/* ---------- finanzas: modelo económico ---------- */
const mesTxt = m => new Date(m + '-15T12:00:00Z').toLocaleDateString('es-GT', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const mesCorto = m => new Date(m + '-15T12:00:00Z').toLocaleDateString('es-GT', { month: 'short', timeZone: 'UTC' });
let mesFin = null;
function serieFin(s) {
  const W = 720, H = 190, x0 = 46, y0 = 14, ab = H - 40, max = Math.max(1, ...s.flatMap(d => [d.comisiones, d.costos])), min = Math.min(0, ...s.map(d => d.resultado)), esc2 = v => ab * (v - min) / (max - min || 1), bw = (W - x0 - 10) / s.length;
  const cero = y0 + ab - esc2(0);
  const barras = s.map((d, i) => { const x = x0 + i * bw + 8, w = (bw - 16) / 2;
    return `<rect x="${x}" y="${y0 + ab - esc2(d.comisiones)}" width="${w}" height="${Math.max(1, esc2(d.comisiones) - esc2(0))}" rx="3" fill="#2FA36B"><title>Comisiones ${q(d.comisiones)}</title></rect>
      <rect x="${x + w + 2}" y="${y0 + ab - esc2(d.costos)}" width="${w}" height="${Math.max(1, esc2(d.costos) - esc2(0))}" rx="3" fill="#D73A2E"><title>Costos y promociones ${q(d.costos)}</title></rect>
      <text x="${x + w}" y="${H - 18}" text-anchor="middle" font-size="11" fill="#8C959F">${mesCorto(d.mes)}</text>
      <text x="${x + w}" y="${H - 4}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${d.resultado < 0 ? '#ff8a80' : '#5fd39a'}">${q(d.resultado)}</text>`; }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Comisiones contra costos por mes">${barras}<line x1="${x0}" x2="${W - 6}" y1="${cero}" y2="${cero}" stroke="#3A3E44"/></svg>`;
}
VISTAS.finanzas = async function finanzas() {
  const hoyM = hoyGT().slice(0, 7); mesFin = mesFin || hoyM;
  let F; try { F = await api('GET', '/api/admin/finanzas?mes=' + mesFin); } catch (e) { return falloEn(e); }
  if (actual() !== 'finanzas') return;
  const a = F.actual, pv = a.por_viaje, com = F.comision;
  const efect = Object.entries(com.efectiva).filter(([k]) => F.tipos_activos.includes(k)).map(([k, v]) => `${TIPO[k]} ${v} %`).join(' · ');
  $('#m').innerHTML = `
    <div class="filtros"><button id="mA" aria-label="Mes anterior">‹</button><b style="min-width:150px;text-align:center;text-transform:capitalize">${mesTxt(F.mes)}</b><button id="mS" aria-label="Mes siguiente" ${F.mes >= hoyM ? 'disabled' : ''}>›</button>
      <span class="nota">Comisión vigente: ${efect}${com.promo_vigente ? ` (promoción hasta el ${dia(Date.parse(com.promo.hasta + 'T12:00:00-06:00'))})` : ''}${com.minima ? ` · mínima ${q(com.minima)} por viaje` : ''} · <a href="#ajustes">cambiar</a></span></div>
    <div class="kp">
      <div><small>Viajes completados</small><b>${a.viajes}</b><em>Cobrado por pilotos: ${q(a.gmv)}</em></div>
      <div><small>Ingresos (comisiones)</small><b>${q(a.comisiones)}</b><em>${pv ? 'Promedio ' + q(pv.comision) + ' por viaje' : '—'}</em></div>
      <div><small>Costos de operación</small><b>${q(a.costos_fijos + a.costos_variables)}</b><em>Fijos ${q(a.costos_fijos)} · por viaje ${q(a.costos_variables)}</em></div>
      <div><small>Promociones</small><b>${q(a.promociones)}</b><em>Bonos ${q(a.bonos)} · descuentos ${q(a.descuentos)}</em></div>
      <div class="${a.resultado < 0 ? 'alerta' : ''}"><small>Resultado del mes</small><b>${q(a.resultado)}</b><em>${pv ? (pv.utilidad < 0 ? 'Pierde ' : 'Gana ') + q(Math.abs(pv.utilidad)) + ' por viaje' : 'Sin viajes'}</em></div>
      <div><small>Punto de equilibrio</small><b>${a.equilibrio != null ? a.equilibrio.toLocaleString('es-GT') : '—'}</b><em>${a.equilibrio != null ? 'viajes al mes para cubrir los costos fijos' : 'Con esta comisión no se cubren los costos'}</em></div>
      <div><small>Recargas recibidas</small><b>${q(a.recargas)}</b><em>Dinero que entró este mes</em></div>
      <div><small>Saldos de pilotos (hoy)</small><b>${q(F.saldos.a_favor)}</b><em>A favor · por cobrar ${q(F.saldos.por_cobrar)}${F.saldos.bloqueados ? ' · ' + pl(F.saldos.bloqueados, 'bloqueado') : ''}</em></div>
    </div>
    <div class="caja serie"><h2>Comisiones contra costos · últimos 6 meses</h2>${serieFin(F.serie)}<div class="ley"><span><i style="background:#2FA36B"></i>Comisiones</span><span><i style="background:#D73A2E"></i>Costos y promociones</span><span>Abajo: resultado de cada mes</span></div></div>
    ${pv ? `<div class="caja"><h2>Rentabilidad promedio por viaje</h2><div class="tabla"><table><tbody>
      <tr><td>Precio promedio del viaje</td><td><b>${q(pv.ticket)}</b></td></tr><tr><td>Para el piloto</td><td>${q(pv.piloto)}</td></tr>
      <tr><td>Comisión de GEAdrive</td><td style="color:#5fd39a"><b>+${q(pv.comision)}</b></td></tr><tr><td>Costo por viaje (variable)</td><td style="color:#ff8a80">−${q(pv.costo_variable)}</td></tr>
      <tr><td>Costos fijos repartidos</td><td style="color:#ff8a80">−${q(pv.costo_fijo)}</td></tr><tr><td>Promociones repartidas</td><td style="color:#ff8a80">−${q(pv.promocion)}</td></tr>
      <tr><td><b>Utilidad por viaje</b></td><td><b style="color:${pv.utilidad < 0 ? '#ff8a80' : '#5fd39a'}">${q(pv.utilidad)}</b></td></tr></tbody></table></div>
      ${F.por_tipo.length > 1 ? `<p class="nota" style="margin-top:8px">${F.por_tipo.map(t => `${TIPO[t.tipo]}: ${pl(t.n, 'viaje')}, ${q(t.gmv)} cobrados, ${q(t.com)} de comisión`).join(' · ')}</p>` : ''}</div>` : ''}
    <div class="caja"><h2>Simulador de comisión</h2><p class="nota">¿Cuántos viajes al mes necesita para cubrir los costos fijos (${q(a.costos_fijos)}) con otra comisión?</p>
      <div class="filtros"><label class="nota" for="sp">Comisión (%)</label><input class="inp" id="sp" type="number" min="0" max="50" step="0.5" value="${com.general || 10}" style="width:90px"><label class="nota" for="st">Precio promedio (Q)</label><input class="inp" id="st" type="number" min="1" step="1" value="${pv ? Math.round(pv.ticket) : 15}" style="width:90px"></div><p id="sr" style="margin-top:8px"></p></div>
    <div class="caja"><h2>Costos de operación</h2><p class="nota">Lo que cuesta operar GEAdrive: servidores, publicidad, personal, etc. «Cada mes» se cuenta todos los meses desde el inicio (y hasta el fin, si lo pone); «Una sola vez» solo en su mes; «Por cada viaje» se multiplica por los viajes del mes.</p>
      <div class="tabla"><table><thead><tr><th>Concepto</th><th>Categoría</th><th>Monto</th><th>Cada cuánto</th><th>Desde · hasta</th><th>Este mes</th><th></th></tr></thead><tbody>
      ${F.costos.length ? F.costos.map(x => `<tr style="${x.vigente ? '' : 'opacity:.55'}"><td>${esc(x.concepto)}${x.nota ? `<div class="mut peq">${esc(x.nota)}</div>` : ''}</td><td>${esc(F.categorias[x.categoria] || x.categoria)}</td><td><b>${q(x.monto)}</b></td><td>${esc(F.frecuencias[x.frecuencia] || x.frecuencia)}</td><td>${esc(x.desde)}${x.hasta ? ' · ' + esc(x.hasta) : ''}</td><td>${(a.detalle_costos.find(d => d.id === x.id) || {}).aplicado != null ? q(a.detalle_costos.find(d => d.id === x.id).aplicado) : '—'}</td><td><div class="acc"><button data-ce="${x.id}">Editar</button><button class="no" data-cb="${x.id}">Borrar</button></div></td></tr>`).join('') : '<tr><td colspan="7" class="mut">Todavía no hay costos. Agregue los de su operación para ver el resultado real.</td></tr>'}
      </tbody></table></div><div class="acc" style="margin-top:10px"><button class="pri" id="cn">Agregar costo</button></div></div>
    <div class="caja"><h2>Viajes del mes: rentabilidad uno por uno</h2><div class="acc"><button id="rv">Ver viajes</button><button id="rx">Descargar para Excel</button></div><div id="rt"></div></div>`;
  $('#mA').onclick = () => { const [y, m] = F.mes.split('-').map(Number); mesFin = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; finanzas(); };
  $('#mS').onclick = () => { const [y, m] = F.mes.split('-').map(Number); mesFin = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; finanzas(); };
  const sim = () => { const p = Number($('#sp').value), t = Number($('#st').value), u = t * p / 100 - a.costo_por_viaje; $('#sr').innerHTML = u > 0 ? `Cada viaje deja <b>${q(u)}</b> después del costo por viaje. Necesita <b>${Math.ceil(a.costos_fijos / u).toLocaleString('es-GT')} viajes al mes</b> (unos ${Math.ceil(a.costos_fijos / u / 30)} al día) para no perder.${a.viajes ? ` Este mes lleva ${a.viajes}.` : ''}` : 'Con esa comisión y ese precio, cada viaje no alcanza a cubrir el costo por viaje.'; };
  $('#sp').oninput = sim; $('#st').oninput = sim; sim();
  const CM = Object.fromEntries(F.costos.map(x => [x.id, x]));
  $('#cn').onclick = () => editarCosto(null, F, finanzas);
  $$('[data-ce]').forEach(b => b.onclick = () => editarCosto(CM[b.dataset.ce], F, finanzas));
  $$('[data-cb]').forEach(b => b.onclick = () => { if (!confirmar(`¿Borrar el costo «${CM[b.dataset.cb].concepto}»?`)) return; accion(b, async () => { await api('POST', `/api/admin/costos/${b.dataset.cb}/borrar`); toast('Costo borrado.'); finanzas(); }); });
  let R = null;
  const cargarR = async () => R || (R = await api('GET', '/api/admin/rentabilidad?mes=' + F.mes));
  $('#rv').onclick = e => accion(e.target, async () => { const j = await cargarR();
    $('#rt').innerHTML = j.viajes.length ? `<div class="tabla" style="margin-top:10px"><table><thead><tr><th>Fecha</th><th>Piloto</th><th>Km</th><th>Precio</th><th>Comisión</th><th>Promoción</th><th>Costos</th><th>Utilidad GEA</th><th>Para el piloto</th></tr></thead><tbody>${j.viajes.map(v => `<tr><td>${fecha(v.fin_ts)}</td><td>${esc(v.piloto || '—')}<div class="mut peq">${esc(v.placa || '')}</div></td><td>${v.distancia_km ?? ''}</td><td>${q(v.precio_final)}</td><td>${q(v.comision)}<div class="mut peq">${v.comision_pct != null ? v.comision_pct + ' %' : ''}</div></td><td>${v.promo ? '−' + q(v.promo) : '—'}</td><td>−${q(v.costo_variable + v.costo_fijo)}</td><td><b style="color:${v.utilidad < 0 ? '#ff8a80' : '#5fd39a'}">${q(v.utilidad)}</b></td><td>${q(v.piloto_neto)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="nota">No hay viajes completados en este mes.</p>'; });
  $('#rx').onclick = e => accion(e.target, async () => { const j = await cargarR();
    csv(`gea-drive-rentabilidad-${F.mes}.csv`, ['Fecha', 'Hora', 'Tipo', 'Piloto', 'Placa', 'Km', 'Precio (Q)', 'Comisión (Q)', 'Comisión (%)', 'Descuento/bono (Q)', 'Costo por viaje (Q)', 'Costo fijo repartido (Q)', 'Utilidad GEAdrive (Q)', 'Para el piloto (Q)'],
      j.viajes.map(v => { const d = new Date(v.fin_ts); return [d.toLocaleDateString('es-GT'), d.toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit' }), TIPO[v.tipo], v.piloto || '', v.placa || '', v.distancia_km ?? '', v.precio_final, v.comision, v.comision_pct ?? '', v.promo, v.costo_variable, v.costo_fijo, v.utilidad, v.piloto_neto]; })); });
};
function editarCosto(x, F, luego) {
  const hoyM = hoyGT().slice(0, 7);
  const c = modal(x ? 'Editar costo' : 'Agregar costo', `<form class="cuerpo form" id="fc">
    <div><label for="cc">Concepto</label><input class="inp" id="cc" maxlength="80" value="${esc(x ? x.concepto : '')}" placeholder="Ej. Servidores, publicidad en Facebook, sueldo de soporte" required></div>
    <div class="tar" style="grid-template-columns:1fr 1fr"><span class="h">Categoría</span><span class="h">Monto (Q)</span>
      <select class="inp" id="cg">${Object.entries(F.categorias).map(([k, t]) => `<option value="${k}" ${x && x.categoria === k ? 'selected' : ''}>${t}</option>`).join('')}</select><input class="inp" id="cm" type="number" min="0.01" step="0.01" value="${x ? x.monto : ''}" required></div>
    <div><label for="cf">Cada cuánto</label><select class="inp" id="cf">${Object.entries(F.frecuencias).map(([k, t]) => `<option value="${k}" ${x && x.frecuencia === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="tar" style="grid-template-columns:1fr 1fr"><span class="h" id="cdl">Desde (mes)</span><span class="h">Hasta (opcional)</span>
      <input class="inp" id="cd" type="month" value="${esc(x ? x.desde : hoyM)}" required style="color-scheme:dark"><input class="inp" id="ch" type="month" value="${esc(x && x.hasta ? x.hasta : '')}" style="color-scheme:dark"></div>
    <div><label for="cnt">Nota (opcional)</label><input class="inp" id="cnt" maxlength="200" value="${esc(x && x.nota ? x.nota : '')}"></div>
    <div id="ce"></div><button class="btn rojo" id="cs">Guardar</button></form>`);
  const ajustar = () => { const u = c.querySelector('#cf').value === 'unico'; c.querySelector('#ch').disabled = u; c.querySelector('#cdl').textContent = u ? 'Mes del pago' : 'Desde (mes)'; };
  c.querySelector('#cf').onchange = ajustar; ajustar();
  c.querySelector('#fc').onsubmit = e => { e.preventDefault(); accion(c.querySelector('#cs'), async () => {
    try { await api('POST', '/api/admin/costos', { id: x ? x.id : undefined, concepto: c.querySelector('#cc').value.trim(), categoria: c.querySelector('#cg').value, monto: Number(c.querySelector('#cm').value), frecuencia: c.querySelector('#cf').value, desde: c.querySelector('#cd').value, hasta: c.querySelector('#ch').value || null, nota: c.querySelector('#cnt').value.trim() || null }); }
    catch (er) { c.querySelector('#ce').innerHTML = `<div class="error">${esc(er.message)}</div>`; return; }
    c.cerrar(); toast('Costo guardado.'); luego(); }); };
}

/* ---------- auditoría: accesos, intentos fallidos y acciones del panel ---------- */
const TEV = { entrar: 'Entró', entrar_fallo: 'PIN incorrecto', pin_recuperado: 'Restableció su PIN', pin_cambiado: 'Cambió su PIN', sesion_cerrada: 'Cerró sesiones', disp_fallo: 'Falló huella o rostro', rostro_rechazado: 'Rostro distinto al registro', cuenta_eliminada: 'Eliminó su cuenta', llave_huella: 'Activó huella', llave_rostro: 'Activó entrar con rostro', llave_creada: 'Activó huella (navegador)', codigo_fallo: 'Código de viaje equivocado',
  admin_entrar: 'Ingreso al panel', admin_codigo: 'Código de clave del panel pedido', control: 'Panel: control guardado', aviso_general: 'Panel: aviso enviado', admin_clave: 'Clave del panel cambiada', admin_fallo: 'Clave del panel incorrecta', pin_restablecido: 'Panel: PIN nuevo', piloto_activo: 'Panel: piloto activado', piloto_rechazado: 'Panel: piloto rechazado', piloto_suspendido: 'Panel: piloto suspendido', pasajero_activo: 'Panel: pasajero activado', pasajero_suspendido: 'Panel: pasajero suspendido', datos_editados: 'Panel: ficha editada', faltas_perdonadas: 'Panel: faltas perdonadas', pago_registrado: 'Panel: recarga registrada', pago_anulado: 'Panel: recarga anulada', ajustes: 'Panel: ajustes guardados', rostro_borrado: 'Panel: registro facial borrado',
  doc_aprobado: 'Panel: documento aprobado', doc_rechazado: 'Panel: documento pedido de nuevo', docs_vistos: 'Panel: vio documentos', incidente_visto: 'Panel: vio un reporte', incidente_accion: 'Panel: atendió un reporte', recarga_aprobada: 'Panel: recarga confirmada', recarga_rechazada: 'Panel: recarga rechazada', costo_guardado: 'Panel: costo guardado', costo_borrado: 'Panel: costo borrado', viaje_cancelado: 'Viaje cancelado', piloto_habilitado_sin_docs: 'Panel: habilitó sin todos los documentos', incidente: 'Reporte de incidente', doc_subido: 'Subió un documento', recarga_reportada: 'Reportó una recarga' };
const MALOS = ['entrar_fallo', 'admin_fallo', 'disp_fallo', 'rostro_rechazado', 'codigo_fallo', 'piloto_habilitado_sin_docs'];
let filtroAud = 'todo';
VISTAS.auditoria = async function auditoria() {
  let A; try { A = await api('GET', '/api/admin/auditoria?filtro=' + filtroAud); } catch (e) { return falloEn(e); }
  if (actual() !== 'auditoria') return;
  const k = A.contadores;
  $('#m').innerHTML = `<div class="kp"><div class="${k.fallos_pin_24h > 20 ? 'alerta' : ''}"><small>PIN incorrecto (24 h)</small><b>${k.fallos_pin_24h}</b><em>${k.cuentas_bloqueadas ? pl(k.cuentas_bloqueadas, 'cuenta bloqueada', 'cuentas bloqueadas') + ' 24 h' : 'Ninguna cuenta bloqueada'}</em></div>
      <div class="${k.fallos_panel_24h ? 'alerta' : ''}"><small>Clave del panel incorrecta (24 h)</small><b>${k.fallos_panel_24h}</b><em>5 por conexión la frenan 15 min</em></div>
      <div><small>Ingresos al panel (7 días)</small><b>${k.ingresos_panel_7d}</b><em>Cada ingreso avisa a sus teléfonos</em></div><div><small>Sesiones abiertas</small><b>${k.sesiones_abiertas}</b><em>De pasajeros y pilotos</em></div></div>
    <div class="caja"><h2>Sesiones del panel</h2><p class="nota">Cada sesión del panel dura 12 horas. Si ve una que no reconoce, cierre las demás y cambie la clave ADMIN_CLAVE en Cloudflare.</p>
      <div class="tabla"><table><thead><tr><th>Dispositivo</th><th>Conexión</th><th>Abierta</th><th>Último uso</th></tr></thead><tbody>${A.sesiones_panel.map(x => `<tr><td>${esc(x.disp)}${x.actual ? ' <span class="est v">Esta</span>' : ''}</td><td>${esc(x.ip || '—')}</td><td>${fecha(x.creado)}</td><td>${fecha(x.ultimo)}</td></tr>`).join('')}</tbody></table></div>
      ${A.sesiones_panel.length > 1 ? '<div class="acc" style="margin-top:10px"><button class="no" id="cierra">Cerrar las demás sesiones del panel</button></div>' : ''}</div>
    <div class="caja"><h2>Registro de seguridad <select class="inp" id="fa" style="height:38px;width:auto;font-size:13px"><option value="todo">Todo</option><option value="accesos">Accesos de usuarios</option><option value="panel">Acciones del panel</option></select></h2>
      <p class="nota">Se guarda un año. Los teléfonos y conexiones se muestran abreviados.</p>
      <div class="tabla"><table><thead><tr><th>Fecha</th><th>Evento</th><th>Quién</th><th>Detalle</th></tr></thead><tbody>${A.eventos.length ? A.eventos.map(e => `<tr class="${MALOS.includes(e.tipo) ? 'ev-malo' : ''}"><td>${fecha(e.ts)}</td><td>${esc(TEV[e.tipo] || e.tipo)}</td><td>${e.usuario_id === 'admin' ? 'Administración' : e.nombre ? `${esc(e.nombre)}<div class="mut peq">${e.rol === 'piloto' ? 'Piloto' : 'Pasajero'}${e.telefono ? ' · ' + esc(e.telefono) : ''}</div>` : '—'}</td><td class="peq">${esc(String(e.detalle || '').slice(0, 140))}</td></tr>`).join('') : '<tr><td colspan="4" class="mut">Sin eventos.</td></tr>'}</tbody></table></div></div>`;
  $('#fa').value = filtroAud; $('#fa').onchange = () => { filtroAud = $('#fa').value; auditoria(); };
  $('#cierra') && ($('#cierra').onclick = e => { if (!confirmar('¿Cerrar todas las demás sesiones del panel?')) return; accion(e.target, async () => { const j = await api('POST', '/api/admin/sesiones/cerrar', { todas: true }); toast(`Se cerraron ${j.cerradas} sesiones.`); auditoria(); }); });
};

token ? panel() : login();
})();

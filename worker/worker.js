// GEAdrive · servidor (Cloudflare Worker + base de datos D1)
// Variables en Cloudflare:
//   DB          → enlace (binding) a la base de datos D1 "gea-drive"
//   ADMIN_CLAVE → secreto: clave del panel administrativo
//   ORIGENES    → (opcional) direcciones permitidas, separadas por coma. Por defecto https://gea-drive.github.io
//   COMISION    → (opcional) porcentaje de comisión de GEAdrive. Por defecto 10
//   GOOGLE_CLIENT_ID → (opcional) ID de cliente OAuth de Google para "Continuar con Google"
//   TURN_ID, TURN_TOKEN → (opcionales) llave TURN de Cloudflare Realtime para que las llamadas dentro de la app conecten en redes móviles
//   WA_TOKEN, WA_TELEFONO_ID → (opcionales) WhatsApp Cloud API para enviar el código de verificación del teléfono
//   WA_PLANTILLA → (opcional) nombre de la plantilla de autenticación aprobada en Meta. Por defecto codigo_geadrive
//   CORREO_URL, CORREO_CLAVE → (opcionales) Apps Script de Gmail para enviar el código por correo (si no hay WhatsApp)

import { notificar, vapid, endpointValido } from './push.js';
import { Vivo, vivoEnviar, conectarVivo } from './vivo.js';
export { Vivo };
import { b64u, verificarRegistro, verificarEntrada, verificarGoogle, derARaw } from './llaves.js';

const VERSION = '4.3';
const MIN = 60 * 1000, HORA = 60 * MIN, DIA = 24 * HORA;
const SESION_DIAS = 30;
const BUSQUEDA_MIN = 15;          // minutos que un viaje espera piloto antes de vencer
const RADIO_AVISO_KM = 1;         // radio inicial para avisar y mostrar solicitudes al piloto: 1 km a la redonda del punto de recogida
const AMPLIAR_CADA_MIN = 2;       // excepción: si el viaje sigue sin piloto, cada tantos minutos el radio crece...
const AMPLIAR_KM = 0.5;           // ...en esta fracción de kilómetro...
const RADIO_MAX_KM = 3;           // ...hasta este máximo
const UBIC_VIGENTE = 10 * MIN;    // ubicación del piloto se considera vigente por 10 min
const UBIC_PAS_VIGENTE = 3 * MIN; // ubicación compartida del pasajero, vigente por 3 min
const PUNTO_MIN_S = 8;            // separación mínima (segundos) entre puntos del recorrido de una misma persona
const TIPOS = ['moto', 'mototaxi', 'auto'];
const ACTIVOS = ['aceptado', 'llego', 'en_viaje'];
const ZONA = 'America/Guatemala';
// radio vigente de un viaje: 1 km al pedirlo y, solo si pasa el tiempo sin piloto, crece de a media fracción de km
const radioDelViaje = creado => Math.min(RADIO_MAX_KM, RADIO_AVISO_KM + AMPLIAR_KM * Math.floor(Math.max(0, ahora() - creado) / (AMPLIAR_CADA_MIN * MIN)));

export default {
  async fetch(req, envBase, ctx) {
    const env = Object.create(envBase); env.ctx = ctx;   // ctx permite enviar avisos sin demorar la respuesta
    const cors = corsDe(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const url = new URL(req.url);
      // tiempo real: la respuesta del WebSocket se devuelve tal cual (sin tocar sus encabezados)
      if (url.pathname === '/api/vivo') return await conectarVivo(req, env, t => sesionVivo(env, t));
      const r = await ruta(req, env, url);
      if (r.crudo) { for (const [k, v] of Object.entries(cors)) r.crudo.headers.set(k, v); return r.crudo; }
      return responder(r.cuerpo, r.estado || 200, cors);
    } catch (e) {
      if (e instanceof Falla) return responder({ ok: false, error: e.message, codigo: e.codigo }, e.estado, cors);
      console.error(e && e.stack || e);
      return responder({ ok: false, error: 'Error interno del servidor. Intente de nuevo.' }, 500, cors);
    }
  },
  // cada minuto: avisa a más pilotos cuando un viaje lleva tiempo sin piloto (ver ampliarAvisos)
  async scheduled(evento, envBase, ctx) {
    const env = Object.create(envBase); env.ctx = ctx;
    ctx.waitUntil((async () => { try { if (!env.DB) return; await asegurarEsquema(env); await cargarAjustes(env); await activarProgramados(env); await ampliarAvisos(env); } catch (e) { console.error('ampliar', e && e.stack || e); } })());
  }
};

// ---------- utilidades ----------
class Falla extends Error { constructor(msg, estado = 400, codigo = 'solicitud') { super(msg); this.estado = estado; this.codigo = codigo; } }
const falla = (m, s, c) => { throw new Falla(m, s, c); };
const ahora = () => Date.now();
const nuevoId = () => crypto.randomUUID();

function corsDe(req, env) {
  const permitidos = (env.ORIGENES || 'https://gea-drive.github.io').split(',').map(s => s.trim()).filter(Boolean);
  const origen = req.headers.get('Origin') || '';
  const h = { 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,Authorization', 'Access-Control-Max-Age': '86400', 'Vary': 'Origin' };
  if (permitidos.includes(origen)) h['Access-Control-Allow-Origin'] = origen;
  return h;
}
function responder(cuerpo, estado, cors) {
  return new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}
async function cuerpoJson(req, max = 20000) {
  if (req.method !== 'POST') return {};
  const t = await req.text();
  if (t.length > max) falla('Solicitud demasiado grande.', 413);
  if (!t) return {};
  try { return JSON.parse(t); } catch { falla('Formato de datos inválido.'); }
}
function telefonoLimpio(t) {
  let d = String(t || '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('502')) d = d.slice(3);
  if (!/^[2-7]\d{7}$/.test(d)) falla('Escriba un número de teléfono de Guatemala de 8 dígitos.');
  return d;
}
function pinValido(p) { const s = String(p || ''); if (!/^\d{4,6}$/.test(s)) falla('El PIN debe tener de 4 a 6 números.'); return s; }
function texto(v, min, max, nombre) {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (s.length < min) falla(`Falta ${nombre}.`);
  if (s.length > max) falla(`${nombre[0].toUpperCase() + nombre.slice(1)} es demasiado largo.`);
  return s;
}
function coord(v, lim, nombre) { const n = Number(v); if (!Number.isFinite(n) || Math.abs(n) > lim) falla(`Ubicación inválida (${nombre}).`); return Math.round(n * 1e6) / 1e6; }
function punto(p, nombre) {
  if (!p || typeof p !== 'object') falla(`Falta ${nombre}.`);
  return { txt: texto(p.txt, 2, 120, `la referencia de ${nombre}`), lat: coord(p.lat, 90, 'latitud'), lng: coord(p.lng, 180, 'longitud') };
}
function km(a1, o1, a2, o2) {
  const R = 6371, r = Math.PI / 180, da = (a2 - a1) * r, dob = (o2 - o1) * r;
  const h = Math.sin(da / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dob / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function codigo4() { const b = new Uint32Array(1); crypto.getRandomValues(b); return String(1000 + (b[0] % 9000)); }
function hex(buf) { return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join(''); }
async function hashPin(pin, sal) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(sal), iterations: 100000 }, k, 256);
  return hex(bits);
}
function igualSeguro(a, b) { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; }
function inicioDiaGT(ts) { // medianoche en Guatemala (UTC-6, sin horario de verano)
  const off = 6 * HORA; return Math.floor((ts - off) / DIA) * DIA + off;
}
// Ajustes editables desde el panel (tabla "ajustes"); si no hay, se usan los valores por defecto o la variable COMISION
// Tarifas por tramos: el mínimo cubre los primeros km (viaje dentro de la misma zona); luego sube de Q5 en Q5.
// Ejemplo mototaxi: hasta 3 km Q10 · hasta 6 km Q15 · hasta 9 km Q20…  Los precios siempre son múltiplos de Q5.
const TARIFAS_BASE = { moto: { minimo: 10, incluye_km: 3, paso: 5, cada_km: 3 }, mototaxi: { minimo: 10, incluye_km: 3, paso: 5, cada_km: 3 }, auto: { minimo: 20, incluye_km: 3, paso: 5, cada_km: 2 } };
const precioSugerido = (t, d) => t.minimo + t.paso * Math.ceil(Math.max(0, (d || 0) - t.incluye_km) / t.cada_km);
let AJ = {}, AJ_TS = 0;
async function cargarAjustes(env, forzar) {
  if (!forzar && ahora() - AJ_TS < 30000) return;
  const r = await env.DB.prepare('SELECT clave, valor FROM ajustes').all();
  const a = {}; for (const x of r.results || []) { try { a[x.clave] = JSON.parse(x.valor); } catch {} }
  AJ = a; AJ_TS = ahora();
}
const comisionPct = env => { const n = Number(AJ.comision ?? env.COMISION); return Number.isFinite(n) && n >= 0 && n <= 50 ? n : 10; };
// Vehículos con servicio activo (se cambia en el panel). Arranque: solo mototaxi.
const tiposActivos = () => { const t = Array.isArray(AJ.tipos_activos) ? AJ.tipos_activos.filter(k => TIPOS.includes(k)) : []; return t.length ? t : ['mototaxi']; };
const tipoActivo = (t, msj) => { if (!TIPOS.includes(t)) falla(msj); if (!tiposActivos().includes(t)) falla(`Por ahora GEAdrive solo funciona con ${tiposActivos().map(k => ({ moto: 'moto', mototaxi: 'mototaxi', auto: 'auto' })[k]).join(', ')}.`, 400, 'tipo'); return t; };
const tarifasActuales = () => { const t = AJ.tarifas || {}; return Object.fromEntries(TIPOS.map(k => { const g = t[k] || {}; return [k, g.paso ? { minimo: g.minimo, incluye_km: g.incluye_km, paso: g.paso, cada_km: g.cada_km } : { ...TARIFAS_BASE[k] }]; })); };
// Saldo prepago del piloto: recarga por adelantado y cada viaje completado descuenta la comisión.
// Puede quedar en negativo solo hasta el límite de crédito; debajo de eso no puede tomar viajes.
const limiteCredito = () => { const n = Number(AJ.limite_credito); return Number.isFinite(n) && n >= 0 ? n : 25; };
const metodoVerificacion = env => env.WA_TOKEN && env.WA_TELEFONO_ID ? 'whatsapp' : env.CORREO_URL && env.CORREO_CLAVE ? 'correo' : null;
const verificacionActiva = env => !!metodoVerificacion(env);
// Promoción de bienvenida (código para usuarios nuevos), configurable desde el panel
const PROMO_BASE = { activa: true, codigo: 'GEADRIVE20', pasajero: 20, por_viaje: 5, piloto: 30, vence: '2026-12-31', usos_max: 200 };
const promoConfig = () => ({ ...PROMO_BASE, ...(AJ.promo || {}) });
const promoVigente = p => p.activa && p.codigo && Date.parse(p.vence + 'T23:59:59-06:00') > ahora();
// Enlace de cobro de GEA Grupo Empresarial Armas (Banco Industrial): el piloto transfiere ahí su recarga de saldo.
// Se puede cambiar o quitar desde el panel (Ajustes → Saldo prepago de pilotos).
const ENLACE_TRANSFERENCIA = 'https://belappgt.bi.com.gt/qr?type=tm&qrdata=b2ffa0baf7a2a1bd7b89a579a4cb22c6cdc54090bde7049407a21490b64dd3d2';
const ZIGI_BASE = '55876303';   // Zigi (Banco Industrial) de la misma cuenta
const TITULAR_BANCO = 'ARMAS MARROQUIN MANOLO ESAU';   // nombre que muestra el banco al confirmar (viene en el código QR)
const zigiActual = () => AJ.recarga && typeof AJ.recarga.zigi === 'string' ? AJ.recarga.zigi : ZIGI_BASE;
const transferenciaActual = () => AJ.recarga && typeof AJ.recarga.transferencia === 'string' ? AJ.recarga.transferencia : ENLACE_TRANSFERENCIA;
// Recoger en la puerta de la casa: se suma al precio sugerido (el pasajero puede ofrecer menos y el piloto contraofertar).
const RECARGO_CASA_BASE = 5;
const recargoCasa = () => { const r = Number(AJ.recargo_casa); return AJ.recargo_casa != null && Number.isFinite(r) && r >= 0 && r <= 100 ? r : RECARGO_CASA_BASE; };
const rostroObligatorio = () => AJ.rostro_obligatorio !== false;
const ajustesPublicos = env => ({ recargo_casa: recargoCasa(), rostro_obligatorio: rostroObligatorio(), tarifas: tarifasActuales(), tipos: tiposActivos(), comision: comisionPct(env), soporte: AJ.soporte || '', limite_credito: limiteCredito(), verificacion: verificacionActiva(env), metodo_verificacion: metodoVerificacion(env),
  promo: (p => promoVigente(p) ? { codigo: p.codigo, pasajero: p.pasajero, por_viaje: p.por_viaje, piloto: p.piloto, vence: p.vence } : null)(promoConfig()),
  recarga: { instrucciones: (AJ.recarga && AJ.recarga.instrucciones) || '', enlace: (AJ.recarga && AJ.recarga.enlace) || '', transferencia: transferenciaActual(), zigi: zigiActual(), titular: 'GEA Grupo Empresarial Armas', banco: 'Banco Industrial',
    ...(transferenciaActual() === ENLACE_TRANSFERENCIA ? { qr: '/pagos/qr-gea.png', titular_banco: TITULAR_BANCO } : {}) } });

async function bitacora(env, usuario, viaje, tipo, detalle) {
  await env.DB.prepare('INSERT INTO eventos (ts, usuario_id, viaje_id, tipo, detalle) VALUES (?,?,?,?,?)').bind(ahora(), usuario || null, viaje || null, tipo, detalle ? String(detalle).slice(0, 300) : null).run();
}

// ---------- sesión ----------
async function usuarioDe(req, env) {
  const a = req.headers.get('Authorization') || '';
  const token = a.startsWith('Bearer ') ? a.slice(7) : '';
  if (!token || token.length < 30) falla('Su sesión terminó. Entre de nuevo.', 401, 'sesion');
  const s = await env.DB.prepare('SELECT s.usuario_id, s.expira, u.* FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token = ?').bind(token).first();
  if (!s || s.expira < ahora()) falla('Su sesión terminó. Entre de nuevo.', 401, 'sesion');
  if (s.estado === 'suspendido' || s.estado === 'rechazado') falla('Su cuenta no está habilitada. Comuníquese con GEAdrive.', 403, 'cuenta');
  s.token = token;
  return s;
}
async function sesionVivo(env, token) {
  if (!token || token.length < 30 || !env.DB) return null;
  await asegurarEsquema(env);
  const s = await env.DB.prepare('SELECT u.id, u.rol, u.estado, s.expira FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token = ?').bind(token).first();
  if (!s || s.expira < ahora() || s.estado === 'suspendido' || s.estado === 'rechazado') return null;
  return s;
}
async function crearSesion(env, uid) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const t = ahora();
  await env.DB.prepare('INSERT INTO sesiones (token, usuario_id, creado, expira) VALUES (?,?,?,?)').bind(token, uid, t, t + SESION_DIAS * DIA).run();
  return token;
}
const pide = (u, rol) => { if (u.rol !== rol) falla('Esta acción no corresponde a su tipo de cuenta.', 403, 'rol'); };

function publico(u) {
  if (!u) return null;
  return { id: u.id, rol: u.rol, nombre: u.nombre, telefono: u.telefono, estado: u.estado, tipo: u.tipo, vehiculo: u.vehiculo, placa: u.placa, color: u.color || null, foto: !!u.foto, rostro: !!u.rostro_ts, verificado: !!u.verificado, correo: u.correo || null, bono: Math.round((u.bono || 0) * 100) / 100, promo: u.promo || null, online: !!u.online,
    calificacion: u.calif_n ? Math.round(u.calif_suma / u.calif_n * 10) / 10 : null, viajes_calificados: u.calif_n };
}

// ---------- comentarios y sugerencias de pasajeros y pilotos ----------
const TIPOS_COMENTARIO = ['sugerencia', 'comentario', 'problema', 'felicitacion'];
async function enviarComentario(req, env, u) {
  const b = await cuerpoJson(req);
  const tipo = TIPOS_COMENTARIO.includes(b.tipo) ? b.tipo : falla('Elija el tipo de mensaje.');
  const txt = texto(b.texto, 5, 1000, 'su mensaje');
  const cal = b.calificacion == null || b.calificacion === '' ? null : Math.round(Number(b.calificacion));
  if (cal != null && !(cal >= 1 && cal <= 5)) falla('La calificación va de 1 a 5 estrellas.');
  const n = await env.DB.prepare('SELECT COUNT(*) n FROM comentarios WHERE usuario_id = ? AND creado > ?').bind(u.id, ahora() - DIA).first();
  if (n.n >= 5) falla('Ya nos envió varios mensajes hoy. Gracias, los estamos leyendo. Intente mañana.', 429, 'intentos');
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO comentarios (id, usuario_id, rol, tipo, texto, calificacion, creado) VALUES (?,?,?,?,?,?,?)').bind(id, u.id, u.rol, tipo, txt, cal, ahora()).run();
  const admins = await env.DB.prepare("SELECT id FROM usuarios WHERE rol = 'admin'").all();
  const et = { sugerencia: 'Nueva sugerencia', comentario: 'Nuevo comentario', problema: 'Reporte de problema', felicitacion: 'Nueva felicitación' }[tipo];
  await notificar(env, (admins.results || []).map(x => x.id), { titulo: et, cuerpo: `${String(u.nombre).split(' ')[0]} (${u.rol}): ${txt.slice(0, 110)}`, url: '/admin/#comentarios', tag: 'coment-' + id });
  return { cuerpo: { ok: true, id } };
}
async function misComentarios(env, u) {
  const r = await env.DB.prepare('SELECT id, tipo, texto, calificacion, estado, respuesta, respondido_ts, creado FROM comentarios WHERE usuario_id IN (SELECT id FROM usuarios WHERE telefono = ?) ORDER BY creado DESC LIMIT 30').bind(u.telefono).all();
  return { cuerpo: { ok: true, comentarios: r.results || [] } };
}

// ---------- faltas: no dejar plantado al piloto (ni al pasajero) ----------
// 1.ª falta en 30 días: aviso · 2.ª: no puede pedir ni ofrecer viajes por 24 h · 3.ª: cuenta suspendida hasta que GEAdrive la revise
const CANCELA_GRATIS_MIN = 3, ESPERA_NO_PRESENTO_MIN = 5, FALTAS_VENTANA_DIAS = 30, BLOQUEO_HORAS = 24;
const TXT_FALTA = { cancelo_tarde: 'Canceló un viaje cuando ya iban por usted', no_se_presento: 'No se presentó cuando el piloto llegó' };
async function estadoFaltas(env, uid) {
  const r = await env.DB.prepare('SELECT tipo, ts FROM faltas WHERE usuario_id = ? AND anulada = 0 AND ts > ? ORDER BY ts DESC').bind(uid, ahora() - FALTAS_VENTANA_DIAS * DIA).all();
  const l = r.results || [], n = l.length;
  const hasta = n >= 2 ? l[0].ts + BLOQUEO_HORAS * 3600000 : 0;
  return { faltas: n, bloqueado_hasta: hasta > ahora() ? hasta : null, ultimas: l.slice(0, 3).map(x => ({ tipo: x.tipo, txt: TXT_FALTA[x.tipo] || x.tipo, ts: x.ts })) };
}
async function registrarFalta(env, uid, viajeId, tipo) {
  await env.DB.prepare('INSERT INTO faltas (id, usuario_id, viaje_id, tipo, ts) VALUES (?,?,?,?,?)').bind(nuevoId(), uid, viajeId, tipo, ahora()).run();
  const e = await estadoFaltas(env, uid);
  await bitacora(env, uid, viajeId, 'falta', `${tipo} (${e.faltas})`);
  let cuerpo;
  if (e.faltas >= 3) {
    await env.DB.prepare("UPDATE usuarios SET estado = 'suspendido' WHERE id = ? AND estado = 'activo'").bind(uid).run();
    cuerpo = 'Acumuló 3 faltas. Su cuenta quedó suspendida. Comuníquese con GEAdrive por WhatsApp para revisarla.';
  } else if (e.faltas === 2) cuerpo = 'Segunda falta en 30 días: no podrá usar GEAdrive durante 24 horas. A la tercera, su cuenta se suspende.';
  else cuerpo = 'Primera falta. Es un aviso: a la segunda en 30 días no podrá usar GEAdrive por 24 horas, y a la tercera se suspende su cuenta.';
  await notificar(env, [uid], { titulo: e.faltas >= 3 ? 'Cuenta suspendida' : 'Recibió una falta en GEAdrive', cuerpo, url: '/', tag: 'falta' });
  return { ...e, mensaje: cuerpo };
}
async function faltasPorUsuario(env) {
  const r = await env.DB.prepare('SELECT usuario_id, COUNT(*) n FROM faltas WHERE anulada = 0 AND ts > ? GROUP BY usuario_id').bind(ahora() - FALTAS_VENTANA_DIAS * DIA).all();
  return Object.fromEntries((r.results || []).map(x => [x.usuario_id, x.n]));
}
async function revisarBloqueo(env, u) {
  const e = await estadoFaltas(env, u.id);
  if (e.bloqueado_hasta) {
    const h = new Date(e.bloqueado_hasta).toLocaleString('es-GT', { timeZone: 'America/Guatemala', weekday: 'long', hour: 'numeric', minute: '2-digit' });
    falla(`Por ${e.faltas} faltas recientes no puede usar GEAdrive hasta el ${h}.`, 403, 'bloqueado');
  }
}
// el piloto esperó en el punto de recogida y el pasajero no llegó: se cancela sin falta para el piloto y con falta para el pasajero
async function noSePresento(env, u, id) {
  pidePilotoActivo(u);
  const v = await env.DB.prepare('SELECT * FROM viajes WHERE id = ? AND piloto_id = ?').bind(id, u.id).first();
  if (!v) falla('Viaje no encontrado.', 404, 'viaje');
  if (v.estado !== 'llego') falla('Primero marque que llegó al punto de recogida.', 409, 'estado');
  const espera = ahora() - v.llego_ts;
  if (espera < ESPERA_NO_PRESENTO_MIN * MIN) falla(`Espere al pasajero al menos ${ESPERA_NO_PRESENTO_MIN} minutos. Le faltan ${Math.ceil((ESPERA_NO_PRESENTO_MIN * MIN - espera) / 60000)} min.`, 409, 'espera');
  await env.DB.batch([
    env.DB.prepare("UPDATE viajes SET estado = 'cancelado', cancelado_por = 'no_presento', fin_ts = ? WHERE id = ?").bind(ahora(), id),
    env.DB.prepare("UPDATE ofertas SET estado = 'vencida' WHERE viaje_id = ? AND estado = 'pendiente'").bind(id)
  ]);
  await devolverBono(env, v);
  await bitacora(env, u.id, id, 'no_se_presento', null);
  await registrarFalta(env, v.pasajero_id, id, 'no_se_presento');
  return detalleViaje(env, u, id);
}

// ---------- mensajes y llamadas dentro de la app entre pasajero y piloto ----------
const LLAMADA_TIMBRE_S = 45;   // una llamada sin contestar se da por perdida a los 45 s
async function participante(env, u, id) {
  const v = await env.DB.prepare('SELECT id, pasajero_id, piloto_id, estado, fin_ts FROM viajes WHERE id = ?').bind(id).first();
  if (!v || !v.piloto_id || (u.id !== v.pasajero_id && u.id !== v.piloto_id)) falla('Viaje no encontrado.', 404, 'viaje');
  const otroId = u.id === v.pasajero_id ? v.piloto_id : v.pasajero_id;
  return { v, otroId, rol: u.id === v.pasajero_id ? 'pasajero' : 'piloto' };
}
const nombreCorto = n => String(n || '').trim().split(/\s+/)[0] || 'GEAdrive';
async function vencerLlamadas(env, viajeId) {
  const r = await env.DB.prepare("SELECT l.*, u.nombre FROM llamadas l JOIN usuarios u ON u.id = l.de_id WHERE l.viaje_id = ? AND l.estado = 'sonando' AND l.creado < ?").bind(viajeId, ahora() - LLAMADA_TIMBRE_S * 1000).all();
  for (const l of r.results || []) {
    await env.DB.prepare("UPDATE llamadas SET estado = 'perdida', fin_ts = ? WHERE id = ? AND estado = 'sonando'").bind(ahora(), l.id).run();
    await env.DB.prepare("INSERT INTO mensajes (viaje_id, de_id, rol, texto, ts) VALUES (?,?, 'sistema', ?, ?)").bind(viajeId, l.de_id, `Llamada perdida de ${nombreCorto(l.nombre)}`, ahora()).run();
  }
  // una llamada en curso sin colgar (se cerró la app) se cierra a los 30 minutos
  await env.DB.prepare("UPDATE llamadas SET estado = 'terminada', fin_ts = ? WHERE viaje_id = ? AND estado = 'en_curso' AND inicio_ts < ?").bind(ahora(), viajeId, ahora() - 30 * MIN).run();
}
async function estadoComunicacion(env, u, id) {
  const { v } = await participante(env, u, id);
  await vencerLlamadas(env, id);
  const n = await env.DB.prepare('SELECT COUNT(*) n, MAX(id) ult FROM mensajes WHERE viaje_id = ? AND (de_id IS NULL OR de_id != ?) AND leido_ts IS NULL').bind(id, u.id).first();
  const l = await env.DB.prepare("SELECT l.id, l.estado, l.de_id, l.creado, u.nombre FROM llamadas l JOIN usuarios u ON u.id = l.de_id WHERE l.viaje_id = ? AND l.estado IN ('sonando','en_curso') ORDER BY l.creado DESC LIMIT 1").bind(id).first();
  return { cuerpo: { ok: true, estado: v.estado, no_leidos: n.n || 0, ultimo: n.ult || 0,
    llamada: l ? { id: l.id, estado: l.estado, entrante: l.de_id !== u.id, de: nombreCorto(l.nombre) } : null } };
}
async function leerMensajes(env, u, id, url) {
  await participante(env, u, id);
  const desde = Math.max(0, Number(url.searchParams.get('desde')) || 0);
  const r = await env.DB.prepare('SELECT id, de_id, rol, texto, ts, leido_ts FROM mensajes WHERE viaje_id = ? AND id > ? ORDER BY id LIMIT 200').bind(id, desde).all();
  await env.DB.prepare('UPDATE mensajes SET leido_ts = ? WHERE viaje_id = ? AND (de_id IS NULL OR de_id != ?) AND leido_ts IS NULL').bind(ahora(), id, u.id).run();
  return { cuerpo: { ok: true, mensajes: (r.results || []).map(x => ({ id: x.id, mio: x.de_id === u.id && x.rol !== 'sistema', sistema: x.rol === 'sistema', texto: x.texto, ts: x.ts, leido: !!x.leido_ts })) } };
}
async function enviarMensaje(req, env, u, id) {
  const { v, otroId, rol } = await participante(env, u, id);
  if (!ACTIVOS.includes(v.estado)) falla('El chat se cierra cuando termina el viaje.', 409, 'estado');
  const b = await cuerpoJson(req);
  const txt = texto(b.texto, 1, 500, 'el mensaje');
  const n = await env.DB.prepare('SELECT COUNT(*) n FROM mensajes WHERE viaje_id = ? AND de_id = ?').bind(id, u.id).first();
  if (n.n >= 80) falla('Llegó al máximo de mensajes de este viaje. Llame a la otra persona.', 429, 'intentos');
  const r = await env.DB.prepare('INSERT INTO mensajes (viaje_id, de_id, rol, texto, ts) VALUES (?,?,?,?,?)').bind(id, u.id, rol, txt, ahora()).run();
  await notificar(env, [otroId], { titulo: `Mensaje de ${nombreCorto(u.nombre)}`, cuerpo: txt.slice(0, 140), url: rol === 'pasajero' ? '/#/piloto' : '/#/viajar', tag: 'chat-' + id });
  return { cuerpo: { ok: true, id: r.meta && r.meta.last_row_id } };
}
function sdp(x) { const t = String(x || ''); if (t.length < 50 || t.length > 20000 || !t.startsWith('v=0')) falla('Datos de la llamada inválidos.'); return t; }
// historial de llamadas del usuario: hechas, recibidas y perdidas
async function historialLlamadas(env, u) {
  const r = await env.DB.prepare("SELECT l.id, l.estado, l.de_id, l.creado, l.inicio_ts, l.fin_ts, v.destino_txt, o.nombre FROM llamadas l JOIN viajes v ON v.id = l.viaje_id JOIN usuarios o ON o.id = CASE WHEN l.de_id = ? THEN l.para_id ELSE l.de_id END WHERE l.de_id = ? OR l.para_id = ? ORDER BY l.creado DESC LIMIT 50").bind(u.id, u.id, u.id).all();
  return { cuerpo: { ok: true, llamadas: (r.results || []).map(l => ({ id: l.id, ts: l.creado, saliente: l.de_id === u.id, con: nombreCorto(l.nombre), destino: l.destino_txt,
    estado: l.estado === 'terminada' ? 'contestada' : l.estado === 'en_curso' ? 'contestada' : l.estado === 'sonando' ? 'sonando' : l.estado,
    segundos: l.inicio_ts && l.fin_ts ? Math.max(0, Math.round((l.fin_ts - l.inicio_ts) / 1000)) : 0 })) } };
}
async function iniciarLlamada(req, env, u, id) {
  const { v, otroId, rol } = await participante(env, u, id);
  if (!ACTIVOS.includes(v.estado)) falla('Solo puede llamar durante el viaje.', 409, 'estado');
  const b = await cuerpoJson(req);
  const oferta = sdp(b.oferta);
  await vencerLlamadas(env, id);
  const abierta = await env.DB.prepare("SELECT id, de_id FROM llamadas WHERE viaje_id = ? AND estado IN ('sonando','en_curso')").bind(id).first();
  if (abierta) falla(abierta.de_id === u.id ? 'Ya está llamando.' : 'La otra persona le está llamando. Conteste su llamada.', 409, 'ocupada');
  const n = await env.DB.prepare('SELECT COUNT(*) n FROM llamadas WHERE viaje_id = ? AND de_id = ?').bind(id, u.id).first();
  if (n.n >= 20) falla('Llegó al máximo de llamadas de este viaje.', 429, 'intentos');
  const cid = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO llamadas (id, viaje_id, de_id, para_id, estado, oferta, creado) VALUES (?,?,?,?, 'sonando', ?, ?)").bind(cid, id, u.id, otroId, oferta, ahora()).run();
  await notificar(env, [otroId], { titulo: `Llamada de ${nombreCorto(u.nombre)}`, cuerpo: 'Toque para contestar en GEAdrive.', url: rol === 'pasajero' ? '/#/piloto' : '/#/viajar', tag: 'llamada-' + id, ttl: LLAMADA_TIMBRE_S, llamada: true });
  return { cuerpo: { ok: true, id: cid } };
}
async function llamadaDe(env, u, cid) {
  const l = await env.DB.prepare('SELECT * FROM llamadas WHERE id = ?').bind(cid).first();
  if (!l || (l.de_id !== u.id && l.para_id !== u.id)) falla('Llamada no encontrada.', 404, 'llamada');
  await vencerLlamadas(env, l.viaje_id);
  return await env.DB.prepare('SELECT * FROM llamadas WHERE id = ?').bind(cid).first();
}
async function verLlamada(env, u, cid) {
  const l = await llamadaDe(env, u, cid);
  const otro = await env.DB.prepare('SELECT nombre FROM usuarios WHERE id = ?').bind(l.de_id === u.id ? l.para_id : l.de_id).first();
  return { cuerpo: { ok: true, llamada: { id: l.id, viaje_id: l.viaje_id, estado: l.estado, entrante: l.para_id === u.id, otro: nombreCorto(otro?.nombre), inicio_ts: l.inicio_ts,
    oferta: l.para_id === u.id && l.estado === 'sonando' ? l.oferta : null, respuesta: l.de_id === u.id ? l.respuesta : null } } };
}
async function contestarLlamada(req, env, u, cid) {
  const l = await llamadaDe(env, u, cid);
  if (l.para_id !== u.id) falla('Llamada no encontrada.', 404, 'llamada');
  if (l.estado !== 'sonando') falla(l.estado === 'perdida' ? 'La llamada ya se cortó.' : 'La llamada ya terminó.', 409, 'estado');
  const b = await cuerpoJson(req);
  await env.DB.prepare("UPDATE llamadas SET estado = 'en_curso', respuesta = ?, inicio_ts = ? WHERE id = ? AND estado = 'sonando'").bind(sdp(b.respuesta), ahora(), cid).run();
  await vivoEnviar(env, [l.de_id], { t: 'llamada', id: cid, estado: 'en_curso' });
  return { cuerpo: { ok: true } };
}
async function colgarLlamada(env, u, cid) {
  const l = await llamadaDe(env, u, cid);
  if (!['sonando', 'en_curso'].includes(l.estado)) return { cuerpo: { ok: true, estado: l.estado } };
  const est = l.estado === 'en_curso' ? 'terminada' : l.para_id === u.id ? 'rechazada' : 'cancelada';
  await env.DB.prepare('UPDATE llamadas SET estado = ?, fin_ts = ? WHERE id = ?').bind(est, ahora(), cid).run();
  const de = await env.DB.prepare('SELECT nombre FROM usuarios WHERE id = ?').bind(l.de_id).first();
  const dur = l.inicio_ts ? Math.max(1, Math.round((ahora() - l.inicio_ts) / 1000)) : 0;
  const txt = est === 'terminada' ? `Llamada de ${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')} min` : est === 'cancelada' ? `Llamada perdida de ${nombreCorto(de?.nombre)}` : `${nombreCorto(de?.nombre)} llamó; no se contestó`;
  await env.DB.prepare("INSERT INTO mensajes (viaje_id, de_id, rol, texto, ts) VALUES (?,?, 'sistema', ?, ?)").bind(l.viaje_id, l.de_id, txt, ahora()).run();
  await vivoEnviar(env, [l.de_id === u.id ? l.para_id : l.de_id], { t: 'llamada', id: cid, estado: est });
  return { cuerpo: { ok: true, estado: est } };
}
// Servidores para conectar la llamada: STUN gratuito y, si está configurado, TURN de Cloudflare (atraviesa las redes móviles)
async function servidoresRtc(env) {
  const base = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
  if (env.TURN_ID && env.TURN_TOKEN) {
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_ID}/credentials/generate-ice-servers`, {
        method: 'POST', headers: { Authorization: `Bearer ${env.TURN_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 7200 }) });
      if (r.ok) {
        const j = await r.json();
        const ice = (j.iceServers || []).map(x => ({ ...x, urls: [].concat(x.urls).filter(u => !/:53\b/.test(u)) }));
        return { cuerpo: { ok: true, iceServers: ice, turn: true } };
      }
      console.error('turn', r.status);
    } catch (e) { console.error('turn', e && e.message); }
  }
  return { cuerpo: { ok: true, iceServers: base, turn: false } };
}

// ---------- seguimiento en vivo para un familiar (enlace público, sin cuenta) ----------
const SEGUIR_FIN_MIN = 30;   // el enlace muestra el viaje terminado 30 minutos más y luego deja de funcionar
async function compartirViaje(env, u, id) {
  const v = await env.DB.prepare('SELECT id, pasajero_id, estado, seguir FROM viajes WHERE id = ?').bind(id).first();
  if (!v || v.pasajero_id !== u.id) falla('Viaje no encontrado.', 404, 'viaje');
  if (!ACTIVOS.includes(v.estado)) falla('Solo puede compartir un viaje que está en curso.', 409, 'estado');
  let t = v.seguir;
  if (!t) {
    const b = crypto.getRandomValues(new Uint8Array(18));
    t = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await env.DB.prepare('UPDATE viajes SET seguir = ? WHERE id = ?').bind(t, id).run();
    await bitacora(env, u.id, id, 'viaje_compartido', null);
  }
  return { cuerpo: { ok: true, token: t } };
}

async function seguirViaje(env, token) {
  const v = await env.DB.prepare('SELECT * FROM viajes WHERE seguir = ?').bind(token).first();
  if (!v) falla('Este enlace no existe.', 404, 'enlace');
  const fin = v.fin_ts || null;
  if (!ACTIVOS.includes(v.estado) && (!fin || fin < ahora() - SEGUIR_FIN_MIN * MIN)) falla('Este viaje ya terminó y el enlace dejó de funcionar.', 410, 'terminado');
  const pl = v.piloto_id ? await env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(v.piloto_id).first() : null;
  const pa = await env.DB.prepare('SELECT nombre FROM usuarios WHERE id = ?').bind(v.pasajero_id).first();
  const out = {
    estado: v.estado, tipo: v.tipo, cancelado_por: v.cancelado_por || null,
    pasajero: String(pa?.nombre || '').split(' ')[0],
    origen: { txt: v.origen_txt, lat: v.origen_lat, lng: v.origen_lng }, destino: { txt: v.destino_txt, lat: v.destino_lat, lng: v.destino_lng },
    aceptado_ts: v.aceptado_ts, llego_ts: v.llego_ts, inicio_ts: v.inicio_ts, fin_ts: fin, ahora: ahora()
  };
  if (pl) {
    out.piloto = { id: pl.foto ? pl.id : null, nombre: pl.nombre, vehiculo: pl.vehiculo, color: pl.color || null, placa: pl.placa, verificado: !!pl.verificado,
      calificacion: pl.calif_n ? Math.round(pl.calif_suma / pl.calif_n * 10) / 10 : null };
    if (ACTIVOS.includes(v.estado) && pl.lat != null && pl.ubic_ts > ahora() - UBIC_VIGENTE) out.piloto.ubicacion = { lat: pl.lat, lng: pl.lng, ts: pl.ubic_ts };
  }
  // recorrido ya hecho durante el viaje (solo desde que subió el pasajero)
  if (v.inicio_ts) {
    const r = await env.DB.prepare("SELECT lat, lng FROM recorrido WHERE viaje_id = ? AND quien = 'piloto' AND ts >= ? ORDER BY ts LIMIT 400").bind(v.id, v.inicio_ts).all();
    out.recorrido = (r.results || []).map(x => [x.lat, x.lng]);
  }
  return { cuerpo: { ok: true, viaje: out } };
}

// ---------- mantenimiento ligero ----------
// Limpieza automática (como máximo una vez por hora): recorridos de más de 90 días y sesiones vencidas
const RECORRIDO_DIAS = 90;
let ultimaLimpieza = 0;
async function limpiezaPeriodica(env) {
  if (ahora() - ultimaLimpieza < HORA) return;
  ultimaLimpieza = ahora();
  await env.DB.prepare('DELETE FROM recorrido WHERE ts < ?').bind(ahora() - RECORRIDO_DIAS * DIA).run();
  await env.DB.prepare('DELETE FROM sesiones WHERE expira < ?').bind(ahora()).run();
  await env.DB.prepare('DELETE FROM retos WHERE creado < ?').bind(ahora() - HORA).run();
  await env.DB.prepare('DELETE FROM errores WHERE ultimo < ?').bind(ahora() - 30 * DIA).run();
}
async function vencerBusquedas(env) {
  await limpiezaPeriodica(env);
  const limite = ahora() - BUSQUEDA_MIN * MIN;
  await env.DB.prepare("UPDATE viajes SET estado = 'sin_piloto' WHERE estado = 'buscando' AND creado < ?").bind(limite).run();
  await env.DB.prepare("UPDATE ofertas SET estado = 'vencida' WHERE estado = 'pendiente' AND viaje_id IN (SELECT id FROM viajes WHERE estado <> 'buscando')").run();
}

// ---------- tablas: se crean solas la primera vez ----------
const ESQUEMA = [
  `CREATE TABLE IF NOT EXISTS usuarios (id TEXT PRIMARY KEY, rol TEXT NOT NULL CHECK (rol IN ('pasajero','piloto','admin')), nombre TEXT NOT NULL, telefono TEXT NOT NULL, pin_hash TEXT NOT NULL, pin_sal TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','pendiente','suspendido','rechazado')), tipo TEXT CHECK (tipo IN ('moto','mototaxi','auto')), vehiculo TEXT, placa TEXT, online INTEGER NOT NULL DEFAULT 0, lat REAL, lng REAL, ubic_ts INTEGER, calif_suma INTEGER NOT NULL DEFAULT 0, calif_n INTEGER NOT NULL DEFAULT 0, creado INTEGER NOT NULL, UNIQUE (rol, telefono))`,
  `CREATE TABLE IF NOT EXISTS sesiones (token TEXT PRIMARY KEY, usuario_id TEXT NOT NULL REFERENCES usuarios(id), creado INTEGER NOT NULL, expira INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS viajes (id TEXT PRIMARY KEY, pasajero_id TEXT NOT NULL REFERENCES usuarios(id), piloto_id TEXT REFERENCES usuarios(id), tipo TEXT NOT NULL CHECK (tipo IN ('moto','mototaxi','auto')), origen_txt TEXT NOT NULL, origen_lat REAL NOT NULL, origen_lng REAL NOT NULL, destino_txt TEXT NOT NULL, destino_lat REAL NOT NULL, destino_lng REAL NOT NULL, distancia_km REAL, oferta INTEGER NOT NULL, precio_final INTEGER, estado TEXT NOT NULL DEFAULT 'buscando' CHECK (estado IN ('buscando','aceptado','llego','en_viaje','completado','cancelado','sin_piloto')), codigo TEXT NOT NULL, cancelado_por TEXT, creado INTEGER NOT NULL, aceptado_ts INTEGER, llego_ts INTEGER, inicio_ts INTEGER, fin_ts INTEGER, calificacion INTEGER, comentario TEXT)`,
  `CREATE TABLE IF NOT EXISTS ofertas (id TEXT PRIMARY KEY, viaje_id TEXT NOT NULL REFERENCES viajes(id), piloto_id TEXT NOT NULL REFERENCES usuarios(id), monto INTEGER NOT NULL, estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','aceptada','rechazada','vencida')), creado INTEGER NOT NULL, UNIQUE (viaje_id, piloto_id))`,
  `CREATE TABLE IF NOT EXISTS eventos (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, usuario_id TEXT, viaje_id TEXT, tipo TEXT NOT NULL, detalle TEXT)`,
  `CREATE TABLE IF NOT EXISTS recorrido (id INTEGER PRIMARY KEY AUTOINCREMENT, viaje_id TEXT NOT NULL REFERENCES viajes(id), quien TEXT NOT NULL CHECK (quien IN ('piloto','pasajero')), estado TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, ts INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS ix_recorrido_viaje ON recorrido(viaje_id, ts)`,
  `CREATE TABLE IF NOT EXISTS favoritos (pasajero_id TEXT NOT NULL, piloto_id TEXT NOT NULL, creado INTEGER NOT NULL, PRIMARY KEY (pasajero_id, piloto_id))`,
  `CREATE TABLE IF NOT EXISTS programados (id TEXT PRIMARY KEY, pasajero_id TEXT NOT NULL, tipo TEXT NOT NULL, origen_txt TEXT NOT NULL, origen_lat REAL NOT NULL, origen_lng REAL NOT NULL, destino_txt TEXT NOT NULL, destino_lat REAL NOT NULL, destino_lng REAL NOT NULL, distancia_km REAL, oferta INTEGER NOT NULL, hora INTEGER NOT NULL, estado TEXT NOT NULL DEFAULT 'pendiente', viaje_id TEXT, creado INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS ix_prog_estado ON programados(estado, hora)`,
  `CREATE TABLE IF NOT EXISTS suscripciones (endpoint TEXT PRIMARY KEY, usuario_id TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, creado INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS ix_susc_usr ON suscripciones(usuario_id)`,
  `CREATE TABLE IF NOT EXISTS fcm (token TEXT PRIMARY KEY, usuario_id TEXT NOT NULL, creado INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS ix_fcm_usr ON fcm(usuario_id)`,
  `CREATE TABLE IF NOT EXISTS archivos (usuario_id TEXT NOT NULL REFERENCES usuarios(id), tipo TEXT NOT NULL CHECK (tipo IN ('perfil','vehiculo','dpi','licencia')), mime TEXT NOT NULL, datos TEXT NOT NULL, creado INTEGER NOT NULL, PRIMARY KEY (usuario_id, tipo))`,
  `CREATE TABLE IF NOT EXISTS llaves (id TEXT PRIMARY KEY, usuario_id TEXT NOT NULL REFERENCES usuarios(id), alg INTEGER NOT NULL, jwk TEXT NOT NULL, contador INTEGER NOT NULL DEFAULT 0, creado INTEGER NOT NULL, usado INTEGER)`,
  `CREATE INDEX IF NOT EXISTS ix_llaves_usr ON llaves(usuario_id)`,
  `CREATE TABLE IF NOT EXISTS faltas (id TEXT PRIMARY KEY, usuario_id TEXT NOT NULL REFERENCES usuarios(id), viaje_id TEXT, tipo TEXT NOT NULL, ts INTEGER NOT NULL, anulada INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS ix_faltas_usuario ON faltas(usuario_id, ts)`,
  `CREATE TABLE IF NOT EXISTS mensajes (id INTEGER PRIMARY KEY AUTOINCREMENT, viaje_id TEXT NOT NULL REFERENCES viajes(id), de_id TEXT, rol TEXT NOT NULL, texto TEXT NOT NULL, ts INTEGER NOT NULL, leido_ts INTEGER)`,
  `CREATE INDEX IF NOT EXISTS ix_mensajes_viaje ON mensajes(viaje_id, id)`,
  `CREATE TABLE IF NOT EXISTS llamadas (id TEXT PRIMARY KEY, viaje_id TEXT NOT NULL REFERENCES viajes(id), de_id TEXT NOT NULL, para_id TEXT NOT NULL, estado TEXT NOT NULL, oferta TEXT, respuesta TEXT, creado INTEGER NOT NULL, inicio_ts INTEGER, fin_ts INTEGER)`,
  `CREATE INDEX IF NOT EXISTS ix_llamadas_viaje ON llamadas(viaje_id, creado)`,
  `CREATE TABLE IF NOT EXISTS comentarios (id TEXT PRIMARY KEY, usuario_id TEXT NOT NULL REFERENCES usuarios(id), rol TEXT, tipo TEXT NOT NULL, texto TEXT NOT NULL, calificacion INTEGER, estado TEXT NOT NULL DEFAULT 'nuevo', respuesta TEXT, respondido_ts INTEGER, creado INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS ix_comentarios_usuario ON comentarios(usuario_id, creado)`,
  `CREATE TABLE IF NOT EXISTS retos (reto TEXT PRIMARY KEY, tipo TEXT NOT NULL, usuario_id TEXT, datos TEXT, creado INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL, ts INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS pagos (id TEXT PRIMARY KEY, piloto_id TEXT NOT NULL REFERENCES usuarios(id), monto REAL NOT NULL, nota TEXT, anulado INTEGER NOT NULL DEFAULT 0, creado INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS ix_pagos_piloto ON pagos(piloto_id, creado)`,
  `CREATE INDEX IF NOT EXISTS ix_viajes_estado ON viajes(estado, creado)`,
  `CREATE INDEX IF NOT EXISTS ix_viajes_pas ON viajes(pasajero_id, creado)`,
  `CREATE INDEX IF NOT EXISTS ix_viajes_pil ON viajes(piloto_id, creado)`,
  `CREATE INDEX IF NOT EXISTS ix_ofertas_viaje ON ofertas(viaje_id)`,
  `CREATE INDEX IF NOT EXISTS ix_sesiones_usr ON sesiones(usuario_id)`,
  `CREATE TABLE IF NOT EXISTS errores (clave TEXT PRIMARY KEY, mensaje TEXT NOT NULL, donde TEXT, version TEXT, ruta TEXT, origen TEXT, veces INTEGER NOT NULL DEFAULT 1, primero INTEGER NOT NULL, ultimo INTEGER NOT NULL)`,
  // registro facial: archivo interno de seguridad (solo lo ve la administración)
  `CREATE TABLE IF NOT EXISTS rostros (usuario_id TEXT PRIMARY KEY REFERENCES usuarios(id), foto TEXT NOT NULL, rasgos TEXT NOT NULL, vivo TEXT, perfil REAL, parecidos TEXT, dispositivo TEXT, creado INTEGER NOT NULL, actualizado INTEGER NOT NULL)`,
  // llaves de un teléfono para entrar con la huella (Android Keystore) o con el rostro (WebCrypto, no exportable)
  `CREATE TABLE IF NOT EXISTS llaves_disp (id TEXT PRIMARY KEY, usuario_id TEXT NOT NULL REFERENCES usuarios(id), tipo TEXT NOT NULL CHECK (tipo IN ('huella','rostro')), publica TEXT NOT NULL, nombre TEXT, creado INTEGER NOT NULL, usado INTEGER)`
];
let esquemaListo = false;
async function asegurarEsquema(env) {
  if (esquemaListo) return;
  await env.DB.batch(ESQUEMA.map(sql => env.DB.prepare(sql)));
  // columnas agregadas después de la primera versión (si ya existen, se ignora el error)
  for (const sql of ['ALTER TABLE viajes ADD COLUMN comision REAL', 'ALTER TABLE usuarios ADD COLUMN docs TEXT', 'ALTER TABLE usuarios ADD COLUMN notas TEXT', 'ALTER TABLE usuarios ADD COLUMN nacimiento TEXT', 'ALTER TABLE usuarios ADD COLUMN color TEXT', 'ALTER TABLE usuarios ADD COLUMN foto INTEGER', 'ALTER TABLE usuarios ADD COLUMN google_sub TEXT', 'ALTER TABLE usuarios ADD COLUMN verificado INTEGER', 'ALTER TABLE usuarios ADD COLUMN fondo_ts INTEGER', 'ALTER TABLE usuarios ADD COLUMN correo TEXT', 'ALTER TABLE usuarios ADD COLUMN bono REAL', 'ALTER TABLE usuarios ADD COLUMN promo TEXT', 'ALTER TABLE viajes ADD COLUMN descuento REAL', 'ALTER TABLE pagos ADD COLUMN tipo TEXT', 'ALTER TABLE viajes ADD COLUMN seguir TEXT', 'ALTER TABLE viajes ADD COLUMN radio_aviso REAL', 'ALTER TABLE viajes ADD COLUMN rev_min_km REAL', 'ALTER TABLE viajes ADD COLUMN rev_quieto_ts INTEGER', 'ALTER TABLE viajes ADD COLUMN rev_quieto_lat REAL', 'ALTER TABLE viajes ADD COLUMN rev_quieto_lng REAL', 'ALTER TABLE viajes ADD COLUMN rev_alerta_ts INTEGER', 'ALTER TABLE viajes ADD COLUMN rev_motivo TEXT', 'ALTER TABLE viajes ADD COLUMN rev_resp TEXT', 'ALTER TABLE viajes ADD COLUMN recoger TEXT', 'ALTER TABLE programados ADD COLUMN recoger TEXT', 'ALTER TABLE usuarios ADD COLUMN rostro_ts INTEGER']) {
    try { await env.DB.prepare(sql).run(); } catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
  }
  await env.DB.prepare('CREATE UNIQUE INDEX IF NOT EXISTS ix_viajes_seguir ON viajes(seguir)').run();
  await cargarAjustes(env, true);
  // viajes completados antes de guardar la comisión por viaje
  await env.DB.prepare("UPDATE viajes SET comision = ROUND(precio_final * ? ) / 100.0 WHERE estado = 'completado' AND comision IS NULL").bind(comisionPct(env)).run();
  esquemaListo = true;
}

// ---------- rutas ----------
async function ruta(req, env, url) {
  const p = url.pathname.replace(/\/+$/, '') || '/';
  const m = req.method;
  if (p === '/' || p === '/api' || p === '/api/salud') return { cuerpo: { ok: true, servicio: 'GEAdrive', version: VERSION } };
  if (!env.DB) falla('El servidor no tiene conectada la base de datos.', 500, 'config');
  await asegurarEsquema(env);
  await cargarAjustes(env);
  if (m === 'GET' && p === '/api/ajustes') return { cuerpo: { ok: true, ...ajustesPublicos(env) } };
  if (m === 'GET' && p === '/api/push/clave') return { cuerpo: { ok: true, clave: (await vapid(env)).publica } };
  if (m === 'POST' && p === '/api/errores') return registrarError(req, env);

  if (m === 'POST' && p === '/api/registro') return registro(req, env);
  if (m === 'POST' && p === '/api/entrar') return entrar(req, env);
  if (m === 'POST' && p === '/api/telefono') return consultarTelefono(req, env);
  if (m === 'POST' && p === '/api/codigo/enviar') return enviarCodigo(req, env);
  if (m === 'POST' && p === '/api/codigo/verificar') return verificarCodigo(req, env);
  if (m === 'POST' && p === '/api/pin/nuevo') return nuevoPinConCodigo(req, env);
  if (m === 'GET' && p === '/api/llave/opciones-entrar') return opcionesEntrarLlave(env);
  if (m === 'POST' && p === '/api/llave/entrar') return entrarConLlave(req, env);
  if (m === 'POST' && p === '/api/disp/reto-entrar') return retoEntrarDisp(req, env);
  if (m === 'POST' && p === '/api/disp/entrar') return entrarDisp(req, env);
  if (m === 'POST' && p === '/api/google') return entrarGoogle(req, env);
  if (m === 'POST' && p === '/api/google/codigo') return enviarCodigoGoogle(req, env);
  if (m === 'POST' && p === '/api/google/verificar') return verificarCodigoGoogle(req, env);
  const mf = p.match(/^\/api\/foto\/([0-9a-f-]{36})$/);
  if (m === 'GET' && mf) return foto(env, mf[1], 'perfil');
  if (m === 'POST' && p === '/api/admin/entrar') return adminEntrar(req, env);
  const ms = p.match(/^\/api\/seguir\/([\w-]{20,40})$/);
  if (m === 'GET' && ms) return seguirViaje(env, ms[1]);

  const u = await usuarioDe(req, env);
  if (m === 'GET' && p === '/api/yo') return { cuerpo: { ok: true, usuario: publico(u), comision: comisionPct(env) } };
  if (m === 'POST' && p === '/api/push/suscribir') {
    const b = await cuerpoJson(req);
    const e = String(b.endpoint || ''), k = b.keys || {};
    if (!endpointValido(e) || !/^[\w-]{80,100}$/.test(k.p256dh || '') || !/^[\w-]{20,24}$/.test(k.auth || '')) falla('Suscripción inválida.');
    await env.DB.prepare('INSERT INTO suscripciones (endpoint, usuario_id, p256dh, auth, creado) VALUES (?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET usuario_id = excluded.usuario_id, p256dh = excluded.p256dh, auth = excluded.auth, creado = excluded.creado').bind(e, u.id, k.p256dh, k.auth, ahora()).run();
    await env.DB.prepare('DELETE FROM suscripciones WHERE usuario_id = ? AND endpoint NOT IN (SELECT endpoint FROM suscripciones WHERE usuario_id = ? ORDER BY creado DESC LIMIT 5)').bind(u.id, u.id).run();
    return { cuerpo: { ok: true } };
  }
  if (m === 'POST' && p === '/api/fcm/registrar') {
    const b = await cuerpoJson(req);
    const t = String(b.token || '');
    if (!/^[\w:.-]{100,400}$/.test(t)) falla('Token inválido.');
    await env.DB.prepare('INSERT INTO fcm (token, usuario_id, creado) VALUES (?,?,?) ON CONFLICT(token) DO UPDATE SET usuario_id = excluded.usuario_id, creado = excluded.creado').bind(t, u.id, Date.now()).run();
    await env.DB.prepare('DELETE FROM fcm WHERE usuario_id = ? AND token NOT IN (SELECT token FROM fcm WHERE usuario_id = ? ORDER BY creado DESC LIMIT 5)').bind(u.id, u.id).run();
    return { cuerpo: { ok: true } };
  }
  if (m === 'POST' && p === '/api/fcm/quitar') {
    const b = await cuerpoJson(req);
    await env.DB.prepare('DELETE FROM fcm WHERE token = ? AND usuario_id = ?').bind(String(b.token || ''), u.id).run();
    return { cuerpo: { ok: true } };
  }
  if (m === 'POST' && p === '/api/push/quitar') {
    const b = await cuerpoJson(req);
    await env.DB.prepare('DELETE FROM suscripciones WHERE endpoint = ? AND usuario_id = ?').bind(String(b.endpoint || ''), u.id).run();
    return { cuerpo: { ok: true } };
  }
  if (m === 'POST' && p === '/api/push/prueba') {
    // avisos del navegador (suscripciones) o de la app instalada (Firebase), de cualquiera de sus cuentas (pasajero/piloto)
    const n = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM suscripciones WHERE usuario_id IN (SELECT id FROM usuarios WHERE telefono = ?)) + (SELECT COUNT(*) FROM fcm WHERE usuario_id IN (SELECT id FROM usuarios WHERE telefono = ?)) n").bind(u.telefono, u.telefono).first();
    if (!n.n) falla('Este teléfono todavía no tiene las notificaciones activadas. Cierre y vuelva a abrir la app, e intente de nuevo.', 409, 'sin_avisos');
    env.ctx = null;   // la prueba espera el resultado para informarlo
    const r = await notificar(env, [u.id], { titulo: 'GEAdrive', cuerpo: 'Las notificaciones funcionan. Aquí le avisaremos de sus viajes.', url: u.rol === 'admin' ? '/admin/' : '/', tag: 'prueba' });
    return { cuerpo: { ok: true, enviados: r.filter(x => x >= 200 && x < 300).length, total: r.length } };
  }
  if (m === 'POST' && p === '/api/modo') return cambiarModo(req, env, u);
  if (m === 'POST' && p === '/api/comentarios') return enviarComentario(req, env, u);
  if (m === 'GET' && p === '/api/faltas') return { cuerpo: { ok: true, ...(await estadoFaltas(env, u.id)) } };
  if (m === 'GET' && p === '/api/comentarios') return misComentarios(env, u);
  if (m === 'POST' && p === '/api/promo') return canjearPromo(req, env, u);
  if (m === 'POST' && p === '/api/correo/enviar') return correoEnviar(req, env, u);
  if (m === 'POST' && p === '/api/correo/confirmar') return correoConfirmar(req, env, u);
  if (m === 'POST' && p === '/api/piloto/registro') return registroPiloto(req, env, u);
  if (m === 'GET' && p === '/api/llave/opciones-registro') return opcionesRegistroLlave(env, u);
  if (m === 'POST' && p === '/api/llave/registrar') return registrarLlave(req, env, u);
  if (m === 'GET' && p === '/api/rostro') return estadoRostro(env, u);
  if (m === 'POST' && p === '/api/rostro') return guardarRostro(req, env, u);
  if (m === 'POST' && p === '/api/disp/reto') return { cuerpo: { ok: true, reto: await nuevoReto(env, 'disp_reg', u.id) } };
  if (m === 'POST' && p === '/api/disp/registrar') return registrarDisp(req, env, u);
  if (m === 'POST' && p === '/api/disp/quitar') return quitarDisp(req, env, u);
  if (m === 'POST' && p === '/api/salir') { await env.DB.prepare('DELETE FROM sesiones WHERE token = ?').bind(u.token).run(); return { cuerpo: { ok: true } }; }

  await vencerBusquedas(env);

  if (p.startsWith('/api/admin/')) { pide(u, 'admin'); return admin(req, env, u, p, url); }

  if (m === 'GET' && p === '/api/viaje/actual') return viajeActual(env, u);
  if (m === 'GET' && p === '/api/viajes') return historial(env, u, url);
  if (m === 'POST' && p === '/api/viajes') return pedirViaje(req, env, u);

  if (m === 'GET' && p === '/api/favoritos') return listarFavoritos(env, u);
  if (m === 'GET' && p === '/api/llamadas') return historialLlamadas(env, u);
  if (m === 'GET' && p === '/api/programados') return listarProgramados(env, u);
  if (m === 'POST' && p === '/api/programados') return crearProgramado(req, env, u);
  const mfav = p.match(/^\/api\/favoritos\/([0-9a-f-]{36})\/quitar$/);
  if (mfav && m === 'POST') { pide(u, 'pasajero'); await env.DB.prepare('DELETE FROM favoritos WHERE pasajero_id = ? AND piloto_id = ?').bind(u.id, mfav[1]).run(); return listarFavoritos(env, u); }
  const mprog = p.match(/^\/api\/programados\/([0-9a-f-]{36})\/cancelar$/);
  if (mprog && m === 'POST') { pide(u, 'pasajero'); await env.DB.prepare("UPDATE programados SET estado = 'cancelado' WHERE id = ? AND pasajero_id = ? AND estado = 'pendiente'").bind(mprog[1], u.id).run(); return listarProgramados(env, u); }

  const mv = p.match(/^\/api\/viajes\/([0-9a-f-]{36})(?:\/(\w+))?$/);
  if (mv) {
    const [, id, accion] = mv;
    if (m === 'GET' && !accion) return detalleViaje(env, u, id);
    if (m === 'POST' && accion === 'aceptar') return aceptarOferta(req, env, u, id);
    if (m === 'POST' && accion === 'cancelar') return cancelar(env, u, id);
    if (m === 'POST' && accion === 'calificar') return calificar(req, env, u, id);
    if (m === 'POST' && accion === 'ofertar') return ofertar(req, env, u, id);
    if (m === 'POST' && accion === 'estado') return cambiarEstado(req, env, u, id);
    if (m === 'POST' && accion === 'ubicacion') return ubicacionPasajero(req, env, u, id);
    if (m === 'POST' && accion === 'revision') return responderRevision(req, env, u, id);
    if (m === 'POST' && accion === 'compartir') return compartirViaje(env, u, id);
    if (m === 'GET' && accion === 'com') return estadoComunicacion(env, u, id);
    if (m === 'POST' && accion === 'no_se_presento') return noSePresento(env, u, id);
    if (m === 'GET' && accion === 'mensajes') return leerMensajes(env, u, id, url);
    if (m === 'POST' && accion === 'mensajes') return enviarMensaje(req, env, u, id);
    if (m === 'POST' && accion === 'llamar') return iniciarLlamada(req, env, u, id);
  }
  const mll = p.match(/^\/api\/llamadas\/([0-9a-f-]{36})(?:\/(\w+))?$/);
  if (mll) {
    if (m === 'GET' && !mll[2]) return verLlamada(env, u, mll[1]);
    if (m === 'POST' && mll[2] === 'contestar') return contestarLlamada(req, env, u, mll[1]);
    if (m === 'POST' && mll[2] === 'colgar') return colgarLlamada(env, u, mll[1]);
  }
  if (m === 'GET' && p === '/api/rtc') return servidoresRtc(env);
  if (m === 'POST' && p === '/api/piloto/estado') return pilotoEstado(req, env, u);
  // el servicio nativo del APK se identifica: ya avisa con su propia alarma, así que no se duplica la notificación
  if (req.headers.get('X-GEA-Fondo') === '1' && u.rol === 'piloto') await env.DB.prepare('UPDATE usuarios SET fondo_ts = ? WHERE id = ?').bind(ahora(), u.id).run();
  if (m === 'GET' && p === '/api/piloto/solicitudes') return solicitudes(env, u);
  if (m === 'GET' && p === '/api/piloto/resumen') return resumenPiloto(env, u);
  if (m === 'GET' && p === '/api/piloto/saldo') return movimientosPiloto(env, u);
  falla('Ruta no encontrada.', 404, 'ruta');
}

async function registro(req, env) {
  const b = await cuerpoJson(req);
  const rol = b.rol === 'piloto' ? 'piloto' : b.rol === 'pasajero' ? 'pasajero' : falla('Elija si es pasajero o piloto.');
  const nombre = texto(b.nombre, 2, 60, 'su nombre');
  const tel = telefonoLimpio(b.telefono);
  const pin = pinValido(b.pin);
  let tipo = null, vehiculo = null, placa = null, estado = 'activo';
  if (rol === 'piloto') {
    tipo = tipoActivo(b.tipo, 'Elija el tipo de vehículo.');
    vehiculo = texto(b.vehiculo, 3, 60, 'la marca y modelo del vehículo');
    placa = texto(b.placa, 4, 12, 'la placa').toUpperCase().replace(/\s/g, '');
    estado = 'pendiente';
  }
  const existe = await env.DB.prepare('SELECT id FROM usuarios WHERE rol = ? AND telefono = ?').bind(rol, tel).first();
  if (existe) falla('Ese teléfono ya tiene una cuenta. Use "Entrar".', 409, 'existe');
  let verificado = 0, correo = null;
  const g = b.google ? await usarTicketGoogle(env, b.google) : null;
  // con verificación por correo, quien entra con Google primero confirma el código que le llega a su correo (antes de pedirle el teléfono)
  const googleOk = g && g.email && g.email_verificado && g.correo_ok && metodoVerificacion(env) === 'correo';
  if (verificacionActiva(env) && !googleOk) { const d = await usarTelVerificado(env, b.verificado, tel, 'registro'); correo = d.correo || null; verificado = d.correo ? 0 : 1; }
  const id = nuevoId(), sal = hex(crypto.getRandomValues(new Uint8Array(16)));
  await env.DB.prepare('INSERT INTO usuarios (id, rol, nombre, telefono, pin_hash, pin_sal, estado, tipo, vehiculo, placa, google_sub, verificado, correo, creado) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id, rol, nombre, tel, await hashPin(pin, sal), sal, estado, tipo, vehiculo, placa, g ? g.sub : null, verificado, correo || (g && g.email ? g.email.toLowerCase() : null), ahora()).run();
  await bitacora(env, id, null, 'registro', rol);
  if (rol === 'piloto') await notificar(env, ['admin'], { titulo: 'Nuevo piloto por revisar', cuerpo: `${nombre} · ${vehiculo} · placa ${placa}`, url: '/admin/#pilotos', tag: 'pilotos' });
  const token = await crearSesion(env, id);
  const u = await env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(id).first();
  return { cuerpo: { ok: true, token, usuario: publico(u) }, estado: 201 };
}

async function entrar(req, env) {
  const b = await cuerpoJson(req);
  const tel = telefonoLimpio(b.telefono);
  const pin = pinValido(b.pin);
  // sin rol: entra a la cuenta de pasajero; si solo tiene cuenta de piloto, a esa
  const rol = b.rol === 'piloto' ? 'piloto' : b.rol === 'pasajero' ? 'pasajero' : null;
  const clave = (rol || 'tel') + ':' + tel;
  const fallos = await env.DB.prepare("SELECT COUNT(*) n FROM eventos WHERE tipo = 'entrar_fallo' AND detalle = ? AND ts > ?").bind(clave, ahora() - 15 * MIN).first();
  if (fallos.n >= 6) falla('Demasiados intentos. Espere 15 minutos e intente de nuevo.', 429, 'intentos');
  const u = rol ? await env.DB.prepare('SELECT * FROM usuarios WHERE rol = ? AND telefono = ?').bind(rol, tel).first()
    : await env.DB.prepare("SELECT * FROM usuarios WHERE telefono = ? AND rol IN ('pasajero','piloto') ORDER BY rol = 'pasajero' DESC LIMIT 1").bind(tel).first();
  if (!u || !igualSeguro(await hashPin(pin, u.pin_sal), u.pin_hash)) {
    await bitacora(env, null, null, 'entrar_fallo', clave);
    falla('Teléfono o PIN incorrecto.', 401, 'credenciales');
  }
  if (u.estado === 'suspendido' || u.estado === 'rechazado') falla('Su cuenta no está habilitada. Comuníquese con GEAdrive.', 403, 'cuenta');
  if (b.google) { const g = await usarTicketGoogle(env, b.google); await env.DB.prepare('UPDATE usuarios SET google_sub = ? WHERE telefono = ?').bind(g.sub, tel).run(); }
  const token = await crearSesion(env, u.id);
  await bitacora(env, u.id, null, 'entrar', u.rol);
  return { cuerpo: { ok: true, token, usuario: publico(u) } };
}

// ---------- cuenta única: teléfono, modos, registro de piloto ----------
async function consultarTelefono(req, env) {
  const b = await cuerpoJson(req);
  const tel = telefonoLimpio(b.telefono);
  const ip = req.headers.get('CF-Connecting-IP') || 'local';
  const n = await env.DB.prepare("SELECT COUNT(*) n FROM eventos WHERE tipo = 'consulta_tel' AND detalle = ? AND ts > ?").bind(ip, ahora() - 10 * MIN).first();
  if (n.n >= 30) falla('Demasiadas consultas. Espere unos minutos.', 429, 'intentos');
  await bitacora(env, null, null, 'consulta_tel', ip);
  const x = await env.DB.prepare("SELECT COUNT(*) n FROM usuarios WHERE telefono = ? AND rol IN ('pasajero','piloto')").bind(tel).first();
  return { cuerpo: { ok: true, existe: x.n > 0 } };
}

// ---------- verificación del teléfono con código por WhatsApp ----------
const sha256hex = async t => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
async function enviarCodigo(req, env) {
  if (!verificacionActiva(env)) falla('La verificación por código todavía no está activada.', 503, 'config');
  const b = await cuerpoJson(req);
  const tel = telefonoLimpio(b.telefono), motivo = b.motivo === 'pin' ? 'pin' : 'registro';
  const ip = req.headers.get('CF-Connecting-IP') || 'local';
  const porTel = await env.DB.prepare("SELECT COUNT(*) n FROM eventos WHERE tipo = 'codigo_envio' AND detalle = ? AND ts > ?").bind(tel, ahora() - 15 * MIN).first();
  if (porTel.n >= 3) falla('Ya enviamos varios códigos a ese número. Espere 15 minutos.', 429, 'intentos');
  const porIp = await env.DB.prepare("SELECT COUNT(*) n FROM eventos WHERE tipo = 'codigo_ip' AND detalle = ? AND ts > ?").bind(ip, ahora() - HORA).first();
  if (porIp.n >= 10) falla('Demasiados códigos desde esta conexión. Intente más tarde.', 429, 'intentos');
  const existe = await env.DB.prepare("SELECT COUNT(*) n FROM usuarios WHERE telefono = ? AND rol IN ('pasajero','piloto')").bind(tel).first();
  if (motivo === 'pin' && !existe.n) falla('Ese número no tiene cuenta en GEAdrive.', 404, 'sin_cuenta');
  const metodo = metodoVerificacion(env);
  let correo = null;
  if (metodo === 'correo') {
    if (motivo === 'registro') correo = correoValido(b.correo);
    else {
      const c = await env.DB.prepare("SELECT correo FROM usuarios WHERE telefono = ? AND correo IS NOT NULL LIMIT 1").bind(tel).first();
      if (!c) falla('Su cuenta no tiene correo registrado. Escriba a soporte de GEAdrive para restablecer su PIN.', 409, 'sin_correo');
      correo = c.correo;
    }
  }
  const n = new Uint32Array(1); crypto.getRandomValues(n);
  const codigo = String(100000 + (n[0] % 900000));
  await env.DB.prepare('INSERT OR REPLACE INTO retos (reto, tipo, usuario_id, datos, creado) VALUES (?,?,?,?,?)')
    .bind('tel:' + tel, 'codigo', null, JSON.stringify({ hash: await sha256hex(codigo + ':' + tel), intentos: 0, motivo, correo }), ahora()).run();
  if (metodo === 'correo') {
    await enviarCorreoCodigo(env, correo, codigo, motivo);
    await bitacora(env, null, null, 'codigo_envio', tel);
    await bitacora(env, null, null, 'codigo_ip', ip);
    return { cuerpo: { ok: true, reenviar_en: 60, metodo, destino: ocultarCorreo(correo) } };
  }
  const r = await fetch(`https://graph.facebook.com/v21.0/${env.WA_TELEFONO_ID}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${env.WA_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: '502' + tel, type: 'template', template: { name: env.WA_PLANTILLA || 'codigo_geadrive', language: { code: env.WA_IDIOMA || 'es' },
      components: [{ type: 'body', parameters: [{ type: 'text', text: codigo }] }, { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: codigo }] }] } }) }).catch(() => null);
  if (!r || !r.ok) { console.error('whatsapp', r && r.status, r && await r.text().catch(() => '')); falla('No se pudo enviar el código por WhatsApp. Revise que el número tenga WhatsApp e intente de nuevo.', 502, 'envio'); }
  await bitacora(env, null, null, 'codigo_envio', tel);
  await bitacora(env, null, null, 'codigo_ip', ip);
  return { cuerpo: { ok: true, reenviar_en: 60, metodo, destino: '502 ' + tel.slice(0, 4) + '-' + tel.slice(4) } };
}
function correoValido(c) {
  const s = String(c || '').trim().toLowerCase();
  if (!/^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,180}\.[a-z]{2,24}$/.test(s)) falla('Escriba un correo electrónico válido.', 400, 'correo');
  return s;
}
const ocultarCorreo = c => { const [a, d] = c.split('@'); return a.slice(0, 2) + '•••@' + d; };
// El correo sale desde el Gmail de GEAdrive mediante un Apps Script (gratis, hasta 100 correos al día)
async function enviarCorreoCodigo(env, para, codigo, motivo) {
  const asunto = `${codigo} es su código de GEAdrive`;
  const para_que = motivo === 'pin' ? 'restablecer su PIN' : motivo === 'correo' ? 'confirmar su correo' : 'crear su cuenta';
  const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;background:#141517;color:#F7F8F9;border-radius:16px">
    <div style="font-size:22px;font-weight:800">GEA<span style="color:#D73A2E">drive</span></div>
    <p style="color:#B9C0C7;font-size:15px">Su código para ${para_que} es:</p>
    <div style="font-size:38px;font-weight:800;letter-spacing:8px;background:#2A2D31;border-radius:12px;padding:16px;text-align:center">${codigo}</div>
    <p style="color:#8C959F;font-size:13px">Vence en 10 minutos. Si usted no lo pidió, ignore este correo. GEAdrive nunca le pedirá este código por teléfono.</p></div>`;
  const r = await fetch(env.CORREO_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'follow',
    body: JSON.stringify({ clave: env.CORREO_CLAVE, para, asunto, html, texto: `Su código de GEAdrive para ${para_que} es ${codigo}. Vence en 10 minutos.` }) }).catch(() => null);
  let ok = false; try { ok = r && r.ok && (await r.json()).ok === true; } catch {}
  if (!ok) { console.error('correo', r && r.status); falla('No se pudo enviar el código por correo. Revise el correo e intente de nuevo.', 502, 'envio'); }
}
// Agregar o cambiar el correo de recuperación de una cuenta (con sesión)
async function correoEnviar(req, env, u) {
  if (u.rol === 'admin') falla('No disponible.', 403);
  if (!env.CORREO_URL || !env.CORREO_CLAVE) falla('El envío de correos todavía no está activado.', 503, 'config');
  const b = await cuerpoJson(req);
  const correo = correoValido(b.correo);
  const n = await env.DB.prepare("SELECT COUNT(*) n FROM eventos WHERE tipo = 'codigo_envio' AND detalle = ? AND ts > ?").bind(u.telefono, ahora() - 15 * MIN).first();
  if (n.n >= 3) falla('Ya enviamos varios códigos. Espere 15 minutos.', 429, 'intentos');
  const c = new Uint32Array(1); crypto.getRandomValues(c);
  const codigo = String(100000 + (c[0] % 900000));
  await env.DB.prepare('INSERT OR REPLACE INTO retos (reto, tipo, usuario_id, datos, creado) VALUES (?,?,?,?,?)')
    .bind('correo:' + u.telefono, 'codigo_correo', u.id, JSON.stringify({ hash: await sha256hex(codigo + ':' + correo), intentos: 0, correo }), ahora()).run();
  await enviarCorreoCodigo(env, correo, codigo, 'correo');
  await bitacora(env, u.id, null, 'codigo_envio', u.telefono);
  return { cuerpo: { ok: true, destino: ocultarCorreo(correo) } };
}
async function correoConfirmar(req, env, u) {
  const b = await cuerpoJson(req);
  const codigo = String(b.codigo || '').replace(/\D/g, '');
  const r = await env.DB.prepare("SELECT datos, creado FROM retos WHERE reto = ? AND tipo = 'codigo_correo'").bind('correo:' + u.telefono).first();
  if (!r || r.creado < ahora() - 10 * MIN) falla('El código venció. Pida uno nuevo.', 400, 'vencido');
  const d = JSON.parse(r.datos);
  if (d.intentos >= 5) { await env.DB.prepare('DELETE FROM retos WHERE reto = ?').bind('correo:' + u.telefono).run(); falla('Demasiados intentos. Pida un código nuevo.', 429, 'intentos'); }
  if (!igualSeguro(await sha256hex(codigo + ':' + d.correo), d.hash)) { d.intentos++; await env.DB.prepare('UPDATE retos SET datos = ? WHERE reto = ?').bind(JSON.stringify(d), 'correo:' + u.telefono).run(); falla(`Código incorrecto. Le quedan ${5 - d.intentos} intentos.`, 400, 'codigo'); }
  await env.DB.prepare('DELETE FROM retos WHERE reto = ?').bind('correo:' + u.telefono).run();
  await env.DB.prepare("UPDATE usuarios SET correo = ? WHERE telefono = ? AND rol IN ('pasajero','piloto')").bind(d.correo, u.telefono).run();
  await bitacora(env, u.id, null, 'correo_confirmado', null);
  return { cuerpo: { ok: true, correo: d.correo } };
}
async function verificarCodigo(req, env) {
  const b = await cuerpoJson(req);
  const tel = telefonoLimpio(b.telefono), codigo = String(b.codigo || '').replace(/\D/g, '');
  const r = await env.DB.prepare("SELECT datos, creado FROM retos WHERE reto = ? AND tipo = 'codigo'").bind('tel:' + tel).first();
  if (!r || r.creado < ahora() - 10 * MIN) falla('El código venció. Pida uno nuevo.', 400, 'vencido');
  const d = JSON.parse(r.datos);
  if (d.intentos >= 5) { await env.DB.prepare('DELETE FROM retos WHERE reto = ?').bind('tel:' + tel).run(); falla('Demasiados intentos. Pida un código nuevo.', 429, 'intentos'); }
  if (!igualSeguro(await sha256hex(codigo + ':' + tel), d.hash)) {
    d.intentos++; await env.DB.prepare('UPDATE retos SET datos = ? WHERE reto = ?').bind(JSON.stringify(d), 'tel:' + tel).run();
    falla(`Código incorrecto. Le quedan ${5 - d.intentos} intentos.`, 400, 'codigo');
  }
  await env.DB.prepare('DELETE FROM retos WHERE reto = ?').bind('tel:' + tel).run();
  return { cuerpo: { ok: true, boleto: await nuevoReto(env, 'tel_ok', null, { telefono: tel, motivo: d.motivo, correo: d.correo || null }) } };
}
async function usarTelVerificado(env, boleto, tel, motivo) {
  if (!boleto) falla('Primero confirme el código de verificación que le enviamos.', 400, 'sin_verificar');
  const r = await usarReto(env, boleto, 'tel_ok');
  const d = JSON.parse(r.datos);
  if (d.telefono !== tel || d.motivo !== motivo) falla('La verificación no corresponde a este número.', 400, 'sin_verificar');
  return d;
}
async function nuevoPinConCodigo(req, env) {
  const b = await cuerpoJson(req);
  const tel = telefonoLimpio(b.telefono), pin = pinValido(b.pin);
  const dv = await usarTelVerificado(env, b.boleto, tel, 'pin');
  const sal = hex(crypto.getRandomValues(new Uint8Array(16)));
  await env.DB.prepare(`UPDATE usuarios SET pin_hash = ?, pin_sal = ?${dv.correo ? '' : ', verificado = 1'} WHERE telefono = ? AND rol IN ('pasajero','piloto')`).bind(await hashPin(pin, sal), sal, tel).run();
  await env.DB.prepare("DELETE FROM sesiones WHERE usuario_id IN (SELECT id FROM usuarios WHERE telefono = ?)").bind(tel).run();
  await env.DB.prepare("DELETE FROM eventos WHERE tipo = 'entrar_fallo' AND detalle LIKE ?").bind('%:' + tel).run();
  const u = await env.DB.prepare("SELECT * FROM usuarios WHERE telefono = ? AND rol IN ('pasajero','piloto') ORDER BY rol = 'pasajero' DESC LIMIT 1").bind(tel).first();
  if (u.estado === 'suspendido' || u.estado === 'rechazado') falla('Su cuenta no está habilitada. Comuníquese con GEAdrive.', 403, 'cuenta');
  await bitacora(env, u.id, null, 'pin_recuperado', null);
  const token = await crearSesion(env, u.id);
  return { cuerpo: { ok: true, token, usuario: publico(u) } };
}

// ---------- promoción de bienvenida ----------
async function canjearPromo(req, env, u) {
  if (u.rol === 'admin') falla('No disponible.', 403);
  const b = await cuerpoJson(req);
  const codigo = String(b.codigo || '').trim().toUpperCase().replace(/\s/g, '');
  const pr = promoConfig();
  if (!promoVigente(pr) || codigo !== String(pr.codigo).toUpperCase()) falla('Ese código no es válido o ya venció.', 400, 'promo');
  const ya = await env.DB.prepare("SELECT COUNT(*) n FROM usuarios WHERE telefono = ? AND promo IS NOT NULL").bind(u.telefono).first();
  if (ya.n) falla('Este número ya usó un código de bienvenida.', 409, 'promo_usada');
  const usos = await env.DB.prepare('SELECT COUNT(*) n FROM usuarios WHERE promo = ?').bind(pr.codigo).first();
  if (pr.usos_max && usos.n >= pr.usos_max) falla('La promoción ya alcanzó su límite. ¡Gracias por su interés!', 409, 'promo_agotada');
  // solo cuentas nuevas: sin viajes completados y creadas hace menos de 30 días
  const viajes = await env.DB.prepare("SELECT COUNT(*) n FROM viajes WHERE (pasajero_id IN (SELECT id FROM usuarios WHERE telefono = ?) OR piloto_id IN (SELECT id FROM usuarios WHERE telefono = ?)) AND estado = 'completado'").bind(u.telefono, u.telefono).first();
  const prim = await env.DB.prepare("SELECT MIN(creado) c FROM usuarios WHERE telefono = ? AND rol IN ('pasajero','piloto')").bind(u.telefono).first();
  if (viajes.n > 0 || prim.c < ahora() - 30 * DIA) falla('El código de bienvenida es solo para cuentas nuevas.', 409, 'promo_no_nuevo');
  const t = ahora();
  if (u.rol === 'piloto') {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO pagos (id, piloto_id, monto, nota, tipo, creado) VALUES (?,?,?,?, 'bono', ?)").bind(nuevoId(), u.id, pr.piloto, `Bono de bienvenida ${pr.codigo}`, t),
      env.DB.prepare('UPDATE usuarios SET promo = ? WHERE id = ?').bind(pr.codigo, u.id)
    ]);
  } else {
    await env.DB.prepare('UPDATE usuarios SET promo = ?, bono = COALESCE(bono, 0) + ? WHERE id = ?').bind(pr.codigo, pr.pasajero, u.id).run();
  }
  await bitacora(env, u.id, null, 'promo', `${pr.codigo} ${u.rol}`);
  const x = await env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(u.id).first();
  return { cuerpo: { ok: true, monto: u.rol === 'piloto' ? pr.piloto : pr.pasajero, rol: u.rol, usuario: publico(x) } };
}
// Devuelve al pasajero el bono reservado si el viaje no se completa
async function devolverBono(env, v) {
  if (!v.descuento || v.estado === 'completado') return;
  await env.DB.batch([
    env.DB.prepare('UPDATE usuarios SET bono = COALESCE(bono, 0) + ? WHERE id = ?').bind(v.descuento, v.pasajero_id),
    env.DB.prepare('UPDATE viajes SET descuento = NULL WHERE id = ?').bind(v.id)
  ]);
}

async function cambiarModo(req, env, u) {
  const b = await cuerpoJson(req);
  const modo = b.modo === 'piloto' ? 'piloto' : b.modo === 'pasajero' ? 'pasajero' : falla('Modo inválido.');
  if (u.rol === 'admin') falla('No disponible para administración.', 403, 'rol');
  if (u.rol === modo) return { cuerpo: { ok: true, token: u.token, usuario: publico(u) } };
  let otro = await env.DB.prepare('SELECT * FROM usuarios WHERE rol = ? AND telefono = ?').bind(modo, u.telefono).first();
  if (!otro && modo === 'piloto') falla('Todavía no tiene registro de piloto.', 404, 'sin_piloto');
  if (!otro) {   // piloto que aún no tenía cuenta de pasajero: se crea con el mismo PIN
    const id = nuevoId();
    await env.DB.prepare("INSERT INTO usuarios (id, rol, nombre, telefono, pin_hash, pin_sal, estado, google_sub, creado) VALUES (?, 'pasajero', ?, ?, ?, ?, 'activo', ?, ?)").bind(id, u.nombre, u.telefono, u.pin_hash, u.pin_sal, u.google_sub || null, ahora()).run();
    otro = await env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(id).first();
  }
  if (otro.estado === 'suspendido' || otro.estado === 'rechazado') falla(modo === 'piloto' ? 'Su cuenta de piloto no está habilitada. Comuníquese con GEAdrive.' : 'Su cuenta no está habilitada.', 403, 'modo_bloqueado');
  const token = await crearSesion(env, otro.id);
  await env.DB.prepare('DELETE FROM sesiones WHERE token = ?').bind(u.token).run();
  if (u.rol === 'piloto' && u.online) await env.DB.prepare('UPDATE usuarios SET online = 0 WHERE id = ?').bind(u.id).run();
  await bitacora(env, otro.id, null, 'modo', modo);
  return { cuerpo: { ok: true, token, usuario: publico(otro) } };
}

const FOTOS = ['perfil', 'vehiculo', 'dpi', 'licencia'];
function fotoValida(d, nombre) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(d || ''));
  if (!m || !m[1].startsWith('/9j/')) falla(`Falta la foto de ${nombre}.`);
  if (m[1].length > 900000) falla(`La foto de ${nombre} es demasiado grande.`);
  return m[1];
}
async function registroPiloto(req, env, u) {
  pide(u, 'pasajero');
  const b = await cuerpoJson(req, 4000000);
  const ya = await env.DB.prepare("SELECT estado FROM usuarios WHERE rol = 'piloto' AND telefono = ?").bind(u.telefono).first();
  if (ya) falla(ya.estado === 'rechazado' ? 'Su registro de piloto fue rechazado. Comuníquese con GEAdrive.' : 'Ya tiene registro de piloto.', 409, 'existe');
  const tipo = tipoActivo(b.tipo, 'Elija su vehículo.');
  const nombre = texto(b.nombre, 2, 30, 'su nombre'), apellido = texto(b.apellido, 2, 30, 'su apellido');
  const nac = String(b.nacimiento || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nac) || isNaN(Date.parse(nac))) falla('Escriba su fecha de nacimiento.');
  const edad = (ahora() - Date.parse(nac + 'T12:00:00Z')) / (365.25 * DIA);
  if (edad < 18) falla('Debe ser mayor de 18 años para manejar con GEAdrive.');
  if (edad > 90) falla('Revise su fecha de nacimiento.');
  const marca = texto(b.marca, 2, 30, 'la marca'), modelo = texto(b.modelo, 1, 30, 'el modelo'), color = texto(b.color, 3, 20, 'el color');
  const placa = texto(b.placa, 4, 12, 'la placa').toUpperCase().replace(/[\s-]/g, '');
  const f = b.fotos || {};
  const datos = { perfil: fotoValida(f.perfil, 'perfil'), vehiculo: fotoValida(f.vehiculo, 'su vehículo'), dpi: fotoValida(f.dpi, 'su DPI'), licencia: fotoValida(f.licencia, 'su licencia') };
  const id = nuevoId(), t = ahora(), nom = `${nombre} ${apellido}`, veh = `${marca} ${modelo}`;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO usuarios (id, rol, nombre, telefono, pin_hash, pin_sal, estado, tipo, vehiculo, placa, color, nacimiento, foto, google_sub, verificado, correo, creado) VALUES (?, 'piloto', ?, ?, ?, ?, 'pendiente', ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)")
      .bind(id, nom, u.telefono, u.pin_hash, u.pin_sal, tipo, veh, placa, color, nac, u.google_sub || null, u.verificado || 0, u.correo || null, t),
    ...FOTOS.map(k => env.DB.prepare('INSERT INTO archivos (usuario_id, tipo, mime, datos, creado) VALUES (?,?,?,?,?)').bind(id, k, 'image/jpeg', datos[k], t))
  ]);
  await bitacora(env, id, null, 'registro', 'piloto');
  await notificar(env, ['admin'], { titulo: 'Nuevo piloto por revisar', cuerpo: `${nom} · ${veh} ${color} · placa ${placa}`, url: '/admin/#pilotos', tag: 'pilotos' });
  const token = await crearSesion(env, id);
  await env.DB.prepare('DELETE FROM sesiones WHERE token = ?').bind(u.token).run();
  const p = await env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(id).first();
  return { cuerpo: { ok: true, token, usuario: publico(p) }, estado: 201 };
}
async function tiposArchivo(env, id) {
  const r = await env.DB.prepare('SELECT tipo FROM archivos WHERE usuario_id = ?').bind(id).all();
  return (r.results || []).map(x => x.tipo);
}
async function foto(env, id, tipo, privado) {
  const a = await env.DB.prepare('SELECT mime, datos FROM archivos WHERE usuario_id = ? AND tipo = ?').bind(id, tipo).first();
  if (!a) return { crudo: new Response('', { status: 404, headers: { 'Cache-Control': 'no-store' } }) };
  const bytes = Uint8Array.from(atob(a.datos), c => c.charCodeAt(0));
  return { crudo: new Response(bytes, { headers: { 'Content-Type': a.mime, 'Cache-Control': privado ? 'private, no-store' : 'public, max-age=86400' } }) };
}

// ---------- ingreso con huella (llaves de acceso) ----------
const origenesDe = env => (env.ORIGENES || 'https://gea-drive.github.io').split(',').map(s => s.trim()).filter(Boolean);
const rpIdDe = env => env.RP_ID || new URL(origenesDe(env)[0]).hostname;
async function nuevoReto(env, tipo, usuario, datos) {
  const reto = b64u(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare('INSERT INTO retos (reto, tipo, usuario_id, datos, creado) VALUES (?,?,?,?,?)').bind(reto, tipo, usuario || null, datos ? JSON.stringify(datos) : null, ahora()).run();
  return reto;
}
async function usarReto(env, reto, tipo) {
  const r = await env.DB.prepare('DELETE FROM retos WHERE reto = ? AND tipo = ? AND creado > ? RETURNING usuario_id, datos').bind(String(reto || ''), tipo, ahora() - 10 * MIN).first();
  if (!r) falla('La operación venció. Intente de nuevo.', 400, 'reto');
  return r;
}
const retoDe = cd => { try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(String(cd).replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - String(cd).length % 4) % 4)), c => c.charCodeAt(0)))).challenge; } catch { falla('Datos inválidos.'); } };
async function opcionesRegistroLlave(env, u) {
  const ya = await env.DB.prepare('SELECT id FROM llaves WHERE usuario_id = ?').bind(u.id).all();
  return { cuerpo: { ok: true, publicKey: {
    challenge: await nuevoReto(env, 'llave_reg', u.id), rp: { name: 'GEAdrive', id: rpIdDe(env) },
    user: { id: b64u(new TextEncoder().encode(u.id)), name: `${u.telefono.slice(0, 4)}-${u.telefono.slice(4)}`, displayName: u.nombre },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' },
    excludeCredentials: (ya.results || []).map(x => ({ type: 'public-key', id: x.id })), timeout: 120000, attestation: 'none' } } };
}
async function registrarLlave(req, env, u) {
  const b = await cuerpoJson(req);
  const r = b.response || {};
  const rt = await usarReto(env, retoDe(r.clientDataJSON), 'llave_reg');
  if (rt.usuario_id !== u.id) falla('La operación no corresponde a su cuenta.', 403);
  let k; try { k = await verificarRegistro(r, retoDe(r.clientDataJSON), origenesDe(env), rpIdDe(env)); } catch (e) { falla(e.llave ? e.message + '.' : 'No se pudo registrar la llave.'); }
  await env.DB.prepare('INSERT OR REPLACE INTO llaves (id, usuario_id, alg, jwk, contador, creado) VALUES (?,?,?,?,?,?)').bind(k.id, u.id, k.alg, JSON.stringify(k.jwk), k.contador, ahora()).run();
  await bitacora(env, u.id, null, 'llave_creada', null);
  return { cuerpo: { ok: true } };
}
async function opcionesEntrarLlave(env) {
  return { cuerpo: { ok: true, publicKey: { challenge: await nuevoReto(env, 'llave_ent'), rpId: rpIdDe(env), userVerification: 'required', timeout: 120000 } } };
}
async function entrarConLlave(req, env) {
  const b = await cuerpoJson(req);
  const r = b.response || {}, reto = retoDe(r.clientDataJSON);
  await usarReto(env, reto, 'llave_ent');
  const llave = await env.DB.prepare('SELECT * FROM llaves WHERE id = ?').bind(String(b.id || '')).first();
  if (!llave) falla('Esta huella no está registrada en GEAdrive. Entre con su número y PIN.', 401, 'llave');
  let contador; try { contador = await verificarEntrada(r, reto, origenesDe(env), rpIdDe(env), llave); } catch (e) { falla('No se pudo verificar su huella. Entre con su número y PIN.', 401, 'llave'); }
  await env.DB.prepare('UPDATE llaves SET contador = ?, usado = ? WHERE id = ?').bind(contador, ahora(), llave.id).run();
  const u = await env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(llave.usuario_id).first();
  if (!u) falla('Cuenta no encontrada.', 401, 'llave');
  if (u.estado === 'suspendido' || u.estado === 'rechazado') falla('Su cuenta no está habilitada. Comuníquese con GEAdrive.', 403, 'cuenta');
  const token = await crearSesion(env, u.id);
  await bitacora(env, u.id, null, 'entrar', 'llave');
  return { cuerpo: { ok: true, token, usuario: publico(u) } };
}

// ---------- registro facial (archivo interno) y llaves de este teléfono: huella o rostro ----------
const RASGOS_N = 128;
const UMBRAL_MISMA = 0.5;       // distancia entre rasgos: por debajo es la misma persona (entrar con el rostro)
const UMBRAL_PARECIDO = 0.45;   // al registrar: aviso al panel si la cara se parece mucho a la de otra cuenta
function rasgosValidos(x) {
  const malo = () => falla('No se pudieron leer los rasgos del rostro. Intente de nuevo con buena luz.', 400, 'rostro');
  if (!Array.isArray(x) || x.length !== RASGOS_N) malo();
  const r = x.map(Number);
  if (r.some(n => !Number.isFinite(n) || Math.abs(n) > 2)) malo();
  // rasgos sin variación (todo ceros o todos iguales) no vienen de una cara
  const media = r.reduce((a, n) => a + n, 0) / RASGOS_N;
  if (r.reduce((a, n) => a + (n - media) ** 2, 0) / RASGOS_N < 1e-4) malo();
  return r.map(n => Math.round(n * 1e5) / 1e5);
}
const distanciaRasgos = (a, b) => { let s = 0; for (let i = 0; i < RASGOS_N; i++) { const d = a[i] - b[i]; s += d * d; } return Math.sqrt(s); };
const b64aBytes = s => Uint8Array.from(atob(String(s || '')), c => c.charCodeAt(0));
// firma ECDSA P-256 con SHA-256: Android la manda en DER y el navegador (WebCrypto) en r||s
async function firmaValida(publica, texto, firma) {
  try {
    let f = b64aBytes(firma);
    if (f.length !== 64) f = derARaw(f);
    const k = await crypto.subtle.importKey('spki', b64aBytes(publica), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, f, new TextEncoder().encode(String(texto)));
  } catch { return false; }
}
async function estadoRostro(env, u) {
  const r = await env.DB.prepare('SELECT creado FROM rostros WHERE usuario_id = ?').bind(u.id).first();
  return { cuerpo: { ok: true, registrado: !!r, creado: r ? r.creado : null, obligatorio: rostroObligatorio() } };
}
async function guardarRostro(req, env, u) {
  if (!['pasajero', 'piloto'].includes(u.rol)) falla('Solo pasajeros y pilotos.', 403);
  const b = await cuerpoJson(req, 600000);
  const mf = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.foto || ''));
  if (!mf || !mf[1].startsWith('/9j/') || mf[1].length > 400000) falla('La foto del rostro no es válida. Intente de nuevo.', 400, 'rostro');
  const rasgos = rasgosValidos(b.rasgos);
  const v = b.vivo && typeof b.vivo === 'object' ? b.vivo : {};
  // prueba en vivo: al menos cerrar los ojos o girar la cabeza (el panel marca los registros a los que les faltó un paso)
  if (!v.ojos && !v.giro) falla('Falta la prueba en vivo. Intente de nuevo.', 400, 'rostro');
  const num = x => Number.isFinite(Number(x)) ? Math.round(Number(x) * 1000) / 1000 : null;
  const vivo = { ojos: !!v.ojos, giro: !!v.giro, ms: Math.round(Number(v.ms) || 0), motor: String(v.motor || '').slice(0, 10), consistencia: num(v.consistencia), min_ojos: num(v.min_ojos), max_giro: num(v.max_giro), cps: num(v.cps) };
  const perfil = u.rol === 'piloto' && b.perfil != null && Number.isFinite(Number(b.perfil)) ? Math.round(Number(b.perfil) * 1000) / 1000 : null;
  const t = ahora();
  const previo = await env.DB.prepare('SELECT rasgos, creado FROM rostros WHERE usuario_id = ?').bind(u.id).first();
  // actualizar el registro solo si es la misma persona: así nadie le cambia la cara a una cuenta ajena
  if (previo && distanciaRasgos(JSON.parse(previo.rasgos), rasgos) > UMBRAL_MISMA + 0.05) {
    await bitacora(env, u.id, null, 'rostro_rechazado', 'no coincide con el registro');
    falla('Este rostro no coincide con el registro facial de la cuenta. Si necesita cambiarlo, comuníquese con soporte de GEAdrive.', 403, 'rostro_distinto');
  }
  // ¿la misma cara ya está en otra cuenta?
  const otros = await env.DB.prepare('SELECT r.usuario_id, r.rasgos, us.nombre, us.rol FROM rostros r JOIN usuarios us ON us.id = r.usuario_id WHERE r.usuario_id <> ?').bind(u.id).all();
  const parecidos = (otros.results || []).map(o => ({ id: o.usuario_id, nombre: o.nombre, rol: o.rol, d: Math.round(distanciaRasgos(JSON.parse(o.rasgos), rasgos) * 1000) / 1000 }))
    .filter(o => o.d < UMBRAL_PARECIDO).sort((a, c) => a.d - c.d).slice(0, 5);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO rostros (usuario_id, foto, rasgos, vivo, perfil, parecidos, dispositivo, creado, actualizado) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(usuario_id) DO UPDATE SET foto = excluded.foto, rasgos = excluded.rasgos, vivo = excluded.vivo, perfil = excluded.perfil, parecidos = excluded.parecidos, dispositivo = excluded.dispositivo, actualizado = excluded.actualizado')
      .bind(u.id, mf[1], JSON.stringify(rasgos), JSON.stringify(vivo), perfil, parecidos.length ? JSON.stringify(parecidos) : null, String(req.headers.get('User-Agent') || '').slice(0, 160), t, t),
    env.DB.prepare('UPDATE usuarios SET rostro_ts = ? WHERE id = ?').bind(previo ? previo.creado : t, u.id)
  ]);
  await bitacora(env, u.id, null, previo ? 'rostro_actualizado' : 'rostro_registrado', parecidos.length ? 'parecido a ' + parecidos.map(x => x.id).join(',') : null);
  if (parecidos.length) await notificar(env, ['admin'], { titulo: 'Registro facial: cara repetida', cuerpo: `${u.nombre} (${u.rol}) se parece a ${parecidos[0].nombre} (${parecidos[0].rol}). Revise en el panel.`, url: '/admin/#seguridad', tag: 'rostros' });
  else if (perfil != null && perfil > 0.6) await notificar(env, ['admin'], { titulo: 'Registro facial: no coincide con la foto', cuerpo: `El rostro de ${u.nombre} no se parece a su foto de perfil. Revise en el panel.`, url: '/admin/#seguridad', tag: 'rostros' });
  const nu = await env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(u.id).first();
  return { cuerpo: { ok: true, usuario: publico(nu) } };
}
async function registrarDisp(req, env, u) {
  if (!['pasajero', 'piloto'].includes(u.rol)) falla('Solo pasajeros y pilotos.', 403);
  const b = await cuerpoJson(req);
  const tipo = b.tipo === 'huella' || b.tipo === 'rostro' ? b.tipo : falla('Tipo de llave inválido.');
  const rt = await usarReto(env, b.reto, 'disp_reg');
  if (rt.usuario_id !== u.id) falla('La operación no corresponde a su cuenta.', 403);
  if (tipo === 'rostro' && !u.rostro_ts) falla('Primero haga su registro facial.', 400, 'rostro');
  const publica = String(b.publica || '');
  if (!/^[A-Za-z0-9+/=]{80,200}$/.test(publica)) falla('La llave de este teléfono no es válida.', 400, 'llave');
  // prueba de que el teléfono tiene la llave privada: firmó el reto
  if (!(await firmaValida(publica, b.reto, b.firma))) falla('No se pudo verificar la llave de este teléfono.', 400, 'llave');
  if (b.reemplaza) await env.DB.prepare('DELETE FROM llaves_disp WHERE id = ? AND usuario_id = ?').bind(String(b.reemplaza), u.id).run();
  // hasta 5 teléfonos por tipo: se quitan los más viejos
  const ya = await env.DB.prepare('SELECT id FROM llaves_disp WHERE usuario_id = ? AND tipo = ? ORDER BY creado DESC').bind(u.id, tipo).all();
  for (const x of (ya.results || []).slice(4)) await env.DB.prepare('DELETE FROM llaves_disp WHERE id = ?').bind(x.id).run();
  const id = nuevoId();
  await env.DB.prepare('INSERT INTO llaves_disp (id, usuario_id, tipo, publica, nombre, creado) VALUES (?,?,?,?,?,?)').bind(id, u.id, tipo, publica, String(req.headers.get('User-Agent') || '').slice(0, 160), ahora()).run();
  await bitacora(env, u.id, null, 'llave_' + tipo, null);
  return { cuerpo: { ok: true, id } };
}
async function quitarDisp(req, env, u) {
  const b = await cuerpoJson(req);
  await env.DB.prepare('DELETE FROM llaves_disp WHERE id = ? AND usuario_id = ?').bind(String(b.id || ''), u.id).run();
  return { cuerpo: { ok: true } };
}
async function retoEntrarDisp(req, env) {
  const b = await cuerpoJson(req);
  const k = await env.DB.prepare('SELECT id, usuario_id FROM llaves_disp WHERE id = ?').bind(String(b.id || '')).first();
  if (!k) falla('Esta opción ya no está activa en este teléfono. Entre con su número y PIN.', 401, 'llave');
  return { cuerpo: { ok: true, reto: await nuevoReto(env, 'disp_ent', k.usuario_id, { id: k.id }) } };
}
async function entrarDisp(req, env) {
  const b = await cuerpoJson(req);
  const id = String(b.id || '');
  const intentos = await env.DB.prepare("SELECT COUNT(*) n FROM eventos WHERE tipo = 'disp_fallo' AND detalle = ? AND ts > ?").bind(id, ahora() - 15 * MIN).first();
  if (intentos.n >= 5) falla('Demasiados intentos. Espere 15 minutos o entre con su número y PIN.', 429, 'intentos');
  const rt = await usarReto(env, b.reto, 'disp_ent');
  let d = {}; try { d = JSON.parse(rt.datos || '{}'); } catch { /* reto sin datos */ }
  if (d.id !== id) falla('La operación no corresponde a este teléfono. Intente de nuevo.', 400, 'reto');
  const k = await env.DB.prepare('SELECT * FROM llaves_disp WHERE id = ?').bind(id).first();
  if (!k) falla('Esta opción ya no está activa en este teléfono. Entre con su número y PIN.', 401, 'llave');
  if (!(await firmaValida(k.publica, b.reto, b.firma))) {
    await bitacora(env, k.usuario_id, null, 'disp_fallo', id);
    falla('No se pudo verificar este teléfono. Entre con su número y PIN.', 401, 'llave');
  }
  if (k.tipo === 'rostro') {
    const r = await env.DB.prepare('SELECT rasgos FROM rostros WHERE usuario_id = ?').bind(k.usuario_id).first();
    if (!r) falla('Su cuenta ya no tiene registro facial. Entre con su número y PIN.', 401, 'llave');
    if (distanciaRasgos(JSON.parse(r.rasgos), rasgosValidos(b.rasgos)) > UMBRAL_MISMA) {
      await bitacora(env, k.usuario_id, null, 'disp_fallo', id);
      falla('El rostro no coincide con el registro de esta cuenta. Intente de nuevo con buena luz o entre con su PIN.', 401, 'rostro_no');
    }
  }
  const u = await env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(k.usuario_id).first();
  if (!u) falla('Cuenta no encontrada.', 401, 'llave');
  if (u.estado === 'suspendido' || u.estado === 'rechazado') falla('Su cuenta no está habilitada. Comuníquese con GEAdrive.', 403, 'cuenta');
  await env.DB.prepare('UPDATE llaves_disp SET usado = ? WHERE id = ?').bind(ahora(), id).run();
  const token = await crearSesion(env, u.id);
  await bitacora(env, u.id, null, 'entrar', k.tipo);
  return { cuerpo: { ok: true, token, usuario: publico(u) } };
}

// ---------- Continuar con Google ----------
async function entrarGoogle(req, env) {
  if (!env.GOOGLE_CLIENT_ID) falla('El ingreso con Google todavía no está activado.', 503, 'config');
  const b = await cuerpoJson(req, 8000);
  let g; try { g = await verificarGoogle(b.credential, env.GOOGLE_CLIENT_ID); } catch (e) { falla('No se pudo verificar su cuenta de Google. Intente de nuevo.', 401, 'google'); }
  const u = await env.DB.prepare("SELECT * FROM usuarios WHERE google_sub = ? AND rol IN ('pasajero','piloto') ORDER BY rol = 'pasajero' DESC LIMIT 1").bind(g.sub).first();
  if (u) {
    if (u.estado === 'suspendido' || u.estado === 'rechazado') falla('Su cuenta no está habilitada. Comuníquese con GEAdrive.', 403, 'cuenta');
    const token = await crearSesion(env, u.id);
    await bitacora(env, u.id, null, 'entrar', 'google');
    return { cuerpo: { ok: true, token, usuario: publico(u) } };
  }
  // cuenta nueva: falta el teléfono; se guarda un boleto de 10 minutos
  return { cuerpo: { ok: true, nuevo: true, boleto: await nuevoReto(env, 'google', null, g), nombre: g.nombre, apellido: g.apellido, email: g.email } };
}
async function usarTicketGoogle(env, boleto) {
  const r = await usarReto(env, boleto, 'google');
  return JSON.parse(r.datos);
}
// Cuenta nueva con Google: antes de pedir el teléfono se envía un código de 6 números al correo de Google
async function verTicketGoogle(env, boleto) {
  const r = await env.DB.prepare("SELECT datos FROM retos WHERE reto = ? AND tipo = 'google' AND creado > ?").bind(String(boleto || ''), ahora() - 10 * MIN).first();
  if (!r) falla('La operación venció. Intente de nuevo.', 400, 'reto');
  return JSON.parse(r.datos);
}
async function enviarCodigoGoogle(req, env) {
  if (metodoVerificacion(env) !== 'correo') falla('La verificación por correo todavía no está activada.', 503, 'config');
  const b = await cuerpoJson(req);
  const boleto = String(b.boleto || '');
  const g = await verTicketGoogle(env, boleto);
  const correo = correoValido(g.email);
  const ip = req.headers.get('CF-Connecting-IP') || 'local';
  const porCorreo = await env.DB.prepare("SELECT COUNT(*) n FROM eventos WHERE tipo = 'codigo_envio' AND detalle = ? AND ts > ?").bind(correo, ahora() - 15 * MIN).first();
  if (porCorreo.n >= 3) falla('Ya enviamos varios códigos a ese correo. Espere 15 minutos.', 429, 'intentos');
  const porIp = await env.DB.prepare("SELECT COUNT(*) n FROM eventos WHERE tipo = 'codigo_ip' AND detalle = ? AND ts > ?").bind(ip, ahora() - HORA).first();
  if (porIp.n >= 10) falla('Demasiados códigos desde esta conexión. Intente más tarde.', 429, 'intentos');
  const n = new Uint32Array(1); crypto.getRandomValues(n);
  const codigo = String(100000 + (n[0] % 900000));
  await env.DB.prepare('INSERT OR REPLACE INTO retos (reto, tipo, usuario_id, datos, creado) VALUES (?,?,?,?,?)')
    .bind('gcod:' + boleto, 'codigo_google', null, JSON.stringify({ hash: await sha256hex(codigo + ':' + boleto), intentos: 0 }), ahora()).run();
  await enviarCorreoCodigo(env, correo, codigo, 'registro');
  await bitacora(env, null, null, 'codigo_envio', correo);
  await bitacora(env, null, null, 'codigo_ip', ip);
  return { cuerpo: { ok: true, reenviar_en: 60, destino: ocultarCorreo(correo) } };
}
async function verificarCodigoGoogle(req, env) {
  const b = await cuerpoJson(req);
  const boleto = String(b.boleto || ''), codigo = String(b.codigo || '').replace(/\D/g, '');
  const clave = 'gcod:' + boleto;
  const r = await env.DB.prepare("SELECT datos, creado FROM retos WHERE reto = ? AND tipo = 'codigo_google'").bind(clave).first();
  if (!r || r.creado < ahora() - 10 * MIN) falla('El código venció. Pida uno nuevo.', 400, 'vencido');
  const d = JSON.parse(r.datos);
  if (d.intentos >= 5) { await env.DB.prepare('DELETE FROM retos WHERE reto = ?').bind(clave).run(); falla('Demasiados intentos. Pida un código nuevo.', 429, 'intentos'); }
  if (!igualSeguro(await sha256hex(codigo + ':' + boleto), d.hash)) {
    d.intentos++; await env.DB.prepare('UPDATE retos SET datos = ? WHERE reto = ?').bind(JSON.stringify(d), clave).run();
    falla(`Código incorrecto. Le quedan ${5 - d.intentos} intentos.`, 400, 'codigo');
  }
  const g = await verTicketGoogle(env, boleto);
  g.correo_ok = true;
  // el correo quedó confirmado: el boleto de Google se renueva 10 minutos para el teléfono, el nombre y el PIN
  await env.DB.prepare("UPDATE retos SET datos = ?, creado = ? WHERE reto = ? AND tipo = 'google'").bind(JSON.stringify(g), ahora(), boleto).run();
  await env.DB.prepare('DELETE FROM retos WHERE reto = ?').bind(clave).run();
  return { cuerpo: { ok: true } };
}

async function adminEntrar(req, env) {
  const b = await cuerpoJson(req);
  if (!env.ADMIN_CLAVE || String(env.ADMIN_CLAVE).length < 8) falla('Falta configurar la clave de administración en Cloudflare.', 500, 'config');
  const fallos = await env.DB.prepare("SELECT COUNT(*) n FROM eventos WHERE tipo = 'admin_fallo' AND ts > ?").bind(ahora() - 15 * MIN).first();
  if (fallos.n >= 8) falla('Demasiados intentos. Espere 15 minutos.', 429, 'intentos');
  if (!igualSeguro(String(b.clave || ''), env.ADMIN_CLAVE)) { await bitacora(env, null, null, 'admin_fallo', null); falla('Clave incorrecta.', 401, 'credenciales'); }
  await env.DB.prepare("INSERT OR IGNORE INTO usuarios (id, rol, nombre, telefono, pin_hash, pin_sal, estado, creado) VALUES ('admin','admin','Administración GEAdrive','00000000','-','-','activo',?)").bind(ahora()).run();
  const token = await crearSesion(env, 'admin');
  await bitacora(env, 'admin', null, 'admin_entrar', null);
  return { cuerpo: { ok: true, token } };
}

// ---------- pasajero ----------
// valida los datos de un pedido (también el de un viaje programado)
function validarPedido(b) {
  const tipo = tipoActivo(b.tipo, 'Elija el tipo de vehículo.');
  const o = punto(b.origen, 'el origen'), d = punto(b.destino, 'el destino');
  const dist = km(o.lat, o.lng, d.lat, d.lng);
  if (dist < 0.1) falla('El origen y el destino están demasiado cerca.');
  if (dist > 80) falla('El destino está demasiado lejos para este servicio.');
  // distancia por calles calculada en el teléfono; se acepta solo si es razonable frente a la línea recta
  const rk = Number(b.distancia_km);
  const distCalle = Number.isFinite(rk) && rk >= dist * 0.95 && rk <= dist * 3 + 0.5 ? rk : dist * 1.3;
  const tar = tarifasActuales()[tipo];
  const oferta = Math.round(Number(b.oferta));
  if (!Number.isFinite(oferta) || oferta < tar.minimo || oferta > 1000) falla(`El viaje cuesta desde Q${tar.minimo}.`, 400, 'precio');
  if (oferta % tar.paso) falla(`Los precios van de Q${tar.paso} en Q${tar.paso} (Q${tar.minimo}, Q${tar.minimo + tar.paso}, Q${tar.minimo + 2 * tar.paso}…).`, 400, 'precio');
  // 'casa' = el piloto lo recoge en la puerta de su casa; 'calle' = en la calle o un lugar público (las versiones anteriores no lo mandan)
  const recoger = b.recoger === 'casa' ? 'casa' : 'calle';
  return { tipo, o, d, distCalle, oferta, recoger };
}

// registro facial: obligatorio (si el panel no lo apagó) antes de pedir o programar un viaje y antes de conectarse
const pideRostro = (u, msg) => { if (rostroObligatorio() && !u.rostro_ts) falla(msg, 403, 'rostro'); };
async function pedirViaje(req, env, u) {
  pide(u, 'pasajero');
  pideRostro(u, 'Antes de pedir un viaje haga su registro facial. Toma menos de un minuto.');
  const x = validarPedido(await cuerpoJson(req));
  await revisarBloqueo(env, u);
  const abierto = await env.DB.prepare("SELECT id FROM viajes WHERE pasajero_id = ? AND estado IN ('buscando','aceptado','llego','en_viaje')").bind(u.id).first();
  if (abierto) falla('Ya tiene un viaje en curso.', 409, 'en_curso');
  const id = await lanzarViaje(env, u, x);
  return detalleViaje(env, u, id, 201);
}

// crea el viaje y avisa a los pilotos libres de ese tipo de vehículo que estén a 1 km o menos del punto de recogida;
// los pilotos favoritos del pasajero reciben el aviso aunque estén un poco más lejos (hasta RADIO_MAX_KM)
async function lanzarViaje(env, u, { tipo, o, d, distCalle, oferta, recoger }) {
  const id = nuevoId(), casa = recoger === 'casa';
  await env.DB.prepare('INSERT INTO viajes (id, pasajero_id, tipo, origen_txt, origen_lat, origen_lng, destino_txt, destino_lat, destino_lng, distancia_km, oferta, codigo, creado, recoger) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id, u.id, tipo, o.txt, o.lat, o.lng, d.txt, d.lat, d.lng, Math.round(distCalle * 100) / 100, oferta, codigo4(), ahora(), casa ? 'casa' : 'calle').run();
  await bitacora(env, u.id, id, 'viaje_pedido', `${tipo} Q${oferta}${casa ? ' · recoger en casa' : ''}`);
  const cerca = await env.DB.prepare("SELECT id, lat, lng FROM usuarios WHERE rol = 'piloto' AND estado = 'activo' AND online = 1 AND (fondo_ts IS NULL OR fondo_ts < ?) AND tipo = ? AND ubic_ts > ? AND id NOT IN (SELECT piloto_id FROM viajes WHERE piloto_id IS NOT NULL AND estado IN ('aceptado','llego','en_viaje'))").bind(ahora() - 60000, tipo, ahora() - UBIC_VIGENTE).all();
  const fav = new Set(((await env.DB.prepare('SELECT piloto_id FROM favoritos WHERE pasajero_id = ?').bind(u.id).all()).results || []).map(f => f.piloto_id));
  const ids = (cerca.results || []).filter(x => { const dd = km(x.lat, x.lng, o.lat, o.lng); return dd <= RADIO_AVISO_KM || (fav.has(x.id) && dd <= RADIO_MAX_KM); }).map(x => x.id);
  await notificar(env, ids, { titulo: `Nueva solicitud · Q${oferta}${casa ? ' · en casa' : ''}`, cuerpo: `${casa ? 'Recoger en la puerta de la casa. ' : ''}${o.txt} → ${d.txt}`, url: '/#/piloto', tag: 'solicitudes', ttl: BUSQUEDA_MIN * 60 });
  return id;
}

// ---------- pilotos favoritos ----------
async function listarFavoritos(env, u) {
  pide(u, 'pasajero');
  const r = await env.DB.prepare('SELECT u.id, u.nombre, u.tipo, u.vehiculo, u.placa, u.foto, u.calif_suma, u.calif_n FROM favoritos f JOIN usuarios u ON u.id = f.piloto_id WHERE f.pasajero_id = ? ORDER BY f.creado DESC').bind(u.id).all();
  return { cuerpo: { ok: true, favoritos: (r.results || []).map(o => ({ id: o.id, foto: !!o.foto, nombre: o.nombre, tipo: o.tipo, vehiculo: o.vehiculo, placa: o.placa, calificacion: o.calif_n ? Math.round(o.calif_suma / o.calif_n * 10) / 10 : null, viajes_calificados: o.calif_n })) } };
}

// ---------- viajes programados ----------
const PROG_MIN_ANTES = 20 * MIN, PROG_MAX_ANTES = 48 * 60 * MIN, PROG_LANZA_ANTES = 10 * MIN, PROG_ESPERA = 30 * MIN;
async function listarProgramados(env, u) {
  pide(u, 'pasajero');
  const r = await env.DB.prepare("SELECT id, tipo, origen_txt, destino_txt, oferta, hora, recoger FROM programados WHERE pasajero_id = ? AND estado = 'pendiente' ORDER BY hora ASC").bind(u.id).all();
  return { cuerpo: { ok: true, programados: r.results || [] } };
}
async function crearProgramado(req, env, u) {
  pide(u, 'pasajero');
  pideRostro(u, 'Antes de programar un viaje haga su registro facial. Toma menos de un minuto.');
  const b = await cuerpoJson(req);
  const x = validarPedido(b), hora = Math.round(Number(b.hora)), t = ahora();
  if (!Number.isFinite(hora) || hora < t + PROG_MIN_ANTES) falla('Elija una hora al menos 20 minutos desde ahora.', 400, 'hora');
  if (hora > t + PROG_MAX_ANTES) falla('Solo se puede programar hasta con 2 días de anticipación.', 400, 'hora');
  await revisarBloqueo(env, u);
  const n = await env.DB.prepare("SELECT COUNT(*) n FROM programados WHERE pasajero_id = ? AND estado = 'pendiente'").bind(u.id).first();
  if (n.n >= 3) falla('Puede tener hasta 3 viajes programados. Cancele uno para agregar otro.', 409, 'limite');
  const id = nuevoId();
  await env.DB.prepare('INSERT INTO programados (id, pasajero_id, tipo, origen_txt, origen_lat, origen_lng, destino_txt, destino_lat, destino_lng, distancia_km, oferta, hora, creado, recoger) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id, u.id, x.tipo, x.o.txt, x.o.lat, x.o.lng, x.d.txt, x.d.lat, x.d.lng, Math.round(x.distCalle * 100) / 100, x.oferta, hora, t, x.recoger).run();
  await bitacora(env, u.id, null, 'viaje_programado', `${x.tipo} Q${x.oferta}`);
  return listarProgramados(env, u);
}
// lo ejecuta el cron cada minuto: 10 min antes de la hora, el viaje programado empieza a buscar piloto como un pedido normal
async function activarProgramados(env) {
  const t = ahora();
  const r = await env.DB.prepare("SELECT * FROM programados WHERE estado = 'pendiente' AND hora <= ?").bind(t + PROG_LANZA_ANTES).all();
  for (const p of r.results || []) {
    const hh = new Date(p.hora).toLocaleTimeString('es-GT', { timeZone: ZONA, hour: 'numeric', minute: '2-digit' });
    if (t > p.hora + PROG_ESPERA) {
      await env.DB.prepare("UPDATE programados SET estado = 'vencido' WHERE id = ? AND estado = 'pendiente'").bind(p.id).run();
      await notificar(env, [p.pasajero_id], { titulo: 'No se pudo pedir su viaje programado', cuerpo: `El viaje de las ${hh} a ${p.destino_txt} venció. Puede pedirlo de nuevo.`, url: '/#/viajar', tag: 'programado-' + p.id });
      continue;
    }
    const abierto = await env.DB.prepare("SELECT id FROM viajes WHERE pasajero_id = ? AND estado IN ('buscando','aceptado','llego','en_viaje')").bind(p.pasajero_id).first();
    if (abierto) continue;   // tiene otro viaje en curso: se reintenta cada minuto hasta que venza
    const g = await env.DB.prepare("UPDATE programados SET estado = 'lanzado' WHERE id = ? AND estado = 'pendiente'").bind(p.id).run();
    if (!g.meta || !g.meta.changes) continue;
    try {
      const u = await env.DB.prepare("SELECT * FROM usuarios WHERE id = ? AND rol = 'pasajero'").bind(p.pasajero_id).first();
      if (!u) throw new Error('sin usuario');
      await revisarBloqueo(env, u);
      const id = await lanzarViaje(env, u, { tipo: p.tipo, o: { txt: p.origen_txt, lat: p.origen_lat, lng: p.origen_lng }, d: { txt: p.destino_txt, lat: p.destino_lat, lng: p.destino_lng }, distCalle: p.distancia_km || km(p.origen_lat, p.origen_lng, p.destino_lat, p.destino_lng) * 1.3, oferta: p.oferta, recoger: p.recoger });
      await env.DB.prepare('UPDATE programados SET viaje_id = ? WHERE id = ?').bind(id, p.id).run();
      await notificar(env, [p.pasajero_id], { titulo: 'Buscando piloto para su viaje programado', cuerpo: `Viaje de las ${hh} a ${p.destino_txt}. Abra la app para elegir su piloto.`, url: '/#/viajar', tag: 'programado-' + p.id });
    } catch (e) {
      await env.DB.prepare("UPDATE programados SET estado = 'cancelado' WHERE id = ?").bind(p.id).run();
      await notificar(env, [p.pasajero_id], { titulo: 'No se pudo pedir su viaje programado', cuerpo: `No pudimos pedir el viaje a ${p.destino_txt}. Pídalo de nuevo desde la app.`, url: '/#/viajar', tag: 'programado-' + p.id });
    }
  }
}

// Excepción: si un viaje lleva tiempo sin piloto, el radio de aviso crece una fracción de km cada pocos minutos.
// Solo se avisa a los pilotos del anillo nuevo (los de más cerca ya recibieron el aviso). Lo ejecuta el cron cada minuto.
async function ampliarAvisos(env) {
  const t = ahora();
  const r = await env.DB.prepare("SELECT id, tipo, oferta, origen_txt, origen_lat, origen_lng, destino_txt, creado, radio_aviso FROM viajes WHERE estado = 'buscando' AND creado > ?").bind(t - BUSQUEDA_MIN * MIN).all();
  for (const v of r.results || []) {
    const nuevo = radioDelViaje(v.creado), previo = v.radio_aviso ?? RADIO_AVISO_KM;
    if (nuevo <= previo) continue;
    const g = await env.DB.prepare("UPDATE viajes SET radio_aviso = ? WHERE id = ? AND estado = 'buscando' AND (radio_aviso IS NULL OR radio_aviso < ?)").bind(nuevo, v.id, nuevo).run();
    if (!g.meta || !g.meta.changes) continue;
    const cerca = await env.DB.prepare("SELECT id, lat, lng FROM usuarios WHERE rol = 'piloto' AND estado = 'activo' AND online = 1 AND (fondo_ts IS NULL OR fondo_ts < ?) AND tipo = ? AND ubic_ts > ? AND id NOT IN (SELECT piloto_id FROM viajes WHERE piloto_id IS NOT NULL AND estado IN ('aceptado','llego','en_viaje'))").bind(t - 60000, v.tipo, t - UBIC_VIGENTE).all();
    const ids = (cerca.results || []).filter(x => { const d = km(x.lat, x.lng, v.origen_lat, v.origen_lng); return d > previo && d <= nuevo; }).map(x => x.id);
    await notificar(env, ids, { titulo: `Nueva solicitud · Q${v.oferta}`, cuerpo: `${v.origen_txt} → ${v.destino_txt}`, url: '/#/piloto', tag: 'solicitudes', ttl: Math.max(60, Math.round((v.creado + BUSQUEDA_MIN * MIN - t) / 1000)) });
  }
}

async function viajeActual(env, u) {
  let v = null;
  if (u.rol === 'pasajero') {
    v = await env.DB.prepare("SELECT id FROM viajes WHERE pasajero_id = ? AND (estado IN ('buscando','aceptado','llego','en_viaje') OR (estado = 'completado' AND calificacion IS NULL AND fin_ts > ?)) ORDER BY creado DESC LIMIT 1").bind(u.id, ahora() - DIA).first();
  } else if (u.rol === 'piloto') {
    v = await env.DB.prepare("SELECT id FROM viajes WHERE piloto_id = ? AND estado IN ('aceptado','llego','en_viaje') ORDER BY creado DESC LIMIT 1").bind(u.id).first();
  }
  if (!v) return { cuerpo: { ok: true, viaje: null } };
  return detalleViaje(env, u, v.id);
}

async function detalleViaje(env, u, id, estado = 200) {
  const v = await env.DB.prepare('SELECT * FROM viajes WHERE id = ?').bind(id).first();
  if (!v) falla('Viaje no encontrado.', 404, 'viaje');
  const esPas = v.pasajero_id === u.id, esPil = v.piloto_id && v.piloto_id === u.id;
  if (!esPas && !esPil && u.rol !== 'admin') {
    if (!(u.rol === 'piloto' && v.estado === 'buscando')) falla('Viaje no encontrado.', 404, 'viaje');
  }
  const out = {
    id: v.id, estado: v.estado, tipo: v.tipo, oferta: v.oferta, precio_final: v.precio_final, descuento: v.descuento || 0, distancia_km: v.distancia_km, recoger: v.recoger || 'calle',
    origen: { txt: v.origen_txt, lat: v.origen_lat, lng: v.origen_lng }, destino: { txt: v.destino_txt, lat: v.destino_lat, lng: v.destino_lng },
    creado: v.creado, aceptado_ts: v.aceptado_ts, llego_ts: v.llego_ts, inicio_ts: v.inicio_ts, fin_ts: v.fin_ts, calificacion: v.calificacion,
    cancelado_por: v.cancelado_por, vence: v.estado === 'buscando' ? v.creado + BUSQUEDA_MIN * MIN : null
  };
  if (esPas || u.rol === 'admin') out.codigo = v.codigo;
  if (esPas && v.estado === 'en_viaje' && v.rev_alerta_ts && !v.rev_resp) out.revision = { motivo: v.rev_motivo, ts: v.rev_alerta_ts };
  if (v.piloto_id && (esPas || esPil || u.rol === 'admin')) {
    const pl = await env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(v.piloto_id).first();
    out.piloto = publico(pl);
    if (ACTIVOS.includes(v.estado) && pl.lat != null && pl.ubic_ts > ahora() - UBIC_VIGENTE) out.piloto.ubicacion = { lat: pl.lat, lng: pl.lng, ts: pl.ubic_ts };
  }
  if (esPil || u.rol === 'admin') {
    const pa = await env.DB.prepare('SELECT nombre, telefono, lat, lng, ubic_ts FROM usuarios WHERE id = ?').bind(v.pasajero_id).first();
    out.pasajero = { nombre: pa.nombre, telefono: ACTIVOS.includes(v.estado) || u.rol === 'admin' ? pa.telefono : null };
    // el pasajero comparte su ubicación solo con su piloto, solo mientras lo espera, y solo la enviada durante este viaje
    if ((v.estado === 'aceptado' || v.estado === 'llego') && pa.lat != null && pa.ubic_ts > Math.max(v.aceptado_ts || 0, ahora() - UBIC_PAS_VIGENTE))
      out.pasajero.ubicacion = { lat: pa.lat, lng: pa.lng, ts: pa.ubic_ts };
  }
  if (esPas && v.estado === 'buscando') {
    const r = await env.DB.prepare("SELECT o.id, o.monto, o.creado, u.id uid, u.foto, u.nombre, u.tipo, u.vehiculo, u.placa, u.calif_suma, u.calif_n, u.lat, u.lng, u.ubic_ts FROM ofertas o JOIN usuarios u ON u.id = o.piloto_id WHERE o.viaje_id = ? AND o.estado = 'pendiente' ORDER BY o.monto ASC, o.creado ASC").bind(id).all();
    const favs = new Set(((await env.DB.prepare('SELECT piloto_id FROM favoritos WHERE pasajero_id = ?').bind(u.id).all()).results || []).map(f => f.piloto_id));
    out.ofertas = (r.results || []).map(o => ({ id: o.id, monto: o.monto, creado: o.creado, piloto: { id: o.uid, favorito: favs.has(o.uid), foto: !!o.foto, nombre: o.nombre, tipo: o.tipo, vehiculo: o.vehiculo, placa: o.placa,
      calificacion: o.calif_n ? Math.round(o.calif_suma / o.calif_n * 10) / 10 : null, viajes_calificados: o.calif_n,
      km: o.lat != null && o.ubic_ts > ahora() - UBIC_VIGENTE ? Math.round(km(o.lat, o.lng, v.origen_lat, v.origen_lng) * 10) / 10 : null } }));
  }
  if (u.rol === 'piloto' && v.estado === 'buscando') {
    const mia = await env.DB.prepare('SELECT monto, estado FROM ofertas WHERE viaje_id = ? AND piloto_id = ?').bind(id, u.id).first();
    out.mi_oferta = mia || null;
  }
  return { cuerpo: { ok: true, viaje: out }, estado };
}

async function aceptarOferta(req, env, u, id) {
  pide(u, 'pasajero');
  const b = await cuerpoJson(req);
  const v = await env.DB.prepare('SELECT * FROM viajes WHERE id = ? AND pasajero_id = ?').bind(id, u.id).first();
  if (!v) falla('Viaje no encontrado.', 404, 'viaje');
  if (v.estado !== 'buscando') falla('Este viaje ya no está buscando piloto.', 409, 'estado');
  const o = await env.DB.prepare("SELECT * FROM ofertas WHERE id = ? AND viaje_id = ? AND estado = 'pendiente'").bind(String(b.oferta_id || ''), id).first();
  if (!o) falla('Esa oferta ya no está disponible.', 409, 'oferta');
  const ocupado = await env.DB.prepare("SELECT id FROM viajes WHERE piloto_id = ? AND estado IN ('aceptado','llego','en_viaje')").bind(o.piloto_id).first();
  if (ocupado) { await env.DB.prepare("UPDATE ofertas SET estado = 'vencida' WHERE id = ?").bind(o.id).run(); falla('Ese piloto acaba de tomar otro viaje. Elija otra oferta.', 409, 'ocupado'); }
  const t = ahora();
  const r = await env.DB.prepare("UPDATE viajes SET piloto_id = ?, precio_final = ?, estado = 'aceptado', aceptado_ts = ? WHERE id = ? AND estado = 'buscando'").bind(o.piloto_id, o.monto, t, id).run();
  if (!r.meta || r.meta.changes !== 1) falla('Este viaje ya no está buscando piloto.', 409, 'estado');
  await env.DB.batch([
    env.DB.prepare("UPDATE ofertas SET estado = 'aceptada' WHERE id = ?").bind(o.id),
    env.DB.prepare("UPDATE ofertas SET estado = 'rechazada' WHERE viaje_id = ? AND id <> ? AND estado = 'pendiente'").bind(id, o.id),
    env.DB.prepare("UPDATE ofertas SET estado = 'vencida' WHERE piloto_id = ? AND estado = 'pendiente'").bind(o.piloto_id)
  ]);
  if (u.bono > 0) {   // aplica el bono de bienvenida: el pasajero paga menos y el descuento se abona al saldo del piloto, que lo recupera como crédito contra sus comisiones cuando empiece a pagarlas
    const d = Math.min(u.bono, promoConfig().por_viaje || u.bono, Math.max(0, o.monto - 1));
    if (d > 0) await env.DB.batch([
      env.DB.prepare('UPDATE viajes SET descuento = ? WHERE id = ?').bind(d, id),
      env.DB.prepare('UPDATE usuarios SET bono = bono - ? WHERE id = ?').bind(d, u.id)
    ]);
  }
  await bitacora(env, u.id, id, 'oferta_aceptada', `Q${o.monto}`);
  await notificar(env, [o.piloto_id], { titulo: `¡Viaje asignado! Q${o.monto}`, cuerpo: `${String(u.nombre).split(' ')[0]} lo espera en ${v.origen_txt}.`, url: '/#/piloto', tag: 'viaje-' + id });
  // los demás pilotos que ofertaron ven al momento que el viaje ya se tomó
  const ofs = await env.DB.prepare('SELECT piloto_id FROM ofertas WHERE viaje_id = ?').bind(id).all();
  await vivoEnviar(env, (ofs.results || []).map(x => x.piloto_id), { t: 'viaje', v: id, estado: 'aceptado' });
  return detalleViaje(env, u, id);
}

async function cancelar(env, u, id) {
  const v = await env.DB.prepare('SELECT * FROM viajes WHERE id = ?').bind(id).first();
  if (!v) falla('Viaje no encontrado.', 404, 'viaje');
  if (u.rol === 'pasajero') {
    if (v.pasajero_id !== u.id) falla('Viaje no encontrado.', 404, 'viaje');
    if (!['buscando', 'aceptado', 'llego'].includes(v.estado)) falla('Este viaje ya no se puede cancelar.', 409, 'estado');
  } else if (u.rol === 'piloto') {
    if (v.piloto_id !== u.id) falla('Viaje no encontrado.', 404, 'viaje');
    if (!['aceptado', 'llego'].includes(v.estado)) falla('Este viaje ya no se puede cancelar.', 409, 'estado');
  } else falla('No permitido.', 403);
  // cancelar tarde cuenta como falta: el pasajero después de que el piloto llegó o lleva más de 3 min en camino; el piloto después de 3 min
  const tarde = v.estado === 'llego' || (v.estado === 'aceptado' && ahora() - v.aceptado_ts > CANCELA_GRATIS_MIN * MIN);
  await env.DB.batch([
    env.DB.prepare("UPDATE viajes SET estado = 'cancelado', cancelado_por = ?, fin_ts = ? WHERE id = ?").bind(u.rol, ahora(), id),
    env.DB.prepare("UPDATE ofertas SET estado = 'vencida' WHERE viaje_id = ? AND estado = 'pendiente'").bind(id)
  ]);
  await devolverBono(env, v);
  await bitacora(env, u.id, id, 'viaje_cancelado', u.rol);
  let falta = null;
  if (tarde) falta = await registrarFalta(env, u.id, id, 'cancelo_tarde');
  if (v.estado !== 'buscando') await notificar(env, [u.rol === 'pasajero' ? v.piloto_id : v.pasajero_id], u.rol === 'pasajero'
    ? { titulo: 'El pasajero canceló el viaje', cuerpo: `${v.origen_txt} → ${v.destino_txt}. Ya puede recibir otras solicitudes.`, url: '/#/piloto', tag: 'viaje-' + id }
    : { titulo: 'El piloto canceló su viaje', cuerpo: 'Puede pedir otro viaje ahora mismo en GEAdrive.', url: '/#/viajar', tag: 'viaje-' + id });
  const ofs = await env.DB.prepare('SELECT piloto_id FROM ofertas WHERE viaje_id = ?').bind(id).all();
  await vivoEnviar(env, [v.pasajero_id, v.piloto_id, ...(ofs.results || []).map(x => x.piloto_id)], { t: 'viaje', v: id, estado: 'cancelado' });
  const r = await detalleViaje(env, u, id);
  if (falta) r.cuerpo.falta = falta;
  return r;
}

async function calificar(req, env, u, id) {
  pide(u, 'pasajero');
  const b = await cuerpoJson(req);
  const n = Math.round(Number(b.estrellas));
  if (!(n >= 1 && n <= 5)) falla('Elija de 1 a 5 estrellas.');
  const comentario = b.comentario ? texto(b.comentario, 0, 300, 'el comentario') : null;
  const v = await env.DB.prepare('SELECT * FROM viajes WHERE id = ? AND pasajero_id = ?').bind(id, u.id).first();
  if (!v) falla('Viaje no encontrado.', 404, 'viaje');
  if (v.estado !== 'completado') falla('Solo se califica un viaje completado.', 409, 'estado');
  if (v.calificacion != null) falla('Este viaje ya fue calificado.', 409, 'calificado');
  await env.DB.batch([
    env.DB.prepare('UPDATE viajes SET calificacion = ?, comentario = ? WHERE id = ?').bind(n, comentario, id),
    env.DB.prepare('UPDATE usuarios SET calif_suma = calif_suma + ?, calif_n = calif_n + 1 WHERE id = ?').bind(n, v.piloto_id)
  ]);
  if (b.favorito === true && v.piloto_id) await env.DB.prepare('INSERT OR IGNORE INTO favoritos (pasajero_id, piloto_id, creado) VALUES (?,?,?)').bind(u.id, v.piloto_id, ahora()).run();
  return detalleViaje(env, u, id);
}

async function historial(env, u, url) {
  const lim = Math.min(50, Math.max(1, Number(url.searchParams.get('limite')) || 30));
  const campo = u.rol === 'piloto' ? 'piloto_id' : 'pasajero_id';
  const r = await env.DB.prepare(`SELECT v.id, v.estado, v.tipo, v.origen_txt, v.destino_txt, v.oferta, v.precio_final, v.creado, v.fin_ts, v.calificacion, p.nombre AS otro FROM viajes v LEFT JOIN usuarios p ON p.id = ${u.rol === 'piloto' ? 'v.pasajero_id' : 'v.piloto_id'} WHERE v.${campo} = ? ORDER BY v.creado DESC LIMIT ?`).bind(u.id, lim).all();
  return { cuerpo: { ok: true, viajes: r.results || [] } };
}

// ---------- piloto ----------
function pidePilotoActivo(u) {
  pide(u, 'piloto');
  if (u.estado === 'pendiente') falla('Su cuenta está en revisión. GEAdrive le avisará cuando esté aprobada.', 403, 'pendiente');
}
async function pilotoEstado(req, env, u) {
  pidePilotoActivo(u);
  const b = await cuerpoJson(req);
  const sets = [], vals = [];
  if (b.online === true) pideRostro(u, 'Antes de conectarse haga su registro facial. Toma menos de un minuto.');
  if (typeof b.online === 'boolean') { sets.push('online = ?'); vals.push(b.online ? 1 : 0); }
  if (b.lat != null && b.lng != null) { sets.push('lat = ?', 'lng = ?', 'ubic_ts = ?'); vals.push(coord(b.lat, 90, 'latitud'), coord(b.lng, 180, 'longitud'), ahora()); }
  if (!sets.length) falla('Nada que actualizar.');
  await env.DB.prepare(`UPDATE usuarios SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, u.id).run();
  if (b.lat != null && b.lng != null) {
    const va = await env.DB.prepare("SELECT id, estado FROM viajes WHERE piloto_id = ? AND estado IN ('aceptado','llego','en_viaje') LIMIT 1").bind(u.id).first();
    if (va) await guardarPunto(env, va.id, 'piloto', va.estado, vals[vals.length - 3], vals[vals.length - 2]);
    if (va && va.estado === 'en_viaje') await revisarViaje(env, va.id, vals[vals.length - 3], vals[vals.length - 2]);
  }
  if (typeof b.online === 'boolean') await bitacora(env, u.id, null, b.online ? 'conectado' : 'desconectado', null);
  const x = await env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(u.id).first();
  return { cuerpo: { ok: true, usuario: publico(x) } };
}

async function solicitudes(env, u) {
  pidePilotoActivo(u);
  const ocupado = await env.DB.prepare("SELECT id FROM viajes WHERE piloto_id = ? AND estado IN ('aceptado','llego','en_viaje')").bind(u.id).first();
  if (!u.online || ocupado) return { cuerpo: { ok: true, solicitudes: [], ocupado: !!ocupado, online: !!u.online } };
  const r = await env.DB.prepare("SELECT v.*, p.nombre AS pasajero FROM viajes v JOIN usuarios p ON p.id = v.pasajero_id WHERE v.estado = 'buscando' AND v.tipo = ? ORDER BY v.creado DESC LIMIT 40").bind(u.tipo).all();
  const mias = await env.DB.prepare("SELECT viaje_id, monto, estado FROM ofertas WHERE piloto_id = ? AND viaje_id IN (SELECT id FROM viajes WHERE estado = 'buscando')").bind(u.id).all();
  const mapa = Object.fromEntries((mias.results || []).map(o => [o.viaje_id, o]));
  const conUbic = u.lat != null && u.ubic_ts > ahora() - UBIC_VIGENTE;
  const lista = (r.results || []).map(v => ({
    id: v.id, tipo: v.tipo, oferta: v.oferta, distancia_km: v.distancia_km, creado: v.creado, vence: v.creado + BUSQUEDA_MIN * MIN, recoger: v.recoger || 'calle',
    pasajero: String(v.pasajero).split(' ')[0],
    origen: { txt: v.origen_txt, lat: v.origen_lat, lng: v.origen_lng }, destino: { txt: v.destino_txt, lat: v.destino_lat, lng: v.destino_lng },
    km_a_origen: conUbic ? Math.round(km(u.lat, u.lng, v.origen_lat, v.origen_lng) * 10) / 10 : null,
    mi_oferta: mapa[v.id] || null
  })).filter(s => s.km_a_origen == null || s.km_a_origen <= radioDelViaje(s.creado))
    .sort((a, b) => (a.km_a_origen ?? 99) - (b.km_a_origen ?? 99));
  return { cuerpo: { ok: true, solicitudes: lista, ocupado: false, online: true, con_ubicacion: conUbic, cuenta: await saldoPiloto(env, u.id) } };
}

async function ofertar(req, env, u, id) {
  pidePilotoActivo(u);
  if (!u.online) falla('Conéctese para ofrecer viajes.', 409, 'desconectado');
  const b = await cuerpoJson(req);
  const v = await env.DB.prepare('SELECT * FROM viajes WHERE id = ?').bind(id).first();
  if (!v || v.estado !== 'buscando') falla('Esta solicitud ya no está disponible.', 409, 'estado');
  if (v.tipo !== u.tipo) falla('Esta solicitud es para otro tipo de vehículo.', 409, 'tipo');
  const ocupado = await env.DB.prepare("SELECT id FROM viajes WHERE piloto_id = ? AND estado IN ('aceptado','llego','en_viaje')").bind(u.id).first();
  if (ocupado) falla('Termine su viaje actual antes de ofrecer otro.', 409, 'ocupado');
  const cta = await saldoPiloto(env, u.id);
  if (cta.bloqueado) falla(`Su saldo es Q${cta.saldo}. Recargue para seguir tomando viajes.`, 402, 'saldo');
  await revisarBloqueo(env, u);
  const paso = tarifasActuales()[v.tipo].paso;
  const monto = Math.round(Number(b.monto));
  if (!Number.isFinite(monto) || monto < v.oferta || monto > Math.max(v.oferta * 3, v.oferta + 50)) falla(`Ofrezca entre Q${v.oferta} y Q${Math.max(v.oferta * 3, v.oferta + 50)}.`);
  if ((monto - v.oferta) % paso) falla(`La contraoferta sube de Q${paso} en Q${paso}.`, 400, 'precio');
  const t = ahora();
  await env.DB.prepare("INSERT INTO ofertas (id, viaje_id, piloto_id, monto, estado, creado) VALUES (?,?,?,?, 'pendiente', ?) ON CONFLICT(viaje_id, piloto_id) DO UPDATE SET monto = excluded.monto, estado = 'pendiente', creado = excluded.creado").bind(nuevoId(), id, u.id, monto, t).run();
  await bitacora(env, u.id, id, 'oferta', `Q${monto}`);
  await notificar(env, [v.pasajero_id], { titulo: monto > v.oferta ? `Contraoferta: Q${monto}` : `Un piloto acepta su precio: Q${monto}`, cuerpo: `${String(u.nombre).split(' ')[0]} (${u.vehiculo}) puede llevarlo. Abra GEAdrive para aceptar.`, url: '/#/viajar', tag: 'viaje-' + id, ttl: 600 });
  return { cuerpo: { ok: true, monto } };
}

async function cambiarEstado(req, env, u, id) {
  pidePilotoActivo(u);
  const b = await cuerpoJson(req);
  const v = await env.DB.prepare('SELECT * FROM viajes WHERE id = ? AND piloto_id = ?').bind(id, u.id).first();
  if (!v) falla('Viaje no encontrado.', 404, 'viaje');
  const t = ahora();
  if (b.estado === 'llego') {
    if (v.estado !== 'aceptado') falla('Este paso ya no corresponde.', 409, 'estado');
    await env.DB.prepare("UPDATE viajes SET estado = 'llego', llego_ts = ? WHERE id = ?").bind(t, id).run();
  } else if (b.estado === 'en_viaje') {
    if (v.estado !== 'llego' && v.estado !== 'aceptado') falla('Este paso ya no corresponde.', 409, 'estado');
    if (String(b.codigo || '').trim() !== v.codigo) { await bitacora(env, u.id, id, 'codigo_fallo', null); falla('El código no coincide. Pídaselo de nuevo al pasajero.', 400, 'codigo'); }
    await env.DB.prepare("UPDATE viajes SET estado = 'en_viaje', inicio_ts = ?, llego_ts = COALESCE(llego_ts, ?) WHERE id = ?").bind(t, t, id).run();
  } else if (b.estado === 'completado') {
    if (v.estado !== 'en_viaje') falla('Primero inicie el viaje con el código del pasajero.', 409, 'estado');
    await env.DB.prepare("UPDATE viajes SET estado = 'completado', fin_ts = ?, comision = ? WHERE id = ?").bind(t, Math.round(v.precio_final * comisionPct(env)) / 100, id).run();
    if (v.descuento > 0) await env.DB.prepare("INSERT INTO pagos (id, piloto_id, monto, nota, tipo, creado) VALUES (?,?,?,?, 'descuento', ?)").bind(nuevoId(), u.id, v.descuento, `Bono del pasajero en el viaje a ${v.destino_txt}`.slice(0, 200), t).run();
  } else falla('Estado inválido.');
  await bitacora(env, u.id, id, 'estado', b.estado);
  if (b.estado === 'llego') await notificar(env, [v.pasajero_id], { titulo: 'Su piloto llegó', cuerpo: `${String(u.nombre).split(' ')[0]} lo espera en ${u.vehiculo}, placa ${u.placa}. Dé su código de seguridad al subir.`, url: '/#/viajar', tag: 'viaje-' + id });
  if (b.estado === 'completado') {
    const cta = await saldoPiloto(env, u.id);
    if (cta.disponible < 10) await notificar(env, [u.id], { titulo: cta.bloqueado ? 'Recargue su saldo para seguir trabajando' : `Saldo bajo: Q${cta.saldo}`, cuerpo: cta.bloqueado ? 'Ya no puede tomar viajes hasta recargar. Abra Ganancias → Recargar saldo.' : 'Recargue pronto para no quedarse sin poder tomar viajes.', url: '/#/saldo', tag: 'saldo' });
  }
  if (b.estado === 'completado') await notificar(env, [v.pasajero_id], { titulo: 'Llegó a su destino', cuerpo: `Pague Q${v.precio_final} en efectivo y califique su viaje.`, url: '/#/viajar', tag: 'viaje-' + id });
  await vivoEnviar(env, [v.pasajero_id], { t: 'viaje', v: id, estado: b.estado });
  return detalleViaje(env, u, id);
}

// Revisión de seguridad (como RideCheck): si el vehículo se detiene mucho tiempo lejos del destino o se aleja
// claramente de él, se le pregunta al pasajero «¿Todo bien?» una sola vez por viaje.
const REV_PARADA_MIN = 6, REV_DESVIO_KM = 1.5, REV_QUIETO_KM = 0.06, REV_CERCA_KM = 0.3;
async function revisarViaje(env, id, lat, lng) {
  const v = await env.DB.prepare('SELECT pasajero_id, destino_lat, destino_lng, rev_min_km, rev_quieto_ts, rev_quieto_lat, rev_quieto_lng, rev_alerta_ts FROM viajes WHERE id = ?').bind(id).first();
  if (!v || v.rev_alerta_ts) return;
  const t = ahora(), d = km(lat, lng, v.destino_lat, v.destino_lng);
  const min = v.rev_min_km == null ? d : Math.min(v.rev_min_km, d);
  let qts = v.rev_quieto_ts, qlat = v.rev_quieto_lat, qlng = v.rev_quieto_lng;
  if (qlat == null || km(lat, lng, qlat, qlng) > REV_QUIETO_KM) { qts = t; qlat = lat; qlng = lng; }
  let motivo = null;
  if (d > REV_CERCA_KM && t - qts > REV_PARADA_MIN * MIN) motivo = 'parada';
  else if (d > min + REV_DESVIO_KM) motivo = 'desvio';
  await env.DB.prepare('UPDATE viajes SET rev_min_km = ?, rev_quieto_ts = ?, rev_quieto_lat = ?, rev_quieto_lng = ?, rev_alerta_ts = ?, rev_motivo = ? WHERE id = ?')
    .bind(min, qts, qlat, qlng, motivo ? t : null, motivo, id).run();
  if (!motivo) return;
  await bitacora(env, v.pasajero_id, id, 'revision', motivo);
  await notificar(env, [v.pasajero_id], { titulo: '¿Todo bien con su viaje?', cuerpo: motivo === 'parada' ? 'El vehículo lleva varios minutos detenido. Toque para confirmar que está bien o pedir ayuda.' : 'El vehículo se está alejando de su destino. Toque para confirmar que está bien o pedir ayuda.', url: '/#/viajar', tag: 'revision-' + id });
  await vivoEnviar(env, [v.pasajero_id], { t: 'viaje', v: id, estado: 'revision' });
}
async function responderRevision(req, env, u, id) {
  pide(u, 'pasajero');
  const b = await cuerpoJson(req);
  const v = await env.DB.prepare('SELECT id, piloto_id, estado, rev_alerta_ts FROM viajes WHERE id = ? AND pasajero_id = ?').bind(id, u.id).first();
  if (!v) falla('Viaje no encontrado.', 404, 'viaje');
  const resp = b.ayuda ? 'ayuda' : 'bien';
  await env.DB.prepare('UPDATE viajes SET rev_resp = ?, rev_alerta_ts = COALESCE(rev_alerta_ts, ?) WHERE id = ?').bind(resp, ahora(), id).run();
  await bitacora(env, u.id, id, 'revision_respuesta', resp);
  if (resp === 'ayuda') await notificar(env, ['admin'], { titulo: 'Un pasajero pidió ayuda', cuerpo: `${u.nombre} (tel. ${u.telefono}) pidió ayuda durante su viaje. Revise el viaje en vivo.`, url: '/admin/#envivo', tag: 'ayuda-' + id });
  return { cuerpo: { ok: true, respuesta: resp } };
}

async function guardarPunto(env, viajeId, quien, estado, lat, lng) {
  const ult = await env.DB.prepare('SELECT ts FROM recorrido WHERE viaje_id = ? AND quien = ? ORDER BY ts DESC LIMIT 1').bind(viajeId, quien).first();
  if (ult && ahora() - ult.ts < PUNTO_MIN_S * 1000) return;
  await env.DB.prepare('INSERT INTO recorrido (viaje_id, quien, estado, lat, lng, ts) VALUES (?,?,?,?,?,?)').bind(viajeId, quien, estado, lat, lng, ahora()).run();
}

async function ubicacionPasajero(req, env, u, id) {
  pide(u, 'pasajero');
  const b = await cuerpoJson(req);
  const lat = coord(b.lat, 90, 'latitud'), lng = coord(b.lng, 180, 'longitud');
  const v = await env.DB.prepare('SELECT id, estado FROM viajes WHERE id = ? AND pasajero_id = ?').bind(id, u.id).first();
  if (!v) falla('Viaje no encontrado.', 404, 'viaje');
  if (!ACTIVOS.includes(v.estado)) return { cuerpo: { ok: true, compartiendo: false } };
  await env.DB.prepare('UPDATE usuarios SET lat = ?, lng = ?, ubic_ts = ? WHERE id = ?').bind(lat, lng, ahora(), u.id).run();
  await guardarPunto(env, id, 'pasajero', v.estado, lat, lng);
  return { cuerpo: { ok: true, compartiendo: true } };
}

async function resumenPiloto(env, u) {
  pide(u, 'piloto');
  const pct = comisionPct(env), t = ahora(), hoy = inicioDiaGT(t), semana = hoy - 6 * DIA;
  const q = async desde => env.DB.prepare("SELECT COUNT(*) n, COALESCE(SUM(precio_final),0) total, COALESCE(SUM(comision),0) com FROM viajes WHERE piloto_id = ? AND estado = 'completado' AND fin_ts >= ?").bind(u.id, desde).first();
  const [h, s] = [await q(hoy), await q(semana)];
  const dias = await env.DB.prepare("SELECT fin_ts, precio_final FROM viajes WHERE piloto_id = ? AND estado = 'completado' AND fin_ts >= ?").bind(u.id, semana).all();
  const porDia = Array.from({ length: 7 }, (_, i) => ({ dia: semana + i * DIA, total: 0, n: 0 }));
  for (const r of dias.results || []) { const i = Math.floor((inicioDiaGT(r.fin_ts) - semana) / DIA); if (porDia[i]) { porDia[i].total += r.precio_final; porDia[i].n++; } }
  const c2 = x => Math.round(x * 100) / 100;
  return { cuerpo: { ok: true, comision_pct: pct,
    hoy: { viajes: h.n, cobrado: h.total, comision: c2(h.com), neto: c2(h.total - h.com) },
    semana: { viajes: s.n, cobrado: s.total, comision: c2(s.com), neto: c2(s.total - s.com) },
    por_dia: porDia, calificacion: u.calif_n ? Math.round(u.calif_suma / u.calif_n * 10) / 10 : null, cuenta: await saldoPiloto(env, u.id) } };
}
async function saldoPiloto(env, id) {
  const g = await env.DB.prepare("SELECT COALESCE(SUM(comision),0) c FROM viajes WHERE piloto_id = ? AND estado = 'completado'").bind(id).first();
  const p = await env.DB.prepare('SELECT COALESCE(SUM(monto),0) m, MAX(creado) ult FROM pagos WHERE piloto_id = ? AND anulado = 0').bind(id).first();
  const r2 = x => Math.round(x * 100) / 100;
  const saldo = r2(p.m - g.c), lim = limiteCredito();
  return { generada: r2(g.c), pagada: r2(p.m), pendiente: r2(g.c - p.m), saldo, limite_credito: lim, disponible: r2(saldo + lim), bloqueado: saldo + lim <= 0, ultimo_pago: p.ult || null };
}
async function movimientosPiloto(env, u) {
  pide(u, 'piloto');
  const rec = await env.DB.prepare('SELECT creado ts, monto, nota, tipo FROM pagos WHERE piloto_id = ? AND anulado = 0 ORDER BY creado DESC LIMIT 40').bind(u.id).all();
  const com = await env.DB.prepare("SELECT fin_ts ts, comision, precio_final, origen_txt, destino_txt FROM viajes WHERE piloto_id = ? AND estado = 'completado' ORDER BY fin_ts DESC LIMIT 40").bind(u.id).all();
  const lista = [...(rec.results || []).map(x => ({ tipo: x.tipo === 'bono' ? 'bono' : x.tipo === 'descuento' ? 'abono' : 'recarga', ts: x.ts, monto: x.monto, detalle: x.nota || 'Recarga de saldo' })),
    ...(com.results || []).map(x => ({ tipo: 'comision', ts: x.ts, monto: -(x.comision || 0), detalle: `Viaje de Q${x.precio_final} · ${x.origen_txt} → ${x.destino_txt}` }))].sort((a, b) => b.ts - a.ts).slice(0, 50);
  return { cuerpo: { ok: true, cuenta: await saldoPiloto(env, u.id), movimientos: lista, recarga: ajustesPublicos(env).recarga, soporte: AJ.soporte || '', comision_pct: comisionPct(env) } };
}

// ---------- administración ----------
async function registrarError(req, env) {
  const b = await cuerpoJson(req, 3000);
  const msj = String(b.m || '').slice(0, 300);
  if (msj.length < 3) return { cuerpo: { ok: true } };
  const donde = String(b.d || '').slice(0, 200), ver = String(b.v || '').slice(0, 20), rt = String(b.r || '').slice(0, 60), orig = b.a === 'app' ? 'app' : 'web';
  const clave = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(msj + '|' + donde + '|' + ver))).slice(0, 32);
  const t = ahora();
  await env.DB.prepare('INSERT INTO errores (clave, mensaje, donde, version, ruta, origen, veces, primero, ultimo) VALUES (?,?,?,?,?,?,1,?,?) ON CONFLICT(clave) DO UPDATE SET veces = veces + 1, ultimo = excluded.ultimo')
    .bind(clave, msj, donde, ver, rt, orig, t, t).run();
  return { cuerpo: { ok: true } };
}

async function admin(req, env, u, p, url) {
  if (req.method === 'GET' && p === '/api/admin/errores') {
    const r = await env.DB.prepare('SELECT mensaje, donde, version, ruta, origen, veces, primero, ultimo FROM errores ORDER BY ultimo DESC LIMIT 100').all();
    return { cuerpo: { ok: true, errores: r.results || [] } };
  }
  const m = req.method, pct = comisionPct(env), t = ahora(), hoy = inicioDiaGT(t);
  if (m === 'GET' && p === '/api/admin/comentarios') {
    const r = await env.DB.prepare('SELECT c.*, u.nombre, u.telefono, u.placa FROM comentarios c JOIN usuarios u ON u.id = c.usuario_id ORDER BY CASE c.estado WHEN \'nuevo\' THEN 0 ELSE 1 END, c.creado DESC LIMIT 200').all();
    const nuevos = await env.DB.prepare("SELECT COUNT(*) n FROM comentarios WHERE estado = 'nuevo'").first();
    return { cuerpo: { ok: true, nuevos: nuevos.n, comentarios: r.results || [] } };
  }
  const mcom = p.match(/^\/api\/admin\/comentarios\/([0-9a-f-]{36})$/);
  if (m === 'POST' && mcom) {
    const b = await cuerpoJson(req);
    const c = await env.DB.prepare('SELECT * FROM comentarios WHERE id = ?').bind(mcom[1]).first();
    if (!c) falla('Mensaje no encontrado.', 404, 'comentario');
    const resp = b.respuesta == null ? null : texto(b.respuesta, 2, 1000, 'la respuesta');
    if (resp) {
      await env.DB.prepare("UPDATE comentarios SET estado = 'respondido', respuesta = ?, respondido_ts = ? WHERE id = ?").bind(resp, t, c.id).run();
      await notificar(env, [c.usuario_id], { titulo: 'GEAdrive respondió su mensaje', cuerpo: resp.slice(0, 140), url: '/#/comentarios', tag: 'coment-' + c.id });
    } else {
      const est = ['nuevo', 'leido', 'archivado'].includes(b.estado) ? b.estado : falla('Estado inválido.');
      await env.DB.prepare('UPDATE comentarios SET estado = ? WHERE id = ?').bind(est, c.id).run();
    }
    return { cuerpo: { ok: true } };
  }
  if (m === 'GET' && p === '/api/admin/resumen') {
    const uno = (sql, ...a) => env.DB.prepare(sql).bind(...a).first();
    const comp = await uno("SELECT COUNT(*) n, COALESCE(SUM(precio_final),0) total, COALESCE(SUM(comision),0) com FROM viajes WHERE estado = 'completado' AND fin_ts >= ?", hoy);
    const semana = await uno("SELECT COUNT(*) n, COALESCE(SUM(precio_final),0) total, COALESCE(SUM(comision),0) com FROM viajes WHERE estado = 'completado' AND fin_ts >= ?", hoy - 6 * DIA);
    const porCobrar = await uno("SELECT (SELECT COALESCE(SUM(comision),0) FROM viajes WHERE estado = 'completado' AND piloto_id IS NOT NULL) - (SELECT COALESCE(SUM(monto),0) FROM pagos WHERE anulado = 0) n");
    const sinPil = await uno("SELECT COUNT(*) n FROM viajes WHERE estado = 'sin_piloto' AND creado >= ?", hoy);
    const pedidos = await uno('SELECT COUNT(*) n FROM viajes WHERE creado >= ?', hoy);
    const curso = await uno("SELECT COUNT(*) n FROM viajes WHERE estado IN ('buscando','aceptado','llego','en_viaje')");
    const pil = await uno("SELECT SUM(estado = 'activo') activos, SUM(estado = 'pendiente') pendientes, SUM(estado = 'activo' AND online = 1 AND ubic_ts > ?) conectados FROM usuarios WHERE rol = 'piloto'", t - UBIC_VIGENTE);
    const pas = await uno("SELECT COUNT(*) n FROM usuarios WHERE rol = 'pasajero'");
    const espera = await uno("SELECT AVG(llego_ts - aceptado_ts) ms FROM viajes WHERE llego_ts IS NOT NULL AND aceptado_ts >= ?", hoy - 6 * DIA);
    const repiten = await uno("SELECT COUNT(*) total, SUM(n > 1) repiten FROM (SELECT pasajero_id, COUNT(*) n FROM viajes WHERE estado = 'completado' GROUP BY pasajero_id)");
    const dias = await env.DB.prepare("SELECT fin_ts, precio_final FROM viajes WHERE estado = 'completado' AND fin_ts >= ?").bind(hoy - 13 * DIA).all();
    const serie = Array.from({ length: 14 }, (_, i) => ({ dia: hoy - (13 - i) * DIA, viajes: 0, cobrado: 0 }));
    for (const r of dias.results || []) { const i = 13 - Math.floor((hoy - inicioDiaGT(r.fin_ts)) / DIA); if (serie[i]) { serie[i].viajes++; serie[i].cobrado += r.precio_final; } }
    const c = x => Math.round(x * pct) / 100;
    return { cuerpo: { ok: true, comision_pct: pct,
      hoy: { pedidos: pedidos.n, completados: comp.n, cobrado: comp.total, comision: Math.round(comp.com * 100) / 100, sin_piloto: sinPil.n },
      semana: { completados: semana.n, cobrado: semana.total, comision: Math.round(semana.com * 100) / 100 },
      comision_por_cobrar: Math.round(porCobrar.n * 100) / 100,
      en_curso: curso.n, pilotos: { activos: pil.activos || 0, pendientes: pil.pendientes || 0, conectados: pil.conectados || 0 }, pasajeros: pas.n,
      espera_min: espera.ms ? Math.round(espera.ms / MIN * 10) / 10 : null,
      pasajeros_que_repiten: repiten.total ? { total: repiten.total, repiten: repiten.repiten || 0 } : { total: 0, repiten: 0 },
      serie } };
  }
  if (m === 'GET' && p === '/api/admin/pilotos') {
    const r = await env.DB.prepare("SELECT * FROM usuarios WHERE rol = 'piloto' ORDER BY CASE estado WHEN 'pendiente' THEN 0 WHEN 'activo' THEN 1 ELSE 2 END, creado DESC").all();
    const sem = await env.DB.prepare("SELECT piloto_id, COUNT(*) n, COALESCE(SUM(precio_final),0) total FROM viajes WHERE estado = 'completado' AND fin_ts >= ? GROUP BY piloto_id").bind(hoy - 6 * DIA).all();
    const s = Object.fromEntries((sem.results || []).map(x => [x.piloto_id, x]));
    const arch = await env.DB.prepare("SELECT usuario_id, GROUP_CONCAT(tipo) t FROM archivos GROUP BY usuario_id").all();
    const A = Object.fromEntries((arch.results || []).map(x => [x.usuario_id, String(x.t).split(',')]));
    const F = await faltasPorUsuario(env);
    return { cuerpo: { ok: true, pilotos: (r.results || []).map(x => ({ ...publico(x), faltas: F[x.id] || 0, creado: x.creado, conectado: !!(x.online && x.ubic_ts > t - UBIC_VIGENTE), docs: x.docs ? JSON.parse(x.docs) : {}, notas: x.notas || '', nacimiento: x.nacimiento || null, archivos: A[x.id] || [],
      semana: { viajes: s[x.id]?.n || 0, cobrado: s[x.id]?.total || 0, comision: Math.round((s[x.id]?.total || 0) * pct) / 100 } })) } };
  }
  if (m === 'POST' && p === '/api/admin/piloto') {
    const b = await cuerpoJson(req);
    const estado = ['activo', 'rechazado', 'suspendido'].includes(b.estado) ? b.estado : falla('Estado inválido.');
    const r = await env.DB.prepare("UPDATE usuarios SET estado = ?, online = CASE WHEN ? = 'activo' THEN online ELSE 0 END WHERE id = ? AND rol = 'piloto'").bind(estado, estado, String(b.id || '')).run();
    if (!r.meta || r.meta.changes !== 1) falla('Piloto no encontrado.', 404);
    if (estado !== 'activo') await env.DB.prepare('DELETE FROM sesiones WHERE usuario_id = ?').bind(String(b.id)).run();
    await bitacora(env, 'admin', null, 'piloto_' + estado, String(b.id));
    return { cuerpo: { ok: true } };
  }
  const ma = p.match(/^\/api\/admin\/archivo\/([0-9a-f-]{36})\/(perfil|vehiculo|dpi|licencia)$/);
  if (m === 'GET' && ma) return foto(env, ma[1], ma[2], true);
  const mr = p.match(/^\/api\/admin\/viajes\/([0-9a-f-]{36})\/recorrido$/);
  if (m === 'GET' && mr) {
    const v = await env.DB.prepare('SELECT v.*, pa.nombre pasajero, pi.nombre piloto, pi.placa FROM viajes v JOIN usuarios pa ON pa.id = v.pasajero_id LEFT JOIN usuarios pi ON pi.id = v.piloto_id WHERE v.id = ?').bind(mr[1]).first();
    if (!v) falla('Viaje no encontrado.', 404, 'viaje');
    const r = await env.DB.prepare('SELECT quien, estado, lat, lng, ts FROM recorrido WHERE viaje_id = ? ORDER BY ts').bind(mr[1]).all();
    return { cuerpo: { ok: true, viaje: { id: v.id, estado: v.estado, tipo: v.tipo, pasajero: v.pasajero, piloto: v.piloto, placa: v.placa, distancia_km: v.distancia_km, precio_final: v.precio_final,
      origen: { txt: v.origen_txt, lat: v.origen_lat, lng: v.origen_lng }, destino: { txt: v.destino_txt, lat: v.destino_lat, lng: v.destino_lng },
      creado: v.creado, aceptado_ts: v.aceptado_ts, llego_ts: v.llego_ts, inicio_ts: v.inicio_ts, fin_ts: v.fin_ts }, puntos: r.results || [] } };
  }
  // ---- registro facial (archivo interno) ----
  if (m === 'GET' && p === '/api/admin/rostros') {
    const r = await env.DB.prepare('SELECT r.usuario_id id, r.perfil, r.parecidos, r.vivo, r.creado, r.actualizado, us.nombre, us.rol, us.telefono, us.estado FROM rostros r JOIN usuarios us ON us.id = r.usuario_id ORDER BY r.actualizado DESC LIMIT 500').all();
    const sin = await env.DB.prepare("SELECT rol, COUNT(*) n FROM usuarios WHERE rol IN ('pasajero','piloto') AND rostro_ts IS NULL GROUP BY rol").all();
    const lista = (r.results || []).map(x => ({ ...x, parecidos: x.parecidos ? JSON.parse(x.parecidos) : [], vivo: x.vivo ? JSON.parse(x.vivo) : null }));
    return { cuerpo: { ok: true, rostros: lista, sin_registro: Object.fromEntries((sin.results || []).map(x => [x.rol, x.n])), obligatorio: rostroObligatorio() } };
  }
  const mrf = p.match(/^\/api\/admin\/rostro\/([0-9a-f-]{36})(\/foto|\/borrar)?$/);
  if (mrf && m === 'GET' && mrf[2] === '/foto') {
    const r = await env.DB.prepare('SELECT foto FROM rostros WHERE usuario_id = ?').bind(mrf[1]).first();
    if (!r) return { crudo: new Response('', { status: 404, headers: { 'Cache-Control': 'no-store' } }) };
    return { crudo: new Response(b64aBytes(r.foto), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' } }) };
  }
  if (mrf && m === 'POST' && mrf[2] === '/borrar') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM rostros WHERE usuario_id = ?').bind(mrf[1]),
      env.DB.prepare("DELETE FROM llaves_disp WHERE usuario_id = ? AND tipo = 'rostro'").bind(mrf[1]),
      env.DB.prepare('UPDATE usuarios SET rostro_ts = NULL WHERE id = ?').bind(mrf[1])
    ]);
    await bitacora(env, 'admin', null, 'rostro_borrado', mrf[1]);
    return { cuerpo: { ok: true } };
  }
  if (m === 'GET' && p === '/api/admin/viajes') {
    const lim = Math.min(100, Math.max(1, Number(url.searchParams.get('limite')) || 50));
    const r = await env.DB.prepare('SELECT v.id, v.estado, v.tipo, v.recoger, v.origen_txt, v.destino_txt, v.oferta, v.precio_final, v.distancia_km, v.creado, v.fin_ts, v.calificacion, v.cancelado_por, pa.nombre pasajero, pi.nombre piloto FROM viajes v JOIN usuarios pa ON pa.id = v.pasajero_id LEFT JOIN usuarios pi ON pi.id = v.piloto_id ORDER BY v.creado DESC LIMIT ?').bind(lim).all();
    return { cuerpo: { ok: true, viajes: r.results || [] } };
  }

  // ---- usuarios (pilotos y pasajeros): estado, PIN, datos ----
  if (m === 'POST' && p === '/api/admin/usuario') {
    const b = await cuerpoJson(req);
    const x = await env.DB.prepare("SELECT * FROM usuarios WHERE id = ? AND rol IN ('piloto','pasajero')").bind(String(b.id || '')).first();
    if (!x) falla('Usuario no encontrado.', 404);
    if (b.accion === 'perdonar') {
      await env.DB.prepare('UPDATE faltas SET anulada = 1 WHERE usuario_id = ?').bind(x.id).run();
      await bitacora(env, 'admin', null, 'faltas_perdonadas', x.id);
      return { cuerpo: { ok: true } };
    }
    if (b.accion === 'estado') {
      const ok = x.rol === 'piloto' ? ['activo', 'rechazado', 'suspendido'] : ['activo', 'suspendido'];
      if (!ok.includes(b.estado)) falla('Estado inválido.');
      await env.DB.prepare("UPDATE usuarios SET estado = ?, online = CASE WHEN ? = 'activo' THEN online ELSE 0 END WHERE id = ?").bind(b.estado, b.estado, x.id).run();
      if (b.estado !== 'activo') await env.DB.prepare('DELETE FROM sesiones WHERE usuario_id = ?').bind(x.id).run();
      if (b.estado === 'activo' && x.estado === 'suspendido') await env.DB.prepare('UPDATE faltas SET anulada = 1 WHERE usuario_id = ?').bind(x.id).run();   // reactivar = empezar de cero
      await bitacora(env, 'admin', null, x.rol + '_' + b.estado, x.id);
      if (x.rol === 'piloto' && b.estado === 'activo' && x.estado === 'pendiente') await notificar(env, [x.id], { titulo: '¡Su cuenta de piloto fue aprobada!', cuerpo: 'Ya puede conectarse en GEAdrive y recibir solicitudes de viaje.', url: '/#/piloto', tag: 'cuenta' });
      return { cuerpo: { ok: true } };
    }
    if (b.accion === 'pin') {
      const nb = new Uint32Array(1); crypto.getRandomValues(nb);
      const pin = String(100000 + (nb[0] % 900000));
      const sal = hex(crypto.getRandomValues(new Uint8Array(16)));
      await env.DB.prepare('UPDATE usuarios SET pin_hash = ?, pin_sal = ? WHERE id = ?').bind(await hashPin(pin, sal), sal, x.id).run();
      await env.DB.prepare('DELETE FROM sesiones WHERE usuario_id = ?').bind(x.id).run();
      await env.DB.prepare("DELETE FROM eventos WHERE tipo = 'entrar_fallo' AND detalle = ?").bind(x.rol + ':' + x.telefono).run();
      await bitacora(env, 'admin', null, 'pin_restablecido', x.id);
      return { cuerpo: { ok: true, pin, telefono: x.telefono, nombre: x.nombre } };
    }
    if (b.accion === 'datos') {
      const nombre = texto(b.nombre, 2, 60, 'el nombre');
      let tipo = x.tipo, vehiculo = x.vehiculo, placa = x.placa, docs = x.docs;
      if (x.rol === 'piloto') {
        tipo = TIPOS.includes(b.tipo) ? b.tipo : falla('Elija el tipo de vehículo.');
        vehiculo = texto(b.vehiculo, 3, 60, 'la marca y modelo del vehículo');
        placa = texto(b.placa, 4, 12, 'la placa').toUpperCase().replace(/\s/g, '');
        const d = b.docs || {};
        docs = JSON.stringify({ dpi: !!d.dpi, licencia: !!d.licencia, tarjeta: !!d.tarjeta, vehiculo: !!d.vehiculo });
      }
      const notas = b.notas == null ? x.notas : String(b.notas).slice(0, 500);
      await env.DB.prepare('UPDATE usuarios SET nombre = ?, tipo = ?, vehiculo = ?, placa = ?, docs = ?, notas = ? WHERE id = ?').bind(nombre, tipo, vehiculo, placa, docs, notas, x.id).run();
      await bitacora(env, 'admin', null, 'datos_editados', x.id);
      return { cuerpo: { ok: true } };
    }
    falla('Acción inválida.');
  }
  if (m === 'GET' && p === '/api/admin/pasajeros') {
    const r = await env.DB.prepare("SELECT u.id, u.nombre, u.telefono, u.estado, u.creado, u.notas, COUNT(v.id) viajes, SUM(v.estado = 'completado') completados, SUM(v.estado = 'cancelado' AND v.cancelado_por = 'pasajero') cancelados, MAX(v.creado) ultimo FROM usuarios u LEFT JOIN viajes v ON v.pasajero_id = u.id WHERE u.rol = 'pasajero' GROUP BY u.id ORDER BY u.creado DESC").all();
    const F = await faltasPorUsuario(env);
    return { cuerpo: { ok: true, pasajeros: (r.results || []).map(x => ({ ...x, faltas: F[x.id] || 0 })) } };
  }
  // ---- en vivo ----
  if (m === 'GET' && p === '/api/admin/envivo') {
    const pil = await env.DB.prepare("SELECT id, nombre, tipo, placa, telefono, lat, lng, ubic_ts FROM usuarios WHERE rol = 'piloto' AND estado = 'activo' AND online = 1 AND ubic_ts > ?").bind(t - UBIC_VIGENTE).all();
    const via = await env.DB.prepare("SELECT v.id, v.estado, v.tipo, v.origen_txt, v.origen_lat, v.origen_lng, v.destino_txt, v.destino_lat, v.destino_lng, v.oferta, v.precio_final, v.creado, v.piloto_id, pa.nombre pasajero, pi.nombre piloto FROM viajes v JOIN usuarios pa ON pa.id = v.pasajero_id LEFT JOIN usuarios pi ON pi.id = v.piloto_id WHERE v.estado IN ('buscando','aceptado','llego','en_viaje') ORDER BY v.creado DESC").all();
    const ocupados = new Set((via.results || []).filter(v => v.piloto_id).map(v => v.piloto_id));
    return { cuerpo: { ok: true, pilotos: (pil.results || []).map(x => ({ ...x, ocupado: ocupados.has(x.id) })), viajes: via.results || [] } };
  }
  // ---- cancelar viaje trabado ----
  const mc = p.match(/^\/api\/admin\/viajes\/([0-9a-f-]{36})\/cancelar$/);
  if (m === 'POST' && mc) {
    const v = await env.DB.prepare('SELECT * FROM viajes WHERE id = ?').bind(mc[1]).first();
    if (!v) falla('Viaje no encontrado.', 404, 'viaje');
    if (!['buscando', 'aceptado', 'llego', 'en_viaje'].includes(v.estado)) falla('Este viaje ya terminó.', 409, 'estado');
    await devolverBono(env, v);
    await env.DB.batch([
      env.DB.prepare("UPDATE viajes SET estado = 'cancelado', cancelado_por = 'admin', fin_ts = ? WHERE id = ?").bind(t, mc[1]),
      env.DB.prepare("UPDATE ofertas SET estado = 'vencida' WHERE viaje_id = ? AND estado = 'pendiente'").bind(mc[1])
    ]);
    await bitacora(env, 'admin', mc[1], 'viaje_cancelado', 'admin');
    const vc = await env.DB.prepare('SELECT pasajero_id, piloto_id FROM viajes WHERE id = ?').bind(mc[1]).first();
    await notificar(env, [vc.pasajero_id, vc.piloto_id], { titulo: 'Viaje cancelado por GEAdrive', cuerpo: 'Si tiene dudas, escríbanos por WhatsApp desde la pantalla Cuenta.', url: '/', tag: 'viaje-' + mc[1] });
    return { cuerpo: { ok: true } };
  }
  // ---- comisiones y pagos ----
  if (m === 'GET' && p === '/api/admin/comisiones') {
    const r = await env.DB.prepare("SELECT u.id, u.nombre, u.telefono, u.placa, u.estado, (SELECT COALESCE(SUM(comision),0) FROM viajes WHERE piloto_id = u.id AND estado = 'completado') generada, (SELECT COUNT(*) FROM viajes WHERE piloto_id = u.id AND estado = 'completado') viajes, (SELECT COALESCE(SUM(monto),0) FROM pagos WHERE piloto_id = u.id AND anulado = 0) pagada, (SELECT MAX(creado) FROM pagos WHERE piloto_id = u.id AND anulado = 0) ultimo_pago FROM usuarios u WHERE u.rol = 'piloto' AND u.estado <> 'rechazado'").all();
    const r2 = x => Math.round(x * 100) / 100;
    const lim = limiteCredito();
    const lista = (r.results || []).map(x => ({ ...x, generada: r2(x.generada), pagada: r2(x.pagada), pendiente: r2(x.generada - x.pagada), saldo: r2(x.pagada - x.generada), bloqueado: x.pagada - x.generada + lim <= 0 })).sort((a, b) => a.saldo - b.saldo);
    const pg = await env.DB.prepare('SELECT g.id, g.piloto_id, g.monto, g.nota, g.tipo, g.anulado, g.creado, u.nombre FROM pagos g JOIN usuarios u ON u.id = g.piloto_id ORDER BY g.creado DESC LIMIT 100').all();
    return { cuerpo: { ok: true, comision_pct: pct, limite_credito: lim, pilotos: lista, pagos: pg.results || [], recarga: ajustesPublicos(env).recarga } };
  }
  if (m === 'POST' && p === '/api/admin/pagos') {
    const b = await cuerpoJson(req);
    const x = await env.DB.prepare("SELECT id FROM usuarios WHERE id = ? AND rol = 'piloto'").bind(String(b.piloto_id || '')).first();
    if (!x) falla('Piloto no encontrado.', 404);
    const monto = Math.round(Number(b.monto) * 100) / 100;
    if (!Number.isFinite(monto) || monto <= 0 || monto > 100000) falla('Escriba un monto válido.');
    await env.DB.prepare('INSERT INTO pagos (id, piloto_id, monto, nota, creado) VALUES (?,?,?,?,?)').bind(nuevoId(), x.id, monto, b.nota ? String(b.nota).slice(0, 200) : null, t).run();
    await bitacora(env, 'admin', null, 'pago_registrado', `${x.id} Q${monto}`);
    const cta = await saldoPiloto(env, x.id);
    await notificar(env, [x.id], { titulo: `Recarga de Q${monto} recibida`, cuerpo: `Su saldo ahora es Q${cta.saldo}. ¡Buen viaje!`, url: '/#/saldo', tag: 'saldo' });
    return { cuerpo: { ok: true, cuenta: await saldoPiloto(env, x.id) } };
  }
  const mpg = p.match(/^\/api\/admin\/pagos\/([0-9a-f-]{36})\/anular$/);
  if (m === 'POST' && mpg) {
    const r = await env.DB.prepare('UPDATE pagos SET anulado = 1 WHERE id = ? AND anulado = 0').bind(mpg[1]).run();
    if (!r.meta || r.meta.changes !== 1) falla('Pago no encontrado.', 404);
    await bitacora(env, 'admin', null, 'pago_anulado', mpg[1]);
    return { cuerpo: { ok: true } };
  }
  // ---- ajustes ----
  if (m === 'POST' && p === '/api/admin/ajustes') {
    const b = await cuerpoJson(req);
    const tar = {};
    for (const k of TIPOS) {
      const x = (b.tarifas || {})[k] || {};
      const n = (v, max, nom) => { const y = Math.round(Number(v) * 100) / 100; if (!Number.isFinite(y) || y < 0 || y > max) falla(`Revise ${nom} de ${k}.`); return y; };
      tar[k] = { minimo: n(x.minimo, 500, 'el precio mínimo'), incluye_km: n(x.incluye_km, 50, 'los km del mínimo'), paso: n(x.paso, 100, 'el aumento'), cada_km: n(x.cada_km, 50, 'cada cuántos km sube') };
      if (tar[k].paso < 1 || tar[k].cada_km < 0.5 || tar[k].minimo < tar[k].paso || tar[k].minimo % tar[k].paso) falla(`En ${k}: el aumento debe ser de al menos Q1, cada al menos 0.5 km, y el mínimo un múltiplo del aumento.`);
    }
    const com = Number(b.comision);
    if (!Number.isFinite(com) || com < 0 || com > 50) falla('La comisión debe estar entre 0 y 50 %.');
    const sop = String(b.soporte || '').replace(/\D/g, '');
    if (sop && sop.length !== 8) falla('El WhatsApp de soporte debe tener 8 números.');
    const lim = b.limite_credito == null ? limiteCredito() : Number(b.limite_credito);
    if (!Number.isFinite(lim) || lim < 0 || lim > 1000) falla('El límite de crédito debe estar entre Q0 y Q1,000.');
    const tiposOn = b.tipos == null ? tiposActivos() : Array.isArray(b.tipos) ? [...new Set(b.tipos)].filter(k => TIPOS.includes(k)) : [];
    if (!tiposOn.length) falla('Deje al menos un tipo de vehículo activo.');
    const rc = b.recarga || {};
    const enlace = String(rc.enlace || '').trim();
    if (enlace && !/^https:\/\/[^\s]{4,300}$/.test(enlace)) falla('El enlace de pago debe empezar con https://');
    const transferencia = rc.transferencia === undefined ? transferenciaActual() : String(rc.transferencia || '').trim();
    if (transferencia && !/^https:\/\/[^\s]{4,300}$/.test(transferencia)) falla('El enlace de transferencia debe empezar con https://');
    const zigi = rc.zigi === undefined ? zigiActual() : String(rc.zigi || '').replace(/\D/g, '');
    if (zigi && zigi.length !== 8) falla('El número Zigi debe tener 8 números.');
    const recarga = { instrucciones: String(rc.instrucciones || '').trim().slice(0, 600), enlace, transferencia, zigi };
    const rostroOb = typeof b.rostro_obligatorio === 'boolean' ? b.rostro_obligatorio : rostroObligatorio();
    const rcasa = b.recargo_casa == null || b.recargo_casa === '' ? recargoCasa() : Math.round(Number(b.recargo_casa));
    if (!Number.isFinite(rcasa) || rcasa < 0 || rcasa > 100) falla('El recargo por recoger en casa debe estar entre Q0 y Q100.');
    const pb = b.promo || promoConfig(), num = (x, max, nom) => { const y = Math.round(Number(x) * 100) / 100; if (!Number.isFinite(y) || y < 0 || y > max) falla(`Revise ${nom} de la promoción.`); return y; };
    const codigoP = String(pb.codigo || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (pb.activa && codigoP.length < 4) falla('El código de la promoción debe tener al menos 4 letras o números.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(pb.vence || ''))) falla('Revise la fecha de vencimiento de la promoción.');
    const promo = { activa: !!pb.activa, codigo: codigoP, pasajero: num(pb.pasajero, 500, 'el bono del pasajero'), por_viaje: num(pb.por_viaje, 500, 'el máximo por viaje'), piloto: num(pb.piloto, 500, 'el bono del piloto'), vence: pb.vence, usos_max: Math.round(num(pb.usos_max, 100000, 'el límite de usos')) };
    const put = (k, v) => env.DB.prepare('INSERT INTO ajustes (clave, valor, ts) VALUES (?,?,?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, ts = excluded.ts').bind(k, JSON.stringify(v), t);
    await env.DB.batch([put('tipos_activos', tiposOn), put('tarifas', tar), put('comision', Math.round(com * 100) / 100), put('soporte', sop), put('limite_credito', Math.round(lim * 100) / 100), put('recarga', recarga), put('promo', promo), put('recargo_casa', rcasa), put('rostro_obligatorio', rostroOb)]);
    await cargarAjustes(env, true);
    await bitacora(env, 'admin', null, 'ajustes', JSON.stringify(ajustesPublicos(env)));
    return { cuerpo: { ok: true, ...ajustesPublicos(env) } };
  }
  if (m === 'GET' && p === '/api/admin/promo') {
    const pr = promoConfig();
    const u2 = await env.DB.prepare("SELECT rol, COUNT(*) n FROM usuarios WHERE promo IS NOT NULL GROUP BY rol").all();
    const g = await env.DB.prepare("SELECT tipo, COALESCE(SUM(monto),0) m FROM pagos WHERE anulado = 0 AND tipo IN ('bono','descuento') GROUP BY tipo").all();
    const pend = await env.DB.prepare("SELECT COALESCE(SUM(bono),0) m FROM usuarios WHERE rol = 'pasajero'").first();
    const R = Object.fromEntries((u2.results || []).map(x => [x.rol, x.n])), G = Object.fromEntries((g.results || []).map(x => [x.tipo, x.m]));
    return { cuerpo: { ok: true, promo: pr, usos: { pasajero: R.pasajero || 0, piloto: R.piloto || 0 }, gastado: { bonos_pilotos: G.bono || 0, descuentos_viajes: G.descuento || 0 }, bono_pendiente: pend.m } };
  }
  // ---- exportar ----
  if (m === 'GET' && p === '/api/admin/exportar') {
    const desde = Number(url.searchParams.get('desde')) || 0, hasta = Number(url.searchParams.get('hasta')) || t;
    const r = await env.DB.prepare('SELECT v.creado, v.fin_ts, v.estado, v.tipo, v.recoger, pa.nombre pasajero, pa.telefono tel_pasajero, pi.nombre piloto, pi.placa, v.origen_txt, v.destino_txt, v.distancia_km, v.oferta, v.precio_final, v.comision, v.calificacion, v.cancelado_por FROM viajes v JOIN usuarios pa ON pa.id = v.pasajero_id LEFT JOIN usuarios pi ON pi.id = v.piloto_id WHERE v.creado >= ? AND v.creado < ? ORDER BY v.creado').bind(desde, hasta).all();
    const pg = await env.DB.prepare('SELECT g.creado, u.nombre piloto, u.placa, g.monto, g.nota, g.anulado FROM pagos g JOIN usuarios u ON u.id = g.piloto_id WHERE g.creado >= ? AND g.creado < ? ORDER BY g.creado').bind(desde, hasta).all();
    return { cuerpo: { ok: true, viajes: r.results || [], pagos: pg.results || [] } };
  }
  falla('Ruta no encontrada.', 404, 'ruta');
}

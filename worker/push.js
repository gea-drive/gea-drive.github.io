// GEAdrive · notificaciones push (Web Push estándar: VAPID + cifrado aes128gcm, RFC 8291/8292)
// Sin Firebase ni servicios de pago: el servidor firma y cifra cada aviso con WebCrypto.
// Las llaves VAPID se crean solas la primera vez y quedan guardadas en la tabla "ajustes".

const te = new TextEncoder();
const b64u = buf => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const deb64u = s => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); s += '='.repeat((4 - s.length % 4) % 4); return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hmac(clave, datos) {
  const k = await crypto.subtle.importKey('raw', clave, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, datos));
}

// Servicios de notificación permitidos (evita que alguien registre direcciones arbitrarias)
const SERVICIOS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /\.notify\.windows\.com$/, /^push\.test$/];
export function endpointValido(e) {
  try { const u = new URL(e); return u.protocol === 'https:' && SERVICIOS.some(r => r.test(u.hostname)); } catch { return false; }
}

let VAPID = null;
export async function vapid(env) {
  if (VAPID) return VAPID;
  let f = await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'vapid'").first();
  if (!f) {
    const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const v = { publica: b64u(await crypto.subtle.exportKey('raw', k.publicKey)), privada: await crypto.subtle.exportKey('jwk', k.privateKey) };
    await env.DB.prepare('INSERT OR IGNORE INTO ajustes (clave, valor, ts) VALUES (?,?,?)').bind('vapid', JSON.stringify(v), Date.now()).run();
    f = await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'vapid'").first();
  }
  const v = JSON.parse(f.valor);
  v.llave = await crypto.subtle.importKey('jwk', v.privada, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return (VAPID = v);
}

async function firmaVapid(v, audiencia) {
  const cab = b64u(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const dat = b64u(te.encode(JSON.stringify({ aud: audiencia, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://gea-drive.github.io' })));
  const firma = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, v.llave, te.encode(cab + '.' + dat));
  return `${cab}.${dat}.${b64u(firma)}`;
}

export async function cifrar(p256dh, auth, texto) {
  const ua = deb64u(p256dh), secreto = deb64u(auth);
  if (ua.length !== 65 || secreto.length !== 16) throw new Error('llaves de suscripción inválidas');
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const compartido = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hmac(await hmac(secreto, compartido), cat(te.encode('WebPush: info\0'), ua, asPub, new Uint8Array([1])));
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(sal, ikm);
  const cek = (await hmac(prk, cat(te.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(te.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, k, cat(te.encode(texto), new Uint8Array([2]))));
  const cab = new Uint8Array(21); cab.set(sal); new DataView(cab.buffer).setUint32(16, 4096); cab[20] = 65;
  return cat(cab, asPub, ct);
}

async function enviarUno(env, v, s, aviso) {
  try {
    const cuerpo = await cifrar(s.p256dh, s.auth, JSON.stringify(aviso));
    const r = await fetch(s.endpoint, { method: 'POST', body: cuerpo, headers: {
      'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(aviso.ttl || 900), Urgency: 'high',
      Authorization: `vapid t=${await firmaVapid(v, new URL(s.endpoint).origin)}, k=${v.publica}` } });
    if (r.status === 404 || r.status === 410) await env.DB.prepare('DELETE FROM suscripciones WHERE endpoint = ?').bind(s.endpoint).run();
    return r.status;
  } catch (e) { console.error('push', e && e.message); return 0; }
}

// Envía un aviso a todos los teléfonos de esos usuarios. No bloquea la respuesta si hay ctx.waitUntil.
export function notificar(env, usuarios, aviso) {
  const ids = [...new Set(usuarios.filter(Boolean))];
  if (!ids.length) return Promise.resolve([]);
  const tarea = (async () => {
    // el aviso llega al teléfono aunque esté en el otro modo (pasajero/piloto) de la misma cuenta
    const q = ids.map(() => '?').join(',');
    const r = await env.DB.prepare(`SELECT endpoint, p256dh, auth FROM suscripciones WHERE usuario_id IN (${q}) OR usuario_id IN (SELECT id FROM usuarios WHERE telefono IN (SELECT telefono FROM usuarios WHERE id IN (${q})))`).bind(...ids, ...ids).all();
    const subs = r.results || [];
    if (!subs.length) return [];
    const v = await vapid(env);
    return Promise.all(subs.map(s => enviarUno(env, v, s, aviso)));
  })().catch(e => { console.error('notificar', e && e.message); return []; });
  if (env.ctx && env.ctx.waitUntil) { env.ctx.waitUntil(tarea); return Promise.resolve([]); }
  return tarea;
}

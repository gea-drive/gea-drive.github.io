// GEA Drive · ingreso con huella o rostro (llaves de acceso / passkeys, estándar WebAuthn)
// El teléfono guarda la llave privada; el servidor solo guarda la llave pública. Sin servicios externos.

const te = new TextEncoder(), td = new TextDecoder();
export const b64u = buf => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const deb64u = s => { s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); s += '='.repeat((4 - s.length % 4) % 4); return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
const sha256 = async d => new Uint8Array(await crypto.subtle.digest('SHA-256', d));
const iguales = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const mal = m => { const e = new Error(m); e.llave = true; throw e; };

// Lector CBOR mínimo (lo necesario para WebAuthn)
export function cbor(buf, inicio = 0) {
  let i = inicio;
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const largo = ai => {
    if (ai < 24) return ai;
    if (ai === 24) return buf[i++];
    if (ai === 25) { const n = v.getUint16(i); i += 2; return n; }
    if (ai === 26) { const n = v.getUint32(i); i += 4; return n; }
    if (ai === 27) { const n = Number(v.getBigUint64(i)); i += 8; return n; }
    mal('CBOR inválido');
  };
  const item = () => {
    if (i >= buf.length) mal('CBOR incompleto');
    const b = buf[i++], mt = b >> 5, ai = b & 31;
    if (mt === 7) { if (ai === 20) return false; if (ai === 21) return true; if (ai === 22 || ai === 23) return null; mal('CBOR no soportado'); }
    const n = largo(ai);
    if (mt === 0) return n;
    if (mt === 1) return -1 - n;
    if (mt === 2) { const s = buf.slice(i, i + n); i += n; return s; }
    if (mt === 3) { const s = td.decode(buf.slice(i, i + n)); i += n; return s; }
    if (mt === 4) { const a = []; for (let k = 0; k < n; k++) a.push(item()); return a; }
    if (mt === 5) { const m = new Map(); for (let k = 0; k < n; k++) { const c = item(); m.set(c, item()); } return m; }
    if (mt === 6) return item();
    mal('CBOR no soportado');
  };
  const valor = item();
  return { valor, fin: i };
}

function leerAuthData(ad) {
  if (ad.length < 37) mal('Datos del autenticador incompletos');
  const r = { rpIdHash: ad.slice(0, 32), flags: ad[32], contador: new DataView(ad.buffer, ad.byteOffset + 33, 4).getUint32(0) };
  if (r.flags & 0x40) {
    const n = (ad[53] << 8) | ad[54];
    r.credId = ad.slice(55, 55 + n);
    r.cose = cbor(ad, 55 + n).valor;
  }
  return r;
}

function coseAJwk(c) {
  if (!(c instanceof Map)) mal('Llave inválida');
  const kty = c.get(1), alg = c.get(3);
  if (kty === 2 && alg === -7 && c.get(-1) === 1) return { alg: -7, jwk: { kty: 'EC', crv: 'P-256', x: b64u(c.get(-2)), y: b64u(c.get(-3)) } };
  if (kty === 3 && alg === -257) return { alg: -257, jwk: { kty: 'RSA', n: b64u(c.get(-1)), e: b64u(c.get(-2)) } };
  mal('Tipo de llave no soportado');
}

// Firma ECDSA en formato DER → r||s de 64 bytes (lo que pide WebCrypto)
export function derARaw(der) {
  let i = 2; if (der[0] !== 0x30) mal('Firma inválida');
  if (der[1] & 0x80) i = 2 + (der[1] & 0x7f);
  const entero = () => { if (der[i++] !== 0x02) mal('Firma inválida'); const n = der[i++]; let x = der.slice(i, i + n); i += n; while (x.length > 32 && x[0] === 0) x = x.slice(1); if (x.length > 32) mal('Firma inválida'); const o = new Uint8Array(32); o.set(x, 32 - x.length); return o; };
  const r = entero(), s = entero(), o = new Uint8Array(64); o.set(r); o.set(s, 32); return o;
}

function revisarCliente(cd, tipo, reto, origenes) {
  let c; try { c = JSON.parse(td.decode(cd)); } catch { mal('Datos del cliente inválidos'); }
  if (c.type !== tipo) mal('Tipo de operación incorrecto');
  if (c.challenge !== reto) mal('El reto no coincide');
  if (!origenes.includes(c.origin)) mal('Origen no permitido');
}

export async function verificarRegistro(r, reto, origenes, rpId) {
  const cd = deb64u(r.clientDataJSON);
  revisarCliente(cd, 'webauthn.create', reto, origenes);
  const att = cbor(deb64u(r.attestationObject)).valor;
  if (!(att instanceof Map) || !att.get('authData')) mal('Atestación inválida');
  const ad = leerAuthData(att.get('authData'));
  if (!iguales(ad.rpIdHash, await sha256(te.encode(rpId)))) mal('Dominio incorrecto');
  if (!(ad.flags & 0x01)) mal('Falta presencia del usuario');
  if (!(ad.flags & 0x04)) mal('Falta verificación (huella, rostro o PIN del teléfono)');
  if (!ad.credId) mal('Falta la llave');
  const k = coseAJwk(ad.cose);
  return { id: b64u(ad.credId), alg: k.alg, jwk: k.jwk, contador: ad.contador };
}

export async function verificarEntrada(r, reto, origenes, rpId, llave) {
  const cd = deb64u(r.clientDataJSON), adBytes = deb64u(r.authenticatorData), firma = deb64u(r.signature);
  revisarCliente(cd, 'webauthn.get', reto, origenes);
  const ad = leerAuthData(adBytes);
  if (!iguales(ad.rpIdHash, await sha256(te.encode(rpId)))) mal('Dominio incorrecto');
  if (!(ad.flags & 0x01) || !(ad.flags & 0x04)) mal('Falta verificación del usuario');
  const datos = new Uint8Array(adBytes.length + 32); datos.set(adBytes); datos.set(await sha256(cd), adBytes.length);
  const jwk = JSON.parse(llave.jwk);
  let ok;
  if (llave.alg === -7) {
    const k = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, derARaw(firma), datos);
  } else {
    const k = await crypto.subtle.importKey('jwk', { ...jwk, alg: 'RS256' }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', k, firma, datos);
  }
  if (!ok) mal('Firma inválida');
  if (ad.contador && llave.contador && ad.contador <= llave.contador) mal('Llave posiblemente clonada');
  return ad.contador;
}

// ---------- Google (Iniciar sesión con Google) ----------
let CERTS = null, CERTS_TS = 0;
export async function verificarGoogle(credencial, clienteId) {
  const partes = String(credencial || '').split('.');
  if (partes.length !== 3) mal('Credencial de Google inválida');
  const cab = JSON.parse(td.decode(deb64u(partes[0]))), dat = JSON.parse(td.decode(deb64u(partes[1])));
  if (!CERTS || Date.now() - CERTS_TS > 3600e3) { CERTS = await (await fetch('https://www.googleapis.com/oauth2/v3/certs')).json(); CERTS_TS = Date.now(); }
  const jwk = (CERTS.keys || []).find(k => k.kid === cab.kid);
  if (!jwk || cab.alg !== 'RS256') mal('Llave de Google desconocida');
  const k = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', k, deb64u(partes[2]), te.encode(partes[0] + '.' + partes[1]))) mal('Firma de Google inválida');
  if (dat.aud !== clienteId) mal('Credencial para otra aplicación');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(dat.iss)) mal('Emisor inválido');
  if (!dat.exp || dat.exp * 1000 < Date.now()) mal('Credencial vencida');
  if (!dat.sub) mal('Credencial incompleta');
  return { sub: String(dat.sub), email: dat.email || '', email_verificado: dat.email_verified === true || dat.email_verified === 'true', nombre: dat.given_name || dat.name || '', apellido: dat.family_name || '' };
}

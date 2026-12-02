// GEAdrive · tiempo real: una conexión permanente (WebSocket) por teléfono con la app abierta.
// Un solo Durable Object («gea») reúne las conexiones; usa la API de hibernación, así que no gasta
// mientras nadie envía nada. El servidor avisa al instante (ofertas, estados del viaje, mensajes) y
// la ubicación del piloto viaja directo al pasajero de su viaje, sin pasar por la base de datos.

const ACTIVOS = ['aceptado', 'llego', 'en_viaje'];

export class Vivo {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env;
    // el «ping» de la app se responde sin despertar al objeto
    try { ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); } catch (e) {}
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/conectar') {
      const uid = req.headers.get('X-Uid'), rol = req.headers.get('X-Rol') || '';
      if (!uid || req.headers.get('Upgrade') !== 'websocket') return new Response('Solicitud inválida', { status: 400 });
      const [cliente, servidor] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(servidor, ['u:' + uid]);
      servidor.serializeAttachment({ uid, rol });
      return new Response(null, { status: 101, webSocket: cliente });
    }
    if (url.pathname === '/enviar' && req.method === 'POST') {
      const { ids, ev } = await req.json();
      const txt = JSON.stringify(ev);
      let n = 0;
      for (const id of ids || []) for (const ws of this.ctx.getWebSockets('u:' + id)) { try { ws.send(txt); n++; } catch (e) {} }
      return Response.json({ ok: true, n });
    }
    if (url.pathname === '/conectados') return Response.json({ ok: true, n: this.ctx.getWebSockets().length });
    return new Response('No encontrado', { status: 404 });
  }

  // la app envía su ubicación durante un viaje activo; se reenvía solo a la otra persona de ese viaje
  async webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > 400) return;
    let m; try { m = JSON.parse(msg); } catch (e) { return; }
    if (!m || m.t !== 'ubic' || typeof m.v !== 'string' || !/^[0-9a-f-]{36}$/.test(m.v)) return;
    const lat = Number(m.lat), lng = Number(m.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
    const a = ws.deserializeAttachment() || {};
    const t = Date.now();
    if (a.viaje !== m.v || !a.hasta || a.hasta < t) {
      const v = await this.env.DB.prepare('SELECT pasajero_id, piloto_id, estado FROM viajes WHERE id = ?').bind(m.v).first();
      const parte = v && ACTIVOS.includes(v.estado) && (v.pasajero_id === a.uid || v.piloto_id === a.uid);
      a.viaje = m.v; a.hasta = t + (parte ? 60000 : 30000);
      a.otro = parte ? (v.pasajero_id === a.uid ? v.piloto_id : v.pasajero_id) : null;
      a.quien = parte ? (v.pasajero_id === a.uid ? 'pasajero' : 'piloto') : null;
      ws.serializeAttachment(a);
    }
    if (!a.otro) return;
    const rumbo = Number(m.rumbo);
    const txt = JSON.stringify({ t: 'ubic', v: m.v, de: a.quien, lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, rumbo: Number.isFinite(rumbo) ? Math.round(rumbo) : null, ts: t });
    for (const s of this.ctx.getWebSockets('u:' + a.otro)) { try { s.send(txt); } catch (e) {} }
  }

  async webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'Hasta luego'); } catch (e) {} }
  async webSocketError(ws) { try { ws.close(1011, 'Error'); } catch (e) {} }
}

// Avisa al instante a estas personas (y a sus otras cuentas con el mismo teléfono, modo pasajero/piloto)
export function vivoEnviar(env, ids, evento) {
  if (!env.VIVO || !env.DB) return Promise.resolve();
  const lista = [...new Set((ids || []).filter(x => x && x !== 'admin'))];
  if (!lista.length) return Promise.resolve();
  const tarea = (async () => {
    const q = lista.map(() => '?').join(',');
    const r = await env.DB.prepare(`SELECT id FROM usuarios WHERE telefono IN (SELECT telefono FROM usuarios WHERE id IN (${q}))`).bind(...lista).all();
    const todos = [...new Set([...lista, ...(r.results || []).map(x => x.id)])];
    const stub = env.VIVO.get(env.VIVO.idFromName('gea'));
    await stub.fetch('https://vivo/enviar', { method: 'POST', body: JSON.stringify({ ids: todos, ev: evento }) });
  })().catch(e => console.error('vivo', e && e.message));
  if (env.ctx && env.ctx.waitUntil) { env.ctx.waitUntil(tarea); return Promise.resolve(); }
  return tarea;
}

// Conexión desde la app: wss://…/api/vivo?token=… (los navegadores no permiten encabezados en WebSocket)
export async function conectarVivo(req, env, sesionDe) {
  if (req.headers.get('Upgrade') !== 'websocket') return new Response('Se esperaba WebSocket', { status: 426 });
  if (!env.VIVO || !env.DB) return new Response('Tiempo real no disponible', { status: 503 });
  const permitidos = (env.ORIGENES || 'https://gea-drive.github.io').split(',').map(s => s.trim()).filter(Boolean);
  const origen = req.headers.get('Origin') || '';
  if (origen && !permitidos.includes(origen)) return new Response('Origen no permitido', { status: 403 });
  const token = new URL(req.url).searchParams.get('token') || '';
  const s = await sesionDe(token);
  if (!s) return new Response('Sesión vencida', { status: 401 });
  const h = new Headers(req.headers);
  h.set('X-Uid', s.id); h.set('X-Rol', s.rol || '');
  const stub = env.VIVO.get(env.VIVO.idFromName('gea'));
  return stub.fetch(new Request('https://vivo/conectar', { headers: h }));
}

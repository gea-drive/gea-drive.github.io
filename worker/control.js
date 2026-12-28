// Pestaña «Control» del panel: encender y apagar funciones, avisos, textos, zona y horario.
// Todo se guarda en ajustes ('control'); sin configurar, la app funciona igual que antes.
export const CONTROL_BASE = {
  mantenimiento: false, mensaje_mantenimiento: '',
  pedir_viajes: true, conectar_pilotos: true, programados: true, google: true, registro_pasajeros: true, registro_pilotos: true,
  anuncio: { activo: false, id: 0, para: 'todos', titulo: '', texto: '', imagen: '' },
  textos: { titulo: '', lema: '', color: '' },
  zona: { activa: false, lat: 14.5372, lng: -91.6776, radio_km: 8 },
  horario: { activo: false, desde: '05:00', hasta: '22:00' },
  // Reglas por vehículo (comunicado a mototaxistas, dic 2026): casco urbano y jornada del mototaxi
  reglas: { activo: true, lat: 14.5372, lng: -91.6776, casco_km: 2, mototaxi_km: 15, desde: '05:00', hasta: '22:00' }
};
export function controlDe(a) {
  const c = a || {};
  return { ...CONTROL_BASE, ...c, anuncio: { ...CONTROL_BASE.anuncio, ...c.anuncio }, textos: { ...CONTROL_BASE.textos, ...c.textos }, zona: { ...CONTROL_BASE.zona, ...c.zona }, horario: { ...CONTROL_BASE.horario, ...c.horario }, reglas: { ...CONTROL_BASE.reglas, ...c.reglas } };
}
const txt = (v, max) => String(v ?? '').trim().slice(0, max);
export function limpiarControl(b, antes, ahora, falla) {
  const c = controlDe(b), si = v => v === true;
  const an = c.anuncio, z = c.zona, h = c.horario, tx = c.textos;
  const out = { mantenimiento: si(c.mantenimiento), mensaje_mantenimiento: txt(c.mensaje_mantenimiento, 200) };
  for (const k of ['pedir_viajes', 'conectar_pilotos', 'programados', 'google', 'registro_pasajeros', 'registro_pilotos']) out[k] = c[k] !== false;
  const imagen = String(an.imagen || '');
  if (imagen && !(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(imagen) && imagen.length <= 140000)) falla('La imagen del anuncio es muy grande o no es válida.');
  const anuncio = { activo: si(an.activo), para: ['todos', 'pasajero', 'piloto'].includes(an.para) ? an.para : 'todos', titulo: txt(an.titulo, 60), texto: txt(an.texto, 300), imagen };
  if (anuncio.activo && !anuncio.titulo) falla('Escriba el título del anuncio.');
  // si cambia el anuncio, se vuelve a mostrar a todos
  const va = controlDe(antes).anuncio;
  anuncio.id = ['titulo', 'texto', 'imagen', 'para'].some(k => va[k] !== anuncio[k]) || (anuncio.activo && !va.activo) ? ahora : va.id;
  out.anuncio = anuncio;
  const color = txt(tx.color, 7);
  if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) falla('El color no es válido.');
  out.textos = { titulo: txt(tx.titulo, 60), lema: txt(tx.lema, 140), color };
  const lat = Number(z.lat), lng = Number(z.lng), r = Number(z.radio_km);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && r >= 1 && r <= 200)) falla('Revise la zona: el radio va de 1 a 200 km.');
  out.zona = { activa: si(z.activa), lat, lng, radio_km: r };
  const hora = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!hora.test(h.desde) || !hora.test(h.hasta) || h.desde === h.hasta) falla('Revise el horario: las dos horas deben ser distintas.');
  out.horario = { activo: si(h.activo), desde: h.desde, hasta: h.hasta };
  // un panel viejo no manda las reglas: se conservan las guardadas
  const g = b && b.reglas ? c.reglas : controlDe(antes).reglas, ck = Number(g.casco_km);
  if (!(ck >= 0.5 && ck <= 20)) falla('Revise el casco urbano: el radio va de 0.5 a 20 km.');
  if (!hora.test(g.desde) || !hora.test(g.hasta) || g.desde >= g.hasta) falla('Revise la jornada del mototaxi: la hora final debe ser mayor que la inicial.');
  const mk = Number(g.mototaxi_km ?? 15);
  if (!(mk >= 2 && mk <= 200)) falla('Revise la distancia máxima del mototaxi: va de 2 a 200 km.');
  out.reglas = { activo: si(g.activo), lat: Number(g.lat), lng: Number(g.lng), casco_km: ck, mototaxi_km: mk, desde: g.desde, hasta: g.hasta };
  return out;
}
// ¿la hora (Guatemala, UTC-6) está dentro del horario? Admite horarios que pasan de medianoche.
export function enHorario(h, ts) {
  if (!h.activo) return true;
  const x = new Date(ts - 6 * 3600e3).toISOString().slice(11, 16);
  return h.desde < h.hasta ? x >= h.desde && x < h.hasta : x >= h.desde || x < h.hasta;
}
// Devuelve el motivo si ese vehículo no puede atender el viaje, o null. km = función de distancia.
export function reglaVehiculo(r, { tipo, o, d, cuatro, ts }, km) {
  if (!r.activo) return null;
  const jornada = enHorario({ activo: true, desde: r.desde, hasta: r.hasta }, ts);
  if (tipo === 'mototaxi' && !jornada) return `El mototaxi trabaja de ${r.desde} a ${r.hasta}. Elija auto o moto.`;
  if (tipo === 'mototaxi' && km(o.lat, o.lng, d.lat, d.lng) > r.mototaxi_km) return 'Ese destino es muy lejos para mototaxi. Para ir a otro municipio pida auto o moto.';
  const casco = p => km(r.lat, r.lng, p.lat, p.lng) <= r.casco_km;
  if (tipo === 'auto' && jornada && casco(o) && casco(d) && !cuatro) return `De ${r.desde} a ${r.hasta}, en el casco urbano el auto es solo para 4 personas. Elija mototaxi o moto.`;
  return null;
}

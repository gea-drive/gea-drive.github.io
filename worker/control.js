// Pestaña «Control» del panel: encender y apagar funciones, avisos, textos, zona y horario.
// Todo se guarda en ajustes ('control'); sin configurar, la app funciona igual que antes.
export const CONTROL_BASE = {
  mantenimiento: false, mensaje_mantenimiento: '',
  pedir_viajes: true, conectar_pilotos: true, programados: true, google: true, registro_pasajeros: true, registro_pilotos: true,
  anuncio: { activo: false, id: 0, para: 'todos', titulo: '', texto: '', imagen: '' },
  textos: { titulo: '', lema: '', color: '' },
  zona: { activa: false, lat: 14.5372, lng: -91.6776, radio_km: 8 },
  horario: { activo: false, desde: '05:00', hasta: '22:00' }
};
export function controlDe(a) {
  const c = a || {};
  return { ...CONTROL_BASE, ...c, anuncio: { ...CONTROL_BASE.anuncio, ...c.anuncio }, textos: { ...CONTROL_BASE.textos, ...c.textos }, zona: { ...CONTROL_BASE.zona, ...c.zona }, horario: { ...CONTROL_BASE.horario, ...c.horario } };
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
  return out;
}
// ¿la hora (Guatemala, UTC-6) está dentro del horario? Admite horarios que pasan de medianoche.
export function enHorario(h, ts) {
  if (!h.activo) return true;
  const x = new Date(ts - 6 * 3600e3).toISOString().slice(11, 16);
  return h.desde < h.hasta ? x >= h.desde && x < h.hasta : x >= h.desde || x < h.hasta;
}

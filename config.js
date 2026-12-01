// Configuración de GEA Drive. Este es el único archivo que cambia al conectar el servidor.
window.GEA_DRIVE = {
  // Dirección del servidor en Cloudflare (Worker). Vacío = la app muestra "en configuración".
  api: 'https://gea-drive-github-io.geadrive-soporte.workers.dev',
  // Centro inicial del mapa: Retalhuleu, Guatemala.
  centro: [14.5372, -91.6776],
  // Tarifas sugeridas en quetzales (base + por kilómetro, mínimo). El pasajero siempre puede proponer otro precio.
  tarifas: {
    moto:     { base: 8,  km: 2.5, minimo: 8 },
    mototaxi: { base: 8,  km: 3,   minimo: 10 },
    auto:     { base: 15, km: 5,   minimo: 20 }
  },
  // Servicio gratuito para trazar rutas por calles (OSRM). Vacío = línea recta aproximada.
  rutas: 'https://router.project-osrm.org',
  // ID de cliente de Google para "Continuar con Google" (termina en .apps.googleusercontent.com). Vacío = no se muestra.
  google: '1038450021735-96l4atueptk0eh7v7u0pf4blm26e55jj.apps.googleusercontent.com',
  // Número de WhatsApp de soporte de GEA Drive (8 dígitos). Vacío = no se muestra.
  soporte: ''
};

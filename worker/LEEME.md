# Servidor de GEA Drive

- `worker.js`: el servidor (Cloudflare Worker).
- `schema.sql`: tablas de la base de datos D1 `gea-drive` (ya creadas en Cloudflare).
- `wrangler.toml`: configuración para que Cloudflare publique el servidor desde este repositorio.

Secreto obligatorio en Cloudflare: `ADMIN_CLAVE` (clave del panel /admin, mínimo 8 caracteres).
Variables: `ORIGENES` (direcciones permitidas) y `COMISION` (porcentaje, 10 por defecto).

Rutas principales: `/api/registro`, `/api/entrar`, `/api/viajes`, `/api/viaje/actual`, `/api/piloto/*`, `/api/admin/*`.

Aviso a pilotos: 1 km a la redonda del punto de recogida. Excepción: si el viaje sigue sin piloto, cada 2 minutos el radio crece 0.5 km hasta 3 km (constantes AMPLIAR_CADA_MIN, AMPLIAR_KM y RADIO_MAX_KM en worker.js). Lo hace un cron de Cloudflare que corre cada minuto (`[triggers]` en wrangler.toml).

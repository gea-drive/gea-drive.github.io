CREATE TABLE IF NOT EXISTS usuarios (id TEXT PRIMARY KEY, rol TEXT NOT NULL CHECK (rol IN ('pasajero','piloto','admin')), nombre TEXT NOT NULL, telefono TEXT NOT NULL, pin_hash TEXT NOT NULL, pin_sal TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','pendiente','suspendido','rechazado')), tipo TEXT CHECK (tipo IN ('moto','mototaxi','auto')), vehiculo TEXT, placa TEXT, online INTEGER NOT NULL DEFAULT 0, lat REAL, lng REAL, ubic_ts INTEGER, calif_suma INTEGER NOT NULL DEFAULT 0, calif_n INTEGER NOT NULL DEFAULT 0, creado INTEGER NOT NULL, UNIQUE (rol, telefono));
CREATE TABLE IF NOT EXISTS sesiones (token TEXT PRIMARY KEY, usuario_id TEXT NOT NULL REFERENCES usuarios(id), creado INTEGER NOT NULL, expira INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS viajes (id TEXT PRIMARY KEY, pasajero_id TEXT NOT NULL REFERENCES usuarios(id), piloto_id TEXT REFERENCES usuarios(id), tipo TEXT NOT NULL CHECK (tipo IN ('moto','mototaxi','auto')), origen_txt TEXT NOT NULL, origen_lat REAL NOT NULL, origen_lng REAL NOT NULL, destino_txt TEXT NOT NULL, destino_lat REAL NOT NULL, destino_lng REAL NOT NULL, distancia_km REAL, oferta INTEGER NOT NULL, precio_final INTEGER, estado TEXT NOT NULL DEFAULT 'buscando' CHECK (estado IN ('buscando','aceptado','llego','en_viaje','completado','cancelado','sin_piloto')), codigo TEXT NOT NULL, cancelado_por TEXT, creado INTEGER NOT NULL, aceptado_ts INTEGER, llego_ts INTEGER, inicio_ts INTEGER, fin_ts INTEGER, calificacion INTEGER, comentario TEXT);
CREATE TABLE IF NOT EXISTS ofertas (id TEXT PRIMARY KEY, viaje_id TEXT NOT NULL REFERENCES viajes(id), piloto_id TEXT NOT NULL REFERENCES usuarios(id), monto INTEGER NOT NULL, estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','aceptada','rechazada','vencida')), creado INTEGER NOT NULL, UNIQUE (viaje_id, piloto_id));
CREATE TABLE IF NOT EXISTS eventos (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, usuario_id TEXT, viaje_id TEXT, tipo TEXT NOT NULL, detalle TEXT);
CREATE INDEX IF NOT EXISTS ix_viajes_estado ON viajes(estado, creado);
CREATE INDEX IF NOT EXISTS ix_viajes_pas ON viajes(pasajero_id, creado);
CREATE INDEX IF NOT EXISTS ix_viajes_pil ON viajes(piloto_id, creado);
CREATE INDEX IF NOT EXISTS ix_ofertas_viaje ON ofertas(viaje_id);
CREATE INDEX IF NOT EXISTS ix_sesiones_usr ON sesiones(usuario_id);

-- Recorrido de cada viaje (puntos del piloto y del pasajero mientras el viaje está activo)
CREATE TABLE IF NOT EXISTS recorrido (id INTEGER PRIMARY KEY AUTOINCREMENT, viaje_id TEXT NOT NULL REFERENCES viajes(id), quien TEXT NOT NULL CHECK (quien IN ('piloto','pasajero')), estado TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ix_recorrido_viaje ON recorrido(viaje_id, ts);

-- Ajustes editables desde el panel (tarifas, comisión, WhatsApp de soporte)
CREATE TABLE IF NOT EXISTS ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL, ts INTEGER NOT NULL);
-- Pagos de comisión que hacen los pilotos a GEA Drive
CREATE TABLE IF NOT EXISTS pagos (id TEXT PRIMARY KEY, piloto_id TEXT NOT NULL REFERENCES usuarios(id), monto REAL NOT NULL, nota TEXT, anulado INTEGER NOT NULL DEFAULT 0, creado INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ix_pagos_piloto ON pagos(piloto_id, creado);
-- Columnas agregadas en la versión 1.2 (el servidor las crea solo)
-- ALTER TABLE viajes ADD COLUMN comision REAL;
-- ALTER TABLE usuarios ADD COLUMN docs TEXT;
-- ALTER TABLE usuarios ADD COLUMN notas TEXT;

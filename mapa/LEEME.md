# Mapa propio de GEA Drive

Datos del mapa del suroccidente de Guatemala y el corredor a Escuintla y Ciudad de Guatemala (área en `herramientas/region.geojson`), servidos desde este mismo sitio.
La app no usa servidores de mapas, búsqueda ni rutas de terceros.

| Archivo | Para qué | Cómo se hace |
|---|---|---|
| `retalhuleu.pmtiles` | Mapa vectorial (lo dibuja MapLibre) | Recorte del mapa diario de Protomaps con `pmtiles extract` |
| `lugares.json` | Buscador y direcciones: lugares, calles, colonias, aldeas y municipios | `herramientas/mapa.py` |
| `rutas2.bin.gz` | Red de calles para calcular rutas en el teléfono | `herramientas/mapa.py` |

Datos © colaboradores de OpenStreetMap (licencia ODbL), mapa base de Protomaps.

## Actualizar los datos

1. En GitHub: Actions → «Datos del mapa» → Run workflow. Publica el paquete en la versión `mapa-datos`.
2. Descargar `datos-mapa.tar.gz`, correr `python3 herramientas/mapa.py osm.geojsonseq.gz mapa/` y copiar `mapa/retalhuleu.pmtiles`.
3. Subir los archivos y cambiar `?v=` en `mapa.js` para que los teléfonos descarguen la versión nueva.

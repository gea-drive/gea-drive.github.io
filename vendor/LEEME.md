# Librerías del mapa (copias locales)

- `maplibre/` — MapLibre GL JS 6.20.0 (BSD-3-Clause, ver `maplibre/LICENSE.txt`)
- `pmtiles.js` — PMTiles 4.5.0 (BSD-3-Clause, Protomaps)
- `basemaps.js` — @protomaps/basemaps 5.7.2 (BSD-3-Clause, Protomaps)
- `mapa/fonts` — Noto Sans (SIL Open Font License), `mapa/sprites` — íconos del mapa de Protomaps (basemaps-assets)

Se descargan con el proceso «Datos del mapa» de GitHub Actions.

# Reconocimiento facial (copia local)

- `face-api-1.7.15/` — @vladmandic/face-api 1.7.15 (MIT, ver `face-api-1.7.15/LICENSE`), con TensorFlow.js incluido.
  Modelos: `tiny_face_detector` (detectar la cara), `face_landmark_68` (68 puntos: ojos y giro para la prueba en vivo)
  y `face_recognition` (128 rasgos para comparar rostros). Unos 8 MB; se descargan solo al usar el registro facial
  y quedan guardados en el teléfono. Si se cambian, use una carpeta con otra versión (el teléfono no vuelve a bajar la misma dirección).


- `selfie-segmentation-0.1/` — MediaPipe Selfie Segmentation 0.1.1675465747 (Apache-2.0). Recorta la silueta de la persona para dejar fondo blanco en la foto de perfil. Unos 12 MB; solo se descarga al subir una foto de perfil. El archivo `.data` vacío (0 bytes) es normal.

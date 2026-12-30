#!/usr/bin/env python3
"""
Construye los datos propios del mapa de GEA Drive a partir de OpenStreetMap (osm.geojsonseq.gz,
que prepara el proceso «Datos del mapa» en GitHub):

  lugares.json  buscador y direcciones: lugares, calles con nombre, aldeas/colonias y municipios
  rutas.bin.gz  red de calles para calcular rutas dentro del teléfono (sin servicios externos)

Uso: python3 herramientas/mapa.py osm.geojsonseq.gz carpeta_de_salida
"""
import collections
import gzip
import json
import math
import struct
import sys
import unicodedata

LNG0, LAT0 = -92.25, 14.05
# suroccidente y el corredor a Escuintla y Ciudad de Guatemala (igual que herramientas/region.geojson)
ZONAS = [(-92.25, 14.05, -91.00, 15.35), (-91.00, 14.20, -90.38, 14.75)]
ESC = 3e-5     # 1 unidad = 0.00003° (~3.3 m); cabe hasta 1.96° en enteros de 16 bits

# velocidad típica (km/h) de una moto o mototaxi según el tipo de vía
VELOCIDAD = {
    'motorway': 70, 'trunk': 60, 'primary': 50, 'secondary': 45, 'tertiary': 40,
    'motorway_link': 40, 'trunk_link': 40, 'primary_link': 35, 'secondary_link': 35, 'tertiary_link': 30,
    'unclassified': 35, 'residential': 25, 'living_street': 15, 'service': 15, 'road': 25, 'track': 15,
}

LUGAR = {'city': 'Ciudad', 'town': 'Municipio', 'village': 'Aldea', 'hamlet': 'Caserío', 'neighbourhood': 'Colonia',
         'suburb': 'Zona', 'quarter': 'Barrio', 'farm': 'Finca', 'isolated_dwelling': 'Lugar', 'locality': 'Paraje',
         'square': 'Plaza'}
AMENITY = {'restaurant': 'Restaurante', 'fast_food': 'Comida rápida', 'cafe': 'Cafetería', 'bank': 'Banco', 'atm': 'Cajero',
           'pharmacy': 'Farmacia', 'hospital': 'Hospital', 'clinic': 'Clínica', 'doctors': 'Clínica', 'dentist': 'Dentista',
           'school': 'Escuela', 'college': 'Colegio', 'university': 'Universidad', 'kindergarten': 'Párvulos',
           'place_of_worship': 'Iglesia', 'fuel': 'Gasolinera', 'police': 'Policía', 'fire_station': 'Bomberos',
           'townhall': 'Municipalidad', 'marketplace': 'Mercado', 'bus_station': 'Terminal de buses', 'post_office': 'Correos',
           'bar': 'Bar', 'pub': 'Bar', 'nightclub': 'Discoteca', 'library': 'Biblioteca', 'cinema': 'Cine', 'theatre': 'Teatro',
           'parking': 'Parqueo', 'car_wash': 'Car wash', 'veterinary': 'Veterinaria', 'courthouse': 'Juzgado',
           'community_centre': 'Salón comunal', 'social_facility': 'Asistencia social', 'public_building': 'Edificio público',
           'ice_cream': 'Heladería', 'food_court': 'Comedor', 'car_rental': 'Alquiler de autos', 'bus_stop': 'Parada de bus',
           'taxi': 'Parada de taxis', 'events_venue': 'Salón de eventos', 'money_transfer': 'Remesas', 'internet_cafe': 'Café internet'}
TIENDA = {'supermarket': 'Supermercado', 'convenience': 'Tienda', 'chemist': 'Farmacia', 'hardware': 'Ferretería',
          'clothes': 'Ropa', 'shoes': 'Zapatería', 'bakery': 'Panadería', 'butcher': 'Carnicería', 'electronics': 'Electrónica',
          'mobile_phone': 'Celulares', 'car_repair': 'Taller', 'car': 'Venta de autos', 'motorcycle': 'Motos',
          'car_parts': 'Repuestos', 'tyres': 'Llantas', 'furniture': 'Muebles', 'beauty': 'Salón de belleza',
          'hairdresser': 'Barbería', 'optician': 'Óptica', 'department_store': 'Almacén', 'mall': 'Centro comercial',
          'variety_store': 'Variedades', 'books': 'Librería', 'stationery': 'Librería', 'agrarian': 'Agroservicio',
          'jewelry': 'Joyería', 'appliance': 'Electrodomésticos', 'gift': 'Regalos', 'doityourself': 'Ferretería',
          'pastry': 'Pastelería', 'greengrocer': 'Verdulería', 'laundry': 'Lavandería', 'copyshop': 'Fotocopias',
          'computer': 'Computación', 'toys': 'Juguetería', 'sports': 'Deportes', 'tailor': 'Sastrería'}
TURISMO = {'hotel': 'Hotel', 'motel': 'Motel', 'guest_house': 'Hospedaje', 'hostel': 'Hostal', 'attraction': 'Atracción',
           'museum': 'Museo', 'theme_park': 'Parque de diversiones', 'viewpoint': 'Mirador', 'zoo': 'Zoológico',
           'camp_site': 'Campamento', 'information': 'Información', 'apartment': 'Apartamentos', 'resort': 'Centro turístico'}
RECREO = {'park': 'Parque', 'stadium': 'Estadio', 'sports_centre': 'Centro deportivo', 'pitch': 'Cancha',
          'water_park': 'Parque acuático', 'swimming_pool': 'Piscina', 'playground': 'Juegos', 'garden': 'Jardín',
          'fitness_centre': 'Gimnasio', 'resort': 'Centro turístico', 'marina': 'Muelle', 'track': 'Pista'}
EDIFICIO = {'church': 'Iglesia', 'school': 'Escuela', 'hospital': 'Hospital', 'commercial': 'Comercio', 'retail': 'Comercio',
            'government': 'Gobierno', 'public': 'Edificio público', 'hotel': 'Hotel', 'warehouse': 'Bodega',
            'industrial': 'Industria', 'university': 'Universidad', 'house': 'Casa', 'residential': 'Residencial',
            'apartments': 'Apartamentos', 'office': 'Oficinas', 'chapel': 'Capilla', 'cathedral': 'Catedral',
            'supermarket': 'Supermercado', 'kindergarten': 'Párvulos', 'stadium': 'Estadio', 'hangar': 'Hangar'}
USO_SUELO = {'residential': 'Residencial', 'industrial': 'Industria', 'commercial': 'Comercio', 'retail': 'Comercio',
             'farmyard': 'Finca', 'farmland': 'Finca', 'orchard': 'Finca', 'cemetery': 'Cementerio', 'military': 'Zona militar'}
# importancia para ordenar resultados del buscador (más alto primero)
PESO = {'Ciudad': 9, 'Municipio': 8, 'Aldea': 6, 'Hospital': 6, 'Parque de diversiones': 7, 'Parque acuático': 7,
        'Aeropuerto': 6, 'Mercado': 6, 'Terminal de buses': 6, 'Municipalidad': 6, 'Centro comercial': 6, 'Colonia': 5,
        'Residencial': 5, 'Zona': 5, 'Barrio': 5, 'Caserío': 4, 'Supermercado': 5, 'Hotel': 5, 'Estadio': 5, 'Universidad': 5,
        'Parque': 5, 'Banco': 4, 'Gasolinera': 4, 'Escuela': 4, 'Colegio': 4, 'Iglesia': 4, 'Calle': 3, 'Finca': 3}


def normal(s):
    s = unicodedata.normalize('NFD', s.lower())
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return ' '.join(''.join(c if c.isalnum() else ' ' for c in s).split())


def dentro(lng, lat):
    return any(a <= lng <= c and b <= lat <= d for a, b, c, d in ZONAS)


def metros(a, b):
    """distancia aproximada en metros entre dos puntos [lng, lat]"""
    x = (b[0] - a[0]) * 111320 * math.cos(math.radians((a[1] + b[1]) / 2))
    y = (b[1] - a[1]) * 110574
    return math.hypot(x, y)


def simplificar(pts, tol):
    """Douglas-Peucker en metros (conserva los extremos)"""
    if len(pts) < 3:
        return pts
    lat0 = math.radians(pts[0][1])
    xy = [((p[0] - pts[0][0]) * 111320 * math.cos(lat0), (p[1] - pts[0][1]) * 110574) for p in pts]
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    pila = [(0, len(pts) - 1)]
    while pila:
        i, j = pila.pop()
        ax, ay = xy[i]; bx, by = xy[j]
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy
        mejor, k = -1, -1
        for m in range(i + 1, j):
            px, py = xy[m]
            if L2 == 0:
                d = math.hypot(px - ax, py - ay)
            else:
                t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L2))
                d = math.hypot(px - (ax + t * dx), py - (ay + t * dy))
            if d > mejor:
                mejor, k = d, m
        if mejor > tol:
            keep[k] = True
            pila += [(i, k), (k, j)]
    return [p for p, q in zip(pts, keep) if q]


def centro(g):
    t = g['type']
    if t == 'Point':
        return g['coordinates']
    if t == 'LineString':
        c = g['coordinates']
        return c[len(c) // 2]
    if t in ('Polygon', 'MultiPolygon'):
        anillos = [g['coordinates'][0]] if t == 'Polygon' else [p[0] for p in g['coordinates']]
        anillo = max(anillos, key=len)
        return [sum(p[0] for p in anillo) / len(anillo), sum(p[1] for p in anillo) / len(anillo)]
    return None


def tipo_de(p):
    if 'place' in p:
        return LUGAR.get(p['place'])
    if p.get('aeroway') == 'aerodrome':
        return 'Aeropuerto'
    for clave, tabla, defecto in (('amenity', AMENITY, None), ('shop', TIENDA, 'Tienda'), ('tourism', TURISMO, 'Turismo'),
                                  ('leisure', RECREO, 'Recreación'), ('healthcare', {}, 'Salud'), ('office', {}, 'Oficina'),
                                  ('historic', {}, 'Sitio histórico'), ('craft', {}, 'Taller')):
        if clave in p:
            return tabla.get(p[clave], defecto)
    if p.get('natural') == 'beach':
        return 'Playa'
    if 'landuse' in p:
        return USO_SUELO.get(p['landuse'])
    if 'building' in p:
        return EDIFICIO.get(p['building'], 'Edificio')
    return None


def main():
    entrada, salida = sys.argv[1], sys.argv[2].rstrip('/')
    lugares, municipios, calles_seg, vias = [], [], [], []
    with gzip.open(entrada, 'rt', encoding='utf-8') as f:
        for linea in f:
            linea = linea.strip().lstrip('\x1e')
            if not linea:
                continue
            x = json.loads(linea)
            p, g = x['properties'], x['geometry']
            nombre = (p.get('name') or '').strip()
            if p.get('boundary') == 'administrative' and p.get('admin_level') == '6' and nombre and g['type'] == 'MultiPolygon':
                anillos = [simplificar(pol[0], 40) for pol in g['coordinates']]
                municipios.append({'n': nombre, 'p': [[[round(c[0], 5), round(c[1], 5)] for c in a] for a in anillos if len(a) > 3]})
                continue
            if 'highway' in p and g['type'] == 'LineString':
                hw = p['highway']
                c = [q for q in g['coordinates']]
                if hw in VELOCIDAD and p.get('access') not in ('private', 'no') and p.get('motor_vehicle') != 'no' \
                        and p.get('motorcycle') != 'no' and p.get('service') not in ('parking_aisle', 'driveway', 'drive-through'):
                    ow = p.get('oneway')
                    sentido = 1 if ow in ('yes', '1', 'true') or p.get('junction') in ('roundabout', 'circular') else -1 if ow == '-1' else 0
                    # solo las partes dentro del área del mapa (algunas vías siguen más allá)
                    tramo = []
                    for q in c + [None]:
                        if q is not None and dentro(q[0], q[1]):
                            tramo.append(q); continue
                        if len(tramo) >= 2:
                            vias.append((tramo, VELOCIDAD[hw], sentido))
                        tramo = []
                if nombre and hw not in ('footway', 'path', 'steps', 'bridleway', 'cycleway'):
                    calles_seg.append((nombre, simplificar(c, 6), hw))
                continue
            if not nombre or p.get('waterway') or p.get('natural') in ('water', 'wood', 'peak') or p.get('boundary'):
                continue
            t = tipo_de(p)
            if not t:
                continue
            c = centro(g)
            if not c or not dentro(c[0], c[1]):
                continue
            if t in ('Casa',) or (p.get('place') == 'city_block'):
                continue
            lugares.append([nombre, t, round(c[1], 5), round(c[0], 5)])

    # municipio de cada punto: polígono que lo contiene o, si no, la cabecera más cercana
    def en_poligono(lng, lat, anillo):
        dentro_ = False
        j = len(anillo) - 1
        for i in range(len(anillo)):
            xi, yi = anillo[i]; xj, yj = anillo[j]
            if (yi > lat) != (yj > lat) and lng < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi:
                dentro_ = not dentro_
            j = i
        return dentro_
    cabeceras = [l for l in lugares if l[1] in ('Ciudad', 'Municipio')]

    def municipio(lat, lng):
        for m in municipios:
            if any(en_poligono(lng, lat, a) for a in m['p']):
                return m['n']
        if cabeceras:
            c = min(cabeceras, key=lambda l: metros([lng, lat], [l[3], l[2]]))
            return c[0]
        return 'Retalhuleu'

    # calles con nombre: un punto por calle y municipio (para buscar) y sus tramos (para dar direcciones)
    nombres_calle = {}
    calles_idx = []
    tramos = []
    por_calle = collections.defaultdict(list)
    for nombre, pts, hw in calles_seg:
        dentro_bbox = [q for q in pts if dentro(q[0], q[1])]
        if len(dentro_bbox) < 2:
            continue
        mid = pts[len(pts) // 2]
        por_calle[(normal(nombre), municipio(mid[1], mid[0]))].append((nombre, pts))
        if nombre not in nombres_calle:
            nombres_calle[nombre] = len(calles_idx); calles_idx.append(nombre)
        tramos.append([nombres_calle[nombre]] + [v for q in pts for v in (round((q[0] - LNG0) / ESC), round((q[1] - LAT0) / ESC))])
    for (_, muni), grupo in por_calle.items():
        nombre, pts = max(grupo, key=lambda g: sum(metros(g[1][i], g[1][i + 1]) for i in range(len(g[1]) - 1)))
        mid = pts[len(pts) // 2]
        lugares.append([nombre, 'Calle', round(mid[1], 5), round(mid[0], 5)])

    # quitar repetidos (mismo nombre y tipo a menos de 80 m)
    vistos, unicos = {}, []
    for l in lugares:
        k = (normal(l[0]), l[1])
        if any(metros([l[3], l[2]], [u[3], u[2]]) < 80 for u in vistos.get(k, [])):
            continue
        vistos.setdefault(k, []).append(l); unicos.append(l)
    tipos = sorted({l[1] for l in unicos})
    munis = sorted({municipio(l[2], l[3]) for l in unicos})
    salida_lugares = [[l[0], tipos.index(l[1]), l[2], l[3], munis.index(municipio(l[2], l[3]))] for l in unicos]
    salida_lugares.sort(key=lambda l: -PESO.get(tipos[l[1]], 2))
    datos = {
        'v': 1, 'origen': [LNG0, LAT0], 'esc': ESC, 'tipos': tipos, 'pesos': [PESO.get(t, 2) for t in tipos], 'munis': munis,
        'lugares': salida_lugares, 'calles': calles_idx, 'tramos': tramos,
        'municipios': [{'n': m['n'], 'p': [[v for q in a for v in (round((q[0] - LNG0) / ESC), round((q[1] - LAT0) / ESC))] for a in m['p']]} for m in municipios],
    }
    with open(salida + '/lugares.json', 'w', encoding='utf-8') as f:
        json.dump(datos, f, ensure_ascii=False, separators=(',', ':'))

    # ---------- red de calles ----------
    uso = collections.Counter()
    for c, _, _ in vias:
        for i, q in enumerate(c):
            uso[(q[0], q[1])] += 2 if i in (0, len(c) - 1) else 1
    vert = {}
    vx, vy = [], []
    def vid(q):
        k = (q[0], q[1])
        if k not in vert:
            vert[k] = len(vx)
            vx.append(round((q[0] - LNG0) / ESC)); vy.append(round((q[1] - LAT0) / ESC))
        return vert[k]
    ea, eb, ed, et, ef, geo_off, geo = [], [], [], [], [], [0], []
    for c, vel, sentido in vias:
        tramo = [c[0]]
        for q in c[1:]:
            tramo.append(q)
            if uso[(q[0], q[1])] >= 2 or q is c[-1]:
                a, b = vid(tramo[0]), vid(tramo[-1])
                largo = sum(metros(tramo[i], tramo[i + 1]) for i in range(len(tramo) - 1))
                if a != b and largo > 0:
                    ea.append(a); eb.append(b)
                    ed.append(min(65535, round(largo)))
                    et.append(min(65535, max(1, round(largo / (vel / 3.6) * 10))))   # décimas de segundo
                    ef.append(1 if sentido == 1 else 2 if sentido == -1 else 3)     # bit0 a→b, bit1 b→a
                    interior = simplificar(tramo, 2.5)[1:-1]
                    for r in interior:
                        geo += [round((r[0] - LNG0) / ESC), round((r[1] - LAT0) / ESC)]
                    geo_off.append(len(geo) // 2)
                tramo = [q]
    V, E = len(vx), len(ea)
    ady = [[] for _ in range(V)]
    for i in range(E):
        if ef[i] & 1: ady[ea[i]].append(i)
        if ef[i] & 2: ady[eb[i]].append(i)
    off, lista = [0], []
    for v in range(V):
        lista += ady[v]; off.append(len(lista))
    ancho = 'H' if E < 65536 else 'I'
    def bloque(fmt, valores):
        b = struct.pack('<%d%s' % (len(valores), fmt), *valores)
        return b + b'\0' * (-len(b) % 4)
    cab = struct.pack('<4sIIIIIIdd', b'GEAR', 1, V, E, len(geo) // 2, len(lista), 1 if ancho == 'I' else 0, LNG0, LAT0)
    cuerpo = cab + b'\0' * (-len(cab) % 8)
    for fmt, vals in (('H', vx), ('H', vy), ('I', ea), ('I', eb), ('H', ed), ('H', et), ('B', ef), ('I', off), (ancho, lista), ('I', geo_off), ('H', geo)):
        cuerpo += bloque(fmt, vals)
    with gzip.open(salida + '/rutas2.bin.gz', 'wb', compresslevel=9) as f:
        f.write(cuerpo)
    print('lugares', len(salida_lugares), 'tipos', len(tipos), 'municipios', len(municipios), 'calles', len(calles_idx), 'tramos', len(tramos))
    print('red: vértices', V, 'tramos', E, 'puntos de forma', len(geo) // 2, 'adyacencias', len(lista), 'bytes', len(cuerpo))


if __name__ == '__main__':
    main()

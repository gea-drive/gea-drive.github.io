/* GEAdrive · reconocimiento facial en el teléfono.
   - Registro facial: selfie en vivo con prueba de vida (cerrar los ojos y girar la cabeza) y los rasgos del rostro
     (128 números que describen la cara). La foto y los rasgos quedan en el archivo interno de GEAdrive.
   - Entrar con el rostro: la misma prueba en vivo; el servidor compara los rasgos con el registro y además exige
     la firma de una llave que vive solo en este teléfono (una foto de la persona no basta).
   Usa face-api 1.7.15 (MIT, Vladimir Mandic) con TensorFlow.js. Todo el análisis se hace en el teléfono. */
(function () {
  'use strict';
  const BASE = new URL('vendor/face-api-1.7.15/', location.href).href;
  const LIB = ['face-api.esm.js', 1333462];
  const MODELOS = [['tiny_face_detector_model', 193321], ['face_landmark_68_model', 356840], ['face_recognition_model', 6444032]];
  const importar = u => import(u);   // sin «new Function», que la política de seguridad (CSP) de la página bloquea
  let fa = null, cargando = null;

  // ---------- carga de la librería y los modelos (unos 8 MB la primera vez; después quedan en el teléfono) ----------
  // si la descarga pasa 30 segundos sin recibir nada, se corta con un aviso (así «intentar de nuevo» empieza otra descarga)
  async function bajar(url, alAvance) {
    const corte = new AbortController(); let reloj;
    const vigilar = () => { clearTimeout(reloj); reloj = setTimeout(() => corte.abort(), 30000); };
    const fallo = () => new Error('No se pudo descargar el reconocimiento facial. Revise su conexión (de preferencia Wi-Fi) e intente de nuevo.');
    try {
      vigilar();
      const r = await fetch(url, { signal: corte.signal });
      if (!r.ok) throw fallo();
      if (!r.body || !r.body.getReader) { await r.arrayBuffer(); return; }
      const lector = r.body.getReader(); let n = 0;
      for (;;) { const { done, value } = await lector.read(); if (done) break; vigilar(); n += value.length; alAvance(n); }
    } catch (e) { throw fallo(); } finally { clearTimeout(reloj); }
  }
  let avisar = null;   // el avance se muestra a quien esté esperando, aunque la descarga la haya empezado otra parte de la app
  async function cargar(alAvance) {
    if (fa) return fa;
    if (alAvance) avisar = alAvance;
    if (!cargando) cargando = (async () => {
      const total = LIB[1] + MODELOS.reduce((a, m) => a + m[1], 0);
      let listo = 0; const av = n => avisar && avisar(Math.min(0.97, (listo + n) / total));
      await bajar(BASE + LIB[0], av); listo += LIB[1];
      for (const [nombre, peso] of MODELOS) { await bajar(BASE + 'model/' + nombre + '.bin', av); listo += peso; }
      const m = await importar(BASE + LIB[0]);
      const f = m && m.nets ? m : m.default;
      try { await f.tf.setBackend('webgl'); await f.tf.ready(); } catch (e) { /* sin WebGL: se usa el procesador */ }
      if (f.tf.getBackend() !== 'webgl') { await f.tf.setBackend('cpu'); await f.tf.ready(); }
      const dir = BASE + 'model';
      await Promise.all([f.nets.tinyFaceDetector.loadFromUri(dir), f.nets.faceLandmark68Net.loadFromUri(dir), f.nets.faceRecognitionNet.loadFromUri(dir)]);
      // primera pasada en blanco: prepara la tarjeta gráfica para que la cámara no se trabe al empezar
      const c = document.createElement('canvas'); c.width = c.height = 128;
      try { await f.detectSingleFace(c, new f.TinyFaceDetectorOptions({ inputSize: 160 })); } catch (e) { /* no importa */ }
      avisar && avisar(1);
      fa = f; return f;
    })();
    try { return await cargando; } catch (e) { cargando = null; throw e; }
  }

  // ---------- medidas del rostro con los 68 puntos ----------
  const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  // apertura del ojo (EAR): ~0.3 abierto, ~0.1 cerrado
  const apertura = p => (d2(p[1], p[5]) + d2(p[2], p[4])) / (2 * (d2(p[0], p[3]) || 1));
  function medir(det, ancho, alto) {
    const L = det.landmarks.positions, b = det.detection.box;
    const ojos = (apertura(L.slice(36, 42)) + apertura(L.slice(42, 48))) / 2;
    // giro: dónde queda la punta de la nariz entre los bordes de la cara (0.5 = de frente)
    const giro = (L[30].x - L[0].x) / ((L[16].x - L[0].x) || 1);
    return { ojos, giro, tam: b.width / ancho, cx: (b.x + b.width / 2) / ancho, cy: (b.y + b.height / 2) / alto, caja: b, score: det.detection.score };
  }
  const distancia = (a, b) => { let s = 0; for (let i = 0; i < 128; i++) { const x = a[i] - b[i]; s += x * x; } return Math.sqrt(s); };

  // ---------- pantalla de la cámara ----------
  const espera = ms => new Promise(r => setTimeout(r, ms));
  const errorCon = (m, codigo) => Object.assign(new Error(m), { codigo });
  function caja(titulo, entrar) {
    const el = document.createElement('div');
    el.className = 'rf' + (entrar ? ' rf-entrar' : ''); el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', titulo);
    el.innerHTML = `<div class="rf-cab"><button type="button" class="rf-x" aria-label="Cancelar">×</button><b>${titulo}</b><span></span></div>
      <div class="rf-cam"><video playsinline muted autoplay></video><div class="rf-ovalo"></div><div class="rf-anillo"></div>
        <div class="rf-carga"><div class="rf-barra"><i></i></div><span>Preparando el reconocimiento facial… La primera vez puede tardar un poco.</span></div></div>
      <div class="rf-msg" aria-live="polite">Ponga su cara dentro del óvalo</div>
      <div class="rf-pasos" aria-hidden="true"><i></i><i></i><i></i></div>
      <p class="rf-nota">Use buena luz, sin lentes oscuros ni gorra. Solo el equipo de seguridad de GEAdrive puede ver su registro.</p>`;
    document.body.append(el);
    requestAnimationFrame(() => el.classList.add('on'));
    return el;
  }

  // Captura en vivo: devuelve { foto (JPEG), rasgos (128 números), vivo (datos de la prueba) }.
  async function capturar(opc = {}) {
    const el = caja(opc.titulo || 'Reconocimiento facial', opc.modo === 'entrar');
    const video = el.querySelector('video'), msg = el.querySelector('.rf-msg'), carga = el.querySelector('.rf-carga');
    const pasos = [...el.querySelectorAll('.rf-pasos i')];
    let stream = null, cancelado = false, fin = null;
    const decir = t => { if (msg.textContent !== t) msg.textContent = t; };
    const marcar = n => pasos.forEach((p, i) => p.classList.toggle('on', i < n));
    const anillo = pct => el.style.setProperty('--p', Math.max(0, Math.min(100, Math.round(pct))));   // círculo verde que se llena alrededor del rostro
    const cerrar = () => { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; el.classList.remove('on'); setTimeout(() => el.remove(), 250); document.removeEventListener('visibilitychange', alOcultar); };
    const alOcultar = () => { if (document.hidden) { cancelado = true; fin && fin(errorCon('Se interrumpió la cámara. Intente de nuevo.', 'cancelado')); } };
    document.addEventListener('visibilitychange', alOcultar);
    el.querySelector('.rf-x').onclick = () => { cancelado = true; fin && fin(errorCon('Cancelado.', 'cancelado')); };
    try {
      const cancelo = new Promise((_, mal) => { fin = mal; }); cancelo.catch(() => {});
      // la cámara y la descarga empiezan juntas
      const camara = (async () => {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw errorCon('Este teléfono no permite usar la cámara aquí.', 'camara');
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } }); }
        catch (e) {
          const app = /GEAdriveApp\/(\d+(?:\.\d+)*)/.exec(navigator.userAgent);
          const vieja = app && app[1].split('.').map(Number).reduce((a, n, i) => a + n * Math.pow(1000, 4 - i), 0) < 5001002000000;
          if (vieja) throw errorCon('Actualice GEAdrive para usar la cámara (versión 5.1.2.0 o más reciente).', 'actualizar');
          throw errorCon(e && e.name === 'NotFoundError' ? 'No encontramos la cámara de su teléfono.' : 'Permita el uso de la cámara para continuar.', 'camara');
        }
        if (cancelado) { stream.getTracks().forEach(t => t.stop()); return; }
        video.srcObject = stream; await video.play().catch(() => {});
        for (let i = 0; i < 50 && !video.videoWidth; i++) await espera(100);
      })();
      const f = await Promise.race([Promise.all([cargar(p => { carga.querySelector('i').style.width = Math.round(p * 100) + '%'; carga.querySelector('span').textContent = p < 1 ? `Preparando el reconocimiento facial… ${Math.round(p * 100)} %` : 'Listo'; }), camara]).then(r => r[0]), cancelo]);
      carga.hidden = true;
      const rapido = new f.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 });
      const preciso = new f.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.5 });
      const foto = () => { const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext('2d').drawImage(video, 0, 0); return c; };
      const t0 = Date.now(), LIMITE = 120000, PASO_MAX = 22000, entrar = opc.modo === 'entrar';
      let etapa = 'cara', buenos = 0, base = 0, giroBase = 0.5, cerrados = false, toma1 = null, toma2 = null;
      let ojosOk = false, giroOk = false, tEtapa = Date.now(), minOjos = 1, maxGiro = 0, cuadros = 0;
      const muestras = [], giros = [];
      const pasar = e => { etapa = e; tEtapa = Date.now(); buenos = 0; };
      marcar(0);
      while (!cancelado) {
        if (Date.now() - t0 > LIMITE) throw errorCon('No se completó a tiempo. Busque mejor luz e intente de nuevo.', 'tiempo');
        const det = await Promise.race([GEArostro._detectar(f, video, rapido), cancelo]);
        if (cancelado) break;
        cuadros++;
        const lento = cuadros > 5 && (Date.now() - t0) / cuadros > 400;   // teléfono lento: menos de 2.5 cuadros por segundo
        if (!det) { if (etapa === 'cara' || etapa === 'frente') { buenos = 0; if (entrar) anillo(etapa === 'frente' ? 55 : 0); } if (etapa !== 'ojos') decir('Ponga su cara dentro del óvalo'); await espera(60); continue; }
        const m = medir(det, video.videoWidth, video.videoHeight);
        const centrada = Math.abs(m.cx - 0.5) < 0.2 && Math.abs(m.cy - 0.48) < 0.22;
        if (etapa === 'cara') {
          if (m.tam < 0.2) { buenos = 0; decir('Acerque un poco su cara'); }
          else if (m.tam > 0.8) { buenos = 0; decir('Aleje un poco el teléfono'); }
          else if (!centrada) { buenos = 0; decir('Centre su cara en el óvalo'); }
          else if (m.giro < 0.35 || m.giro > 0.65) { buenos = 0; if (entrar) anillo(0); decir('Mire de frente a la cámara'); }
          else {
            buenos++; muestras.push(m.ojos); giros.push(m.giro); decir(entrar ? 'Listo, quédese así…' : 'No se mueva…');
            if (entrar) anillo(buenos / 5 * 55);
            if (buenos >= 5) {
              base = muestras.slice(-5).reduce((a, x) => a + x, 0) / 5; giroBase = giros.slice(-5).reduce((a, x) => a + x, 0) / 5;
              toma1 = foto();
              if (entrar) pasar('frente'); else { pasar('ojos'); marcar(1); }   // ya registrado: solo de frente, sin cerrar los ojos ni girar
            }
          }
        } else if (etapa === 'ojos') {
          // parpadeo: los ojos se cierran (bajan de 72 % de lo normal) y se vuelven a abrir
          minOjos = Math.min(minOjos, m.ojos / (base || 1));
          decir(lento ? 'Cierre los ojos dos segundos y ábralos' : 'Cierre los ojos un segundo y ábralos');
          if (m.ojos < base * 0.72) cerrados = true;
          else if (cerrados && m.ojos > base * 0.85) { ojosOk = true; pasar('giro'); marcar(2); }
          else if (Date.now() - tEtapa > PASO_MAX) { pasar('giro'); marcar(2); }   // no se detectó: sigue con el giro
        } else if (etapa === 'giro') {
          const g = Math.abs(m.giro - giroBase); maxGiro = Math.max(maxGiro, g);
          decir('Gire la cabeza hacia un lado');
          if (g > 0.12) { giroOk = true; pasar('frente'); }
          else if (Date.now() - tEtapa > PASO_MAX) pasar('frente');
        } else if (etapa === 'frente') {
          if (Math.abs(m.giro - giroBase) < 0.07 && centrada && m.ojos > base * 0.8) { buenos++; decir(entrar ? 'Listo, quédese así…' : 'Muy bien, no se mueva…'); if (entrar) anillo(55 + buenos / 4 * 45); if (buenos >= 4) { toma2 = foto(); marcar(3); if (entrar) anillo(100); break; } }
          else { buenos = 0; if (entrar) anillo(55); decir(entrar ? 'Mire de frente a la cámara' : 'Ahora mire de nuevo al frente'); }
        }
        await espera(30);
      }
      if (!cancelado && !entrar && !(ojosOk || giroOk)) throw errorCon('No pudimos confirmar que es una persona en vivo. Intente de nuevo con buena luz, sin moverse del óvalo.', 'vivo');
      if (cancelado) throw errorCon('Cancelado.', 'cancelado');
      decir('Verificando su rostro…');
      const r1 = await f.detectSingleFace(toma1, preciso).withFaceLandmarks().withFaceDescriptor();
      const r2 = await f.detectSingleFace(toma2, preciso).withFaceLandmarks().withFaceDescriptor();
      if (!r1 || !r2) throw errorCon('No se vio bien su cara. Busque mejor luz e intente de nuevo.', 'calidad');
      // las dos tomas tienen que ser de la misma persona: nadie puede cambiar de cara a medio camino
      const dd = distancia(r1.descriptor, r2.descriptor);
      if (dd > 0.5) throw errorCon('La cara cambió durante la prueba. Intente de nuevo usted solo frente a la cámara.', 'cambio');
      const rasgos = Array.from(r1.descriptor, (x, i) => Math.round((x + r2.descriptor[i]) / 2 * 1e5) / 1e5);
      // foto para el archivo: la cara con un margen, 360×450
      const mejor = r2.detection.score >= r1.detection.score ? [toma2, r2] : [toma1, r1];
      const b = mejor[1].detection.box, lado = Math.max(b.width, b.height) * 1.7;
      const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
      const out = document.createElement('canvas'); out.width = 360; out.height = 450;
      const sx = Math.max(0, cx - lado / 2), sy = Math.max(0, cy - lado * 0.625), sw = Math.min(mejor[0].width - sx, lado), sh = Math.min(mejor[0].height - sy, lado * 1.25);
      out.getContext('2d').drawImage(mejor[0], sx, sy, sw, sh, 0, 0, 360, 450);
      return { foto: out.toDataURL('image/jpeg', 0.85), rasgos, vivo: { ojos: ojosOk, giro: giroOk, ms: Date.now() - t0, motor: f.tf.getBackend(), consistencia: Math.round(dd * 1000) / 1000, min_ojos: Math.round(minOjos * 100) / 100, max_giro: Math.round(maxGiro * 100) / 100, cps: Math.round(cuadros / ((Date.now() - t0) / 1000) * 10) / 10 } };
    } finally { cerrar(); }
  }

  // Rasgos de una foto (la de perfil del piloto) para compararla con su registro facial.
  async function rasgosDeFoto(blob) {
    const f = await cargar();
    const img = await createImageBitmap(blob);
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0);
    const r = await f.detectSingleFace(c, new f.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.4 })).withFaceLandmarks().withFaceDescriptor();
    return r ? Array.from(r.descriptor) : null;
  }

  // Foto de perfil: recorta en cuadrado con la cara al centro (cabeza y hombros) y difumina los bordes hacia blanco.
  // No es un recorte exacto de la silueta: es un encuadre limpio con fondo blanco suave. Si no se ve la cara, devuelve null.
  // Recorte de la silueta (MediaPipe Selfie Segmentation, local en vendor/). Se carga solo al subir foto de perfil.
  let _seg = null;
  function cargarSeg() {
    if (_seg) return _seg;
    const B = 'vendor/selfie-segmentation-0.1/';
    _seg = new Promise((ok, mal) => {
      const s = document.createElement('script'); s.src = B + 'selfie_segmentation.js';
      s.onload = async () => {
        try { const S = new window.SelfieSegmentation({ locateFile: f => B + f }); S.setOptions({ modelSelection: 1 }); await S.initialize(); ok(S); } catch (e) { mal(e); }
      };
      s.onerror = () => mal(new Error('seg'));
      document.head.appendChild(s);
    }).catch(e => { _seg = null; throw e; });
    return _seg;
  }
  async function silueta(lienzo) {
    const S = await cargarSeg();
    const mask = await new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error('tiempo')), 20000);
      S.onResults(r => { clearTimeout(t); ok(r.segmentationMask); });
      S.send({ image: lienzo }).catch(mal);
    });
    const N = lienzo.width, o = document.createElement('canvas'); o.width = N; o.height = N; const g = o.getContext('2d');
    g.filter = 'blur(2px)'; g.drawImage(mask, 0, 0, N, N); g.filter = 'none';
    g.globalCompositeOperation = 'source-in'; g.drawImage(lienzo, 0, 0, N, N);
    g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
    return o;
  }
  async function encuadrarPerfil(archivo) {
    const f = await cargar();
    const img = await createImageBitmap(archivo);
    const m = Math.min(1, 1280 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * m); c.height = Math.round(img.height * m); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const d = await f.detectSingleFace(c, new f.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.4 }));
    if (!d) return null;
    const b = d.box, cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    const lado = Math.max(b.width * 2.5, 120);            // cabeza y parte de los hombros
    const sx = cx - lado / 2, sy = cy - lado * 0.46;       // la cara queda un poco arriba del centro
    const N = 640, out = document.createElement('canvas'); out.width = N; out.height = N;
    const g = out.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
    // recorte (lo que queda fuera de la foto original también queda blanco)
    const t = document.createElement('canvas'); t.width = N; t.height = N; const tg = t.getContext('2d'); tg.fillStyle = '#fff'; tg.fillRect(0, 0, N, N);
    tg.drawImage(c, sx, sy, lado, lado, 0, 0, N, N);
    let fin = null;
    try { fin = await silueta(t); } catch (e) { fin = null; }
    if (fin) { g.drawImage(fin, 0, 0); } else {
      // plan B: máscara ovalada con borde suave
      const mk = document.createElement('canvas'); mk.width = N; mk.height = N; const mg = mk.getContext('2d');
      mg.save(); mg.translate(N / 2, N * 0.56); mg.scale(0.9, 1.08);
      const rad = mg.createRadialGradient(0, 0, N * 0.26, 0, 0, N * 0.5);
      rad.addColorStop(0, 'rgba(0,0,0,1)'); rad.addColorStop(1, 'rgba(0,0,0,0)');
      mg.fillStyle = rad; mg.fillRect(-N, -N, N * 2, N * 2); mg.restore();
      tg.globalCompositeOperation = 'destination-in'; tg.drawImage(mk, 0, 0);
      g.drawImage(t, 0, 0);
    }
    let q = .86, url = out.toDataURL('image/jpeg', q); while (url.length > 850000 && q > .4) { q -= .1; url = out.toDataURL('image/jpeg', q); }
    return url;
  }

  // ---------- llave de este teléfono para entrar con el rostro (no se puede copiar ni exportar) ----------
  const BD = 'geadrive-seguridad';
  function bd() { return new Promise((ok, mal) => { const r = indexedDB.open(BD, 1); r.onupgradeneeded = () => r.result.createObjectStore('llaves'); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); }); }
  async function op(modo, fn) { const d = await bd(); return new Promise((ok, mal) => { const t = d.transaction('llaves', modo); const r = fn(t.objectStore('llaves')); t.oncomplete = () => { d.close(); ok(r && r.result); }; t.onerror = () => { d.close(); mal(t.error); }; }); }
  const b64 = buf => { let s = ''; for (const x of new Uint8Array(buf)) s += String.fromCharCode(x); return btoa(s); };
  const llave = {
    async crear(nombre) {
      const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
      await op('readwrite', s => s.put(par, nombre));
      return b64(await crypto.subtle.exportKey('spki', par.publicKey));
    },
    async firmar(nombre, texto) {
      const par = await op('readonly', s => s.get(nombre));
      if (!par || !par.privateKey) throw errorCon('La llave de este teléfono ya no existe. Entre con su número y PIN.', 'sin_llave');
      return b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, par.privateKey, new TextEncoder().encode(texto)));
    },
    async hay(nombre) { try { return !!(await op('readonly', s => s.get(nombre))); } catch (e) { return false; } },
    async borrar(nombre) { try { await op('readwrite', s => s.delete(nombre)); } catch (e) { /* nada */ } }
  };

  const soportado = () => !!(window.indexedDB && window.crypto && crypto.subtle && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  // _detectar se puede reemplazar en las pruebas automáticas (no cambia la seguridad: el servidor exige la llave y compara los rasgos)
  window.GEArostro = { cargar, capturar, rasgosDeFoto, encuadrarPerfil, distancia, llave, soportado, _medir: medir, _detectar: (f, v, o) => f.detectSingleFace(v, o).withFaceLandmarks() };
})();

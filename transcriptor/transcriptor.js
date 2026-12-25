/* Transcriptor · Sampled Head
   Enlace → audio (SH.media de sh-core: NewPipe en Android, yt-dlp en escritorio) → Whisper en el dispositivo → texto con tiempos.
   En la web normal solo valen archivos: YouTube no deja leer su audio desde otra página. */
(function () {
  'use strict';
  const VERSION = '26.12.100', VER = VERSION, SR = 16000, $ = s => document.querySelector(s), R = window.SH.report, KEY = 'transcriptor.textos', PREF = 'transcriptor.ajustes', GPUK = 'transcriptor.grafica', COLA = 'transcriptor.cola';
  const MODELS = { tiny: 'onnx-community/whisper-tiny', base: 'onnx-community/whisper-base', small: 'onnx-community/whisper-small' };
  /* idiomas de la lista; al detectar valen los 100 de Whisper (nombre en español del propio navegador) */
  const LIST = ['ar', 'ca', 'cs', 'da', 'de', 'el', 'en', 'es', 'eu', 'fi', 'fr', 'gl', 'he', 'hi', 'hu', 'is', 'it', 'ja', 'ko', 'nl', 'no', 'pl', 'pt', 'ro', 'ru', 'sv', 'tr', 'uk', 'zh'];
  const EASY = ['en', 'es', 'fr', 'de', 'it', 'pt'];   // en los demás, Whisper pequeño falla bastante más
  const NAMES = { ar: 'árabe', ca: 'catalán', cs: 'checo', da: 'danés', de: 'alemán', el: 'griego', en: 'inglés', es: 'español', eu: 'euskera', fi: 'finés', fr: 'francés', gl: 'gallego', he: 'hebreo', hi: 'hindi', hu: 'húngaro', is: 'islandés', it: 'italiano', ja: 'japonés', ko: 'coreano', nl: 'neerlandés', no: 'noruego', pl: 'polaco', pt: 'portugués', ro: 'rumano', ru: 'ruso', sv: 'sueco', tr: 'turco', uk: 'ucraniano', zh: 'chino', jw: 'javanés' };
  const DN = (() => { try { return new Intl.DisplayNames(['es'], { type: 'language' }); } catch (e) { return null; } })();
  const lname = k => { if (NAMES[k]) return NAMES[k]; try { return DN && DN.of(k) || k; } catch (e) { return k; } };
  (() => { const s = document.querySelector('#lang'); LIST.map(k => [k, lname(k)]).sort((a, b) => a[1].localeCompare(b[1], 'es')).forEach(([k, n]) => s.add(new Option(n[0].toUpperCase() + n.slice(1), k))); })();
  const S = { all: [], own: false, queue: [], busy: false, now: null, gpu: false, worker: null, wait: null, seq: 0, lock: null };

  R.install({ me: 'Transcriptor', version: VER, auto: true, options: () => ({
    idioma: $('#lang').value, calidad: $('#qual').value, grafica: S.gpu ? (S.useGpu ? 'activada' : 'disponible, sin activar') : 'no disponible', grafica_fallo: S.gpuFail || null, origen_enlaces: SH.media.where(), textos_guardados: texts.length, pendientes: S.all.length, lista_guardada: S.own, audios_guardados: S.all.filter(j => j.aud).length, segundo_plano: W.kind(),
    idioma_detectado: S.det || null,
    actual: S.now && { nombre: S.now.name, enlace: S.now.url || null, archivo: S.now.info || null, etapa: S.now.stage, progreso: S.now.frac, segundos_audio: S.now.secs || null, trozos: S.now.parts || null, frases_hechas: S.now.segs.length, retomado_en: S.now.from || null, intentos: S.now.tries }
  }) });

  /* ---------- textos guardados ---------- */
  let texts = []; try { texts = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { }
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(texts)); } catch (e) { toast('No queda sitio para guardar: borra textos antiguos'); } }
  try { const p = JSON.parse(localStorage.getItem(PREF) || '{}'); if (p.v >= 2 && LIST.includes(p.lang)) $('#lang').value = p.lang; if (MODELS[p.qual]) $('#qual').value = p.qual; } catch (e) { }
  window.addEventListener('storage', e => { if (e.key === KEY) { try { texts = JSON.parse(e.newValue || '[]'); draw(); } catch (x) { } } });   // otra ventana ha guardado textos
  const savePref = () => { try { localStorage.setItem(PREF, JSON.stringify({ v: 4, lang: $('#lang').value, qual: $('#qual').value, gpu: S.gpu ? S.useGpu : undefined })); } catch (e) { } };

  /* ---------- utilidades ---------- */
  let tt; function toast(t) { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(tt); tt = setTimeout(() => { e.hidden = true; }, 2600); }
  const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
  const btn = (x, f, c) => { const b = el('button', c, x); b.type = 'button'; b.onclick = f; return b; };
  const mmss = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, q = String(s % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + q : m + ':' + q; };
  const fname = n => (String(n).normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 70) || 'transcripcion') + '.txt';
  async function copy(t) {
    try { await navigator.clipboard.writeText(t); toast('Copiado'); return; } catch (e) { }
    const a = el('textarea'); a.value = t; a.style.cssText = 'position:fixed;top:0;left:0;opacity:0'; document.body.appendChild(a); a.select(); a.setSelectionRange(0, t.length);
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) { } a.remove(); toast(ok ? 'Copiado' : 'No se pudo copiar: usa «Guardar .txt»');
  }
  const save = (t, n) => SH.backup.download(new Blob([t], { type: 'text/plain;charset=utf-8' }), n);
  async function share(t, n) {
    const f = new File([t], n, { type: 'text/plain' });
    try { if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: n }); else await navigator.share({ text: t, title: n }); }
    catch (e) { if (e.name !== 'AbortError') toast('No se pudo compartir: usa «Copiar»'); }
  }

  /* ---------- texto final ---------- */
  function paragraphs(segs) {
    const out = []; let p = null;
    for (const s of segs) {
      if (p && (s.s - p.s > 60 || (p.t.length > 260 && /[.!?…]$/.test(p.t)))) { out.push(p); p = null; }
      if (!p) p = { s: s.s, t: s.t }; else p.t += ' ' + s.t;
    }
    if (p) out.push(p);
    return out.map(x => '[' + mmss(x.s) + '] ' + x.t).join('\n\n');
  }
  const full = x => ['Título: ' + x.name, x.url ? 'Enlace: ' + x.url : null, 'Duración: ' + mmss(x.secs) + ' · Idioma: ' + lname(x.lang) + (x.det ? (x.doubt ? ' (detectado, dudoso)' : ' (detectado)') : '') + ' · Whisper ' + x.model + ' (transcripción automática, puede tener errores)', '', x.text].filter(l => l !== null).join('\n');
  /* una frase corta repetida muchas veces seguidas es un bucle de Whisper: queda una sola vez y la marca «[…]» */
  const unloop = t => [/(?<![\p{L}\p{N}])(.{1,80}?)\1{4,}/gsu, /(.{1,40}?)\1{8,}/gsu].reduce((x, re) => x.replace(re, (m, a) => m.length < 36 || !/\p{L}/u.test(a) ? m : a.replace(/[\s,;:-]+$/, '') + ' […] '), t).replace(/ {2,}/g, ' ').trim();
  /* quita rótulos de música y frases que Whisper repite en bucle cuando no hay voz */
  function clean(all, add) {
    for (let s of add) {
      s = { ...s, t: unloop(s.t) };
      if (!s.t || /^[\s♪♫*]*([\[(][^\])]*[\])])?[\s♪♫*.]*$/.test(s.t)) continue;
      const n = all.length; if (n >= 2 && all[n - 1].t === s.t && all[n - 2].t === s.t) continue;
      all.push(s);
    }
  }

  /* ---------- audio ---------- */
  /* Audios largos (más de unas 2 horas): decodeAudioData descomprime todo de golpe y no cabe en memoria. Se leen los
     bloques AAC del .m4a (normal o fragmentado, como los de YouTube), se les pone cabecera ADTS y se decodifican de 10 en 10 minutos. */
  function m4aFrames(ab) {
    const d = new DataView(ab), u = new Uint8Array(ab), N = ab.byteLength, B = [], T = {}; let asc = null, esds = null, hand = '', traks = 0;
    const u64 = p => d.getUint32(p) * 4294967296 + d.getUint32(p + 4);
    const each = (a, b, f) => { while (a + 8 <= b) { let z = d.getUint32(a), h = 8; const t = String.fromCharCode(u[a + 4], u[a + 5], u[a + 6], u[a + 7]); if (z === 1) { z = u64(a + 8); h = 16; } else if (z === 0) z = b - a; if (z < h) return; f(t, a + h, Math.min(b, a + z), a); a += z; } };
    let dflt = 0, moof = 0, tf = null;
    const walk = (t, a, b, at) => {
      if (t === 'moof') moof = at;
      if (t === 'traf') tf = { base: moof, size: dflt, off: 0 };
      if (/^(moov|trak|mdia|minf|stbl|mvex|moof|traf)$/.test(t)) { if (t === 'trak') { traks++; hand = ''; for (const k in T) if (!T.ok) delete T[k]; } each(a, b, walk); if (t === 'trak' && hand === 'soun') T.ok = true; return; }
      if (t === 'hdlr') hand = String.fromCharCode(u[a + 8], u[a + 9], u[a + 10], u[a + 11]);
      else if (t === 'stsd') { if (hand === 'soun') each(a + 8, b, (c, x, y) => { if (c === 'mp4a') each(x + 28, y, (e, i, j) => { if (e === 'esds') esds = [i, j]; }); }); }
      else if (T.ok) { }
      else if (t === 'stsz') { const z = d.getUint32(a + 4), n = d.getUint32(a + 8); T.z = Array.from({ length: n }, (_, i) => z || d.getUint32(a + 12 + i * 4)); }
      else if (t === 'stsc') T.c = Array.from({ length: d.getUint32(a + 4) }, (_, i) => [d.getUint32(a + 8 + i * 12), d.getUint32(a + 12 + i * 12)]);
      else if (t === 'stco') T.o = Array.from({ length: d.getUint32(a + 4) }, (_, i) => d.getUint32(a + 8 + i * 4));
      else if (t === 'co64') T.o = Array.from({ length: d.getUint32(a + 4) }, (_, i) => u64(a + 8 + i * 8));
      if (t === 'trex') dflt = d.getUint32(a + 16);
      else if (t === 'tfhd') { const f = d.getUint32(a) & 0xffffff; let p = a + 8; if (f & 1) { tf.base = u64(p); p += 8; } if (f & 2) p += 4; if (f & 8) p += 4; if (f & 16) tf.size = d.getUint32(p); }
      else if (t === 'trun') {
        const f = d.getUint32(a) & 0xffffff, n = d.getUint32(a + 4); let p = a + 8, o = tf.off; if (f & 1) { o = tf.base + d.getInt32(p); p += 4; } if (f & 4) p += 4;
        for (let i = 0; i < n; i++) { if (f & 0x100) p += 4; let z = tf.size; if (f & 0x200) { z = d.getUint32(p); p += 4; } if (f & 0x400) p += 4; if (f & 0x800) p += 4; B.push([o, z]); o += z; } tf.off = o;
      }
    };
    each(0, N, walk); if (traks !== 1) return null;
    if (T.z && T.z.length && T.o) { let k = 0; for (let c = 0, r = 0; c < T.o.length && k < T.z.length; c++) { while (r + 1 < T.c.length && T.c[r + 1][0] <= c + 1) r++; let o = T.o[c]; for (let i = 0; i < T.c[r][1] && k < T.z.length; i++) { B.push([o, T.z[k]]); o += T.z[k++]; } } }
    if (esds) { let p = esds[0] + 4; const len = () => { let v = 0, x; do { x = u[p++]; v = v << 7 | x & 127; } while (x & 128); return v; };
      while (p < esds[1]) { const g = u[p++], l = len(); if (g === 3) p += 3; else if (g === 4) p += 13; else if (g === 5) { asc = u.subarray(p, p + l); break; } else p += l; } }
    if (!asc || !B.length || B.some(x => x[0] + x[1] > N || x[1] > 8184)) return null;
    let aot = asc[0] >> 3, fi = (asc[0] & 7) << 1 | asc[1] >> 7; const ch = asc[1] >> 3 & 15; if (aot === 5 || aot === 29) aot = 2; if (aot < 1 || aot > 4 || fi > 12) return null;
    return { B, u, aot, fi, ch, rate: [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350][fi] };
  }
  async function decodeLong(ab, C) {
    const m = m4aFrames(ab); if (!m) return null; const n = m.B.length, out = new Float32Array(Math.ceil(n * 1024 * SR / m.rate)), G = Math.ceil(600 * m.rate / 1024), PRE = 4;
    for (let g = 0; g < n; g += G) {
      const a = Math.max(0, g - PRE), b = Math.min(n, g + G); let z = 0; for (let i = a; i < b; i++) z += m.B[i][1] + 7;
      const q = new Uint8Array(z); let p = 0;
      for (let i = a; i < b; i++) { const [o, l] = m.B[i], L = l + 7; q[p] = 255; q[p + 1] = 0xF1; q[p + 2] = (m.aot - 1) << 6 | m.fi << 2 | m.ch >> 2; q[p + 3] = (m.ch & 3) << 6 | L >> 11; q[p + 4] = L >> 3 & 255; q[p + 5] = (L & 7) << 5 | 31; q[p + 6] = 0xFC; q.set(m.u.subarray(o, o + l), p + 7); p += L; }
      const x = await new C(1, 1, SR).decodeAudioData(q.buffer), k = x.numberOfChannels, sk = Math.round((g - a) * 1024 * SR / m.rate), at = Math.round(g * 1024 * SR / m.rate), len = Math.min(x.length - sk, out.length - at);
      for (let c = 0; c < k; c++) { const y = x.getChannelData(c); for (let i = 0; i < len; i++) out[at + i] += y[sk + i] / k; }
    }
    return out;
  }
  async function decode(ab) {   // se decodifica ya a 16 kHz para gastar poca memoria en el móvil
    const C = window.OfflineAudioContext || window.webkitOfflineAudioContext, ctx = new C(1, 1, SR);
    if (ab.byteLength > 2e7) { try { const r = await decodeLong(ab, C); if (r) return r; } catch (e) { R.step('Lectura por partes: ' + (e && e.message || e)); } }
    let b; try { b = await ctx.decodeAudioData(ab); } catch (e) { throw new Error('No se pudo leer el audio de este archivo (formato no admitido o archivo dañado)'); }
    const n = b.length, out = new Float32Array(n), k = b.numberOfChannels;
    for (let c = 0; c < k; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / k; }
    return out;
  }
  function cuts(a) {   // trozos de 20 a 28,5 s cortados en el punto más silencioso
    const out = [], F = Math.round(SR * 0.2); let p = 0;
    while (a.length - p > 29 * SR) {
      let best = p + 28 * SR, low = Infinity;
      for (let q = p + 20 * SR; q + F < p + 28.5 * SR; q += F / 2) { let e = 0; for (let i = q; i < q + F; i += 4) e += a[i] * a[i]; if (e < low) { low = e; best = q + F / 2; } }
      best = Math.round(best); out.push([p, best]); p = best;
    }
    if (a.length - p > SR * 0.3) out.push([p, a.length]);
    return out;
  }
  const rms = a => { let e = 0; for (let i = 0; i < a.length; i += 8) e += a[i] * a[i]; return Math.sqrt(e / (a.length / 8)); };

  /* ---------- Whisper ---------- */
  function worker() {
    if (S.worker) return S.worker;
    const w = S.worker = window.TX_WORKER ? new Worker(URL.createObjectURL(new Blob([window.TX_WORKER], { type: 'text/javascript' }))) : new Worker('tx-worker.js');
    w.onmessage = e => {
      const m = e.data, x = S.wait; if (!x) return;
      if (m.type === 'prog') { x.prog && x.prog(m); return; }
      S.wait = null; if (m.type === 'error') { const er = new Error(m.message); er.stack = m.stack; x.no(er); } else x.ok(m);
    };
    w.onerror = e => { const x = S.wait; S.wait = null; kill(); if (x) x.no(new Error('Whisper no pudo arrancar: ' + (e.message || 'sin conexión para bajar el modelo'))); };
    return w;
  }
  function kill() { if (S.worker) { S.worker.terminate(); S.worker = null; } }
  const ask = (msg, tr, prog) => new Promise((ok, no) => { const w = worker(); S.wait = { ok, no, prog }; w.postMessage(msg, tr || []); });
  async function hasGpu() { try { return !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (e) { return false; } }
  /* La gráfica: en ordenador va activada; en el móvil la activa la persona. La marca GPUK se pone antes de usarla y se quita al
     terminar un trozo: si al abrir sigue puesta, es que la app se cerró en ese momento y se deja desactivada. */
  const mark = on => { try { if (on) localStorage.setItem(GPUK, '1'); else localStorage.removeItem(GPUK); } catch (e) { } };
  function gpuUi(msg) { $('#gpurow').hidden = !S.gpu; $('#gpu').checked = S.useGpu; if (msg != null) { $('#gpuwarn').textContent = msg; $('#gpuwarn').hidden = !msg; } }
  function gpuOff(why) { S.gpuFail = why; S.useGpu = false; mark(false); kill(); savePref(); R.step('Gráfica desactivada: ' + why); gpuUi('La gráfica no ha funcionado en este dispositivo (' + why + '). Se sigue en modo normal.'); }
  async function initGpu() {
    S.gpu = await hasGpu(); let p = {}, crash = false; try { p = JSON.parse(localStorage.getItem(PREF) || '{}'); crash = !!localStorage.getItem(GPUK); } catch (e) { }
    S.useGpu = S.gpu && (p.gpu != null && (p.gpu || p.v >= 4) ? p.gpu : !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent));
    try { if (localStorage.getItem(GPUK + '.ok')) S.gok = 2; } catch (e) { }   // ya funcionó aquí: un trozo de música no la desactiva
    if (crash) { S.useGpu = false; S.gpuFail = 'la app se cerró al usarla'; mark(false); savePref(); }
    gpuUi(crash && S.gpu ? 'La última vez la app se cerró al usar la gráfica, así que está desactivada.' : '');
    R.step('Arranque · enlaces: ' + SH.media.where() + ' · gráfica: ' + (S.gpu ? (S.useGpu ? 'activada' : 'disponible') : 'no'));
  }
  const limit = (pr, ms, why) => { let t; return Promise.race([pr, new Promise((_, no) => { t = setTimeout(() => { S.wait = null; no(new Error(why)); }, ms); })]).finally(() => clearTimeout(t)); };
  /* algunas gráficas de móvil calculan mal y Whisper suelta signos o la misma sílaba sin parar */
  const squash = t => t.replace(/(.{1,6}?)\1{9,}/gu, (x, a) => /^\d+$/.test(a) ? x : /\p{L}/u.test(a) ? a + ' […] ' : ' ').replace(/ {2,}/g, ' ').trim();   // «¡¡¡¡¡…», «ooh ooh ooh…»
  const garbage = t => t.length > 12 && ((t.match(/\p{L}/gu) || []).length < t.length * 0.4 || /(.{1,6}?)\1{11,}/u.test(t));

  /* ---------- idioma automático ---------- */
  /* se escuchan hasta 3 trozos con voz repartidos por el audio (la entrada suele ser música) y se promedian */
  async function findLang(a, list, j, alive) {
    const loud = list.map(([p, q]) => [p, q, rms(a.subarray(p, q))]).filter(x => x[2] > 0.0015); if (!loud.length) return null;
    const at = [...new Set([0.5, 0.2, 0.8].map(f => Math.min(loud.length - 1, Math.floor(f * loud.length))))], sum = {}; let n = 0;
    for (const i of at) {
      alive(); const x = a.slice(loud[i][0], loud[i][1]), m = await limit(ask({ type: 'lang', audio: x }, [x.buffer]), 180000, 'tardaba demasiado');
      n++; for (const [k, v] of m.top) sum[k] = (sum[k] || 0) + v;
      if (n === 1 && m.top[0][1] > 0.97) break;   // clarísimo: no hace falta escuchar más
    }
    const top = Object.entries(sum).map(([k, v]) => [k, v / n]).sort((x, y) => y[1] - x[1]).slice(0, 3);
    if (!top.length || !top.every(x => isFinite(x[1]))) throw new Error('no se pudo detectar el idioma');
    return top;
  }

  /* ---------- lista guardada ----------
     El audio bajado de cada enlace se guarda en IndexedDB (clave k + '|a') hasta que su texto está terminado: ni un cierre ni un fallo
     obligan a bajarlo otra vez.
     La lista vive en localStorage (COLA) con lo ya transcrito de cada vídeo; los archivos elegidos, en IndexedDB. Si la app se cierra,
     al volver a entrar se retoma por el último trozo hecho. Solo escribe una ventana a la vez (navigator.locks). */
  let full1 = false;
  function saveQ() {
    if (!S.own || S.restoring) return;
    const l = S.all.map(j => ({ k: j.k, name: j.name, url: j.url, file: !!j.file, info: j.info, lang: j.auto ? 'auto' : j.lang, got: j.auto && j.got ? j.lang : undefined, doubt: j.doubt, note: j.note.textContent || undefined, qual: j.qual, tries: j.tries, err: j.err, aud: j.aud, pos: j.pos || undefined, len: j.len || undefined, secs: j.secs, segs: j.segs, ms: j.ms || undefined, part: j.part, frac: j.frac }));
    try { if (l.length) localStorage.setItem(COLA, JSON.stringify(l)); else localStorage.removeItem(COLA); full1 = false; } catch (e) { if (!full1) { full1 = true; toast('No queda sitio para guardar la lista: borra textos antiguos'); } }
  }
  const fdb = () => new Promise((ok, no) => { const q = indexedDB.open('transcriptor-archivos'); q.onupgradeneeded = () => q.result.createObjectStore('f'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  async function fdo(mode, f) { const db = await fdb(); try { return await new Promise((ok, no) => { const tx = db.transaction('f', mode), q = f(tx.objectStore('f')); tx.oncomplete = () => ok(q.result); tx.onerror = tx.onabort = () => no(tx.error); }); } finally { db.close(); } }
  const fput = j => fdo('readwrite', s => s.put(j.file, j.k)).catch(e => { R.step('El archivo no cabe en la copia: ' + (e && e.message)); });
  const fdel = k => fdo('readwrite', s => s.delete(k)).catch(() => { });
  function drop(j) { S.all = S.all.filter(x => x !== j); S.queue = S.queue.filter(x => x !== j); saveQ(); if (j.file) fdel(j.k); if (j.aud) fdel(j.k + '|a'); mv(); }
  const mb = n => n < 1e6 ? Math.max(1, Math.round(n / 1000)) + ' KB' : (n / 1e6).toFixed(n < 1e7 ? 1 : 0).replace('.', ',') + ' MB';
  function sav(j) { j.sv.textContent = j.aud ? 'Audio guardado en este dispositivo (' + mb(j.aud.size) + ')' : ''; j.sv.hidden = !j.aud; mv(); }
  let noRoom = false;
  async function aput(j, blob, name, ext) {   // solo la ventana que lleva la lista: si no, nadie lo borraría después
    if (!S.own || !S.all.includes(j)) return;
    try {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
      await fdo('readwrite', s => s.put(blob, j.k + '|a')); if (!S.all.includes(j)) { fdel(j.k + '|a'); return; }
      j.aud = { name, ext, size: blob.size }; saveQ(); sav(j);
    } catch (e) { R.step('Audio sin guardar: ' + (e && e.message || e)); if (!noRoom) { noRoom = true; toast('No queda sitio para guardar los audios: si se corta, habrá que bajarlos otra vez'); } }
  }
  /* audio de un enlace: el guardado o, si no hay, se baja y se guarda. Una sola descarga por vídeo aunque la pidan dos a la vez */
  async function audioOf(j, prog) {
    if (j.aud) {
      let b = null; try { b = await fdo('readonly', s => s.get(j.k + '|a')); } catch (e) { }
      if (b && b.size === j.aud.size) { R.step('Audio ya guardado: no se baja otra vez'); return { data: await b.arrayBuffer(), name: j.aud.name, ext: j.aud.ext, saved: true }; }
      j.aud = undefined; sav(j);
    }
    j.dlp = prog || j.dlp;
    if (!j.dl) j.dl = (async () => {
      const r = await SH.media.fromUrl(j.url, p => { if (j.dlp) j.dlp(p); });
      j.name = r.name || j.name; j.h.textContent = j.name; j.info = { nombre: r.name, tamaño: r.data.byteLength, tipo: r.ext };
      await aput(j, new Blob([r.data]), r.name, r.ext); return r;
    })().finally(() => { j.dl = null; j.dlp = null; });
    return j.dl;
  }
  function claim(fn) {   // la lista es de la primera ventana; si hay otra abierta, esta la hereda cuando se cierre
    let done = false; const go = () => { if (!done) { done = true; S.own = true; fn(); } };
    try { if (!navigator.locks) return go(); navigator.locks.request('transcriptor.cola', () => { go(); return new Promise(() => { }); }).catch(go); } catch (e) { go(); }
    setTimeout(() => { if (!done && localStorage.getItem(COLA)) toast('El Transcriptor está abierto en otra ventana: la lista sigue allí'); }, 1500);
  }
  async function restore() {
    let l = []; try { l = JSON.parse(localStorage.getItem(COLA) || '[]'); } catch (e) { }
    let keys = []; try { if (indexedDB.databases ? (await indexedDB.databases()).some(d => d.name === 'transcriptor-archivos') : l.some(x => x.file || x.aud)) keys = await fdo('readonly', s => s.getAllKeys()); } catch (e) { }
    S.restoring = true; const mine = S.queue.slice(), had = S.all.slice(); S.queue = []; S.all = []; let n = 0;
    for (const x of l) {
      const j = { ...x, sel: x.lang, file: null }; let bad = x.err;
      if (x.file) { try { j.file = await fdo('readonly', s => s.get(x.k)); } catch (e) { } if (!j.file) bad = 'La app se cerró y este archivo no se pudo conservar. Quítalo y elígelo otra vez.'; }
      if (j.aud && !keys.includes(x.k + '|a')) j.aud = undefined;
      if (!bad && x.tries >= 3) bad = 'La app se ha cerrado tres veces con este vídeo, así que se ha apartado. Reinténtalo con la calidad Rápida.';
      addJob(j, true); if (bad) fail(j, bad); else n++;
    }
    S.queue.push(...mine); S.all.push(...had); for (const j of had) $('#jobs').appendChild(j.el);
    for (const k of keys) if (!S.all.some(j => j.k === String(k).split('|')[0])) fdel(k);
    S.restoring = false; saveQ(); mv(); if (n) { R.step('Lista recuperada: ' + n + ' pendientes'); toast(n === 1 ? 'Se retoma 1 transcripción pendiente' : 'Se retoman ' + n + ' transcripciones pendientes'); pump(); }
  }

  /* ---------- segundo plano ----------
     Android (programa 26.12.83+): el móvil no se duerme mientras se transcribe y la notificación enseña el avance.
     Ordenador: no entra en suspensión. */
  const A = window.SHWork, D = window.shDesktop, W = {
    on: false, t: 0, key: '',
    kind: () => A ? 'android' : D && D.busy ? 'ordenador' : 'no',
    set(j) {
      const now = Date.now(), key = j.k + j.stage.replace(/[\d:]+/g, ''); if (this.on && now - this.t < 2000 && key === this.key) return;
      const n = S.queue.length, first = !this.on; this.on = true; this.t = now; this.key = key;
      try { if (A) A.set(j.name.replace(/^https?:\/\/(www\.)?/, '') + (n ? ' · quedan ' + n + ' más' : ''), Math.round(j.frac * 100)); else if (first && D && D.busy) D.busy(true); } catch (e) { }
    },
    end(msg) { if (!this.on) return; this.on = false; try { if (A) A.end(msg || ''); else if (D && D.busy) D.busy(false); } catch (e) { } }
  };
  function battery() { let ask = false; try { ask = !!(A && !A.batteryOk()); } catch (e) { } $('#bat').hidden = !ask; }

  /* ---------- cola ---------- */
  class Stop extends Error { }
  function addJob(j, old) {
    j.id = ++S.seq; j.k = j.k || Date.now() + '-' + j.id; j.segs = j.segs || []; j.frac = j.frac || 0; j.tries = j.tries || 0; j.ms = j.ms || 0;
    const sel = old ? j.sel : $('#lang').value; j.auto = sel === 'auto'; j.lang = j.got || sel; if (!old || !MODELS[j.qual]) j.qual = $('#qual').value;
    const c = j.el = el('div', 'card job'); j.h = el('h3', null, j.name); j.st = el('div', 'meta st'); j.bar = el('i'); const b = el('div', 'bar'); b.appendChild(j.bar); j.live = el('div', 'live'); j.sv = el('div', 'meta'); const nt = j.note; j.note = el('div', 'meta note', nt || ''); j.note.hidden = !nt;
    j.x = btn('Cancelar', () => {
      j.stop = true; if (S.now === j) { kill(); const w = S.wait; S.wait = null; if (w) w.no(new Stop()); return; }
      if (j.segs.length && !j.part) { store(j, true); toast('Lo hecho está en Textos'); } drop(j); c.remove();
    });
    const r = el('div', 'row'); r.appendChild(j.x); j.row = r; c.append(j.h, j.st, b, j.sv, j.note, j.live, r); $('#jobs').appendChild(c); show(j, j.pos ? 'En cola · sigue en ' + mmss(j.pos / SR) : 'En cola', j.frac);
    S.all.push(j); S.queue.push(j); sav(j); if (!old) { saveQ(); if (j.file) fput(j); }
  }
  function fail(j, msg) {
    j.err = msg; S.queue = S.queue.filter(x => x !== j); j.el.classList.add('err'); show(j, msg, j.frac);
    const b = [btn('Quitar', () => { drop(j); j.el.remove(); })]; if (j.url || j.file) b.unshift(btn('Reintentar', () => again(j)));
    j.row.replaceChildren(...b); saveQ();
  }
  function again(j) {   // sigue por donde iba, salvo que se haya cambiado el idioma o la calidad
    const sel = $('#lang').value, q = $('#qual').value;
    if (sel !== (j.auto ? 'auto' : j.lang) || q !== j.qual || (j.pos && j.len - j.pos < SR)) { j.pos = 0; j.segs = []; j.ms = 0; j.got = false; j.frac = 0; j.doubt = undefined; j.note.textContent = ''; j.note.hidden = true; }
    j.auto = sel === 'auto'; if (!j.auto) j.lang = sel; j.qual = q; j.err = undefined; j.tries = 0; j.stop = false;
    j.el.classList.remove('err'); j.row.replaceChildren(j.x); show(j, j.pos ? 'En cola · sigue en ' + mmss(j.pos / SR) : 'En cola', j.frac); S.queue.push(j); saveQ(); pump();
  }
  function show(j, stage, frac) { if (stage) { j.stage = stage; j.st.textContent = stage; } if (frac != null) { j.frac = frac; j.bar.style.width = Math.round(frac * 100) + '%'; } if (S.now === j && S.busy) W.set(j); }
  async function awake(on) { try { if (on && navigator.wakeLock) S.lock = await navigator.wakeLock.request('screen'); else if (S.lock) { await S.lock.release(); S.lock = null; } } catch (e) { } }
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (S.busy) awake(true); battery(); });
  window.addEventListener('pagehide', () => { if (S.now) S.now.tries = 0; saveQ(); W.end(); });   // salir de la página no cuenta como cierre inesperado

  async function run(j) {
    const alive = () => { if (j.stop) throw new Stop(); };
    let ab, saved = false;
    if (j.file) { show(j, 'Leyendo el archivo…', j.pos ? null : 0.02); ab = await j.file.arrayBuffer(); }
    else {
      show(j, j.aud ? 'Abriendo el audio guardado…' : 'Buscando el audio…', j.pos ? null : 0.01);
      const r = await audioOf(j, p => { if (!j.stop) show(j, p.text || 'Descargando…', j.pos ? null : 0.15 * (p.frac || 0)); });
      ab = r.data; saved = !!r.saved;
    }
    alive(); R.step('Audio listo: ' + JSON.stringify(j.info)); show(j, 'Preparando el audio…', j.pos ? null : 0.15);
    let a; try { a = await decode(ab); } catch (e) {
      if (!saved) { if (j.aud) { fdel(j.k + '|a'); j.aud = undefined; saveQ(); sav(j); } throw e; }   // un audio guardado que no se lee se baja otra vez
      R.step('El audio guardado no se puede leer: se baja otra vez'); fdel(j.k + '|a'); j.aud = undefined; sav(j); alive(); a = await decode((await audioOf(j, p => show(j, p.text || 'Descargando…'))).data);
    } ab = null; j.secs = a.length / SR; alive();
    const list = cuts(a); j.parts = list.length; if (!list.length) throw new Error('El audio está vacío');
    if (j.pos && Math.abs(j.len - a.length) > 2 * SR) { j.pos = 0; j.segs = []; j.ms = 0; }   // el audio ya no es el mismo: se empieza de nuevo
    j.len = a.length; j.from = j.pos ? mmss(j.pos / SR) : null; if (j.from) R.step('Sigue en ' + j.from + ' con ' + j.segs.length + ' frases hechas');
    R.step('Audio de ' + mmss(j.secs) + ' en ' + list.length + ' trozos');
    show(j, 'Cargando Whisper…', j.pos ? null : 0.16);
    const load = dev => ask({ type: 'load', model: MODELS[j.qual], device: dev }, null, m => show(j, 'Descargando Whisper (solo la primera vez): ' + Math.round(m.loaded / 1e6) + ' de ' + Math.round(m.total / 1e6) + ' MB', j.pos ? null : 0.16 + 0.09 * m.loaded / m.total));
    let dev = S.gpu && S.useGpu ? 'webgpu' : 'wasm';
    const back = async e => { if (e instanceof Stop || j.stop || dev === 'wasm') throw e; gpuOff(String(e && e.message || e).slice(0, 90)); dev = 'wasm'; show(j, 'Pasando al modo normal…'); await load(dev); };
    if (dev === 'webgpu') mark(true);
    try { await load(dev); } catch (e) { await back(e); }
    alive();
    if (j.auto && !j.got) {
      show(j, 'Detectando el idioma…', 0.25); let top;
      try { if (dev === 'webgpu') mark(true); top = await findLang(a, list, j, alive); if (dev === 'webgpu') mark(false); }
      catch (e) { await back(e); alive(); top = await findLang(a, list, j, alive); }
      if (!top) throw new Error(NOVOZ);
      j.lang = top[0][0]; j.doubt = top[0][1] < 0.6; S.det = top.map(x => x[0] + ' ' + Math.round(x[1] * 100) + ' %').join(', ');
      R.step('Idioma detectado: ' + S.det);
      j.note.textContent = (j.doubt ? 'Idioma dudoso: parece ' + lname(top[0][0]) + (top[1] ? ' o ' + lname(top[1][0]) : '') + '. Si el texto no tiene sentido, elige tú el idioma y repite.' : 'Idioma detectado: ' + lname(j.lang) + '.')
        + (!EASY.includes(j.lang) && j.qual !== 'small' ? ' En este idioma acierta más la calidad Alta.' : '');
      j.note.hidden = false; j.got = true; saveQ();
    }
    const t0 = Date.now(), ms0 = j.ms; let done = 0, first = true;
    for (let [p, q] of list) {
      if (q <= (j.pos || 0) + SR / 4) continue; p = Math.max(p, j.pos || 0);
      alive(); const left = done ? (Date.now() - t0) / done * (a.length - p) / 1000 : 0;
      show(j, 'Transcribiendo ' + mmss(p / SR) + ' de ' + mmss(j.secs) + (left ? ' · quedan unos ' + (left < 60 ? Math.ceil(left) + ' s' : Math.ceil(left / 60) + ' min') : ''), 0.25 + 0.75 * p / a.length);
      const c = a.slice(p, q);
      if (rms(c) > 0.0015) {
        let m; const go = x => ask({ type: 'chunk', audio: x, language: j.lang }, [x.buffer]);
        if (dev === 'webgpu') {
          try {
            mark(true); m = await limit(go(c), first ? 180000 : 90000, 'tardaba demasiado');
            if (garbage(m.segs.map(s => s.t).join(' '))) {   // con música, Whisper a veces repite un signo sin parar, también con el procesador: solo es fallo de la gráfica si pasa antes de que haya acertado nunca en este dispositivo
              S.gbad = (S.gbad || 0) + 1; if ((S.gok || 0) < 2) throw new Error('devolvía texto sin sentido'); R.step('Trozo de ' + mmss(p / SR) + ' sin texto claro: se sigue con la gráfica');
            } else { S.gok = (S.gok || 0) + 1; S.gbad = 0; if (S.gok === 2) try { localStorage.setItem(GPUK + '.ok', '1'); } catch (x) { } }
            mark(false);
          } catch (e) { await back(e); alive(); m = await go(a.slice(p, q)); }
        } else m = await go(c);
        first = false; alive();
        clean(j.segs, m.segs.map(s => ({ s: p / SR + s.s, t: squash(s.t) })).filter(s => s.t));
        j.live.textContent = j.segs.slice(-6).map(s => s.t).join(' '); j.live.scrollTop = 1e6;
      }
      done += q - p; j.pos = q; j.ms = ms0 + Date.now() - t0; j.tries = 0; saveQ();
    }
    if (!j.segs.length) throw new Error(NOVOZ);
    j.took = j.ms / 1000; j.dev = dev === 'webgpu' ? 'gráfica' : 'procesador';
    R.step('Hecho en ' + mmss(j.took) + ' con ' + j.dev + ' (' + (j.secs / j.took).toFixed(1) + '× tiempo real, Whisper ' + j.qual + ')');
  }
  function store(j, partial) {
    const x = { id: Date.now() + '-' + j.id, name: j.name + (partial ? ' (incompleto)' : ''), url: j.url || '', secs: j.secs || 0, lang: j.lang, det: j.auto || undefined, doubt: j.doubt || undefined, model: j.qual, ts: Date.now(), text: paragraphs(j.segs) };
    if (j.part) texts = texts.filter(t => t.id !== j.part);   // el texto incompleto se sustituye por el nuevo
    j.part = partial ? x.id : undefined; texts.unshift(x); keep(); draw(); return x;
  }
  const NOVOZ = 'No se ha encontrado voz: parece que solo hay música';
  async function pump() {
    if (S.busy || !S.queue.length) return; S.busy = true; let ok = 0; awake(true); await S.ready;
    while (S.queue.length) {
      const j = S.now = S.queue.shift(); j.tries++; saveQ();
      try {
        R.step('Empieza: ' + (j.url || j.name)); await run(j); const x = store(j); drop(j); ok++;
        show(j, 'Listo · ' + mmss(j.secs) + ' · transcrito en ' + mmss(j.took) + ' con ' + j.dev, 1); j.el.classList.add('ok'); j.live.textContent = '';
        j.row.replaceChildren(btn('Copiar', () => copy(full(x)), 'pri'), btn('Ver texto', () => tab('txt')));
      } catch (e) {
        const part = j.segs.length > 0 && !j.moved, at = j.stage; if (part) store(j, true);
        if (j.moved) { drop(j); j.el.remove(); R.step('Pasado a otro dispositivo'); }
        else if (e instanceof Stop || j.stop) { drop(j); R.step('Cancelado'); show(j, 'Cancelado' + (part ? ' · lo hecho está en Textos' : ''), j.frac); j.row.remove(); }
        else {
          const msg = String(e && e.message || e); R.step('Error: ' + msg);
          if (msg !== NOVOZ) { console.error(e); R.download('transcribir: ' + at, e); }   // un vídeo solo con música no es un fallo de la app
          S.now = null; fail(j, msg + (part ? ' · lo hecho está en Textos' : ''));
        }
      }
      mark(false); S.now = null;
    }
    S.busy = false; awake(false); W.end(ok ? (ok === 1 ? 'Hay 1 transcripción lista' : 'Hay ' + ok + ' transcripciones listas') : '');
  }

  /* ---------- llevar la lista a otro dispositivo ----------
     Archivo .shlista: «SHLISTA1» + largo de la cabecera (u32) + JSON + audios seguidos. Con cada vídeo va lo ya transcrito y el punto
     donde iba. En partes de 120 MB como mucho, porque Android pasa el archivo entero por la memoria. Cada parte se abre sola. */
  const MAGIC = 'SHLISTA1', PART = 120e6; let sent = null;
  function mv(msg) {
    if (S.restoring) return; const all = S.all, on = all.filter(j => j.aud || j.file), size = on.reduce((a, j) => a + (j.file ? j.file.size : j.aud.size), 0), miss = all.filter(j => j.url && !j.aud && !j.err).length;
    $('#mvinfo').textContent = !all.length ? 'La lista está vacía. Abre aquí la que hayas guardado en otro dispositivo.' : (all.length === 1 ? '1 vídeo pendiente' : all.length + ' vídeos pendientes') + ' · audios en este dispositivo: ' + on.length + ' de ' + all.length + (size ? ' (' + mb(size) + ')' : '');
    $('#mvget').hidden = !SH.media.can() || (!miss && !S.pre); $('#mvget').textContent = S.pre ? 'Parar la descarga' : 'Bajar los audios que faltan (' + miss + ')';
    $('#mvfull').hidden = !on.length; $('#mvfull').textContent = 'Guardar lista con audios' + (size ? ' (' + mb(size) + ')' : ''); $('#mvlist').hidden = !all.length;
    $('#mvclear').hidden = !(sent && all.some(j => sent.has(j.k))); if (msg != null) { $('#mvmsg').textContent = msg; $('#mvmsg').hidden = !msg; }
  }
  async function preload() {   // baja de uno en uno, sin parar la transcripción
    if (S.pre) { S.pre = false; mv('Descarga parada'); return; }
    S.pre = true; let ok = 0, ko = 0; const tried = new Set(), total = S.all.filter(j => j.url && !j.aud && !j.err).length;
    for (let j; S.pre && (j = S.all.find(x => x.url && !x.aud && !x.err && !tried.has(x.k)));) {
      tried.add(j.k); mv('Bajando audio ' + tried.size + ' de ' + Math.max(total, tried.size) + '…');
      try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); if (e.quota && e.quota - e.usage < 80e6) { S.pre = false; mv('Queda poco sitio en este dispositivo: guarda ya la lista con los audios bajados.'); return; } } } catch (e) { }
      try { await audioOf(j); if (j.aud) ok++; else if (S.all.includes(j)) ko++; } catch (e) { ko++; R.step('No se pudo bajar ' + j.url + ': ' + (e && e.message || e)); }
      await new Promise(r => setTimeout(r, 1200));
    }
    if (S.pre) { S.pre = false; mv((ok === 1 ? '1 audio bajado' : ok + ' audios bajados') + (ko ? ' · ' + ko + ' no se han podido bajar' : '')); }
  }
  async function exportQ(audio) {
    const items = [];
    for (const j of S.all) {
      const x = { k: j.k, name: j.name, url: j.url, info: j.info, lang: j.auto ? 'auto' : j.lang, got: j.auto && j.got ? j.lang : undefined, doubt: j.doubt, note: j.note.textContent || undefined, qual: j.qual, pos: j.pos || undefined, len: j.len, secs: j.secs, segs: j.segs, ms: j.ms || undefined, frac: j.frac, file: j.file ? { name: j.file.name, type: j.file.type } : undefined }; let b = null;
      if (audio) { if (j.file) b = j.file; else if (j.aud) { try { b = await fdo('readonly', s => s.get(j.k + '|a')); } catch (e) { } if (b) x.aud = j.aud; } }
      items.push([x, b]);
    }
    if (!items.length) return; const parts = [[]]; let n = 0;
    for (const it of items) { const z = it[1] ? it[1].size : 0; if (n && n + z > PART) { parts.push([]); n = 0; } parts[parts.length - 1].push(it); n += z; }
    const day = new Date().toLocaleDateString('sv-SE'); let i = 0;
    for (const p of parts) {
      let off = 0; const l = p.map(([x, b]) => { if (!b) return x; const y = { ...x, bin: [off, b.size] }; off += b.size; return y; });
      const h = new TextEncoder().encode(JSON.stringify({ app: 'Transcriptor', version: VER, fecha: new Date().toISOString(), parte: ++i, partes: parts.length, lista: l })), len = new DataView(new ArrayBuffer(4)); len.setUint32(0, h.length, true);
      mv('Guardando' + (parts.length > 1 ? ' parte ' + i + ' de ' + parts.length : '') + '…');
      SH.backup.download(new Blob([MAGIC, len.buffer, h, ...p.map(x => x[1]).filter(Boolean)], { type: 'application/octet-stream' }), 'Transcriptor_' + day + (audio ? '_con_audios' : '_solo_lista') + (parts.length > 1 ? '_parte' + i + 'de' + parts.length : '') + '.shlista');
      if (i < parts.length) await new Promise(r => setTimeout(r, 2500));
    }
    sent = new Set(items.map(x => x[0].k)); R.step('Lista exportada: ' + items.length + ' en ' + parts.length + ' archivos' + (audio ? ' con audios' : ''));
    mv((parts.length > 1 ? 'Guardada en ' + parts.length + ' archivos: pásalos todos' : 'Guardada') + '. Llévala al otro dispositivo y ábrela allí con «Abrir una lista».');
  }
  const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '', num = v => typeof v === 'number' && isFinite(v) && v >= 0 ? v : undefined;
  async function importQ(files) {
    let add = 0, better = 0, same = 0, lost = 0;
    for (const f of files) {
      const top = new Uint8Array(await f.slice(0, 12).arrayBuffer()); if (new TextDecoder().decode(top.subarray(0, 8)) !== MAGIC) throw new Error('«' + f.name + '» no es una lista del Transcriptor (.shlista)');
      const n = new DataView(top.buffer).getUint32(8, true), base = 12 + n; if (base > f.size) throw new Error('«' + f.name + '» está incompleto: pásalo otra vez');
      let d; try { d = JSON.parse(await f.slice(12, base).text()); } catch (e) { throw new Error('«' + f.name + '» está dañado: pásalo otra vez'); }
      for (const x of Array.isArray(d.lista) ? d.lista : []) {
        const url = /^https?:\/\//.test(x.url || '') ? x.url : '', bin = Array.isArray(x.bin) && num(x.bin[0]) != null && num(x.bin[1]) ? f.slice(base + x.bin[0], base + x.bin[0] + x.bin[1]) : null;
        if (bin && bin.size !== x.bin[1]) throw new Error('«' + f.name + '» está incompleto: pásalo otra vez');
        if (!url && !x.file) continue; const k = str(x.k, 40).replace(/[^\w-]/g, '') || undefined, old = S.all.find(j => (k && j.k === k) || (url && j.url === url));
        if (old && ((num(x.pos) || 0) <= (old.pos || 0) || old === S.now)) { same++; if (bin && url && !old.aud) await aput(old, bin, str(x.aud && x.aud.name, 200), str(x.aud && x.aud.ext, 8)); continue; }
        const lang = v => v === 'auto' || /^[a-z]{2,3}$/.test(v || '') ? v : undefined;
        const j = { k, name: str(x.name, 300) || url, url, info: x.info && typeof x.info === 'object' ? x.info : undefined, sel: lang(x.lang) || 'auto', got: lang(x.got), doubt: !!x.doubt || undefined, note: str(x.note, 300), qual: x.qual, pos: num(x.pos), len: num(x.len), secs: num(x.secs), ms: num(x.ms), frac: Math.min(1, num(x.frac) || 0), segs: (Array.isArray(x.segs) ? x.segs : []).map(q => ({ s: num(q.s) || 0, t: str(q.t, 5000) })).filter(q => q.t), file: null };
        let keepA = null, keepI = null; if (old) { if (old.aud && !bin) { keepI = old.aud; try { keepA = await fdo('readonly', q => q.get(old.k + '|a')); } catch (e) { } } old.stop = true; drop(old); old.el.remove(); better++; } else add++;
        if (x.file && bin) j.file = new File([bin], str(x.file.name, 200) || 'audio', { type: str(x.file.type, 60) });
        addJob(j, true); j.live.textContent = j.segs.slice(-6).map(q => q.t).join(' ');
        if (j.file) await fput(j); else if (bin && url) await aput(j, bin, str(x.aud && x.aud.name, 200), str(x.aud && x.aud.ext, 8)); else if (keepA) await aput(j, keepA, keepI.name, keepI.ext);
        if (!url && !j.file) { lost++; if (j.segs.length) store(j, true); fail(j, 'Este vídeo era un archivo del otro dispositivo y la lista no traía el audio. Guárdala allí «con audios» o elige el archivo aquí.' + (j.segs.length ? ' Lo hecho está en Textos.' : '')); }
      }
    }
    saveQ(); const t = [add && (add === 1 ? '1 añadido' : add + ' añadidos'), better && better + ' con más avance', same && same + ' ya estaban', lost && lost + ' sin su archivo'].filter(Boolean).join(' · ') || 'La lista estaba vacía';
    R.step('Lista abierta: ' + t); mv(t + '.'); toast(t); if (!SH.media.can() && S.queue.some(j => j.url && !j.aud && !SH.media.isDirect(j.url))) $('#noweb').hidden = false; pump();
  }
  function clearSent() {   // lo que ya se ha llevado al otro dispositivo se quita de aquí
    const b = $('#mvclear'); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '¿Seguro? Se quita de este dispositivo'; setTimeout(() => { delete b.dataset.sure; b.textContent = CLR; }, 4000); return; }
    delete b.dataset.sure; b.textContent = CLR; S.pre = false; let n = 0;
    for (const j of S.all.slice()) { if (!sent.has(j.k)) continue; n++; j.stop = j.moved = true; if (S.now === j) { kill(); const w = S.wait; S.wait = null; if (w) w.no(new Stop()); show(j, 'Parando…'); } else { drop(j); j.el.remove(); } }
    sent = null; mv(n === 1 ? '1 vídeo quitado de aquí.' : n + ' vídeos quitados de aquí.');
  }
  const CLR = 'Ya la he abierto en el otro: vaciar aquí';

  /* ---------- pantallas ---------- */
  function tab(t) { for (const k of ['run', 'txt']) { $('#v-' + k).hidden = k !== t; $('#t-' + k).setAttribute('aria-selected', k === t); } scrollTo(0, 0); }
  function draw() {
    const box = $('#texts'); box.replaceChildren(); $('#bulk').hidden = texts.length < 2; $('#t-txt').textContent = 'Textos' + (texts.length ? ' (' + texts.length + ')' : '');
    if (!texts.length) { const c = el('div', 'card'); c.appendChild(el('p', null, 'Aquí se guardan las transcripciones para copiarlas o compartirlas.')); box.appendChild(c); return; }
    for (const x of texts) {
      const c = el('div', 'card txt'), pre = el('pre', null, x.text), r = el('div', 'row'); pre.hidden = true;
      c.append(el('h3', null, x.name), el('div', 'meta', mmss(x.secs) + ' · ' + lname(x.lang) + ' · ' + new Date(x.ts).toLocaleDateString('es-ES')));
      r.append(btn('Copiar', () => copy(full(x)), 'pri'));
      if (navigator.share) r.append(btn('Compartir', () => share(full(x), fname(x.name))));
      r.append(btn('Guardar .txt', () => save(full(x), fname(x.name))));
      const v = btn('Ver', () => { pre.hidden = !pre.hidden; v.textContent = pre.hidden ? 'Ver' : 'Ocultar'; }); r.append(v);
      const d = btn('Borrar', () => { if (d.dataset.sure) { texts = texts.filter(t => t !== x); keep(); draw(); } else { d.dataset.sure = 1; d.textContent = '¿Seguro?'; setTimeout(() => { delete d.dataset.sure; d.textContent = 'Borrar'; }, 3000); } }); r.append(d);
      c.append(r, pre); box.appendChild(c);
    }
  }
  const allText = () => texts.map(full).join('\n\n' + '='.repeat(40) + '\n\n');

  $('#t-run').onclick = () => tab('run'); $('#t-txt').onclick = () => tab('txt');
  $('#lang').onchange = $('#qual').onchange = savePref;
  $('#gpu').onchange = () => { S.useGpu = $('#gpu').checked; S.gpuFail = null; gpuUi(''); savePref(); };
  $('#rep').onclick = () => R.download('informe manual');
  $('#copyall').onclick = () => copy(allText()); $('#saveall').onclick = () => save(allText(), 'transcripciones.txt');
  $('#paste').onclick = async () => { try { const t = (await navigator.clipboard.readText()).trim(); if (t) { const u = $('#urls'); u.value = (u.value.trim() ? u.value.trim() + '\n' : '') + t; } } catch (e) { $('#urls').focus(); toast('Mantén pulsado el cuadro y elige Pegar'); } };
  $('#pick').onclick = () => $('#file').click();
  $('#file').onchange = () => { for (const f of $('#file').files) addJob({ name: f.name.replace(/\.[^.]+$/, ''), file: f, info: { nombre: f.name, tamaño: f.size, tipo: f.type } }); $('#file').value = ''; pump(); };
  $('#go').onclick = () => {
    const found = [...new Set($('#urls').value.match(/https?:\/\/[^\s<>"]+/g) || [])];
    if (!found.length) { toast('Pega al menos un enlace que empiece por https://'); return; }
    const web = found.filter(u => !SH.media.can() && !SH.media.isDirect(u));
    if (web.length) { $('#noweb').hidden = false; $('#noweb').scrollIntoView({ block: 'center' }); toast('Ese enlace necesita la SampledHead App'); return; }
    found.forEach(u => addJob({ name: u, url: u })); $('#urls').value = ''; pump();
  };
  $('#mvget').onclick = preload; $('#mvfull').onclick = () => exportQ(true); $('#mvlist').onclick = () => exportQ(false); $('#mvclear').onclick = clearSent; $('#mvclear').textContent = CLR;
  $('#mvopen').onclick = () => $('#mvfile').click();
  $('#mvfile').onchange = async () => { const l = [...$('#mvfile').files]; $('#mvfile').value = ''; if (!l.length) return; mv('Abriendo la lista…'); try { await importQ(l); } catch (e) { R.step('Lista: ' + (e && e.message || e)); saveQ(); mv(String(e && e.message || e)); pump(); } };
  $('#noweb').hidden = SH.media.can(); $('#back').hidden = !!window.TX_WORKER;
  const q = new URLSearchParams(location.search).get('url'); if (q) $('#urls').value = q;
  $('#batgo').onclick = () => { try { A.batteryAsk(); } catch (e) { } };
  S.ready = initGpu();
  draw(); battery(); mv(); claim(restore);
  $('#ver').textContent = 'Transcriptor v' + VER;
  window.TX = { S, W, saveQ, texts: () => texts, cuts, clean, unloop, lname, LIST };
})();

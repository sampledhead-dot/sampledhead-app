/* Transcriptor · Sampled Head
   Enlace → audio (SH.media de sh-core: NewPipe en Android, yt-dlp en escritorio) → Whisper en el dispositivo → texto con tiempos.
   En la web normal solo valen archivos: YouTube no deja leer su audio desde otra página. */
(function () {
  'use strict';
  const VERSION = '26.12.81', VER = VERSION, SR = 16000, $ = s => document.querySelector(s), R = window.SH.report, KEY = 'transcriptor.textos', PREF = 'transcriptor.ajustes', GPUK = 'transcriptor.grafica';
  const MODELS = { tiny: 'onnx-community/whisper-tiny', base: 'onnx-community/whisper-base', small: 'onnx-community/whisper-small' };
  /* idiomas de la lista; al detectar valen los 100 de Whisper (nombre en español del propio navegador) */
  const LIST = ['ar', 'ca', 'cs', 'da', 'de', 'el', 'en', 'es', 'eu', 'fi', 'fr', 'gl', 'he', 'hi', 'hu', 'is', 'it', 'ja', 'ko', 'nl', 'no', 'pl', 'pt', 'ro', 'ru', 'sv', 'tr', 'uk', 'zh'];
  const EASY = ['en', 'es', 'fr', 'de', 'it', 'pt'];   // en los demás, Whisper pequeño falla bastante más
  const NAMES = { ar: 'árabe', ca: 'catalán', cs: 'checo', da: 'danés', de: 'alemán', el: 'griego', en: 'inglés', es: 'español', eu: 'euskera', fi: 'finés', fr: 'francés', gl: 'gallego', he: 'hebreo', hi: 'hindi', hu: 'húngaro', is: 'islandés', it: 'italiano', ja: 'japonés', ko: 'coreano', nl: 'neerlandés', no: 'noruego', pl: 'polaco', pt: 'portugués', ro: 'rumano', ru: 'ruso', sv: 'sueco', tr: 'turco', uk: 'ucraniano', zh: 'chino', jw: 'javanés' };
  const DN = (() => { try { return new Intl.DisplayNames(['es'], { type: 'language' }); } catch (e) { return null; } })();
  const lname = k => { if (NAMES[k]) return NAMES[k]; try { return DN && DN.of(k) || k; } catch (e) { return k; } };
  (() => { const s = document.querySelector('#lang'); LIST.map(k => [k, lname(k)]).sort((a, b) => a[1].localeCompare(b[1], 'es')).forEach(([k, n]) => s.add(new Option(n[0].toUpperCase() + n.slice(1), k))); })();
  const S = { queue: [], busy: false, now: null, gpu: false, worker: null, wait: null, seq: 0, lock: null };

  R.install({ me: 'Transcriptor', version: VER, auto: true, options: () => ({
    idioma: $('#lang').value, calidad: $('#qual').value, grafica: S.gpu ? (S.useGpu ? 'activada' : 'disponible, sin activar') : 'no disponible', grafica_fallo: S.gpuFail || null, origen_enlaces: SH.media.where(), textos_guardados: texts.length,
    idioma_detectado: S.det || null,
    actual: S.now && { nombre: S.now.name, enlace: S.now.url || null, archivo: S.now.info || null, etapa: S.now.stage, progreso: S.now.frac, segundos_audio: S.now.secs || null, trozos: S.now.parts || null, frases_hechas: S.now.segs.length }
  }) });

  /* ---------- textos guardados ---------- */
  let texts = []; try { texts = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { }
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(texts)); } catch (e) { toast('No queda sitio para guardar: borra textos antiguos'); } }
  try { const p = JSON.parse(localStorage.getItem(PREF) || '{}'); if (p.v === 2 && LIST.includes(p.lang)) $('#lang').value = p.lang; if (MODELS[p.qual]) $('#qual').value = p.qual; } catch (e) { }
  const savePref = () => { try { localStorage.setItem(PREF, JSON.stringify({ v: 2, lang: $('#lang').value, qual: $('#qual').value, gpu: S.gpu ? S.useGpu : undefined })); } catch (e) { } };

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
  async function decode(ab) {   // se decodifica ya a 16 kHz para gastar poca memoria en el móvil
    const C = window.OfflineAudioContext || window.webkitOfflineAudioContext, ctx = new C(1, 1, SR);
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
    S.useGpu = S.gpu && (p.gpu != null ? p.gpu : !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent));
    if (crash) { S.useGpu = false; S.gpuFail = 'la app se cerró al usarla'; mark(false); savePref(); }
    gpuUi(crash && S.gpu ? 'La última vez la app se cerró al usar la gráfica, así que está desactivada.' : '');
    R.step('Arranque · enlaces: ' + SH.media.where() + ' · gráfica: ' + (S.gpu ? (S.useGpu ? 'activada' : 'disponible') : 'no'));
  }
  const limit = (pr, ms, why) => { let t; return Promise.race([pr, new Promise((_, no) => { t = setTimeout(() => { S.wait = null; no(new Error(why)); }, ms); })]).finally(() => clearTimeout(t)); };
  /* algunas gráficas de móvil calculan mal y Whisper suelta signos o la misma sílaba sin parar */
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

  /* ---------- cola ---------- */
  class Stop extends Error { }
  function addJob(j) {
    j.id = ++S.seq; j.segs = []; j.frac = 0; j.stage = 'En cola'; j.lang = $('#lang').value; j.auto = j.lang === 'auto'; j.qual = $('#qual').value;
    const c = j.el = el('div', 'card job'); j.h = el('h3', null, j.name); j.st = el('div', 'meta st', 'En cola'); j.bar = el('i'); const b = el('div', 'bar'); b.appendChild(j.bar); j.live = el('div', 'live'); j.note = el('div', 'meta note'); j.note.hidden = true;
    j.x = btn('Cancelar', () => { j.stop = true; if (S.now === j) { kill(); const w = S.wait; S.wait = null; if (w) w.no(new Stop()); } else { S.queue = S.queue.filter(q => q !== j); c.remove(); } });
    const r = el('div', 'row'); r.appendChild(j.x); j.row = r; c.append(j.h, j.st, b, j.note, j.live, r); $('#jobs').appendChild(c); S.queue.push(j);
  }
  function show(j, stage, frac) { if (stage) { j.stage = stage; j.st.textContent = stage; } if (frac != null) { j.frac = frac; j.bar.style.width = Math.round(frac * 100) + '%'; } }
  async function awake(on) { try { if (on && navigator.wakeLock) S.lock = await navigator.wakeLock.request('screen'); else if (S.lock) { await S.lock.release(); S.lock = null; } } catch (e) { } }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.busy) awake(true); });

  async function run(j) {
    const alive = () => { if (j.stop) throw new Stop(); };
    let ab;
    if (j.file) { show(j, 'Leyendo el archivo…', 0.02); ab = await j.file.arrayBuffer(); }
    else {
      show(j, 'Buscando el audio…', 0.01);
      const r = await SH.media.fromUrl(j.url, p => { if (!j.stop) show(j, p.text || 'Descargando…', 0.15 * (p.frac || 0)); });
      ab = r.data; j.name = r.name || j.name; j.h.textContent = j.name; j.info = { nombre: r.name, tamaño: ab.byteLength, tipo: r.ext };
    }
    alive(); R.step('Audio listo: ' + JSON.stringify(j.info)); show(j, 'Preparando el audio…', 0.15);
    const a = await decode(ab); ab = null; j.secs = a.length / SR; alive();
    const list = cuts(a); j.parts = list.length; if (!list.length) throw new Error('El audio está vacío');
    R.step('Audio de ' + mmss(j.secs) + ' en ' + list.length + ' trozos');
    show(j, 'Cargando Whisper…', 0.16);
    const load = dev => ask({ type: 'load', model: MODELS[j.qual], device: dev }, null, m => show(j, 'Descargando Whisper (solo la primera vez): ' + Math.round(m.loaded / 1e6) + ' de ' + Math.round(m.total / 1e6) + ' MB', 0.16 + 0.09 * m.loaded / m.total));
    let dev = S.gpu && S.useGpu ? 'webgpu' : 'wasm';
    const back = async e => { if (e instanceof Stop || j.stop || dev === 'wasm') throw e; gpuOff(String(e && e.message || e).slice(0, 90)); dev = 'wasm'; show(j, 'Pasando al modo normal…'); await load(dev); };
    if (dev === 'webgpu') mark(true);
    try { await load(dev); } catch (e) { await back(e); }
    alive();
    if (j.auto) {
      show(j, 'Detectando el idioma…', 0.25); let top;
      try { if (dev === 'webgpu') mark(true); top = await findLang(a, list, j, alive); if (dev === 'webgpu') mark(false); }
      catch (e) { await back(e); alive(); top = await findLang(a, list, j, alive); }
      if (!top) throw new Error('No se ha encontrado voz en el audio');
      j.lang = top[0][0]; j.doubt = top[0][1] < 0.6; S.det = top.map(x => x[0] + ' ' + Math.round(x[1] * 100) + ' %').join(', ');
      R.step('Idioma detectado: ' + S.det);
      j.note.textContent = (j.doubt ? 'Idioma dudoso: parece ' + lname(top[0][0]) + (top[1] ? ' o ' + lname(top[1][0]) : '') + '. Si el texto no tiene sentido, elige tú el idioma y repite.' : 'Idioma detectado: ' + lname(j.lang) + '.')
        + (!EASY.includes(j.lang) && j.qual !== 'small' ? ' En este idioma acierta más la calidad Alta.' : '');
      j.note.hidden = false;
    }
    const t0 = Date.now(); let done = 0, first = true;
    for (const [p, q] of list) {
      alive(); const left = done ? (Date.now() - t0) / done * (a.length - p) / 1000 : 0;
      show(j, 'Transcribiendo ' + mmss(p / SR) + ' de ' + mmss(j.secs) + (left ? ' · quedan unos ' + (left < 60 ? Math.ceil(left) + ' s' : Math.ceil(left / 60) + ' min') : ''), 0.25 + 0.75 * p / a.length);
      const c = a.slice(p, q);
      if (rms(c) > 0.0015) {
        let m; const go = x => ask({ type: 'chunk', audio: x, language: j.lang }, [x.buffer]);
        if (dev === 'webgpu') {
          try {
            mark(true); m = await limit(go(c), first ? 180000 : 90000, 'tardaba demasiado');
            if (garbage(m.segs.map(s => s.t).join(' '))) throw new Error('devolvía texto sin sentido');
            mark(false);
          } catch (e) { await back(e); alive(); m = await go(a.slice(p, q)); }
        } else m = await go(c);
        first = false; alive();
        clean(j.segs, m.segs.map(s => ({ s: p / SR + s.s, t: s.t })));
        j.live.textContent = j.segs.slice(-6).map(s => s.t).join(' '); j.live.scrollTop = 1e6;
      }
      done += q - p;
    }
    if (!j.segs.length) throw new Error('No se ha encontrado voz en el audio');
    j.took = (Date.now() - t0) / 1000; j.dev = dev === 'webgpu' ? 'gráfica' : 'procesador';
    R.step('Hecho en ' + mmss(j.took) + ' con ' + j.dev + ' (' + (j.secs / j.took).toFixed(1) + '× tiempo real, Whisper ' + j.qual + ')');
  }
  function store(j, partial) {
    const x = { id: Date.now() + '-' + j.id, name: j.name + (partial ? ' (incompleto)' : ''), url: j.url || '', secs: j.secs || 0, lang: j.lang, det: j.auto || undefined, doubt: j.doubt || undefined, model: j.qual, ts: Date.now(), text: paragraphs(j.segs) };
    texts.unshift(x); keep(); draw(); return x;
  }
  async function pump() {
    if (S.busy) return; S.busy = true; awake(true); await S.ready;
    while (S.queue.length) {
      const j = S.now = S.queue.shift();
      try {
        R.step('Empieza: ' + (j.url || j.name)); await run(j); const x = store(j);
        show(j, 'Listo · ' + mmss(j.secs) + ' · transcrito en ' + mmss(j.took) + ' con ' + j.dev, 1); j.el.classList.add('ok'); j.live.textContent = '';
        j.row.replaceChildren(btn('Copiar', () => copy(full(x)), 'pri'), btn('Ver texto', () => tab('txt')));
      } catch (e) {
        const part = j.segs.length > 0, at = j.stage; if (part) store(j, true);
        if (e instanceof Stop || j.stop) { R.step('Cancelado'); show(j, 'Cancelado' + (part ? ' · lo hecho está en Textos' : ''), j.frac); j.row.remove(); }
        else {
          R.step('Error: ' + (e && e.message)); console.error(e); j.el.classList.add('err'); show(j, String(e && e.message || e) + (part ? ' · lo hecho está en Textos' : ''), j.frac);
          R.download('transcribir: ' + at, e);
          j.row.replaceChildren(btn('Reintentar', () => { j.el.remove(); addJob({ name: j.name, url: j.url, file: j.file, info: j.info }); pump(); }));
        }
      }
      mark(false); S.now = null;
    }
    S.busy = false; awake(false);
  }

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
  $('#noweb').hidden = SH.media.can(); $('#back').hidden = !!window.TX_WORKER;
  const q = new URLSearchParams(location.search).get('url'); if (q) $('#urls').value = q;
  S.ready = initGpu();
  draw();
  $('#ver').textContent = 'Transcriptor v' + VER;
  window.TX = { S, texts: () => texts, cuts, clean, unloop, lname, LIST };
})();

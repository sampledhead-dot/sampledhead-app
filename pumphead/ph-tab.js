/* PumpHead — pestaña de SampledHead App (1.86; reloj del Generador corregido en la 1.88)
 * Bombo + secuenciador de 16 pasos + sidechain (con fantasma y disparo por audio): el mismo motor que el plugin PumpHead (MPC Sample) y su web.
 * El secuenciador sigue el tempo y la marcha del Generador, del Looper o un tempo propio (con su ▶).
 *   - En vivo: se inserta en el máster (después de los FX del máster, antes del EQ) o en un canal del mixer.
 *   - Procesar pad: procesa la región del pad seleccionado (offline, en Worker) y la deja en el mismo pad
 *     (con Deshacer) o en el siguiente pad libre. También ⬇ WAV y «Enviar a…».
 * pumphead.js y ph-ui.js son copias de PumpHead/web (el mismo archivo en Tono-Pad, CrazyHead y la web): no se editan aquí.
 * Usa del sampler (globales): ctx, pads, sel, select, labels, resetPad, stop, nextEmpty, status, save, chOut, chDry,
 * fxEnd, mixEq, MXN, showTab. De sh-core.js: SH.ui.sendSheet, SH.wav.
 */
(function () {
  'use strict';
  const PT_VERSION = '1.0.0';
  const $g = s => document.querySelector(s);
  const KEY = 'sampledhead.pumphead';
  const X = { t: 'off', p: null, n: null, node: null, at: null, ui: null, bak: {}, busy: false, shown: false };
  try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j) { X.t = j.t == null ? 'off' : j.t; X.p = j.p || null; X.n = j.n || null; X.src = j.src || 'gen'; X.own = { bpm: j.bpm || 120, play: false, t0: 0 }; } } catch (e) {}
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify({ t: X.t, p: X.ui ? X.ui.params : X.p, n: X.ui ? X.ui.presetName : X.n, src: X.src, bpm: X.own.bpm })); } catch (e) {} };
  const params = () => X.ui ? X.ui.params : Object.assign(PumpHeadDSP.defaults(), X.p || {});
  const padLabel = i => (typeof pl === 'function' ? pl(i) : 'Pad ' + (i + 1));
  const msg = (t, warn) => { const m = $g('#phxmsg'); if (m) { m.textContent = t; m.style.color = warn ? '#ff8a6a' : ''; } };
  const log = (...a) => console.info('[PumpHead]', ...a);

  /* ---------------- En vivo ---------------- */
  function unroute() {
    if (!X.node || X.at == null) return;
    try { X.node.disconnect(); } catch (e) {}
    if (X.at === 'm') { try { fxEnd.disconnect(X.node); } catch (e) {} fxEnd.connect(mixEq[0]); }
    else { try { chOut[X.at].disconnect(X.node); } catch (e) {} chOut[X.at].connect(chDry[X.at]); }
    X.at = null;
  }
  async function route() {
    unroute();
    if (X.t !== 'off') {
      try {
        if (ctx.state === 'suspended') { try { await ctx.resume(); } catch (e) {} }
        if (!X.node) { X.node = await PumpHeadUI.createNode(ctx, m => { if (X.ui) X.ui.meters(m); }, params()); syncTime(); }
        if (X.t === 'm') { fxEnd.disconnect(mixEq[0]); fxEnd.connect(X.node); X.node.connect(mixEq[0]); }
        else { chOut[X.t].disconnect(chDry[X.t]); chOut[X.t].connect(X.node); X.node.connect(chDry[X.t]); }
        X.at = X.t; log('en vivo', X.t);
      } catch (e) { console.error('[PumpHead] insertar', e); X.t = 'off'; msg('PumpHead no puede sonar en vivo en este navegador: ' + (e.message || e), true); }
    }
    whereUI();
  }
  function whereUI() {
    document.querySelectorAll('#phxwhere button').forEach(b => b.classList.toggle('on', String(X.t) === b.dataset.t));
    const st = $g('#phxst'); if (!st) return;
    st.textContent = X.t === 'off' ? 'Apagado: no actúa en vivo. Puedes procesar un pad abajo.'
      : 'Suena en vivo en ' + (X.t === 'm' ? 'el máster (después de los FX del máster)' : 'el canal «' + MXN[X.t] + '» del mixer (los envíos de delay y reverb salen antes)') + '. Grabar y remuestrear lo incluyen.';
  }

  /* ---------------- Tempo y marcha (el secuenciador) ---------------- */
  // Fuente: 'gen' (Generador), 'lp' (Looper) u 'own' (tempo propio con su ▶). Se manda al motor cada 100 ms.
  X.src = X.src || 'gen'; X.own = X.own || { bpm: 120, play: false, t0: 0 };
  function clock() {
    const now = ctx.currentTime;
    // 1.88: el Generador programa por delante: el paso GP_.nd (semicorcheas, el mismo reloj para batería, bajo y teclas) sonará en
    // GP_.td. Antes se tomaba GP_.td como el arranque y la posición salía casi fija (el secuenciador no seguía al Generador).
    if (X.src === 'gen' && typeof G === 'object' && G) { const b = +G.bpm || 120; return G.play && typeof GP_ === 'object' ? { playing: true, bpm: b, beats: GP_.nd / 4, at: GP_.td } : { playing: false, bpm: b, beats: 0, at: now }; }
    if (X.src === 'lp' && typeof lp === 'object' && lp) { const b = (typeof lpBpm === 'function' && lpBpm()) || 120, on = lp.st === 'playing'; return { playing: on, bpm: b, beats: on ? (now - lp.start) * b / 60 : 0, at: now }; }
    const b = X.own.bpm || 120; return { playing: !!X.own.play, bpm: b, beats: X.own.play ? (now - X.own.t0) * b / 60 : 0, at: now };
  }
  let lastClk = '';
  function syncTime() {
    if (!X.node || !ctx) return;
    const c = clock(); X.node.setTime(c);
    const k = c.playing + '|' + Math.round(c.bpm); if (k !== lastClk) { lastClk = k; clockUI(); }
  }
  setInterval(syncTime, 100);
  function clockUI() {
    document.querySelectorAll('#phxsrc button').forEach(b => b.classList.toggle('on', X.src === b.dataset.s));
    const el = $g('#phxclk'); if (!el || !ctx) return; const c = clock();
    el.textContent = (X.src === 'gen' ? 'Generador' : X.src === 'lp' ? 'Looper' : 'Tempo propio') + ': ' + Math.round(c.bpm) + ' BPM · ' + (c.playing ? 'en marcha (el secuenciador suena)' : 'parado (el secuenciador espera; el disparo por audio sí funciona)');
    const ob = $g('#phxown'); if (ob) { ob.style.display = X.src === 'own' ? '' : 'none'; $g('#phxplay').textContent = X.own.play ? '■ Parar' : '▶ Marcha'; }
  }

  /* ---------------- Procesar pad ---------------- */
  function padRegion(i) {
    const p = pads[i]; if (!p || !p.buf) return null;
    const b = p.buf, n = b.length, a = Math.max(0, Math.floor((p.s || 0) * n)), z = Math.min(n, Math.max(a + 1, Math.ceil((p.e == null ? 1 : p.e) * n)));
    return { ch: [b.getChannelData(0).subarray(a, z), (b.numberOfChannels > 1 ? b.getChannelData(1) : b.getChannelData(0)).subarray(a, z)], sr: b.sampleRate };
  }
  async function renderPad(i, tail) {
    const r = padRegion(i); if (!r) throw new Error('El pad está vacío');
    const out = await PumpHeadUI.renderOffline(r.ch, r.sr, params(), { bpm: clock().bpm, beats0: 0 }, tail || 0, f => msg('Procesando… ' + Math.round(f * 100) + ' %'));
    let pk = 0; for (const c of out) for (let k = 0; k < c.length; k++) { const a = Math.abs(c[k]); if (a > pk) pk = a; }
    if (pk > 0.98) { const g = 0.98 / pk; for (const c of out) for (let k = 0; k < c.length; k++) c[k] *= g; }
    const b = ctx.createBuffer(2, out[0].length, r.sr); b.copyToChannel(out[0], 0); b.copyToChannel(out[1], 1);
    return b;
  }
  async function processPad() {
    if (X.busy) return;
    const i = sel, p = pads[i];
    if (!p || !p.buf) return msg('Selecciona un pad con sonido.', true);
    const where = $g('#phxdst').value, tail = $g('#phxtail').checked ? 2 : 0;
    let t = i;
    if (where === 'free') { t = nextEmpty(i); if (t == null || t < 0) return msg('No quedan pads libres: vacía uno o elige «el mismo pad».', true); }
    X.busy = true;
    try {
      const b = await renderPad(i, tail), name = 'PumpHead · ' + (p.name || padLabel(i)) + (X.ui ? ' · ' + X.ui.presetName.replace(/ \*$/, '') : '');
      const q = pads[t];
      if (t === i) X.bak[t] = { buf: q.buf, s: q.s, e: q.e, name: q.name };
      const keepLoop = !!p.loop;
      stop(t); resetPad(q); Object.assign(q, { buf: b, name, loop: keepLoop }); labels(t);
      try { select(t); } catch (e) {}
      msg('Hecho: ' + padLabel(i) + ' → ' + padLabel(t) + (t === i ? ' (Deshacer lo recupera)' : '') + '.');
      log('procesado', i, '→', t);
    } catch (e) { console.error('[PumpHead] procesar pad', e); msg('Error al procesar: ' + (e.message || e), true); }
    X.busy = false;
  }
  function undo() {
    const i = sel, b = X.bak[i];
    if (!b) return msg('Nada que deshacer en ' + padLabel(i) + '.', true);
    const q = pads[i]; stop(i); resetPad(q); Object.assign(q, { buf: b.buf, s: b.s, e: b.e, name: b.name }); labels(i); delete X.bak[i];
    try { select(i); } catch (e) {}
    msg('Recuperado ' + padLabel(i) + '.');
  }
  async function wav() {
    const i = sel; if (!pads[i] || !pads[i].buf) return msg('Selecciona un pad con sonido.', true);
    try { const b = await renderPad(i, $g('#phxtail').checked ? 2 : 0); save(new Blob([SH && SH.wav ? SH.wav.encode(b, 24) : new ArrayBuffer(0)], { type: 'audio/wav' }), 'PumpHead - ' + (pads[i].name || padLabel(i)).replace(/[\\/:*?"<>|]+/g, '') + '.wav'); msg('WAV descargado.'); }
    catch (e) { console.error('[PumpHead] WAV', e); msg('Error: ' + (e.message || e), true); }
  }
  function send() {
    const i = sel; if (!pads[i] || !pads[i].buf) return msg('Selecciona un pad con sonido.', true);
    if (!window.SH || !SH.ui || !SH.ui.sendSheet) return msg('«Enviar a…» no está disponible.', true);
    SH.ui.sendSheet({ from: 'sampler', kinds: ['pad', 'loop'], count: 1, getItems: async () => { const b = await renderPad(i, $g('#phxtail').checked ? 2 : 0); return [{ name: 'PumpHead · ' + (pads[i].name || padLabel(i)), kind: b.duration > 4 ? 'loop' : 'pad', audio: b }]; } });
  }

  /* ---------------- Interfaz ---------------- */
  const CSS = `
#phxpanel{display:none;padding:2px 2px 12px}
.unit.phx #phxpanel{display:block}
.unit.phx>.padzone{display:none!important}
.unit.phx>#phxpanel{grid-column:1/-1}
.unit.phx .padzone,.unit.phx .lcd,.unit.phx .ctl,.unit.phx .chips,.unit.phx .lpbar,.unit.phx .lpexp,.unit.phx .tuner,.unit.phx #banks{display:none}
#phxpanel .phc{background:var(--panel);border-radius:12px;padding:10px 12px;margin:0 0 10px}
#phxpanel h4{margin:0 0 6px;font-size:13px;letter-spacing:.04em;text-transform:uppercase;color:var(--mute)}
#phxpanel .row{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:6px}
#phxpanel .phc button,#phxpanel .phc select{background:var(--chip);color:var(--ink);border:0;border-radius:9px;padding:7px 11px;font:600 13px Barlow,system-ui,sans-serif;cursor:pointer}
#phxpanel .phc button.pri,#phxpanel .phc button.on{background:#39c6f0;color:#111}
#phxpanel .small{font-size:12px;color:var(--mute)}
`;
  function build() {
    if (X.ui || !window.PumpHeadUI || !document.querySelector('.unit')) return;
    if (!document.getElementById('phx-css')) { const st = document.createElement('style'); st.id = 'phx-css'; st.textContent = CSS; document.head.appendChild(st); }
    let panel = $g('#phxpanel'); if (!panel) { panel = document.createElement('div'); panel.id = 'phxpanel'; $g('.unit').appendChild(panel); }
    const chs = MXN.map((n, k) => `<button data-t="${k}">${n}</button>`).join('');
    panel.innerHTML = `
    <div class="phc"><h4>PumpHead en vivo</h4>
      <div class="row" id="phxwhere"><button data-t="off">Apagado</button><button data-t="m">Máster</button>${chs}</div>
      <div class="small" id="phxst" style="margin-top:6px"></div></div>
    <div class="phc"><h4>Tempo del secuenciador</h4>
      <div class="row" id="phxsrc"><button data-s="gen">Generador</button><button data-s="lp">Looper</button><button data-s="own">Propio</button></div>
      <div class="row" id="phxown"><label class="small">BPM <input type="number" id="phxbpm" min="40" max="240" style="width:70px"></label><button id="phxplay">▶ Marcha</button></div>
      <div class="small" id="phxclk" style="margin-top:6px"></div></div>
    <div class="phc"><h4>Procesar el pad seleccionado</h4>
      <div class="row"><span class="small" id="phxpad"></span><span class="small">→</span>
        <select id="phxdst"><option value="same">el mismo pad</option><option value="free">el siguiente pad libre</option></select>
        <label class="small"><input type="checkbox" id="phxtail"> cola 2 s</label></div>
      <div class="row"><button class="pri" id="phxgo">⚡ Procesar</button><button id="phxundo">↶ Deshacer</button><button id="phxwav">⬇ WAV</button><button id="phxsend">Enviar a…</button></div>
      <div class="small" id="phxmsg" style="margin-top:6px">Procesa la región del pad con los ajustes de abajo; el patrón empieza en el primer paso al tempo elegido arriba.</div></div>
    <div id="phxui"></div>
    <div class="small" style="margin:6px 2px">PumpHead ${PumpHeadDSP.VERSION} · también como plugin para la MPC Sample (Melodee y firmware de Akai) y en la web.</div>`;
    X.ui = PumpHeadUI.mount($g('#phxui'), { params: X.p || null, presetName: X.n || 'Inicio', onChange(p) { if (X.node) X.node.setParams(p); persist(); } });
    document.querySelectorAll('#phxwhere button').forEach(b => b.onclick = () => { X.t = b.dataset.t === 'off' || b.dataset.t === 'm' ? b.dataset.t : +b.dataset.t; persist(); route(); });
    $g('#phxgo').onclick = processPad;
    document.querySelectorAll('#phxsrc button').forEach(b => b.onclick = () => { X.src = b.dataset.s; persist(); syncTime(); clockUI(); });
    $g('#phxbpm').value = X.own.bpm; $g('#phxbpm').onchange = () => { const now = ctx.currentTime, beats = X.own.play ? (now - X.own.t0) * X.own.bpm / 60 : 0; X.own.bpm = Math.max(40, Math.min(240, +$g('#phxbpm').value || 120)); if (X.own.play) X.own.t0 = now - beats * 60 / X.own.bpm; persist(); syncTime(); clockUI(); };
    $g('#phxplay').onclick = async () => { try { if (ctx.state === 'suspended') await ctx.resume(); } catch (e) {} X.own.play = !X.own.play; X.own.t0 = ctx.currentTime + 0.02; syncTime(); clockUI(); }; $g('#phxundo').onclick = undo; $g('#phxwav').onclick = wav; $g('#phxsend').onclick = send;
    whereUI(); clockUI();
  }
  function padInfo() {
    const el = $g('#phxpad'); if (!el) return;
    const p = pads[sel]; el.textContent = p && p.buf ? padLabel(sel) + ' · ' + (p.name || '') + ' · ' + ((((p.e == null ? 1 : p.e) - (p.s || 0)) * p.buf.duration)).toFixed(2) + ' s' : padLabel(sel) + ' (vacío: elige un pad con sonido en la pestaña Sampler)';
  }
  window.phxShow = () => { build(); padInfo(); whereUI(); X.shown = true; };
  window.phxHide = () => {};
  // si estaba insertado en vivo, se vuelve a insertar al abrir la app (tras el primer toque, cuando el audio arranca)
  if (X.t !== 'off') { const go = () => { document.removeEventListener('pointerdown', go, true); route(); }; document.addEventListener('pointerdown', go, true); }
  window.PUMPTAB = { X, route, processPad, undo, renderPad, version: PT_VERSION };
})();

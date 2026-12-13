/* PumpHead · interfaz web (Sampled Head) — v1.0.0. Necesita pumphead.js (PumpHeadDSP).
   Panel en tres bloques como el plugin: BOMBO · SECUENCIADOR (rejilla de 16 pasos: toca para poner o quitar, arrastra arriba o
   abajo para la fuerza) · SIDECHAIN (con la reducción en vivo).
   Uso:
     var ui = PumpHeadUI.mount(contenedor, { params, presetName, onChange(p) });   ui.params · ui.presetName · ui.set(p, nombre) · ui.meters({gr, kick, step})
     var node = await PumpHeadUI.createNode(ctx, onMeters, params);   node.setParams(p) · node.setTime({playing, bpm, beats, at}) · node.setBypass(b)
     var [L, R] = await PumpHeadUI.renderOffline(canales, sr, params, { bpm, beats0 }, colaSeg, onProgress)   (en un Worker)
   Es el mismo archivo en SampledHead App, CrazyHead, TonoPad y la web de PumpHead: si se cambia, copiarlo a todas. */
(function (G) {
'use strict';
var D = G.PumpHeadDSP;
var CSS = '\
.phui{--php:#1a2130;--phw:#0b0f16;--phg:#2a3346;--pht:#e8ecf2;--phd:#7d8799;--phc:#39c6f0;--phk:#ff8a2a;color:var(--pht);font:14px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}\
.phui *{box-sizing:border-box}\
.phui .phtop{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px}\
.phui select{min-height:44px;border-radius:8px;background:#141b27;color:var(--pht);border:1px solid #2f3a50;padding:0 8px;font-size:14px;max-width:100%}\
.phui .phtop select{flex:1;min-width:180px}\
.phui .phdev{display:grid;grid-template-columns:1fr 1.4fr 1fr;gap:10px}\
.phui .phcol{background:var(--php);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:10px;min-width:0}\
.phui h5{margin:0;font-size:12px;letter-spacing:2px;color:var(--phc);font-weight:700}\
.phui .phk{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:8px}\
.phui .phkn{display:flex;flex-direction:column;align-items:center;gap:3px;user-select:none;-webkit-user-select:none;touch-action:none;cursor:ns-resize}\
.phui .phkn svg{width:52px;height:52px}\
.phui .phkn .l{font-size:11px;letter-spacing:1px;color:var(--phd);text-transform:uppercase;text-align:center}\
.phui .phkn .v{font:12px ui-monospace,Menlo,Consolas,monospace}\
.phui .pht{display:inline-flex;align-items:center;gap:8px;min-height:40px;cursor:pointer;font-size:12px;letter-spacing:1.5px;color:var(--phd);background:none;border:0;padding:0}\
.phui .pht i{width:14px;height:14px;border-radius:50%;background:#3a2d1c;display:inline-block}\
.phui .pht.on{color:var(--pht)}.phui .pht.on i{background:var(--phk);box-shadow:0 0 8px var(--phk)}\
.phui .phgrid{display:grid;grid-template-columns:repeat(16,1fr);gap:3px;touch-action:none}\
.phui .phgrid div{height:64px;border-radius:4px;position:relative;cursor:pointer;background:#2b2f38}\
.phui .phgrid div.b{background:#22314a}.phui .phgrid div.off{opacity:.3}\
.phui .phgrid div b{position:absolute;left:3px;right:3px;bottom:3px;border-radius:2px;background:var(--phk)}\
.phui .phgrid div.now{outline:2px solid var(--pht);outline-offset:-2px}\
.phui .phgrid.ghost div b{background:#8a6a4a}\
.phui .phrow{display:flex;gap:8px;flex-wrap:wrap;align-items:center}\
.phui .phrow label{font-size:12px;color:var(--phd);display:flex;flex-direction:column;gap:3px}\
.phui .phgr{height:10px;background:var(--phw);border-radius:4px;overflow:hidden}.phui .phgr b{display:block;height:100%;width:0;background:var(--phc)}\
.phui .phgrt{display:flex;justify-content:space-between;font-size:11px;color:var(--phd);letter-spacing:1px}\
.phui .phtabs{display:none}\
@media (max-width:760px){.phui .phdev{grid-template-columns:1fr}.phui .phcol{display:none}.phui .phcol.show{display:flex}\
.phui .phtabs{display:flex;gap:4px;margin-bottom:8px}.phui .phtabs button{flex:1;min-height:44px;border:0;border-radius:8px;background:#141b27;color:var(--phd);font-size:14px}\
.phui .phtabs button.on{background:var(--phc);color:#111}.phui .phgrid div{height:56px}}\
';
function pct(v) { return Math.round(v * 100) + '%'; }
function ms(v) { return v < 10 ? v.toFixed(1) + ' ms' : Math.round(v) + ' ms'; }
function sdb(v) { return (v > 0 ? '+' : '') + v.toFixed(1) + ' dB'; }
var KN = {
  tune: { lab: 'Tune', min: 20, max: 100, fmt: function (v) { return v.toFixed(1) + ' Hz'; }, col: 0 },
  decay: { lab: 'Decay', min: 50, max: 2000, log: true, fmt: ms, col: 0 },
  kickVol: { lab: 'Volumen', min: 0, max: 1, fmt: pct, col: 0 },
  wave: { lab: 'Onda', min: 0, max: 1, fmt: pct, col: 0 },
  body: { lab: 'Cuerpo', min: 0, max: 1, fmt: pct, col: 0 },
  hardness: { lab: 'Dureza', min: 0, max: 1, fmt: pct, col: 0 },
  impact: { lab: 'Impacto', min: 0, max: 1, fmt: pct, col: 0 },
  punch: { lab: 'Punch', min: 0, max: 1, fmt: pct, col: 0 },
  punchDecay: { lab: 'P. decay', min: 5, max: 300, log: true, fmt: ms, col: 0 },
  gain: { lab: 'Ganancia', min: -24, max: 12, fmt: sdb, col: 0 },
  groove: { lab: 'Groove', min: 0, max: 1, fmt: pct, col: 1 },
  sens: { lab: 'Sensib.', min: 0, max: 1, fmt: pct, col: 1 },
  depth: { lab: 'Cantidad', min: 0, max: 1, fmt: pct, col: 2 },
  thresh: { lab: 'Umbral', min: -60, max: 0, fmt: sdb, col: 2 },
  ratio: { lab: 'Ratio', min: 1, max: 20, fmt: function (v) { return v.toFixed(1) + ':1'; }, col: 2 },
  attack: { lab: 'Attack', min: 0.1, max: 100, log: true, fmt: ms, col: 2 },
  release: { lab: 'Release', min: 10, max: 1000, log: true, fmt: ms, col: 2 },
  makeup: { lab: 'Makeup', min: 0, max: 12, fmt: sdb, col: 2 }
};
function toN(d, v) { return d.log ? Math.log(v / d.min) / Math.log(d.max / d.min) : (v - d.min) / (d.max - d.min); }
function fromN(d, n) { n = Math.min(1, Math.max(0, n)); return d.log ? d.min * Math.pow(d.max / d.min, n) : d.min + n * (d.max - d.min); }
function arc(a0, a1, r) { var p = function (a) { return [26 + r * Math.sin(a), 26 - r * Math.cos(a)]; }, s = p(a0), e = p(a1); return 'M' + s[0] + ' ' + s[1] + ' A' + r + ' ' + r + ' 0 ' + (a1 - a0 > Math.PI ? 1 : 0) + ' 1 ' + e[0] + ' ' + e[1]; }
var uid = 0;

function mount(root, opts) {
  opts = opts || {};
  if (!document.getElementById('phui-css')) { var st = document.createElement('style'); st.id = 'phui-css'; st.textContent = CSS; document.head.appendChild(st); }
  var P = D.defaults(), op = opts.params || {};
  for (var k0 in op) if (k0 in P) P[k0] = k0 === 'grid' ? op.grid.slice() : op[k0];
  var id = 'ph' + (++uid), self = { params: P, presetName: opts.presetName || 'Inicio' };
  var opt = D.PRESETS.map(function (p, i) { return '<option value="' + i + '">' + String(i + 1).padStart(2, '0') + ' · ' + p.name + '</option>'; }).join('');
  var rOpt = D.RHYTHMS.map(function (r, i) { return '<option value="' + i + '">' + r.name + '</option>'; }).join('');
  var lOpt = ''; for (var l = 4; l <= 16; l++) lOpt += '<option value="' + l + '">' + l + ' pasos</option>';
  var resOpt = D.RES_NAMES.map(function (r, i) { return '<option value="' + i + '">' + r + '</option>'; }).join('');
  root.innerHTML = '<div class="phui" id="' + id + '">' +
    '<div class="phtop"><select class="pre" aria-label="Preset de PumpHead">' + opt + '<option value="-1" hidden>(editado)</option></select></div>' +
    '<div class="phtabs"><button class="on" data-t="1">Pasos</button><button data-t="0">Bombo</button><button data-t="2">Sidechain</button></div>' +
    '<div class="phdev">' +
    '<div class="phcol" data-c="0"><h5>BOMBO</h5><button class="pht" data-b="ghost"><i></i>FANTASMA (NO SUENA, SÍ BOMBEA)</button><div class="phk k0"></div></div>' +
    '<div class="phcol show" data-c="1"><h5>SECUENCIADOR</h5><div class="phgrid"></div>' +
    '<div class="phrow"><label>Ritmo<select class="rh">' + rOpt + '</select></label><label>Largo<select class="ln">' + lOpt + '</select></label><label>Paso<select class="rs">' + resOpt + '</select></label>' +
    '<label>Disparo<select class="tg"><option value="0">Pasos</option><option value="1">Audio que entra</option><option value="2">Los dos</option></select></label></div>' +
    '<div class="phk k1"></div></div>' +
    '<div class="phcol" data-c="2"><h5>SIDECHAIN</h5><div class="phgrt"><span>REDUCCIÓN</span><span class="grv">0 dB</span></div><div class="phgr"><b></b></div><div class="phk k2"></div></div>' +
    '</div></div>';
  var R = root.querySelector('#' + id), q = function (s) { return R.querySelector(s); }, sel = q('.pre'), kn = {}, cells = [];
  function changed(fromPreset) {
    if (!fromPreset) { self.presetName = (self.presetName || '').replace(/ \*$/, '') + ' *'; sel.value = '-1'; }
    draw(); if (opts.onChange) opts.onChange(P);
  }
  Object.keys(KN).forEach(function (k) {
    var d = KN[k], el = document.createElement('div'); el.className = 'phkn'; el.title = 'Arrastra arriba o abajo · doble clic: valor de fábrica';
    el.innerHTML = '<svg viewBox="0 0 52 52"><path d="' + arc(-2.36, 2.36, 20) + '" stroke="#2f3a50" stroke-width="4" fill="none" stroke-linecap="round"/><path class="a" stroke="' + (d.col === 2 ? '#39c6f0' : '#ff8a2a') + '" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="26" cy="26" r="12.5" fill="#9aa3b2" stroke="#141b27" stroke-width="2"/><line class="p" x1="26" y1="26" x2="26" y2="16" stroke="#0b0f16" stroke-width="3" stroke-linecap="round"/></svg><div class="l">' + d.lab + '</div><div class="v"></div>';
    q('.k' + d.col).appendChild(el); kn[k] = el;
    var sy = 0, sn = 0, drag = false;
    el.addEventListener('pointerdown', function (ev) { drag = true; try { el.setPointerCapture(ev.pointerId); } catch (e) {} sy = ev.clientY; sn = toN(d, P[k]); ev.preventDefault(); });
    el.addEventListener('pointermove', function (ev) { if (!drag) return; P[k] = fromN(d, sn + (sy - ev.clientY) * (ev.shiftKey ? 0.001 : 0.005)); changed(); });
    el.addEventListener('pointerup', function () { drag = false; }); el.addEventListener('pointercancel', function () { drag = false; });
    el.addEventListener('dblclick', function () { P[k] = D.DEFAULTS[k]; changed(); });
    el.addEventListener('wheel', function (ev) { ev.preventDefault(); P[k] = fromN(d, toN(d, P[k]) - Math.sign(ev.deltaY) * 0.01); changed(); }, { passive: false });
  });
  // rejilla: tocar = poner/quitar; arrastrar en vertical = fuerza. Editar un ritmo de serie lo copia a la rejilla.
  var grid = q('.phgrid');
  function toGrid() { var r = Math.round(P.rhythm); if (r !== 0) { P.grid = Array.prototype.slice.call(D.RHYTHMS[r].v); P.rhythm = 0; } }
  for (var c = 0; c < 16; c++) (function (c) {
    var el = document.createElement('div'); el.title = 'Paso ' + (c + 1) + ': toca para poner o quitar; arrastra arriba o abajo para la fuerza';
    el.innerHTML = '<b></b>'; grid.appendChild(el); cells.push(el);
    var sy = 0, sv = 0, moved = false, down = false;
    el.addEventListener('pointerdown', function (ev) { down = true; moved = false; try { el.setPointerCapture(ev.pointerId); } catch (e) {} sy = ev.clientY; toGrid(); sv = P.grid[c]; ev.preventDefault(); });
    el.addEventListener('pointermove', function (ev) { if (!down) return; var dy = sy - ev.clientY; if (Math.abs(dy) > 4) moved = true; if (moved) { P.grid[c] = Math.max(0.05, Math.min(1, (sv || 0.5) + dy / 60)); changed(); } });
    el.addEventListener('pointerup', function () { if (down && !moved) { P.grid[c] = P.grid[c] > 0.001 ? 0 : 1; changed(); } down = false; });
    el.addEventListener('pointercancel', function () { down = false; });
  })(c);
  q('.rh').onchange = function () { P.rhythm = +this.value; changed(); };
  q('.ln').onchange = function () { P.length = +this.value; changed(); };
  q('.rs').onchange = function () { P.res = +this.value; changed(); };
  q('.tg').onchange = function () { P.trigger = +this.value; changed(); };
  R.querySelectorAll('.pht').forEach(function (b) { b.onclick = function () { P[b.dataset.b] = !P[b.dataset.b]; changed(); }; });
  R.querySelectorAll('.phtabs button').forEach(function (b) { b.onclick = function () {
    R.querySelectorAll('.phtabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
    R.querySelectorAll('.phcol').forEach(function (c) { c.classList.toggle('show', c.dataset.c === b.dataset.t); }); }; });
  sel.onchange = function () { var i = +sel.value; if (i >= 0) loadPreset(i); };
  function loadPreset(i) { var pr = D.PRESETS[i]; if (!pr) return; var d = D.defaults(); for (var k in d) P[k] = d[k]; for (var k2 in pr.p) P[k2] = pr.p[k2]; self.presetName = pr.name; sel.value = String(i); changed(true); }
  var curStep = -1;
  function drawGrid() {
    var r = Math.round(P.rhythm), len = Math.round(P.length);
    for (var c = 0; c < 16; c++) {
      var v = r === 0 ? P.grid[c] : D.RHYTHMS[r].v[c], el = cells[c];
      el.className = (Math.floor(c / 4) % 2 ? 'b' : '') + (c >= len ? ' off' : '') + (c === curStep ? ' now' : '');
      el.firstChild.style.height = v > 0.001 ? Math.max(6, v * 100 - 8) + '%' : '0';
    }
    grid.classList.toggle('ghost', !!P.ghost);
  }
  function draw() {
    Object.keys(KN).forEach(function (k) {
      var d = KN[k], el = kn[k], a = -2.36 + 4.72 * toN(d, P[k]);
      el.querySelector('.a').setAttribute('d', a + 2.36 < 0.02 ? '' : arc(-2.36, a, 20));
      el.querySelector('.p').setAttribute('x2', 26 + 10 * Math.sin(a)); el.querySelector('.p').setAttribute('y2', 26 - 10 * Math.cos(a));
      el.querySelector('.v').textContent = d.fmt(P[k]);
    });
    R.querySelectorAll('.pht').forEach(function (b) { b.classList.toggle('on', !!P[b.dataset.b]); });
    q('.rh').value = String(Math.round(P.rhythm)); q('.ln').value = String(Math.round(P.length)); q('.rs').value = String(Math.round(P.res)); q('.tg').value = String(Math.round(P.trigger));
    drawGrid();
  }
  self.meters = function (m) {
    var g = Math.min(30, m.gr || 0); q('.phgr b').style.width = (g / 30 * 100) + '%'; q('.grv').textContent = '−' + g.toFixed(1) + ' dB';
    if (m.step !== curStep) { curStep = m.step == null ? -1 : m.step; drawGrid(); }
  };
  self.set = function (p, name) { for (var k in p) if (k in P) P[k] = k === 'grid' ? p.grid.slice() : p[k]; if (name) self.presetName = name; var i = D.PRESETS.findIndex(function (x) { return x.name === self.presetName; }); sel.value = String(i); draw(); };
  self.loadPreset = loadPreset;
  sel.value = String(D.PRESETS.findIndex(function (x) { return x.name === self.presetName; }));
  draw();
  return self;
}

function addModule(ctx, code) {
  return ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'application/javascript' }))).catch(function () {
    return ctx.audioWorklet.addModule('data:application/javascript;base64,' + btoa(unescape(encodeURIComponent(code))));
  });
}
function createNode(ctx, onMeters, params) {
  if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') return Promise.reject(new Error('Este navegador no tiene AudioWorklet'));
  if (!ctx.__phReady) ctx.__phReady = addModule(ctx, D.workletSource());
  return ctx.__phReady.then(function () {
    var n = new AudioWorkletNode(ctx, 'pumphead', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { params: params ? JSON.parse(JSON.stringify(params)) : null } });
    n.setParams = function (p) { n.port.postMessage({ params: JSON.parse(JSON.stringify(p)) }); };
    n.setTime = function (t) { n.port.postMessage({ time: { playing: !!t.playing, bpm: t.bpm || 120, beats: t.beats || 0, at: t.at != null ? t.at : ctx.currentTime } }); };
    n.setBypass = function (b) { n.port.postMessage({ bypass: !!b }); };
    n.resetDsp = function () { n.port.postMessage({ reset: true }); };
    if (onMeters) n.port.onmessage = function (m) { onMeters(m.data); };
    return n;
  });
}
function renderOffline(chans, sr, params, time, tailSec, onProgress) {
  var L = chans[0], R = chans[1] || chans[0];
  return new Promise(function (ok, ko) {
    var w = null;
    try {
      var src = '(' + G.phPumpHeadSource + ')(self);\nonmessage=function(m){var d=m.data;try{var r=PumpHeadDSP.processBuffers([d.L,d.R],d.sr,d.p,d.time,d.t,function(f){postMessage({f:f})});postMessage({L:r[0],R:r[1]},[r[0].buffer,r[1].buffer]);}catch(e){postMessage({err:String(e&&e.message||e)})}};';
      w = new Worker(URL.createObjectURL(new Blob([src], { type: 'application/javascript' })));
    } catch (e) { w = null; }
    var local = function () { try { ok(D.processBuffers([L, R], sr, params, time, tailSec, onProgress)); } catch (e) { ko(e); } };
    if (!w) return local();
    w.onmessage = function (m) { var d = m.data; if (d.f != null) { if (onProgress) onProgress(d.f); return; } w.terminate(); if (d.err) ko(new Error(d.err)); else ok([d.L, d.R]); };
    w.onerror = function () { w.terminate(); local(); };
    w.postMessage({ L: L.slice(), R: R.slice(), sr: sr, p: JSON.parse(JSON.stringify(params)), time: time || {}, t: tailSec || 0 });
  });
}
G.phPumpHeadSource = G.phPumpHead ? G.phPumpHead.toString() : '';
G.PumpHeadUI = { mount: mount, createNode: createNode, renderOffline: renderOffline, KNOBS: KN };
})(typeof window !== 'undefined' ? window : globalThis);

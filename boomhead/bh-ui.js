/* BoomHead · interfaz web (Sampled Head) — v1.1.0 (1.1: el Boom se elige por nota en un teclado de una octava, con octava 1 o 2, o por Hz). Necesita boomhead.js (BoomHeadDSP).
   Panel con las tres columnas del Drum Buss: entrada y Drive · Crunch, Damp y Transients · Boom con medidores.
   Uso:
     var ui = BoomHeadUI.mount(contenedor, { params, onChange(p), presetName });   ui.params · ui.presetName · ui.set(p) · ui.meters([bass, out, gr])
     var node = await BoomHeadUI.createNode(ctx, onMeters);   node.setParams(p) · node.setBypass(b)   (AudioWorkletNode, estéreo)
     var [L, R] = await BoomHeadUI.renderOffline(canales, sr, params, colaSeg, onProgress)   (en un Worker; si no hay, en el hilo principal)
   Es el mismo archivo en Tono-Pad, SampledHead App, CrazyHead y la web de BoomHead: si se cambia, copiarlo a todas. */
(function (G) {
'use strict';
var D = G.BoomHeadDSP;
var CSS = '\
.bhui{--bhp:#26282c;--bhw:#151619;--bhg:#34373d;--bht:#e6e3dc;--bhd:#8d8a84;--bha:#f2b43a;--bho:#ff8a2a;color:var(--bht);font:14px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}\
.bhui *{box-sizing:border-box}\
.bhui .bhtop{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px}\
.bhui select{min-height:44px;border-radius:8px;background:#1b1c1f;color:var(--bht);border:1px solid #3a3d43;padding:0 8px;font-size:14px;max-width:100%;flex:1;min-width:180px}\
.bhui .bhdev{display:grid;grid-template-columns:1fr 1.25fr 1fr;gap:10px}\
.bhui .bhcol{background:var(--bhp);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:10px;min-width:0}\
.bhui h5{margin:0;font-size:12px;letter-spacing:2px;color:var(--bha);font-weight:700}\
.bhui .bhk{display:grid;grid-template-columns:repeat(auto-fill,minmax(80px,1fr));gap:8px}\
.bhui .bhkn{display:flex;flex-direction:column;align-items:center;gap:3px;user-select:none;-webkit-user-select:none;touch-action:none;cursor:ns-resize}\
.bhui .bhkn svg{width:54px;height:54px}\
.bhui .bhkn .l{font-size:11px;letter-spacing:1.2px;color:var(--bhd);text-transform:uppercase}\
.bhui .bhkn .v{font:12px ui-monospace,Menlo,Consolas,monospace}\
.bhui .bhseg{display:flex;gap:4px}\
.bhui .bhseg button{flex:1;min-height:40px;border-radius:6px;border:0;background:var(--bhw);color:var(--bhd);font-size:12px;letter-spacing:1px;cursor:pointer}\
.bhui .bhseg button.on{background:var(--bha);color:#111}\
.bhui .bht{display:inline-flex;align-items:center;gap:8px;min-height:40px;cursor:pointer;font-size:12px;letter-spacing:1.5px;color:var(--bhd);background:none;border:0;padding:0}\
.bhui .bht i{width:14px;height:14px;border-radius:50%;background:#4a3f28;display:inline-block}\
.bhui .bht.on{color:var(--bht)}.bhui .bht.on i{background:var(--bha);box-shadow:0 0 8px var(--bha)}\
.bhui canvas{width:100%;background:var(--bhw);border-radius:6px;display:block}\
.bhui .bhbr{display:flex;align-items:flex-end;gap:12px}\
.bhui .bhhz{font-size:32px;font-weight:700;line-height:1}\
.bhui .bhnt{color:var(--bhd);font-size:14px}.bhui .bhnt.on{color:var(--bha)}\
.bhui .bhm{display:flex;gap:10px;margin-left:auto}\
.bhui .bhm>div>div{width:12px;height:80px;background:var(--bhw);border-radius:3px;position:relative;overflow:hidden}\
.bhui .bhm b{position:absolute;left:0;right:0;bottom:0;height:0}\
.bhui .bhm span{display:block;font-size:10px;color:var(--bhd);text-align:center}\
.bhui .bhkb{position:relative;height:66px;display:flex;gap:2px;user-select:none;-webkit-user-select:none}\
.bhui .bhkb .w{flex:1;background:#d9d6cf;border-radius:0 0 5px 5px;border:0;cursor:pointer;display:flex;align-items:flex-end;justify-content:center;padding-bottom:4px;font:700 11px system-ui,sans-serif;color:#555}\
.bhui .bhkb .k{position:absolute;top:0;width:9%;height:58%;background:#1b1c1f;border:1px solid #444;border-radius:0 0 4px 4px;cursor:pointer;z-index:2;padding:0}\
.bhui .bhkb .w.on{background:var(--bha);color:#111}.bhui .bhkb .k.on{background:var(--bha);border-color:var(--bha)}\
.bhui .bhkb.hz .w,.bhui .bhkb.hz .k{opacity:.35}\
.bhui .bhtabs{display:none}\
@media (max-width:760px){.bhui .bhdev{grid-template-columns:1fr}.bhui .bhcol{display:none}.bhui .bhcol.show{display:flex}\
.bhui .bhtabs{display:flex;gap:4px;margin-bottom:8px}.bhui .bhtabs button{flex:1;min-height:44px;border:0;border-radius:8px;background:#1b1c1f;color:var(--bhd);font-size:14px}\
.bhui .bhtabs button.on{background:var(--bha);color:#111}}\
';
function pct(v) { return Math.round(v * 100) + '%'; }
function hz(v) { return v >= 1000 ? (v / 1000).toFixed(2) + ' kHz' : Math.round(v) + ' Hz'; }
function sdb(v) { return (v > 0 ? '+' : '') + v.toFixed(1) + ' dB'; }
var KN = {
  trimDb: { lab: 'Trim', min: -40, max: 0, fmt: sdb, col: 0 },
  drive: { lab: 'Drive', min: 0, max: 1, fmt: pct, col: 0 },
  crunch: { lab: 'Crunch', min: 0, max: 1, fmt: pct, col: 1 },
  damp: { lab: 'Damp', min: 500, max: 20000, log: true, fmt: hz, col: 1 },
  transients: { lab: 'Transients', min: -1, max: 1, bip: true, fmt: function (v) { return (v > 0 ? '+' : '') + Math.round(v * 100) + '%'; }, col: 1 },
  outDb: { lab: 'Output', min: -40, max: 3, fmt: sdb, col: 1 },
  mix: { lab: 'Dry/Wet', min: 0, max: 1, fmt: pct, col: 1 },
  boom: { lab: 'Boom', min: 0, max: 1, fmt: pct, col: 2 },
  freq: { lab: 'Freq', min: 30, max: 90, fmt: function (v) { return v.toFixed(1) + ' Hz'; }, col: 2 },
  decay: { lab: 'Decay', min: 0, max: 1, fmt: pct, col: 2 }
};
var NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function toN(d, v) { return d.log ? Math.log(v / d.min) / Math.log(d.max / d.min) : (v - d.min) / (d.max - d.min); }
function fromN(d, n) { n = Math.min(1, Math.max(0, n)); return d.log ? d.min * Math.pow(d.max / d.min, n) : d.min + n * (d.max - d.min); }
function arc(a0, a1, r) { var p = function (a) { return [27 + r * Math.sin(a), 27 - r * Math.cos(a)]; }, s = p(a0), e = p(a1); return 'M' + s[0] + ' ' + s[1] + ' A' + r + ' ' + r + ' 0 ' + (a1 - a0 > Math.PI ? 1 : 0) + ' 1 ' + e[0] + ' ' + e[1]; }
var uid = 0;

function mount(root, opts) {
  opts = opts || {};
  if (!document.getElementById('bhui-css')) { var st = document.createElement('style'); st.id = 'bhui-css'; st.textContent = CSS; document.head.appendChild(st); }
  var id = 'bh' + (++uid), P = Object.assign(D.defaults(), opts.params || {}), self = { params: P, presetName: opts.presetName || 'Inicio' };
  var opt = D.PRESETS.map(function (p, i) { return '<option value="' + i + '">' + String(i + 1).padStart(2, '0') + ' · ' + p.name + '</option>'; }).join('');
  root.innerHTML = '<div class="bhui" id="' + id + '">' +
    '<div class="bhtop"><select aria-label="Preset de BoomHead">' + opt + '<option value="-1" hidden>(editado)</option></select></div>' +
    '<div class="bhtabs"><button class="on" data-t="0">Drive</button><button data-t="1">Tono</button><button data-t="2">Boom</button></div>' +
    '<div class="bhdev">' +
    '<div class="bhcol show" data-c="0"><h5>ENTRADA Y DRIVE</h5><button class="bht" data-b="comp"><i></i>COMP</button>' +
    '<div class="bhseg"><button data-v="0">SOFT</button><button data-v="1">MEDIUM</button><button data-v="2">HARD</button></div>' +
    '<canvas class="cv0" width="300" height="130"></canvas><div class="bhk k0"></div></div>' +
    '<div class="bhcol" data-c="1"><h5>CRUNCH · DAMP · TRANSIENTS</h5><canvas class="cv1" width="400" height="140"></canvas><div class="bhk k1"></div></div>' +
    '<div class="bhcol" data-c="2"><h5>BOOM</h5><div class="bhbr"><div><div class="bhhz">50.0</div><div class="bhnt">HZ</div></div>' +
    '<div class="bhm"><div><div><b class="mb" style="background:var(--bho)"></b></div><span>BASS</span></div><div><div><b class="mo" style="background:#7fd36b"></b></div><span>OUT</span></div></div></div>' +
    '<div class="bhkb"></div><div class="bhseg bhoct"><button data-o="1">OCTAVA 1</button><button data-o="2">OCTAVA 2</button><button data-o="0" title="Elegir por frecuencia (Hz), como en el Drum Buss">HZ</button></div>' +
    '<div style="display:flex;gap:14px;flex-wrap:wrap"><button class="bht bhforce" data-b="force"><i></i>FORCE TO NOTE</button><button class="bht" data-b="audition"><i></i>SOLO BOOM</button></div>' +
    '<div class="bhk k2"></div></div></div></div>';
  var R = root.querySelector('#' + id), q = function (s) { return R.querySelector(s); }, sel = q('select'), kn = {};
  function changed(fromPreset) {
    if (!fromPreset) { self.presetName = (self.presetName || '').replace(/ \*$/, '') + ' *'; sel.value = '-1'; }
    draw(); if (opts.onChange) opts.onChange(P);
  }
  Object.keys(KN).forEach(function (k) {
    var d = KN[k], el = document.createElement('div'); el.className = 'bhkn'; el.title = 'Arrastra arriba o abajo · doble clic: valor de fábrica';
    el.innerHTML = '<svg viewBox="0 0 54 54"><path d="' + arc(-2.36, 2.36, 21) + '" stroke="#3a3d43" stroke-width="4" fill="none" stroke-linecap="round"/><path class="a" stroke="' + (d.col === 2 ? '#ff8a2a' : '#f2b43a') + '" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="27" cy="27" r="13" fill="#9c9a96" stroke="#1b1c1f" stroke-width="2"/><line class="p" x1="27" y1="27" x2="27" y2="17" stroke="#111" stroke-width="3" stroke-linecap="round"/></svg><div class="l">' + d.lab + '</div><div class="v"></div>';
    q('.k' + d.col).appendChild(el); kn[k] = el;
    var sy = 0, sn = 0, drag = false;
    el.addEventListener('pointerdown', function (ev) { drag = true; try { el.setPointerCapture(ev.pointerId); } catch (e) {} sy = ev.clientY; sn = toN(d, P[k]); ev.preventDefault(); });
    el.addEventListener('pointermove', function (ev) { if (!drag) return; P[k] = fromN(d, sn + (sy - ev.clientY) * (ev.shiftKey ? 0.001 : 0.005)); changed(); });
    el.addEventListener('pointerup', function () { drag = false; }); el.addEventListener('pointercancel', function () { drag = false; });
    el.addEventListener('dblclick', function () { P[k] = D.DEFAULTS[k]; changed(); });
    el.addEventListener('wheel', function (ev) { ev.preventDefault(); P[k] = fromN(d, toN(d, P[k]) - Math.sign(ev.deltaY) * 0.01); changed(); }, { passive: false });
  });
  R.querySelectorAll('.bht').forEach(function (b) { b.onclick = function () { P[b.dataset.b] = !P[b.dataset.b]; changed(); }; });
  // 1.1: teclado de una octava para la nota del Boom (blancas C D E F G A B; negras encima)
  var kb = q('.bhkb'), WH = [1, 3, 5, 6, 8, 10, 12], BL = [[2, 1], [4, 2], [7, 4], [9, 5], [11, 6]];
  WH.forEach(function (n) { var b = document.createElement('button'); b.className = 'w'; b.dataset.n = n; b.textContent = NOTES[n - 1]; b.title = 'Boom en ' + NOTES[n - 1]; kb.appendChild(b); });
  BL.forEach(function (x) { var b = document.createElement('button'); b.className = 'k'; b.dataset.n = x[0]; b.title = 'Boom en ' + NOTES[x[0] - 1]; b.style.left = 'calc(' + (x[1] * 100 / 7) + '% - 4.5%)'; kb.appendChild(b); });
  kb.querySelectorAll('button').forEach(function (b) { b.onclick = function () { P.note = +b.dataset.n; if (!P.oct) P.oct = 1; changed(); }; });
  R.querySelectorAll('.bhoct button').forEach(function (b) { b.onclick = function () {
    var o = +b.dataset.o;
    if (o === 0) { if (P.note > 0) { P.freq = Math.max(30, Math.min(90, D.noteFreq(P.note, P.oct))); P.note = 0; } }
    else { if (!(P.note > 0)) { var r = D.nearestNote(Math.max(30, Math.min(90, P.freq))); P.note = ((r - 24) % 12 + 12) % 12 + 1; } P.oct = o; }
    changed(); }; });
  R.querySelectorAll('.bhseg:not(.bhoct) button').forEach(function (b) { b.onclick = function () { P.type = +b.dataset.v; changed(); }; });
  R.querySelectorAll('.bhtabs button').forEach(function (b) { b.onclick = function () {
    R.querySelectorAll('.bhtabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
    R.querySelectorAll('.bhcol').forEach(function (c) { c.classList.toggle('show', c.dataset.c === b.dataset.t); }); }; });
  sel.onchange = function () { var i = +sel.value; if (i >= 0) loadPreset(i); };
  function loadPreset(i) { var pr = D.PRESETS[i]; if (!pr) return; Object.assign(P, D.defaults(), pr.p, { force: false, audition: false }); self.presetName = pr.name; sel.value = String(i); changed(true); }
  function draw() {
    Object.keys(KN).forEach(function (k) {
      var d = KN[k], el = kn[k], a = -2.36 + 4.72 * toN(d, P[k]), from = d.bip ? 0 : -2.36;
      el.querySelector('.a').setAttribute('d', Math.abs(a - from) < 0.02 ? '' : arc(Math.min(a, from), Math.max(a, from), 21));
      el.querySelector('.p').setAttribute('x2', 27 + 10 * Math.sin(a)); el.querySelector('.p').setAttribute('y2', 27 - 10 * Math.cos(a));
      el.querySelector('.v').textContent = d.fmt(P[k]);
    });
    R.querySelectorAll('.bht').forEach(function (b) { b.classList.toggle('on', !!P[b.dataset.b]); });
    R.querySelectorAll('.bhseg:not(.bhoct) button').forEach(function (b) { b.classList.toggle('on', +b.dataset.v === Math.round(P.type)); });
    var f = D.boomFreq(P), nn = D.nearestNote(f);
    var byNote = Math.round(P.note || 0) > 0, nm = NOTES[(nn % 12 + 12) % 12] + (Math.floor(nn / 12) - 1);
    if (byNote) { q('.bhhz').textContent = nm; q('.bhnt').textContent = f.toFixed(1) + ' Hz'; } else { q('.bhhz').textContent = f.toFixed(1); q('.bhnt').textContent = 'HZ · ' + nm; }
    q('.bhhz').style.color = byNote ? 'var(--bha)' : ''; q('.bhnt').classList.toggle('on', !byNote && !!P.force);
    kb.classList.toggle('hz', !byNote);
    kb.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', byNote && +b.dataset.n === Math.round(P.note)); });
    R.querySelectorAll('.bhoct button').forEach(function (b) { var o = +b.dataset.o; b.classList.toggle('on', byNote ? o === Math.round(P.oct || 1) : o === 0); });
    kn.freq.style.display = byNote ? 'none' : ''; q('.bhforce').style.display = byNote ? 'none' : '';
    curve(); resp();
  }
  function curve() {
    var c = q('.cv0'), g = c.getContext('2d'), W = c.width, H = c.height; g.clearRect(0, 0, W, H);
    g.strokeStyle = '#34373d'; g.lineWidth = 1; g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
    var t = D.K.dg[Math.round(P.type)], dd = P.drive, G2 = Math.pow(10, (t[0] + t[1] * dd + t[2] * dd * dd + P.trimDb) / 20);
    g.strokeStyle = '#ff8a2a'; g.lineWidth = 3; g.beginPath();
    for (var i = 0; i <= W; i++) { var x = -1 + 2 * i / W, Y = H / 2 - D.sat(x * G2) * (H / 2 - 8); i ? g.lineTo(i, Y) : g.moveTo(i, Y); }
    g.stroke(); g.fillStyle = '#8d8a84'; g.font = '12px system-ui'; g.fillText('DRIVE ' + ['SOFT', 'MEDIUM', 'HARD'][Math.round(P.type)], 8, 16);
  }
  function resp() {
    var c = q('.cv1'), g = c.getContext('2d'), W = c.width, H = c.height; g.clearRect(0, 0, W, H);
    var fx = function (f) { return W * Math.log(f / 20) / Math.log(1000); }, mid = H * 0.55, sc = (H * 0.45 - 4) / 18;
    g.strokeStyle = '#34373d'; g.lineWidth = 1; g.beginPath(); [100, 1000, 10000].forEach(function (f) { g.moveTo(fx(f), 0); g.lineTo(fx(f), H); }); g.moveTo(0, mid); g.lineTo(W, mid); g.stroke();
    g.fillStyle = '#8d8a84'; g.font = '11px system-ui'; g.fillText('100', fx(100) + 3, H - 5); g.fillText('1k', fx(1000) + 3, H - 5); g.fillText('10k', fx(10000) + 3, H - 5);
    var bf = D.boomFreq(P), qb = 1 + 7 * P.decay;
    g.strokeStyle = '#f2b43a'; g.lineWidth = 3; g.beginPath();
    for (var i = 0; i <= W; i++) {
      var f = 20 * Math.pow(1000, i / W);
      var db = -10 * Math.log10(1 + Math.pow(f / P.damp, 2)) + 11.4 * P.crunch * Math.exp(-Math.pow(Math.log(f / 1200) / 1.9, 2)) + 14 * P.boom / (1 + Math.pow(qb * (f / bf - bf / f), 2));
      if (P.boom > 0 && f < bf) db -= 6 * P.boom * Math.log2(bf / f);
      db = Math.max(-18, Math.min(18, db)); var Y = mid - db * sc; i ? g.lineTo(i, Y) : g.moveTo(i, Y);
    }
    g.stroke();
    var tw = W * 0.4, tx = W - tw - 8, ty = 10; g.fillStyle = '#26282c'; g.fillRect(tx, ty, tw, 8);
    g.fillStyle = P.transients >= 0 ? '#f2b43a' : '#6fa8dc'; g.fillRect(tx + tw / 2, ty + 1, P.transients * tw / 2, 6);
    g.fillStyle = '#8d8a84'; g.fillText('TRANSIENTS', tx - 76, ty + 8);
  }
  function mp(lin) { var d = 20 * Math.log10(Math.max(lin, 1e-6)); return Math.max(0, Math.min(100, (d + 48) / 48 * 100)); }
  self.meters = function (m) { q('.mb').style.height = mp(m[0]) + '%'; q('.mo').style.height = mp(m[1]) + '%'; q('.mo').style.background = m[1] > 0.999 ? '#ff4a3a' : '#7fd36b'; };
  self.set = function (p, name) { Object.assign(P, p); if (name) self.presetName = name; var i = D.PRESETS.findIndex(function (x) { return x.name === self.presetName; }); sel.value = String(i); draw(); };
  self.loadPreset = loadPreset;
  var pi = D.PRESETS.findIndex(function (x) { return x.name === self.presetName; }); sel.value = String(pi);
  draw();
  return self;
}

/* ---- en vivo (AudioWorklet) ---- */
function addModule(ctx, code) {
  return ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'application/javascript' }))).catch(function (e) {
    // abierto como archivo (file://): el blob no vale, el data: sí
    return ctx.audioWorklet.addModule('data:application/javascript;base64,' + btoa(unescape(encodeURIComponent(code))));
  });
}
function createNode(ctx, onMeters, params) {
  if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') return Promise.reject(new Error('Este navegador no tiene AudioWorklet'));
  if (!ctx.__bhReady) ctx.__bhReady = addModule(ctx, D.workletSource());
  return ctx.__bhReady.then(function () {
    var n = new AudioWorkletNode(ctx, 'boomhead', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { params: params || null } });
    n.setParams = function (p) { n.port.postMessage({ params: p }); };
    n.setBypass = function (b) { n.port.postMessage({ bypass: !!b }); };
    n.resetDsp = function () { n.port.postMessage({ reset: true }); };
    if (onMeters) n.port.onmessage = function (m) { onMeters(m.data); };
    return n;
  });
}
/* ---- offline (Worker) ---- */
function renderOffline(chans, sr, params, tailSec, onProgress) {
  var L = chans[0], R = chans[1] || chans[0];
  return new Promise(function (ok, ko) {
    var w = null;
    try {
      var src = '(' + G.bhBoomHeadSource + ')(self);\nonmessage=function(m){var d=m.data;try{var r=BoomHeadDSP.processBuffers([d.L,d.R],d.sr,d.p,d.t,function(f){postMessage({f:f})});postMessage({L:r[0],R:r[1]},[r[0].buffer,r[1].buffer]);}catch(e){postMessage({err:String(e&&e.message||e)})}};';
      w = new Worker(URL.createObjectURL(new Blob([src], { type: 'application/javascript' })));
    } catch (e) { w = null; }
    if (!w) { try { ok(D.processBuffers([L, R], sr, params, tailSec, onProgress)); } catch (e) { ko(e); } return; }
    w.onmessage = function (m) { var d = m.data; if (d.f != null) { if (onProgress) onProgress(d.f); return; } w.terminate(); if (d.err) ko(new Error(d.err)); else ok([d.L, d.R]); };
    w.onerror = function (e) { w.terminate(); try { ok(D.processBuffers([L, R], sr, params, tailSec, onProgress)); } catch (er) { ko(er); } };
    w.postMessage({ L: L.slice(), R: R.slice(), sr: sr, p: JSON.parse(JSON.stringify(params)), t: tailSec || 0 });
  });
}
G.bhBoomHeadSource = G.bhBoomHead ? G.bhBoomHead.toString() : '';
G.BoomHeadUI = { mount: mount, createNode: createNode, renderOffline: renderOffline, addModule: addModule, KNOBS: KN };
})(typeof window !== 'undefined' ? window : globalThis);

/* PumpHead · motor de sonido en JavaScript (Sampled Head) — v1.1.0 (1.1: el bombeo baja suave, sin clic)
   Traducción línea a línea de dsp/PumpDSP.h (el motor de los plugins de la MPC Sample), comprobada contra él.
   Bombo + secuenciador de 16 pasos al tempo + ducker (sidechain disparado por el bombo), con modo fantasma y disparo por audio.
   Uso:
     var e = PumpHeadDSP.engine(sr); e.set(params); e.process(inL, inR, outL, outR, n, { valid, playing, bpm, beats })
     PumpHeadDSP.processBuffers([L, R], sr, params, { bpm, beats0 }) → [L2, R2]   (offline; el transporte avanza desde beats0)
     PumpHeadDSP.workletSource() → texto del AudioWorkletProcessor «pumphead» (mensajes: {params}, {time:{playing,bpm,beats,at}},
       {reset}; manda {gr, kick, step})
   Parámetros: los de abajo (DEFAULTS); grid = 16 velocidades 0…1.
   Es el mismo archivo en SampledHead App, CrazyHead, TonoPad y la web de PumpHead: si se cambia, copiarlo a todas. */
function phPumpHead(root) {
'use strict';
var VERSION = '1.1.0', PI = Math.PI;
function db2lin(d) { return Math.pow(10, d / 20); }
function lin2db(x) { return 20 * Math.log10(Math.max(x, 1e-12)); }
function clampd(x, a, b) { return x < a ? a : (x > b ? b : x); }
function coef(ms, sr) { return ms <= 0 ? 0 : Math.exp(-1 / (ms * 0.001 * sr)); }
var RES_BEATS = [1, 0.5, 1 / 3, 0.25, 1 / 6, 0.125], RES_NAMES = ['1/4', '1/8', '1/8T', '1/16', '1/16T', '1/32'];
var RHYTHMS = [
  ['Rejilla', [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0]],
  ['Cuatro negras', [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0]],
  ['Negras + fantasma', [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,.5,0]],
  ['Corcheas', [1,0,.7,0, 1,0,.7,0, 1,0,.7,0, 1,0,.7,0]],
  ['Medio tiempo', [1,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,0,0]],
  ['Contratiempo', [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0]],
  ['Boom bap', [1,0,0,0, 0,0,0,.7, 0,0,1,0, 0,0,0,0]],
  ['Trap', [1,0,0,0, 0,0,.8,0, .6,0,0,0, 0,0,1,0]],
  ['Garage 2-step', [1,0,0,0, 0,0,.8,0, 0,0,1,0, 0,0,0,0]],
  ['Breakbeat', [1,0,.6,0, 0,0,0,0, 0,0,1,0, 0,.6,0,0]],
  ['Drum & bass', [1,0,0,0, 0,0,0,0, 0,0,1,0, 0,0,0,0]],
  ['Galope techno', [1,0,0,.4, 1,0,0,.4, 1,0,0,.4, 1,0,0,.4]],
  ['Electro', [1,0,0,1, 0,0,1,0, 0,0,1,0, 1,0,0,0]],
  ['Reggaetón', [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0]]
].map(function (r) { return { name: r[0], v: new Float32Array(r[1]) }; });   // float, como en el C++
var DEFAULTS = { tune: 50, wave: 0, hardness: 0.15, body: 0.3, impact: 0.4, punch: 0.25, punchDecay: 40, decay: 450, ghost: false, gain: 0, kickVol: 1,
  rhythm: 0, length: 16, res: 3, groove: 0, trigger: 0, sens: 0.5, thresh: -24, attack: 1, release: 150, ratio: 8, makeup: 0, depth: 1,
  grid: [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0] };
function defaults() { var o = {}; for (var k in DEFAULTS) o[k] = k === 'grid' ? DEFAULTS.grid.slice() : DEFAULTS[k]; return o; }
var PRESETS = [   // los mismos que presets.h
  { name: 'Inicio', cat: 'General', p: {} },
  { name: 'House: bombeo clasico', cat: 'Bombo y bombeo', p: { rhythm: 1, tune: 52, decay: 380, body: 0.35, impact: 0.45, release: 140 } },
  { name: 'Fantasma: bombeo suave', cat: 'Fantasma', p: { rhythm: 1, ghost: true, depth: 0.6, ratio: 4, release: 200 } },
  { name: 'Fantasma: bombeo duro', cat: 'Fantasma', p: { rhythm: 1, ghost: true, thresh: -30, ratio: 20, attack: 0.3, release: 100, decay: 300 } },
  { name: 'Fantasma: respira lento', cat: 'Fantasma', p: { rhythm: 4, ghost: true, decay: 900, release: 600, ratio: 6 } },
  { name: '808 profundo', cat: 'Bombo y bombeo', p: { rhythm: 7, tune: 38, wave: 0, body: 0.1, impact: 0.2, punch: 0.1, decay: 1400, hardness: 0.1, depth: 0.5 } },
  { name: '909 duro', cat: 'Bombo y bombeo', p: { rhythm: 1, tune: 55, wave: 0.3, body: 0.45, impact: 0.7, punch: 0.5, punchDecay: 25, decay: 350, hardness: 0.45 } },
  { name: 'Techno industrial', cat: 'Bombo y bombeo', p: { rhythm: 11, tune: 48, wave: 0.6, hardness: 0.85, body: 0.5, impact: 0.6, punch: 0.35, decay: 500 } },
  { name: 'Disco', cat: 'Bombo y bombeo', p: { rhythm: 1, tune: 60, decay: 300, body: 0.5, impact: 0.5, groove: 0.2, depth: 0.7 } },
  { name: 'Boom bap con swing', cat: 'Bombo y bombeo', p: { rhythm: 6, groove: 0.55, tune: 47, decay: 600, depth: 0.5 } },
  { name: 'Trap sub', cat: 'Bombo y bombeo', p: { rhythm: 7, tune: 36, decay: 1800, impact: 0.5, wave: 0, depth: 0.4 } },
  { name: 'Garage 2-step', cat: 'Bombo y bombeo', p: { rhythm: 8, groove: 0.45, tune: 55, decay: 400 } },
  { name: 'Drum & bass', cat: 'Bombo y bombeo', p: { rhythm: 10, tune: 50, decay: 300, impact: 0.7 } },
  { name: 'Electro', cat: 'Bombo y bombeo', p: { rhythm: 12, tune: 58, wave: 0.8, hardness: 0.5, punch: 0.6 } },
  { name: 'Tresillos', cat: 'Bombo y bombeo', p: { rhythm: 3, res: 2, tune: 50, decay: 320 } },
  { name: 'Detector: bombea con el loop', cat: 'Disparo por audio', p: { trigger: 1, ghost: true, sens: 0.5, attack: 12, release: 200, depth: 0.8 } },
  { name: 'Detector: refuerza el bombo', cat: 'Disparo por audio', p: { trigger: 1, depth: 0, kickVol: 0.7, tune: 50, decay: 350 } },
  { name: 'Solo bombo (sin sidechain)', cat: 'Bombo y bombeo', p: { rhythm: 1, depth: 0 } }
];
// float32 como los valores de los presets del C++ (para que suenen idénticos)
PRESETS.forEach(function (pr) { for (var k in pr.p) if (typeof pr.p[k] === 'number') pr.p[k] = Math.fround(pr.p[k]); });

function Engine(sr) {
  this.sr = sr || 48000; this.p = defaults();
  this.meterGr = 0; this.meterKick = 0; this.curStep = -1; this.lastHit = -1; this.hitCount = 0;
  var w = 2 * PI * 150 / this.sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * 0.7071067811865476), a0 = 1 + al;
  this.lb0 = (1 - c) / 2 / a0; this.lb1 = (1 - c) / a0; this.lb2 = this.lb0; this.la1 = -2 * c / a0; this.la2 = (1 - al) / a0;
  this.reset();
}
Engine.prototype.reset = function () {
  this.active = false; this.t = 0; this.ph = 0; this.v = 1; this.tail = 0; this.last = 0; this.env = 0; this.env2 = 0; this.bpL = this.bpB = 0; this.hpX = this.hpY = 0; this.noise = 22222;
  this.lpA1 = this.lpA2 = this.lpB1 = this.lpB2 = 0; this.eF = this.eS = 0; this.armed = true; this.sinceHit = 1e9; this.prevBeat = -1; this.wasPlaying = false; this.freeBeat = 0;
  this.meterGr = this.meterKick = 0; this.curStep = -1;
};
Engine.prototype.set = function (np) {
  for (var k in np) if (k in DEFAULTS) {
    if (k === 'grid') { for (var i = 0; i < 16; i++) this.p.grid[i] = Math.fround(+np.grid[i] || 0); }
    else this.p[k] = typeof DEFAULTS[k] === 'boolean' ? !!np[k] : +np[k];
  }
};
Engine.prototype.stepVel = function (i) { var k = i & 15, r = Math.round(this.p.rhythm); return r === 0 ? this.p.grid[k] : RHYTHMS[Math.max(0, Math.min(RHYTHMS.length - 1, r))].v[k]; };
Engine.prototype.trigger = function (vel) {
  if (this.active) this.tail += this.last;
  this.active = true; this.t = 0; this.ph = 0; this.v = clampd(vel, 0, 1); this.bpL = this.bpB = 0; this.hitCount++;
};
Engine.prototype.process = function (inL, inR, outL, outR, n, tp) {
  tp = tp || {};
  var p = this.p, sr = this.sr;
  var g = db2lin(clampd(p.gain, -24, 12)), tune = clampd(p.tune, 20, 100), wv = clampd(p.wave, 0, 1);
  var body = clampd(p.body, 0, 1), imp = clampd(p.impact, 0, 1), pun = clampd(p.punch, 0, 1);
  var tau = clampd(p.decay, 50, 2000) * 0.001 / 6.9078, tauB = tau * 0.55, pTau = clampd(p.punchDecay, 5, 300) * 0.001 / 4.6;
  var hard = clampd(p.hardness, 0, 1), drv = 1 + hard * 9, drvN = 1 / Math.tanh(drv);
  var outK = p.ghost ? 0 : clampd(p.kickVol, 0, 1);
  // 1.1: reducción suavizada en dB (ataque de al menos 3 ms, dos etapas): antes el corte de golpe sonaba como un clic/bombo
  var aC = coef(Math.max(3, clampd(p.attack, 0.1, 100)) * 0.5, sr), rC = coef(clampd(p.release, 10, 1000), sr);
  var thr = clampd(p.thresh, -60, 0), slope = 1 - 1 / clampd(p.ratio, 1, 20), depth = clampd(p.depth, 0, 1);
  var mk = db2lin(clampd(p.makeup, 0, 12)), tailC = coef(2, sr), dt = 1 / sr;
  var trig = Math.round(p.trigger), useSeq = trig !== 1, useAud = trig !== 0;
  var sb = RES_BEATS[Math.max(0, Math.min(5, Math.round(p.res)))], swing = clampd(p.groove, 0, 1) * sb * 0.5;
  var len = Math.max(4, Math.min(16, Math.round(p.length)));
  var valid = !!tp.valid, playing = valid ? !!tp.playing : true;
  var bpm = clampd(tp.bpm || 120, 20, 400), bps = bpm / 60;
  var beat0 = valid ? +tp.beats : this.freeBeat;
  if (!playing) { this.wasPlaying = false; this.prevBeat = -1; this.curStep = -1; }
  else if (!this.wasPlaying || this.prevBeat < 0 || beat0 < this.prevBeat - 1e-6 || beat0 > this.prevBeat + 0.5 + n * bps / sr) this.prevBeat = beat0 - 1e-9;
  if (playing) this.wasPlaying = true;
  var sensR = db2lin(12 - 9 * clampd(p.sens, 0, 1)), floorL = db2lin(-48 + 12 * (1 - clampd(p.sens, 0, 1)));
  var fA = coef(0.5, sr), fR = coef(25, sr), sA = coef(120, sr), refr = 0.07;
  var lb0 = this.lb0, lb1 = this.lb1, lb2 = this.lb2, la1 = this.la1, la2 = this.la2;
  var gr = 0, pkK = 0, i, k;
  for (i = 0; i < n; ++i) {
    var xL = inL[i], xR = inR[i];
    if (useSeq && playing) {
      var b = beat0 + i * bps / sr, k0 = Math.floor(this.prevBeat / sb);
      for (k = k0; k <= k0 + 1; ++k) {
        var tk = k * sb + ((k & 1) ? swing : 0);
        if (tk > this.prevBeat && tk <= b) {
          var st = ((k % len) + len) % len;
          this.curStep = st;
          var vel = this.stepVel(st);
          if (vel > 0.001) { this.trigger(vel); this.lastHit = st; }
        }
      }
      this.prevBeat = b;
    }
    if (useAud) {
      var m = 0.5 * (xL + xR);
      var y = lb0 * m + this.lpA1; this.lpA1 = lb1 * m - la1 * y + this.lpA2; this.lpA2 = lb2 * m - la2 * y;
      var z = lb0 * y + this.lpB1; this.lpB1 = lb1 * y - la1 * z + this.lpB2; this.lpB2 = lb2 * y - la2 * z;
      var a = Math.abs(z);
      this.eF = a > this.eF ? a + fA * (this.eF - a) : a + fR * (this.eF - a);
      this.eS = this.eF + sA * (this.eS - this.eF);
      this.sinceHit += dt;
      if (this.armed && this.sinceHit > refr && this.eF > floorL && this.eF > this.eS * sensR) {
        this.trigger(clampd((lin2db(this.eF) + 42) / 36, 0.35, 1)); this.armed = false; this.sinceHit = 0; this.lastHit = -2;
      } else if (!this.armed && this.eF < this.eS * 1.15) this.armed = true;
    }
    var kick = 0, key = 0;
    if (this.active) {
      var t = this.t;
      var f = tune * (1 + 1.6 * Math.exp(-t / 0.011) + 5 * imp * Math.exp(-t / 0.0022));
      this.ph += f / sr; if (this.ph >= 1) this.ph -= Math.floor(this.ph);
      var ph = this.ph, s1 = Math.sin(2 * PI * ph);
      var q = ph < 0.25 ? 4 * ph : (ph < 0.75 ? 2 - 4 * ph : 4 * ph - 4);
      var o1 = s1 + wv * (q - s1);
      var ph2 = 2 * ph; ph2 -= Math.floor(ph2);
      var s2 = Math.sin(2 * PI * ph2);
      var eA = Math.exp(-t / tau), eB = Math.exp(-t / tauB);
      var o = o1 * (1 - 0.3 * body) * eA + s2 * body * 0.55 * eB;
      this.noise = (Math.imul(this.noise, 1664525) + 1013904223) >>> 0;
      var wn = ((this.noise >>> 9) * (1 / 4194304)) - 1;
      var hp = 0.92 * (this.hpY + wn - this.hpX); this.hpX = wn; this.hpY = hp;
      o += imp * 0.7 * hp * Math.exp(-t / 0.0016);
      if (pun > 0) {
        var fc = tune * 2 + (3500 - tune * 2) * Math.exp(-t / pTau);
        var F = 2 * Math.sin(PI * Math.min(fc, 0.24 * sr) / sr), Q = 0.18;
        this.bpL += F * this.bpB; var hpS = o - this.bpL - Q * this.bpB; this.bpB += F * hpS;
        o += pun * 1.6 * this.bpB * Math.exp(-t / (pTau * 2.5));
      }
      if (hard > 0.001) o = Math.tanh(o * drv) * drvN;
      kick = 0.8 * g * this.v * o;
      key = g * this.v * eA;
      this.t = t + dt;
      if (eA < 1e-4 && this.t > 0.01) this.active = false;
    }
    this.tail *= tailC;
    this.last = kick;
    kick += this.tail;
    var L = lin2db(key + 1e-9);
    var ri = L > thr ? (L - thr) * slope * depth : 0;
    if (ri > this.env) { this.env = ri + aC * (this.env - ri); this.env2 = this.env + aC * (this.env2 - this.env); }
    else { this.env = ri + rC * (this.env - ri); this.env2 = this.env; }
    var r = this.env2;
    if (r > gr) gr = r;
    var gd = db2lin(-r) * mk, ko = kick * outK;
    outL[i] = xL * gd + ko; outR[i] = xR * gd + ko;
    if (Math.abs(ko) > pkK) pkK = Math.abs(ko);
  }
  if (!valid) this.freeBeat = beat0 + n * bps / sr;
  var fall = Math.pow(coef(250, sr), n);
  this.meterGr = Math.max(gr, this.meterGr * fall); this.meterKick = Math.max(pkK, this.meterKick * fall);
};

// Offline: el transporte arranca en beats0 (por defecto 0) y va a bpm; tailSec añade cola en silencio.
function processBuffers(chans, sr, params, time, tailSec, onProgress) {
  time = time || {};
  var L = chans[0], R = chans[1] || chans[0], n0 = L.length, n = n0 + Math.round((tailSec || 0) * sr);
  var e = new Engine(sr); e.set(params || {});
  var bpm = time.bpm || 120, b0 = time.beats0 || 0;
  var oL = new Float32Array(n), oR = new Float32Array(n), BL = 256, iL = new Float32Array(BL), iR = new Float32Array(BL);
  for (var i = 0; i < n; i += BL) {
    var m = Math.min(BL, n - i);
    for (var k = 0; k < m; k++) { var j = i + k; iL[k] = j < n0 ? L[j] : 0; iR[k] = j < n0 ? R[j] : 0; }
    e.process(iL, iR, oL.subarray(i, i + m), oR.subarray(i, i + m), m, { valid: true, playing: true, bpm: bpm, beats: b0 + i / sr * bpm / 60 });
    if (onProgress && (i & 0xffff) === 0) onProgress(i / n);
  }
  return [oL, oR];
}
// AudioWorklet: el tiempo lo manda la página ({time:{playing, bpm, beats, at}}: beats en el instante «at» del AudioContext)
function workletSource() {
  return '(' + phPumpHead.toString() + ')(globalThis);\n' +
    'class PumpHeadProc extends AudioWorkletProcessor {\n' +
    '  constructor(o) { super(); this.e = new PumpHeadDSP.Engine(sampleRate); if (o && o.processorOptions && o.processorOptions.params) this.e.set(o.processorOptions.params);\n' +
    '    this.tm = { playing: false, bpm: 120, beats: 0, at: 0 }; this.n = 0; this.byp = false;\n' +
    '    this.port.onmessage = m => { const d = m.data || {}; if (d.params) this.e.set(d.params); if (d.time) this.tm = d.time; if (d.reset) this.e.reset(); if ("bypass" in d) this.byp = !!d.bypass; }; }\n' +
    '  process(ins, outs) { const i = ins[0], o = outs[0]; if (!o || !o.length) return true; const n = o[0].length, tm = this.tm;\n' +
    '    const tp = { valid: true, playing: !!tm.playing, bpm: tm.bpm || 120, beats: tm.beats + (currentTime - tm.at) * (tm.bpm || 120) / 60 };\n' +
    '    const L = i && i[0] ? i[0] : new Float32Array(n), R = i && i[1] ? i[1] : L, oR = o[1] || o[0];\n' +
    '    if (this.byp) { o[0].set(L); if (o[1]) o[1].set(R); } else this.e.process(L, R, o[0], oR, n, tp);\n' +
    '    if ((this.n += n) > 2048) { this.n = 0; this.port.postMessage({ gr: this.e.meterGr, kick: this.e.meterKick, step: this.e.curStep }); }\n' +
    '    return true; } }\n' +
    'registerProcessor("pumphead", PumpHeadProc);';
}
root.PumpHeadDSP = { VERSION: VERSION, Engine: Engine, engine: function (sr) { return new Engine(sr); }, processBuffers: processBuffers, workletSource: workletSource,
  defaults: defaults, DEFAULTS: DEFAULTS, PRESETS: PRESETS, RHYTHMS: RHYTHMS, RES_NAMES: RES_NAMES, RES_BEATS: RES_BEATS };
return root.PumpHeadDSP;
}
if (typeof module !== 'undefined' && module.exports) module.exports = phPumpHead({});
else phPumpHead(typeof window !== 'undefined' ? window : globalThis);

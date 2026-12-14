/* BoomHead · motor de sonido en JavaScript (Sampled Head) — v1.1.0
   Traducción línea a línea de dsp/BoomDSP.h (el motor de los plugins de la MPC Sample), comprobada contra él: mismo sonido.
   Bus de batería con los mandos del Drum Buss de Ableton Live (no es su código: rehecho y calibrado con renders del real).
   Uso:
     var e = BoomHeadDSP.engine(sr); e.set(params); e.process(inL, inR, outL, outR, n)   (Float32Array; puede ser en el sitio)
     BoomHeadDSP.processBuffers([L, R], sr, params, tailSec) → [L2, R2]   (offline, sin latencia)
     BoomHeadDSP.workletSource() → texto de un AudioWorkletProcessor «boomhead» (mensajes: {params}, {reset}; manda [bass, out, gr])
   Parámetros: comp (bool), type 0 Soft/1 Medium/2 Hard, trimDb −40…0, drive 0…1, crunch 0…1, damp 500…20000, transients −1…1,
   boom 0…1, freq 30…90, force (bool, Force To Note), decay 0…1, audition (bool), outDb −40…3, mix 0…1,
   note 0…12 (1.1: 0 = por Hz; 1…12 = C…B) y oct 1 o 2 (C1 = 32,7 Hz … B2 = 123,5 Hz).
   Este archivo es el mismo en Tono-Pad, SampledHead App, CrazyHead y la web de BoomHead: si se cambia, copiarlo a todas. */
function bhBoomHead(root) {
'use strict';
var VERSION = '1.1.0';
var PI = Math.PI;
function db2lin(d) { return Math.pow(10, d / 20); }
function lin2db(x) { return 20 * Math.log10(Math.max(x, 1e-12)); }
function clampd(x, a, b) { return x < a ? a : (x > b ? b : x); }
function coef(ms, sr) { return ms <= 0 ? 0 : Math.exp(-1 / (ms * 0.001 * sr)); }
function nearestNote(hz) { return Math.round(69 + 12 * Math.log2(hz / 440)); }
function noteHz(n) { return 440 * Math.pow(2, (n - 69) / 12); }

var K = {   // constantes medidas (las mismas que Calib de BoomDSP.h)
  compT: -19.5, compR: 2.84, compKnee: 0, compMakeup: 11.1, compAtt: 1.8, compRel: 490,
  dg: [[3.27, 13.93, -4.9], [3.27, 11.33, 2.5], [4.74, 7.85, 1.73]], hardShelfF: 115, hardShelf0: 3.5, hardShelf1: 19,
  crunchDb: 11.4, crunchHP: 55, crunchHPQ: 0.363, crunchLP: 14440, crunchLPQ: 0.3,
  eqG: -3.487, eqHP: 16.84, eqHPQ: 0.734, eq1f: 150.3, eq1g: 5.935, eq1q: 0.2, eq2f: 619.3, eq2g: -1.981, eq2q: 0.85, eq3f: 3580.5, eq3g: 6.175, eq3q: 0.386,
  split: 120, boomQ: 75.3, boomSat: 37.35, boomDR: 0.122, boomNorm: 0.2,
  decayRate: 1.403, decayPow: 2.34, decayFloor: 48, decayHold: 4.07, decayT: 0.137, decayRel: 50.5,
  trAtt: 0.1, trRel: 11.9, trSlow: 18.6, trHold: 0, trRelN: 0.58, trSlowN: 18.9, trHoldN: 3.05, trAPos: 0.929, trANeg: 0.756, trKPos: 0.349, trKNeg: 0.967, trMaxUp: 24, trMaxDown: 40
};
var LP = 0, HP = 1, PEAK = 2, LSHELF = 3;
function Biquad() { this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.z1 = 0; this.z2 = 0; }
Biquad.prototype.set = function (t, f, q, db, sr) {
  f = clampd(f, 5, 0.49 * sr);
  var w = 2 * PI * f / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = Math.pow(10, db / 40), B0, B1, B2, A0, A1, A2;
  if (t === LP) { B0 = (1 - c) / 2; B1 = 1 - c; B2 = B0; A0 = 1 + al; A1 = -2 * c; A2 = 1 - al; }
  else if (t === HP) { B0 = (1 + c) / 2; B1 = -(1 + c); B2 = B0; A0 = 1 + al; A1 = -2 * c; A2 = 1 - al; }
  else if (t === PEAK) { B0 = 1 + al * A; B1 = -2 * c; B2 = 1 - al * A; A0 = 1 + al / A; A1 = -2 * c; A2 = 1 - al / A; }
  else { var alS = s / 2 * Math.sqrt(2), sA = 2 * Math.sqrt(A) * alS;
    B0 = A * ((A + 1) - (A - 1) * c + sA); B1 = 2 * A * ((A - 1) - (A + 1) * c); B2 = A * ((A + 1) - (A - 1) * c - sA);
    A0 = (A + 1) + (A - 1) * c + sA; A1 = -2 * ((A - 1) + (A + 1) * c); A2 = (A + 1) + (A - 1) * c - sA; }
  this.b0 = B0 / A0; this.b1 = B1 / A0; this.b2 = B2 / A0; this.a1 = A1 / A0; this.a2 = A2 / A0;
};
Biquad.prototype.run = function (x) { var y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; };
Biquad.prototype.reset = function () { this.z1 = this.z2 = 0; };
function OnePoleLP() { this.b0 = 1; this.a1 = 0; this.x1 = 0; this.y1 = 0; }
OnePoleLP.prototype.set = function (fc, sr) { var k = Math.tan(PI * clampd(fc, 10, 0.49 * sr) / sr); this.b0 = k / (1 + k); this.a1 = (k - 1) / (1 + k); };
OnePoleLP.prototype.run = function (x) { var y = this.b0 * (x + this.x1) - this.a1 * this.y1; this.x1 = x; this.y1 = y; return y; };
OnePoleLP.prototype.reset = function () { this.x1 = this.y1 = 0; };
function LR4() { this.l1 = new Biquad(); this.l2 = new Biquad(); this.h1 = new Biquad(); this.h2 = new Biquad(); this.lo = 0; this.hi = 0; }
LR4.prototype.set = function (f, sr) { var q = 0.7071067811865476; this.l1.set(LP, f, q, 0, sr); this.l2.set(LP, f, q, 0, sr); this.h1.set(HP, f, q, 0, sr); this.h2.set(HP, f, q, 0, sr); };
LR4.prototype.run = function (x) { this.lo = this.l2.run(this.l1.run(x)); this.hi = this.h2.run(this.h1.run(x)); };
LR4.prototype.reset = function () { this.l1.reset(); this.l2.reset(); this.h1.reset(); this.h2.reset(); };
var HBA = [0.036681502163648017, 0.2746317593794541, 0.56109896978791948, 0.769741833862266, 0.8922608180038789, 0.962094548378084];
var HBB = [0.13654762463195771, 0.42313861743656667, 0.6775400499741616, 0.839889624849638, 0.9315419599631839, 0.9878163707328971];
function APC(c) { this.c = c; this.x1 = new Float64Array(6); this.y1 = new Float64Array(6); }
APC.prototype.run = function (inp) { var c = this.c, x1 = this.x1, y1 = this.y1; for (var i = 0; i < 6; ++i) { var o = c[i] * (inp - y1[i]) + x1[i]; x1[i] = inp; y1[i] = o; inp = o; } return inp; };
APC.prototype.reset = function () { this.x1.fill(0); this.y1.fill(0); };
function sat(v) { return v / Math.sqrt(1 + v * v); }   // el saturador medido
function Os2() { this.ua = new APC(HBA); this.ub = new APC(HBB); this.da = new APC(HBA); this.db = new APC(HBB); }
Os2.prototype.run = function (x) { var y0 = sat(this.ua.run(x)), y1 = sat(this.ub.run(x)); return 0.5 * (this.da.run(y1) + this.db.run(y0)); };
Os2.prototype.reset = function () { this.ua.reset(); this.ub.reset(); this.da.reset(); this.db.reset(); };

var DEFAULTS = { comp: true, type: 1, trimDb: 0, drive: 0.12, crunch: 0.08, damp: 9200, transients: 0.11, boom: 0.25, freq: 50, force: false, decay: 1, audition: false, outDb: 0, mix: 1, note: 8, oct: 1 };   // 1.1: Boom por nota (8 = G → G1, 49 Hz)
function defaults() { var o = {}; for (var k in DEFAULTS) o[k] = DEFAULTS[k]; return o; }
function noteFreq(note, oct) { return noteHz(24 + 12 * (clampd(Math.round(oct), 1, 2) - 1) + clampd(Math.round(note), 1, 12) - 1); }
// nota de una frecuencia si cae en una (±0,3 %); si no, note 0 (por Hz)
function noteOfFreq(hz) { var n = nearestNote(hz); if (n < 24 || n > 47 || Math.abs(hz / noteHz(n) - 1) > 0.003) return { note: 0, oct: 1 }; return { note: (n - 24) % 12 + 1, oct: Math.floor((n - 24) / 12) + 1 }; }
function boomFreq(p) { if (Math.round(+p.note || 0) > 0) return noteFreq(p.note, p.oct || 1); var f = clampd(+p.freq || 50, 30, 90); return p.force ? clampd(noteHz(nearestNote(f)), 30, 90) : f; }

function Engine(sr) {
  this.sr = sr || 48000; this.p = defaults(); this.dirty = true;
  this.driveG = 1; this.bG = 0.003; this.bR = 0.007; this.bNorm = 1;
  var mk = function (F) { return [new F(), new F()]; };
  this.shelf = mk(Biquad); this.crHP = mk(Biquad); this.crLP = mk(Biquad); this.eqHP = mk(Biquad); this.eq1 = mk(Biquad); this.eq2 = mk(Biquad); this.eq3 = mk(Biquad);
  this.damp = mk(OnePoleLP); this.xo = mk(LR4); this.os = mk(Os2);
  this.s1 = [0, 0]; this.s2 = [0, 0]; this.meterBass = 0; this.meterOut = 0; this.compGR = 0;
  this.reset(); this.recalc();
}
Engine.prototype.reset = function () {
  for (var c = 0; c < 2; ++c) { this.shelf[c].reset(); this.crHP[c].reset(); this.crLP[c].reset(); this.os[c].reset(); this.eqHP[c].reset(); this.eq1[c].reset(); this.eq2[c].reset(); this.eq3[c].reset(); this.damp[c].reset(); this.xo[c].reset(); this.s1[c] = this.s2[c] = 0; }
  this.cEnv = 0; this.trE = this.trS = 0; this.trP = -120; this.dP = -120; this.dE = 0; this.dT = 0; this.meterBass = this.meterOut = this.compGR = 0;
};
// params: objeto con los nombres de arriba (los que falten se quedan como estaban)
Engine.prototype.set = function (np) {
  var p = this.p, o = { damp: p.damp, type: p.type, drive: p.drive, freq: boomFreq(p), decay: p.decay };
  for (var k in np) if (k in DEFAULTS) p[k] = typeof DEFAULTS[k] === 'boolean' ? !!np[k] : +np[k];
  if (p.damp !== o.damp || p.type !== o.type || p.drive !== o.drive || boomFreq(p) !== o.freq || p.decay !== o.decay) this.dirty = true;
  if (this.dirty) this.recalc();
};
Engine.prototype.recalc = function () {
  var p = this.p, sr = this.sr; this.dirty = false;
  var t = Math.max(0, Math.min(2, Math.round(p.type))), d = clampd(p.drive, 0, 1), g = K.dg[t];
  this.driveG = db2lin(g[0] + g[1] * d + g[2] * d * d);
  for (var c = 0; c < 2; ++c) {
    this.shelf[c].set(LSHELF, K.hardShelfF, 0.707, K.hardShelf0 + (K.hardShelf1 - K.hardShelf0) * d, sr);
    this.crHP[c].set(HP, K.crunchHP, K.crunchHPQ, 0, sr); this.crLP[c].set(LP, K.crunchLP, K.crunchLPQ, 0, sr);
    this.eqHP[c].set(HP, K.eqHP, K.eqHPQ, 0, sr); this.eq1[c].set(PEAK, K.eq1f, K.eq1q, K.eq1g, sr);
    this.eq2[c].set(PEAK, K.eq2f, K.eq2q, K.eq2g, sr); this.eq3[c].set(PEAK, K.eq3f, K.eq3q, K.eq3g, sr);
    this.damp[c].set(clampd(p.damp, 500, 20000), sr); this.xo[c].set(K.split, sr);
  }
  this.bG = Math.tan(PI * clampd(boomFreq(p), 20, 130) / sr); this.bR = 1 / (2 * K.boomQ) + K.boomDR * Math.pow(1 - clampd(p.decay, 0, 1), K.decayPow);
  this.bNorm = Math.pow(1 / (2 * K.boomQ * this.bR), K.boomNorm);
};
Engine.prototype.process = function (inL, inR, outL, outR, n) {
  var p = this.p, sr = this.sr;
  var trim = db2lin(clampd(p.trimDb, -70, 0)), out = db2lin(clampd(p.outDb, -40, 3)), mix = clampd(p.mix, 0, 1);
  var crG = db2lin(K.crunchDb * clampd(p.crunch, 0, 1)) - 1, eqG = db2lin(K.eqG);
  var tr = clampd(p.transients, -1, 1), bm = clampd(p.boom, 0, 1), dec = clampd(p.decay, 0, 1);
  var hard = Math.round(p.type) === 2, comp = !!p.comp, aud = !!p.audition;
  var cA = coef(K.compAtt, sr), cR = coef(K.compRel, sr), tN = tr < 0;
  var eA = coef(K.trAtt, sr), eR = coef(tN ? K.trRelN : K.trRel, sr), sA = coef(tN ? K.trSlowN : K.trSlow, sr), trHoldDrop = (tN ? K.trHoldN : K.trHold) / sr;
  var dSlope = K.decayRate * Math.pow(1 - dec, K.decayPow), dR = coef(K.decayRel, sr), dHoldDrop = K.decayHold / sr;
  var driveG = this.driveG, bG = this.bG, bR = this.bR, bNorm = this.bNorm, sv = K.boomSat;
  var shelf = this.shelf, crHP = this.crHP, crLP = this.crLP, os = this.os, eqHP = this.eqHP, eq1 = this.eq1, eq2 = this.eq2, eq3 = this.eq3, damp = this.damp, xo = this.xo, s1 = this.s1, s2 = this.s2;
  var den = 1 + 2 * bR * bG + bG * bG, pkB = 0, pkO = 0, cEnv = this.cEnv, compGR = this.compGR;
  var lo0, lo1, hi0, hi1, bo0, bo1, c, i;
  var T = K.compT, KN = K.compKnee, cs = 1 - 1 / K.compR, mk = K.compMakeup;
  for (i = 0; i < n; ++i) {
    var d0 = inL[i], d1 = inR[i];
    var x0 = d0 * trim, x1 = d1 * trim;
    if (comp) {   // 1) Comp de pico, estéreo enlazado
      var lev = Math.max(Math.abs(x0), Math.abs(x1));
      cEnv = lev > cEnv ? lev + cA * (cEnv - lev) : lev + cR * (cEnv - lev);
      var L = lin2db(cEnv), gr = 0;
      if (L > T + KN / 2) gr = (L - T) * cs; else if (L > T - KN / 2) { var z = L - T + KN / 2; gr = cs * z * z / (2 * KN); }
      compGR = Math.max(compGR * 0.9999, gr);
      var gc = db2lin(mk - gr); x0 *= gc; x1 *= gc;
    }
    // 2) Drive + Crunch + saturador (×2), 3) ecualización propia y Damp, 4) bandas
    for (c = 0; c < 2; ++c) {
      var v = (c ? x1 : x0) * driveG;
      if (hard) v = shelf[c].run(v);
      if (crG > 0) v += crG * crLP[c].run(crHP[c].run(v));
      var y = os[c].run(v);
      y = damp[c].run(eq3[c].run(eq2[c].run(eq1[c].run(eqHP[c].run(y * eqG)))));
      xo[c].run(y);
      // 5) Boom: paso alto resonante (SVF) con el estado saturado
      var vv = xo[c].lo;
      var h = (vv - (2 * bR + bG) * s1[c] - s2[c]) / den;
      var b = bG * h + s1[c]; s1[c] = sv * Math.tanh((bG * h + b) / sv);
      var l = bG * b + s2[c]; s2[c] = bG * b + l;
      var bo = h * bNorm, lo = vv + bm * (bo - vv);
      if (c) { lo1 = lo; bo1 = bo; hi1 = xo[c].hi; } else { lo0 = lo; bo0 = bo; hi0 = xo[c].hi; }
    }
    // 6) Decay: expansor relativo al pico del golpe en los graves
    if (dSlope > 0) {
      var e = Math.max(Math.abs(lo0), Math.abs(lo1));
      this.dE = e > this.dE ? e : e + dR * (this.dE - e);
      var Ld = lin2db(this.dE + 1e-9);
      this.dP = Ld > this.dP ? Ld : this.dP - dHoldDrop;
      this.dT = Math.min(K.decayFloor, Math.max(0, this.dP - Ld - K.decayT) * dSlope);
      var gd = db2lin(-this.dT); lo0 *= gd; lo1 *= gd; bo0 *= gd; bo1 *= gd;
    }
    // 7) Transients (por encima del corte)
    if (tr !== 0) {
      var et = Math.max(Math.abs(hi0), Math.abs(hi1));
      this.trE = et > this.trE ? et + eA * (this.trE - et) : et + eR * (this.trE - et);
      this.trS = this.trE > this.trS ? this.trE + sA * (this.trS - this.trE) : this.trE;
      var eDb = lin2db(this.trE + 1e-9), sDb = lin2db(this.trS + 1e-9);
      this.trP = eDb > this.trP ? eDb : this.trP - trHoldDrop;
      var att = Math.max(0, eDb - sDb), depth = Math.max(0, this.trP - eDb);
      var gdb = tr > 0 ? tr * (K.trAPos * att + K.trKPos * depth) : -tr * (K.trANeg * att - K.trKNeg * depth);
      gdb = clampd(gdb, -K.trMaxDown, K.trMaxUp);
      var gt = db2lin(gdb); hi0 *= gt; hi1 *= gt;
    }
    // 8) suma, Output, recorte y Dry/Wet
    var w0 = aud ? bm * bo0 : lo0 + hi0, w1 = aud ? bm * bo1 : lo1 + hi1;
    w0 = clampd(w0 * out, -1, 1); w1 = clampd(w1 * out, -1, 1);
    pkB = Math.max(pkB, Math.abs(lo0), Math.abs(lo1));
    var o0 = d0 + mix * (w0 - d0), o1 = d1 + mix * (w1 - d1);
    pkO = Math.max(pkO, Math.abs(o0), Math.abs(o1));
    outL[i] = o0; outR[i] = o1;
  }
  this.cEnv = cEnv; this.compGR = compGR;
  var fall = Math.pow(coef(300, sr), n);
  this.meterBass = Math.max(pkB, this.meterBass * fall); this.meterOut = Math.max(pkO, this.meterOut * fall);
};

// Offline: canales (1 o 2 Float32Array) → [L, R] procesados. tailSec: segundos de cola añadidos (para el Boom).
function processBuffers(chans, sr, params, tailSec, onProgress) {
  var L = chans[0], R = chans[1] || chans[0], n0 = L.length, n = n0 + Math.round((tailSec || 0) * sr);
  var e = new Engine(sr); e.set(params || {});
  var oL = new Float32Array(n), oR = new Float32Array(n), BL = 4096, iL = new Float32Array(BL), iR = new Float32Array(BL);
  for (var i = 0; i < n; i += BL) {
    var m = Math.min(BL, n - i);
    for (var k = 0; k < m; k++) { var j = i + k; iL[k] = j < n0 ? L[j] : 0; iR[k] = j < n0 ? R[j] : 0; }
    e.process(iL, iR, oL.subarray(i, i + m), oR.subarray(i, i + m), m);
    if (onProgress && (i & 0x3ffff) === 0) onProgress(i / n);
  }
  return [oL, oR];
}
// Procesador para AudioWorklet (texto). Incluye este mismo archivo.
function workletSource() {
  return '(' + bhBoomHead.toString() + ')(globalThis);\n' +
    'class BoomHeadProc extends AudioWorkletProcessor {\n' +
    '  constructor(o) { super(); this.e = new BoomHeadDSP.Engine(sampleRate); if (o && o.processorOptions && o.processorOptions.params) this.e.set(o.processorOptions.params); this.n = 0; this.byp = false;\n' +
    '    this.port.onmessage = m => { const d = m.data || {}; if (d.params) this.e.set(d.params); if (d.reset) this.e.reset(); if ("bypass" in d) this.byp = !!d.bypass; }; }\n' +
    '  process(ins, outs) { const i = ins[0], o = outs[0]; if (!o || !o.length) return true; const n = o[0].length;\n' +
    '    const L = i && i[0] ? i[0] : null, R = i && i[1] ? i[1] : L, oR = o[1] || o[0];\n' +
    '    if (!L) { const z = new Float32Array(n); this.e.process(z, z, o[0], oR, n); }\n' +
    '    else if (this.byp) { o[0].set(L); if (o[1]) o[1].set(R); }\n' +
    '    else this.e.process(L, R, o[0], oR, n);\n' +
    '    if ((this.n += n) > 2048) { this.n = 0; this.port.postMessage([this.e.meterBass, this.e.meterOut, this.e.compGR]); }\n' +
    '    return true; } }\n' +
    'registerProcessor("boomhead", BoomHeadProc);';
}
var PRESETS = [   // «Inicio» (valores de fábrica) + los 22 presets del Drum Buss del usuario (Trim y Output en dB)
  {"name":"Inicio","p":{"comp":true,"type":1,"trimDb":0.0,"drive":0.12,"crunch":0.08,"damp":9200.0,"transients":0.11,"boom":0.25,"freq":50.0,"decay":1.0,"outDb":0.0,"mix":1.0}},
  {"name":"Bonzo on the Dials","p":{"comp":true,"type":1,"trimDb":0.0,"drive":0.3889,"crunch":0.5,"damp":20000.0,"transients":0.0,"boom":0.0,"freq":48.999,"decay":1.0,"outDb":-5.15,"mix":1.0}},
  {"name":"Boom in A","p":{"comp":false,"type":0,"trimDb":-3.0,"drive":0.0,"crunch":0.0,"damp":20000.0,"transients":0.0,"boom":0.45,"freq":55.0,"decay":1.0,"outDb":0.0,"mix":1.0}},
  {"name":"Boom in C","p":{"comp":false,"type":0,"trimDb":-3.0,"drive":0.0,"crunch":0.0,"damp":20000.0,"transients":0.0,"boom":0.45,"freq":65.406,"decay":1.0,"outDb":0.0,"mix":1.0}},
  {"name":"Boom in D","p":{"comp":false,"type":0,"trimDb":-4.37,"drive":0.2,"crunch":0.1905,"damp":6021.8,"transients":-0.2063,"boom":0.7857,"freq":36.708,"decay":0.8359,"outDb":0.0,"mix":1.0}},
  {"name":"Boom in E","p":{"comp":false,"type":0,"trimDb":-3.0,"drive":0.0,"crunch":0.0,"damp":20000.0,"transients":0.0,"boom":0.45,"freq":41.203,"decay":1.0,"outDb":0.0,"mix":1.0}},
  {"name":"Boom in G","p":{"comp":false,"type":0,"trimDb":-3.0,"drive":0.0,"crunch":0.0,"damp":20000.0,"transients":0.0,"boom":0.45,"freq":48.999,"decay":1.0,"outDb":0.0,"mix":1.0}},
  {"name":"Compression Gate","p":{"comp":true,"type":2,"trimDb":-12.0,"drive":0.4524,"crunch":0.0,"damp":20000.0,"transients":-0.454,"boom":0.0,"freq":48.999,"decay":1.0,"outDb":-4.0,"mix":1.0}},
  {"name":"Crisp Boom in C","p":{"comp":true,"type":1,"trimDb":-29.82,"drive":0.8254,"crunch":0.9206,"damp":15823.8,"transients":-0.6667,"boom":0.8254,"freq":64.617,"decay":0.6484,"outDb":0.0,"mix":1.0}},
  {"name":"Crisp Comp in G","p":{"comp":true,"type":1,"trimDb":-10.62,"drive":0.0,"crunch":0.0,"damp":20000.0,"transients":1.0,"boom":0.1825,"freq":48.999,"decay":1.0,"outDb":0.0,"mix":1.0}},
  {"name":"Drum Pumper","p":{"comp":true,"type":0,"trimDb":-6.0,"drive":0.0,"crunch":0.5,"damp":20000.0,"transients":0.746,"boom":0.0,"freq":48.999,"decay":1.0,"outDb":-5.15,"mix":1.0}},
  {"name":"Drum Sharpener","p":{"comp":false,"type":0,"trimDb":-3.0,"drive":0.0,"crunch":0.0,"damp":20000.0,"transients":0.5238,"boom":0.0,"freq":50.0,"decay":1.0,"outDb":-2.0,"mix":1.0}},
  {"name":"Drum Softener","p":{"comp":false,"type":0,"trimDb":-9.0,"drive":0.0,"crunch":0.0,"damp":20000.0,"transients":-0.5714,"boom":0.0,"freq":50.0,"decay":1.0,"outDb":1.0,"mix":1.0}},
  {"name":"Fat & Ruff in E","p":{"comp":false,"type":2,"trimDb":-10.94,"drive":0.6984,"crunch":0.0,"damp":9200.0,"transients":0.381,"boom":0.6349,"freq":41.203,"decay":1.0,"outDb":0.0,"mix":1.0}},
  {"name":"Full Boom in E","p":{"comp":true,"type":2,"trimDb":-17.5,"drive":0.6032,"crunch":0.5317,"damp":8810.8,"transients":0.4921,"boom":1.0,"freq":41.062,"decay":1.0,"outDb":-2.55,"mix":1.0}},
  {"name":"Instant Mayhem","p":{"comp":true,"type":2,"trimDb":-6.0,"drive":0.66,"crunch":0.66,"damp":5356.3,"transients":0.6562,"boom":0.0,"freq":50.0,"decay":1.0,"outDb":-5.15,"mix":1.0}},
  {"name":"Muffled Crunch in E","p":{"comp":false,"type":0,"trimDb":-9.37,"drive":0.5635,"crunch":1.0,"damp":970.2,"transients":0.4762,"boom":0.5238,"freq":41.203,"decay":0.8828,"outDb":0.0,"mix":1.0}},
  {"name":"Punch Bass in G","p":{"comp":false,"type":2,"trimDb":-10.94,"drive":0.0,"crunch":0.0,"damp":20000.0,"transients":0.6349,"boom":0.7857,"freq":48.999,"decay":0.9153,"outDb":0.0,"mix":1.0}},
  {"name":"Punch Boom in A","p":{"comp":true,"type":2,"trimDb":-30.45,"drive":0.5873,"crunch":0.4444,"damp":6021.8,"transients":0.7778,"boom":0.5238,"freq":65.183,"decay":0.8516,"outDb":0.0,"mix":1.0}},
  {"name":"Punchy Driven","p":{"comp":true,"type":2,"trimDb":-15.0,"drive":0.4127,"crunch":0.381,"damp":9072.6,"transients":-0.7143,"boom":0.3413,"freq":65.406,"decay":0.1094,"outDb":-2.92,"mix":1.0}},
  {"name":"Squeeze & Drive in G","p":{"comp":true,"type":2,"trimDb":-20.62,"drive":0.7578,"crunch":0.4444,"damp":9200.0,"transients":0.5556,"boom":0.8333,"freq":48.999,"decay":0.1406,"outDb":0.0,"mix":1.0}},
  {"name":"Transient Shaping Enhance","p":{"comp":true,"type":0,"trimDb":-10.0,"drive":0.5,"crunch":0.2381,"damp":13669.0,"transients":0.2063,"boom":0.1587,"freq":74.291,"decay":0.2891,"outDb":-3.66,"mix":1.0}},
  {"name":"Transient Shift Decay","p":{"comp":true,"type":1,"trimDb":0.0,"drive":0.0952,"crunch":0.0,"damp":8810.8,"transients":0.6984,"boom":0.1905,"freq":82.406,"decay":0.9297,"outDb":-4.78,"mix":1.0}}
];
// 1.1: nota del Boom de cada preset («Inicio» en G1; los «Boom in X» en su nota; los demás en Hz, para sonar igual)
PRESETS.forEach(function (pr, i) { var r = i === 0 ? { note: 8, oct: 1 } : noteOfFreq(pr.p.freq); pr.p.note = r.note; pr.p.oct = r.oct; });
root.BoomHeadDSP = { VERSION: VERSION, Engine: Engine, engine: function (sr) { return new Engine(sr); }, processBuffers: processBuffers, workletSource: workletSource,
  defaults: defaults, DEFAULTS: DEFAULTS, PRESETS: PRESETS, K: K, boomFreq: boomFreq, noteFreq: noteFreq, noteOfFreq: noteOfFreq, nearestNote: nearestNote, noteHz: noteHz, sat: sat };
return root.BoomHeadDSP;
}
if (typeof module !== 'undefined' && module.exports) module.exports = bhBoomHead({});
else bhBoomHead(typeof window !== 'undefined' ? window : globalThis);

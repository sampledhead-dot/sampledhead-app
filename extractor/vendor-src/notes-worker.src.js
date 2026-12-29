/* Notas con Basic Pitch (Spotify) en el navegador. Recibe audio mono a 22 050 Hz. */
import * as tf from '@tensorflow/tfjs';
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm';
import { BasicPitch, outputToNotesPoly, addPitchBendsToNoteEvents, noteFramesToTime } from '@spotify/basic-pitch';
const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@spotify/basic-pitch@1.0.1/model/model.json';
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-backend-wasm@3.21.0/dist/';
// el relleno del modelo no dice de qué tipo es y el motor WASM se para: por defecto, float32
{ const k = tf.getKernel('Fill', 'wasm'), f = k && k.kernelFunc; if (f) { tf.unregisterKernel('Fill', 'wasm'); tf.registerKernel(Object.assign({}, k, { kernelFunc: a => f(Object.assign({}, a, { attrs: Object.assign({}, a.attrs, { dtype: a.attrs.dtype || 'float32' }) })) })); } }
let bp = null;
self.onmessage = async e => {
  const m = e.data;
  try {
    if (m.type !== 'run') return;
    if (!bp) {
      // 26.12.104: primero WASM (unas diez veces más rápido que la CPU y va en todos los aparatos); luego la GPU y la CPU
      setWasmPaths(WASM_URL); let okB = false; for (const b of m.backend ? [m.backend, 'cpu'] : ['wasm', 'webgl', 'cpu']) { try { okB = await tf.setBackend(b); } catch (x) { okB = false; } if (okB) break; }
      await tf.ready();
      bp = new BasicPitch(tf.loadGraphModel(MODEL_URL));
    }
    const frames = [], onsets = [], contours = [];
    await bp.evaluateModel(m.audio, (f, o, c) => { frames.push(...f); onsets.push(...o); contours.push(...c); },
      p => self.postMessage({ type: 'progress', p }));
    const ev = noteFramesToTime(addPitchBendsToNoteEvents(contours,
      outputToNotesPoly(frames, onsets, m.onset ?? 0.5, m.frame ?? 0.3, m.minFrames ?? 5, true, m.maxFreq ?? null, m.minFreq ?? null, true)));
    const notes = ev.map(n => ({ t: n.startTimeSeconds, d: n.durationSeconds, p: n.pitchMidi, v: Math.round(Math.min(1, n.amplitude) * 127) }));
    self.postMessage({ type: 'done', notes, backend: tf.getBackend() });
  } catch (err) { self.postMessage({ type: 'error', message: String(err && err.message || err), stack: String(err && err.stack || '') }); }
};

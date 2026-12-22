/* Transcriptor · Whisper (Transformers.js) por trozos. Recibe audio mono a 16 000 Hz, trozo a trozo, y devuelve texto con tiempos. */
let pipe = null, cur = '', lib = null;   // import() dinámico: así también arranca abriendo el archivo suelto (file://)
const getLib = async () => { if (!lib) { lib = await import('../extractor/vendor/transformers.min.js'); lib.env.allowLocalModels = false; } return lib; };
const files = new Map();
self.onmessage = async e => {
  const m = e.data;
  try {
    if (m.type === 'load') {
      const key = m.model + '|' + m.device;
      if (!pipe || cur !== key) {
        files.clear();
        if (pipe && pipe.dispose) { try { await pipe.dispose(); } catch (x) { } }
        pipe = await (await getLib()).pipeline('automatic-speech-recognition', m.model, {
          device: m.device,
          dtype: m.device === 'webgpu' ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8',
          progress_callback: p => {
            if (!p || p.status !== 'progress' || !p.total) return;
            files.set(p.file, [p.loaded || 0, p.total]);
            let a = 0, b = 0; files.forEach(v => { a += v[0]; b += v[1]; });
            self.postMessage({ type: 'prog', loaded: a, total: b });
          }
        });
        cur = key;
      }
      self.postMessage({ type: 'ready' });
    } else if (m.type === 'chunk') {
      const out = await pipe(m.audio, { return_timestamps: true, language: m.language, task: 'transcribe' });
      const segs = (out.chunks || []).map(c => ({ s: c.timestamp[0] || 0, e: c.timestamp[1], t: String(c.text || '').trim() }));
      self.postMessage({ type: 'text', segs: segs.length ? segs : [{ s: 0, e: null, t: String(out.text || '').trim() }] });
    }
  } catch (err) { self.postMessage({ type: 'error', message: String(err && err.message || err), stack: String(err && err.stack || '') }); }
};

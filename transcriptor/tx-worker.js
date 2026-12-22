/* Transcriptor · Whisper (Transformers.js) por trozos. Recibe audio mono a 16 000 Hz, trozo a trozo, y devuelve texto con tiempos. */
let pipe = null, langs = null, cur = '', lib = null;   // import() dinámico: así también arranca abriendo el archivo suelto (file://)
const getLib = async () => { if (!lib) { lib = await import('../extractor/vendor/transformers.min.js'); lib.env.allowLocalModels = false; } return lib; };
const files = new Map();
/* Idioma: un solo paso del decodificador; se mira qué etiqueta de idioma (<|en|>, <|ar|>…) ve más probable Whisper. */
async function detect(audio) {
  const { Tensor } = await getLib(), g = pipe.model.generation_config, ids = langs || (langs = Object.entries(g.lang_to_id).map(([k, v]) => [k.slice(2, -2), Number(v)]));
  const { input_features } = await pipe.processor(audio);
  const out = await pipe.model({ input_features, decoder_input_ids: new Tensor('int64', BigInt64Array.from([BigInt(g.decoder_start_token_id)]), [1, 1]) });
  const d = out.logits.data, v = ids.map(([k, i]) => [k, d[i]]), top = Math.max(...v.map(x => x[1])), e = v.map(x => [x[0], Math.exp(x[1] - top)]), sum = e.reduce((a, x) => a + x[1], 0);
  return e.map(x => [x[0], x[1] / sum]).sort((a, b) => b[1] - a[1]).slice(0, 5);
}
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
        cur = key; langs = null;
      }
      self.postMessage({ type: 'ready' });
    } else if (m.type === 'lang') {
      self.postMessage({ type: 'lang', top: await detect(m.audio) });
    } else if (m.type === 'chunk') {
      const out = await pipe(m.audio, { return_timestamps: true, language: m.language, task: 'transcribe' });
      const segs = (out.chunks || []).map(c => ({ s: c.timestamp[0] || 0, e: c.timestamp[1], t: String(c.text || '').trim() }));
      self.postMessage({ type: 'text', segs: segs.length ? segs : [{ s: 0, e: null, t: String(out.text || '').trim() }] });
    }
  } catch (err) { self.postMessage({ type: 'error', message: String(err && err.message || err), stack: String(err && err.stack || '') }); }
};

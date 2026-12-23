/* Transcriptor · Whisper (Transformers.js) por trozos. Recibe audio mono a 16 000 Hz, trozo a trozo, y devuelve texto con tiempos. */
let pipe = null, langs = null, cur = '', lib = null;   // import() dinámico: así también arranca abriendo el archivo suelto (file://)
const getLib = async () => { if (!lib) { lib = await import('../extractor/vendor/transformers.min.js'); lib.env.allowLocalModels = false; } return lib; };
const files = new Map();
/* Descargas del modelo que aguantan cortes: si la conexión se cae a mitad, se pide el resto (Range) desde el último byte recibido, hasta
   5 cortes seguidos sin avanzar. Antes un corte tiraba los 80 MB y había que empezar de cero. */
const netFetch = self.fetch.bind(self), pausa = ms => new Promise(r => setTimeout(r, ms));
self.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input && (input.url || input.href), get = !init || !init.method || init.method === 'GET', h0 = new Headers((init && init.headers) || (input && input.headers) || {});
  if (!get || !/^https?:/.test(url || '') || h0.has('range')) return netFetch(input, init);
  const pedir = async from => { let fallo;
    for (let i = 0; i < 6; i++) {
      try {
        const h = new Headers(h0); if (from) h.set('range', 'bytes=' + from + '-');
        const r = await netFetch(url, Object.assign({}, init, { headers: h })); if (r.status < 500 && r.status !== 429) return r; fallo = new Error('HTTP ' + r.status);
      } catch (e) { if (init && init.signal && init.signal.aborted) throw e; fallo = e; }
      await pausa(Math.min(15000, 1000 * 2 ** i));
    }
    throw fallo; };
  const r = await pedir(0); if (!r.ok || !r.body) return r;
  let rd = r.body.getReader(), got = 0, cortes = 0; const total = r.headers.get('content-encoding') ? 0 : +r.headers.get('content-length') || 0;
  const body = new ReadableStream({
    async pull(c) {
      for (;;) {
        let falta = null;
        try { const x = await rd.read(); if (!x.done) { got += x.value.length; cortes = 0; c.enqueue(x.value); return; } if (!total || got >= total) { c.close(); return; } falta = new Error('descarga incompleta'); }
        catch (e) { falta = e; }
        if (!total || ++cortes > 5) { c.error(falta); return; }
        await pausa(Math.min(10000, 700 * cortes));
        try {
          const n = await pedir(got);
          if (n.status === 206) { rd = n.body.getReader(); continue; }
          if (!n.ok || !n.body) { c.error(new Error('HTTP ' + n.status)); return; }
          rd = n.body.getReader(); let salta = got;                     // el servidor no admite reanudar: se releen y descartan los bytes ya recibidos
          while (salta > 0) { const x = await rd.read(); if (x.done) break; if (x.value.length > salta) { const resto = x.value.subarray(salta); got += resto.length; salta = 0; c.enqueue(resto); return; } salta -= x.value.length; }
        } catch (e) { falta = e; }
      }
    },
    cancel(x) { return rd.cancel(x).catch(() => {}); }
  });
  return new Response(body, { status: r.status, statusText: r.statusText, headers: r.headers });
};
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
      let out; try { out = await pipe(m.audio, { return_timestamps: true, language: m.language, task: 'transcribe' }); }
      catch (x) { if (!/token_ids must be a non-empty/.test(String(x && x.message || x))) throw x; out = { text: '', chunks: [] }; }   // Whisper no ha escrito nada en este trozo: no es un fallo
      const segs = (out.chunks || []).map(c => ({ s: c.timestamp[0] || 0, e: c.timestamp[1], t: String(c.text || '').trim() }));
      self.postMessage({ type: 'text', segs: segs.length ? segs : [{ s: 0, e: null, t: String(out.text || '').trim() }] });
    }
  } catch (err) { self.postMessage({ type: 'error', message: String(err && err.message || err), stack: String(err && err.stack || '') }); }
};

"""SampledHead App 26.12.67 · bajos reales OMB2 cargados desde su zip (no van en la app)."""
import http.server, threading, functools
from playwright.sync_api import sync_playwright
import os, sys
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
ZIP = os.environ.get("OMB2_ZIP", "/tmp/omb2pack/SampledHead-BajoReal-OMB2.zip")   # el zip NO va en el repositorio (sonidos de terceros): sampledhead-recursos
if not os.path.exists(ZIP): print("Falta el zip de OMB2 (variable OMB2_ZIP)"); sys.exit(0)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8766), functools.partial(Q, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []; errs = []
def check(c, m): print(("  OK   " if c else "  FALLA ") + m); (None if c else fails.append(m))
with sync_playwright() as pw:
    br = pw.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    ctx = br.new_context(viewport={"width": 1280, "height": 860}, service_workers="block")
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://127.0.0.1:8766/index.html"); pg.wait_for_timeout(3500); pg.evaluate("showTab(2)"); pg.wait_for_timeout(300)
    check(pg.evaluate("document.querySelector('#bomb button').textContent").startswith("＋ Añadir"), "sin cargar: botón «Añadir bajos reales OMB2»")
    pg.set_input_files("#bombFile", ZIP); pg.wait_for_function("BOMB.length === 8", timeout=60000)
    names = pg.evaluate("[...document.querySelectorAll('#bomb button')].map(b => b.textContent)")
    check(len(names) == 10 and "🎸 Púa larga" in names and "🎸 Sub apagado" in names, "8 bajos OMB2 en el panel: %s" % names)
    pg.evaluate("[...document.querySelectorAll('#bomb button')].find(b => b.textContent === '🎸 Dedo').click()"); pg.wait_for_function("BP.smp === 'omb2-dedo' && bSmp['omb2-dedo']", timeout=30000)
    r = pg.evaluate("({ n: bSmp['omb2-dedo'].length, lo: bSmp['omb2-dedo'][0].m, hi: bSmp['omb2-dedo'].at(-1).m, bh: BP.bh, on: document.querySelector('#bomb button.on')?.textContent })")
    check(r["n"] == 32 and r["lo"] == 24 and r["hi"] == 55 and r["bh"] is None and r["on"] == "🎸 Dedo", "Dedo cargado (32 notas, Do1–Sol3) y elegido: %s" % r)
    lead = pg.evaluate("(() => { const d = bSmp['omb2-dedo'][16].buf.getChannelData(0); let i = 0; while (Math.abs(d[i]) < 0.01) i++; return i; })()")
    check(lead < 200, "sin silencio al principio de la muestra (%d muestras)" % lead)
    pk = pg.evaluate("""async () => { await ctx.resume(); bHit(0); await new Promise(r => setTimeout(r, 300)); const d = new Float32Array(2048); bAn.getFloatTimeDomainData(d); bRel(0); let p = 0; for (const v of d) p = Math.max(p, Math.abs(v)); return p; }""")
    check(0.05 < pk < 1.0, "suena en tiempo real (pico %.2f)" % pk)
    it = pg.evaluate("""async () => { const it = await bakeBass(); return it.map(x => { let p = 0; const d = new DataView(x.data.buffer); for (let i = 44; i < x.data.length - 1; i += 2) p = Math.max(p, Math.abs(d.getInt16(i, true))); return p; }); }""")
    check(len(it) == 16 and min(it) > 3000 and max(it) < 32767, "exportar el kit de bajo con OMB2: %s" % it[:5])
    g = pg.evaluate("""async () => { gGenerate('b'); const r = await gRender({ only: 'b', N: gLb() }); const d = r.buf.getChannelData(0); let p = 0; for (const v of d) p = Math.max(p, Math.abs(v)); return p; }""")
    check(g > 0.05, "el generador toca el bajo OMB2 (pico %.2f)" % g)
    # persistencia: recargar
    pg.reload(); pg.wait_for_timeout(3500); pg.evaluate("showTab(2)"); pg.wait_for_timeout(500)
    check(pg.evaluate("BOMB.length") == 8, "siguen guardados al volver a abrir")
    pg.screenshot(path="/tmp/shapp_omb2.png")
    pg.on("dialog", lambda d: d.accept())
    pg.evaluate("[...document.querySelectorAll('#bomb button')].find(b => b.textContent === 'Quitar OMB2').click()"); pg.wait_for_function("BOMB.length === 0", timeout=10000)
    check(True, "quitar OMB2")
    br.close()
srv.shutdown()
check(not errs, "sin errores de página: %s" % errs[:3])
print("\nFALLOS: %d" % len(fails) if fails else "\nTODO BIEN")

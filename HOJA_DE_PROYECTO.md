# SampledHead App — Hoja de proyecto (v1.78)

## Descripción
Sampler de pads en el navegador (PWA) y en Windows/Mac/Android: graba, edita, haz loops, genera bases, extrae pistas
con IA y exporta a Koala, Ableton, MPC, Move y SP-404MKII. Pestañas: Sampler, Looper, Bajo, Teclas, Mixer, FX, Gen,
**Extractor** (nueva en 1.65) y **mid-box** (nueva en 1.69: voz → batería y voz → bajo). Pestaña **Glitch** (nueva en 1.74: GlitchHead).

## Arquitectura
- `index.html` — la app (UI, motor de audio, pads `pads[64]` en bancos A–D, exportadores). `APP_VERSION` en el código.
- `sh-core.js` — base común de todas las apps (copia de `SH-apps/sh-core`; no se edita aquí): bandeja entre apps,
  «Enviar a…», modelos compartidos, motor local, WAV.
- `extractor/extractor.js` — pestaña Extractor (ver abajo). Usa funciones globales del sampler: `pads`, `sel`, `select`,
  `labels`, `resetPad`, `stop`, `nextEmpty`, `status`, `save`, `zip`, `ctx`, `bank`, `BANKS`, `audioOnsets`.
- `midbox/midbox.js` — pestaña mid-box (ver abajo). Módulo propio (IIFE) que usa globales del sampler: `ctx`, `pads`,
  `sel`, `select`, `labels`, `resetPad`, `stop`, `nextEmpty`, `status`, `save`, `region`, `sampBus`, `bassBus`, `mkBass`, `BP`,
  `BS`, `BSCALES`, `bMidi`, `lp`, `lpClear`, `lpTempoUpdate`, `lpUI`, `G`, `gSave`, `gUI`, `gGrid`, `gResizeLocked`, `gBspb`,
  `cvApply`. `showTab(8)` llama a `window.mbxShow`; al salir de la pestaña, `window.mbxHide` apaga el micro.
  API de pruebas: `window.MIDBOX`.
- `midbox/drums-default.js` — sonidos de batería por defecto del usuario (DFBv3 kick, snare, hat, open hat), WAV 16 bit
  44,1 kHz en base64 (~330 KB), recortados a −60 dB. `shDefaultDrums(ctx)` → 4 AudioBuffer. Se carga antes de `sh-core.js`.
- `glitchhead/` — pestaña Glitch (ver abajo). `glitchhead.js` (motor) y `gh-ui.js` (panel) son **copias** del repo
  GlitchHead (`dsp/glitchhead.js` y `web/gh-ui.js`); no se editan aquí. `gh-tab.js` es la pestaña: usa `ctx`, `pads`, `sel`,
  `select`, `labels`, `resetPad`, `stop`, `nextEmpty`, `save`, `chOut`, `chDry`, `fxEnd`, `mixEq`, `MXN`. `showTab(9)` llama a
  `window.ghxShow`. API de pruebas: `window.GLITCHTAB`.
- `extractor/vendor/` — librerías empaquetadas (no se editan a mano):
  - `unblend.js` + `workers/` — separación en el navegador (unblend 1.0.1, onnxruntime-web 1.26; WASM desde jsDelivr).
  - `asr-worker.js` + `transformers.min.js` — Whisper con tiempo por palabra (Transformers.js 3.8.1).
  - `notes-worker.js` — Basic Pitch 1.0.1 + TensorFlow.js (notas; modelo desde jsDelivr).
  - Se regeneran con esbuild (ver «Reconstruir vendor»).
- `sw.js` — caché `sampledhead-v1.68`. **Solo borra sus propias cachés** (`sampledhead-v*`): antes borraba las de todas
  las apps del dominio y los modelos de IA.

## Extractor
Cargas un audio (archivo, pad seleccionado o bandeja), escribes qué quieres y pulsas Extraer.

| Frase | Qué hace |
| --- | --- |
| «Extrae la voz» | Separa la voz |
| «Extrae la batería de esta parte» | Separa la batería solo en la parte marcada (arrastrar sobre la onda) |
| «Extrae la voz que dice «I love you»» | Separa la voz, transcribe la letra (Whisper) y recorta esa frase |
| «Extrae I love you y pon cada palabra en un pad» | Igual, un pad por palabra (también «cada sílaba») |
| «Extrae el bajo y pon cada nota en un pad» | Separa el bajo, saca las notas y corta una por pad con su nombre (E2, G2…) |
| «Sácame las notas del riff principal del bajo» | Transcribe y busca los patrones de 1, 2 o 4 compases que más se repiten |
| «Transcribe el solo de guitarra» | Transcribe la frase entera (sin buscar riff) |
| «Pon cada golpe de la batería en un pad» / «cada caja» | Golpes clasificados en bombo, caja y charles |
| «Extrae la trompeta» | SAM Audio (motor local); en la web, la pista «otros» con aviso |
| «del segundo 10 al 20», «de 0:30 a 0:45» | Fragmento por tiempo |

- **Retoques por texto** en la pestaña Pads: «alarga un poco el final de love», «acorta el inicio de 3», «une I y love»,
  «divide love», «borra you». Si no es un retoque, se toma como orden nueva.
- **Edición**: onda con los cortes; arrastrar bordes, ◀▶ de 10 ms, unir, dividir, borrar, escuchar cada pad.
- **Notas**: piano roll, tablatura (bajo 4/5 cuerdas, guitarra), escuchar la pista o las notas al 100/75/50 % sin
  cambiar el tono, MIDI, tab .txt, riffs (las variaciones sueltas no salen).
- **Exportar**: asignar al banco (desde el banco actual, hasta 64), WAV sueltos o zip, pistas al pad, «Enviar a…» a
  cualquier app (pistas, pads, frase o notas).
- **Informe de error** propio: .txt automático (máx. 3 por sesión) y botón «Descargar informe (.txt)».

### Motores por plataforma
| Paso | Windows/Mac con motor local | Navegador con WebGPU | Navegador sin WebGPU / móvil |
| --- | --- | --- | --- |
| Pistas | BS-RoFormer (voz) + htdemucs_ft / htdemucs_6s | BS-RoFormer SW (6 pistas) / Mel-RoFormer Kim (voz) | htdemucs / htdemucs_6s (WASM) |
| Instrumento por texto | SAM Audio | — (pista «otros» + aviso) | — |
| Letra | Whisper large-v3 (medium sin CUDA) | Whisper large-v3 turbo | Whisper base |
| Notas | MuScriptor (multi-instrumento) | Basic Pitch | Basic Pitch (CPU) |
| Respaldo de notas | YIN | YIN | YIN |
- WebGPU por software (SwiftShader) se trata como «sin WebGPU». Si la GPU falla o la separación no avanza en 120 s, se
  repite por CPU. Basic Pitch con WebGL que no avanza en 45 s se repite por CPU.
- Modelos web: caché común `sh-models-v1` (en escritorio, Documentos/SampledHead/Modelos). unblend se carga con
  `modelUrl` (blob) para usar esa caché.

## mid-box (1.69)
Arriba: 🥁 Batería / 🎸 Bajo, tempo, compases (1–16 o auto), metrónomo y cuenta de un compás.

- **Directo** (`micOn`): `getUserMedia` sin cancelación de eco ni control de ganancia → AudioWorklet `mbx-tap` (blob; si
  falla, ScriptProcessor de 512) → bloques al hilo principal con su `currentTime`.
- **Batería** (`DrumDet` + `feats` + `classify`): envolventes de ataque 0,5 ms / caída 30 ms de la señal y de su derivada
  (agudos); golpe = salto ×2,2 (×2,6 en agudos) sobre lo de los 20 ms anteriores y sobre el ruido de fondo; 50 ms de
  refractario. Rasgos en una ventana de 25 ms («Rápida», directo) o 45 ms («Precisa», y siempre al convertir): 8 bandas
  (40 Hz–16 kHz), centroide, cruces por cero y caída. Sin calibrar, reglas (grave = bombo, agudo = hat, resto = caja;
  abierto si dura > 160 ms al convertir o si no cae en la ventana en directo). **Calibrado** (≥3 ejemplos de bombo, caja
  y hat cerrado, guardados en `localStorage` `sampledhead.midbox.cal` con rasgos de las dos ventanas): k-NN (k = 5,
  rasgos normalizados; al convertir también la duración). Fuerza = pico frente al de los ejemplos o la media de la sesión.
- **Bajo** (`PitchTrk` + `NoteSeg`): paso bajo a 1,4 kHz, diezmado a ~12 kHz, YIN (ventana 256, 60–700 Hz, umbral 0,2)
  cada ~5 ms; nota nueva tras 3 marcos seguidos con la misma nota; reataque si la energía sube ×2,2; fin tras 3 marcos sin
  voz. Octava −2…+1 (−1 por defecto) y ajuste opcional a la escala de la pestaña Bajo. Suena con `mkBass(ctx, bassBus, BP)`.
- **Grabar**: con metrónomo (o con la otra parte ya grabada, que suena mientras grabas) la toma va a tempo desde el final
  de la cuenta, restando el «Ajuste de latencia» (por defecto salida + base + 10 ms). Sin metrónomo ni otra parte, la toma
  empieza en el primer golpe y el tempo se estima (`estTempo`, rejilla de corcheas 70–160 BPM con preferencia suave por 95).
  Se guarda el audio de la toma para **Reconvertir** con el análisis completo. **Sobregrabar** suma a lo que hay.
- **Convertir** un archivo o el pad seleccionado (máx. 2 min; se normaliza si está flojo).
- **Notas en tiempos (beats), sin cuantizar**: `{t,l,v}` batería, `{t,p,d,v}` bajo. Cambiar el BPM mueve todo como en un DAW.
- **Editor** (canvas): elegir, Mayús para varias, arrastrar (tiempo y fila), borde derecho = duración (bajo), doble toque
  = nota nueva, Imán + rejilla (1/4…1/32, tresillos), ◀▶ 5 ms, fuerza, transportar, **Cuantizar** con fuerza 10–100 %,
  Deshacer/Rehacer (60 pasos). La otra parte se ve en sombra arriba.
- **Llevar a…** (batería, bajo o las dos): **pad** (render sin conexión + la cola vuelve al principio, `loop: true`),
  **Looper** (sustituye lo que haya, pide confirmación: sonidos de batería en pads libres —el sintetizado se renderiza—,
  pista 1 batería, pista 2 bajo con teclas `64+k` de la pestaña Bajo; el Looper no guarda la fuerza), **Generador**
  (`cvApply` con estilo «u:mid-box», máx. 4 compases, semicorcheas; copia los sonidos cargados a los huecos; bajo bloqueado),
  **MIDI** (PPQ 960, batería canal 10: 36/38/42/46, bajo canal 1), **WAV** 24 bit y **Enviar a…** (`loop` con notas).
- **Informe de error** propio (`mid-box-1.0.0-informe-….txt`, máx. 3 automáticos) y botón «Descargar informe (.txt)».

## Glitch (1.74) · GlitchHead
Tres efectos en cadena, el mismo motor que el plugin GlitchHead (VST3/AU) y su app web: **SHRED** (wavesets al azar),
**HAZE** (memoria y granos), **SPLIT** (puerta partida). Panel común con presets de fábrica y de usuario (compartidos con
las demás apps del mismo dominio: `localStorage['glitchhead.userPresets']`).
- **En vivo**: Apagado, Máster (entre `fxEnd` y el EQ) o un canal del mixer (entre `chOut[k]` y `chDry[k]`; los envíos de
  delay/dub/reverb salen antes). Ajustes en `localStorage['sampledhead.glitchhead']`; si estaba en vivo, se vuelve a
  insertar con el primer toque al abrir la app.
- **Procesar el pad seleccionado** (su región s–e, offline en Worker, mismo resultado cada vez): al mismo pad (con
  Deshacer, solo en memoria) o al siguiente libre; cola opcional de 2 s; ⬇ WAV y «Enviar a…».

## Boom (1.85) · BoomHead
Bus de batería con los mandos y los 23 presets del Drum Buss de Live; el mismo motor que el plugin BoomHead de la MPC Sample
(`boomhead/boomhead.js` + `boomhead/bh-ui.js`, copias de BoomHead/web, iguales en Tono-Pad y CrazyHead). `boomhead/bh-tab.js` es
la pestaña, hecha como la de Glitch: **en vivo** (Apagado, Máster entre `fxEnd` y el EQ, o un canal del mixer) y **procesar el pad
seleccionado** (Worker, al mismo pad con Deshacer o al siguiente libre, cola opcional de 2 s), ⬇ WAV y «Enviar a…». Ajustes y
preset en `localStorage['sampledhead.boomhead']`. «Proyecto nuevo» la apaga.

## Pump (1.86) · PumpHead
Bombo + secuenciador de 16 pasos + sidechain (fantasma, disparo por audio); el mismo motor que el plugin PumpHead de la MPC Sample
(`pumphead/pumphead.js` + `pumphead/ph-ui.js`, copias de PumpHead/web, iguales en Tono-Pad y CrazyHead). `pumphead/ph-tab.js`, como la
de Boom: en vivo (máster o canal) o procesar el pad (el patrón empieza en el paso 1). **Tempo y marcha** (`clock()`, se mandan al
AudioWorklet cada 100 ms): Generador (`G.play`, `G.bpm`; posición = `GP_.nd/4` negras en el instante `GP_.td`, desde la 1.88), Looper (`lp.st`, `lpBpm()`, `lp.start`) o propio (BPM y ▶).
Ajustes en `localStorage['sampledhead.pumphead']`.

## Interconexión
- Menú Más → «Enviar pad a…» y «Recibido de otras apps». Lo recibido va al primer pad libre (en la pestaña Extractor,
  si llega un solo audio, pasa a ser la fuente).
- Se mantiene el puente antiguo con el Editor y CrazyHead (`toEditor`, `toSampler`, `toCrazyHead`, `fromCrazyHead`).

## Reconstruir vendor
```bash
npm i unblend@1.0.1 esbuild @spotify/basic-pitch@1.0.1 && npm i --ignore-scripts @huggingface/transformers@3
npx esbuild node_modules/unblend/dist/index.js --bundle --minify --format=esm --outfile=vendor/unblend.js
npx esbuild node_modules/unblend/dist/workers/*.js --bundle --minify --format=esm --outdir=vendor/workers
npx esbuild vendor-src/notes-worker.src.js --bundle --minify --format=esm --outfile=vendor/notes-worker.js
cp node_modules/@huggingface/transformers/dist/transformers.min.js vendor/
```

## Transcriptor (carpeta `transcriptor/`, desde 26.12.78)
Pasa a texto vídeos y audios. Se abre en ☰ Menú → Otras apps → «Transcriptor: pasar un vídeo o audio a texto».
- Entrada: uno o varios enlaces (con `SH.media`: solo en la app de Android y en el programa de Windows y Mac) o archivos (también en la web).
- `tx-worker.js`: Whisper tiny, base o small con el `extractor/vendor/transformers.min.js` del Extractor. Audio a 16 kHz mono, en trozos de 20 a 28,5 s cortados por el punto más silencioso.
- Idioma (26.12.80): «Automático» por defecto (`lang` en `tx-worker.js`: un paso del decodificador y la etiqueta de idioma más probable;
  se escuchan hasta 3 trozos con voz repartidos por el audio). Muestra el idioma detectado, avisa si es dudoso (< 60 %) y se puede fijar a mano
  entre 29. El ajuste antiguo (inglés) pasa solo a Automático. Las frases repetidas en bucle por Whisper se cortan con «[…]» (`unloop`).
- Salida: texto con tiempos para copiar, compartir o guardar en .txt. Se guarda en `localStorage` (`transcriptor.textos`).
- Lista guardada (26.12.82): `localStorage` `transcriptor.cola` (enlaces, ajustes, posición y frases hechas de cada vídeo, se escribe tras cada trozo) y los archivos elegidos en IndexedDB `transcriptor-archivos`. Al volver a entrar se retoma solo por el último trozo hecho (en los enlaces se vuelve a bajar el audio). Escribe una sola ventana (`navigator.locks`); si se cierra, la otra hereda la lista. Tres cierres bruscos sin avanzar con un mismo vídeo → se aparta con aviso. Los que fallan se quedan con «Reintentar» y «Quitar».
- Segundo plano (26.12.82): `SHWork.set/end/batteryOk/batteryAsk` (Android, 26.12.83) y `shDesktop.busy` (ordenador). Hace falta el APK o el instalador de esa versión. Al salir de la página del Transcriptor se para, y sigue al volver. Límite: si la persona quita la app de recientes o Android la cierra por memoria, no sigue sola.
- Gráfica (WebGPU, 26.12.79): activada en ordenador y opcional en el móvil («Usar la gráfica (experimental)»; encoder fp32 y decoder q4, unos 200 MB en Normal). Vuelve sola al procesador, desde el mismo trozo, si no carga, falla, tarda más de 90 s por trozo (180 s el primero) o devuelve texto sin sentido. La marca `transcriptor.grafica` detecta que la app se cerró al usarla y la deja desactivada.
- Rendimiento medido por el usuario (Xiaomi 23117RA68G, Android 16, Whisper base, procesador): 3:29 de vídeo de YouTube en 2:17, 1,5 veces más rápido que el tiempo real.
- Límites: el idioma se elige a mano; con música de fondo Whisper puede inventar frases; una misma frase seguida se recorta a partir de la tercera vez. Probado en el móvil del usuario con YouTube. WebGPU solo se ha probado por software; sin probar con vídeos largos.
- Idea: leer los subtítulos que ya trae YouTube (NewPipe y yt-dlp los dan). Requiere programa y APK nuevos.

## Historial
- **27.01.11** (02-01-2027): **sin congelarse al elegir un pad.** El informe de la 27.01.9 («Mucho mejor»: 390 golpes nativos y 106 web) mostraba 681 ms de pantalla parada al tocar «Gen Hat abierto» y 703 ms al cargar la sesión. No era el generador: era el afinador del pad (YIN con hasta 8 ventanas × 3 umbrales × 2000 × 2048 restas, sobre todo en sonidos sin nota como un hat). Ahora la diferencia de YIN se calcula con una FFT (`yinCM`: d(τ) = e0 + eτ − 2·r(τ), la misma cuenta) y cada ventana vale para los tres umbrales: mismo resultado en 23 señales de prueba (senos, sierras, bombo, caja, hat, ruido, acordes) y 21 veces menos trabajo; en Chrome con la CPU 6 veces más lenta, tocar pads pasó de 600–1200 ms a 0 ms de tareas largas y cargar la sesión de 186 + 678 a 185 ms. También más rápido el afinador con micro, «Banco de bajo/teclas desde el sampler» y el análisis de notas. Al cargar un proyecto, el audio se copia por partes. Sonido nativo 1.3.0 (ver SH-apps): en la app única, el sonido rápido pasa a la app que está delante.
- **27.01.9** (02-01-2027): **overdub sin perder golpes.** El looper programa sus golpes 0,25 s antes; un toque en directo del mismo pad, o de otro de su grupo (hat abierto/cerrado), cancelaba el golpe ya programado, así que al grabar una capa nueva se silenciaban golpes que volvían al dejar de grabar (pasaba igual por la web y por el nativo). Ahora el directo solo corta lo que suena (`p.cur`); el golpe programado se respeta y, al llegar, corta lo tocado (`futP`, `cutCur`, `stop(i,fade,t,keep)`, `playNow`). Probado: la versión anterior perdía 5 de 5 golpes en la prueba de overdub; la nueva, 0. **Filtro del pad por el nativo**: el informe del usuario tenía 218 de 238 golpes por la web por el filtro del pad; el paso bajo va ahora en el motor nativo (igual que el de Web Audio: diferencia de −71 a −92 dB). Si se mueve el filtro con el pad sonando, se oye al volver a tocarlo.
- **27.01.8** (02-01-2027): el informe cuenta los golpes por el sonido nativo y los que van por la web con su motivo (filtro/EQ/reverb/eco del pad, resample, efecto táctil, EQ, compresor, filtro o envíos del máster, vinilo, grabando la sesión). Con el programa 27.01.8, el sonido nativo puede ir por AAudio exclusivo (MMAP).
- **27.01.7** (02-01-2027): **el autoguardado ya no congela la pantalla.** Cada 6 s, si algo había cambiado (aunque fuera solo el pad elegido o un golpe del looper), copiaba y guardaba todo el audio de los pads: en el Redmi del usuario, tareas de ~300 ms cada 6 s (medido aquí: 392 ms con 16 pads estéreo de 8 s y el procesador ×4 más lento). Ahora el audio va en su propio registro (`proj:__auto__#samp`) y solo se guarda cuando cambian los sonidos o sus ajustes; lo demás es un registro pequeño (0 tareas largas). Los autoguardados antiguos se siguen abriendo.
- **27.01.6** (02-01-2027): **sonido nativo en la app de Android** (`SHNat`, motor `SHPads` del programa 27.01.6). Un pad (también desde el looper) va por la salida nativa cuando su camino no necesita nada en directo: sin filtro, EQ, envíos ni resample en el pad, y en el máster sin efectos táctiles, filtro, EQ con bandas, compresor, vinilo ni grabación de la sesión. Si no, por la web como siempre. Bucles incluidos. La ganancia sigue los faders (pista y máster); el limitador final no se aplica en ese camino. Ajuste en el menú: «Sonido de la app de Android» (automático / solo web).
- **26.12.97 (24-12-2026): set de Ableton Move con la pieza común `SH.move`** (`sh-core.js`; petición del usuario).
  - **Un solo set con una pista por banco** (hasta los 4 bancos), en vez de un archivo por banco con pistas de relleno.
  - Pads al volumen de la app (antes, 12 dB por debajo). Fuera `MOVE_TPL`, `mvFix` y `mvJson`.
  - Comprobado con el sistema oficial 2.1.6 del Move en marcha (validador de Move Manager y el audio que saca su motor); no en la máquina física.
- **26.12.90 (23-12-2026): generador, con ideas de la guía de GEN-1 de Bruno** (solo ideas y patrones; nada de su código, que es GPL)
  - Breaks corregidos: Impeach, Funky Drummer, Ashley's Roachclip y Synthetic Substitution; Amen con sus dos bombos seguidos y sus cajas flojas.
  - En los breaks, «Variación» también los corta: cambia un tiempo por otro, lo pone al revés o mete un redoble de caja.
  - Charles con dinámica propia (`gHatV`). El azar sale de la semilla y del sitio de cada golpe (`gHp`): subir la densidad añade golpes sin quitar ninguno.
  - Dilla (caja 55 ms antes a 94 BPM) y Soulquarians: caja adelantada, bajo y teclas atrás (`fx`, `dm`). Las bases nuevas no salen iguales que antes con la misma semilla; las guardadas no cambian.
- **26.12.69 (17-12-2026): los bajos reales OMB2 van incluidos en la app** (decisión del usuario: «aceptamos que estén publicados y los metemos dentro de todas las apps»). `bajos/omb2/` (11 MB): `pack.json` + un MP3 160 kbps por nota (MIDI 24–55) de los 8 bajos. Ya no hay que cargar el zip: la fila «Bajos reales OMB2» del panel Bajo sale siempre y cada bajo se descarga al elegirlo (`bOmbLoad`, `bSmpEnsure`), como los GM. Se borra la base `sh-bajos` que guardaba la 26.12.67. Prueba: `tests/bajos_omb2.py`.
- **26.12.67 (17-12-2026): bajos reales OMB2 en el bajo y el generador** (petición del usuario: «añadir sonidos de bajos reales a los generadores de bajo» con las muestras del proyecto, ficha `claude/RECURSO_Bajo_real_OMB2.md`). Los sonidos son de terceros (Samsara Cycle Audio) y **no van en este repositorio público** (norma de `sampledhead-recursos`): el usuario carga una vez `SampledHead-BajoReal-OMB2.zip` (`pack.json` formato `sampledhead-bajos` v1 + un MP3 160 kbps por nota, MIDI 24–55; está en `sampledhead-recursos/bajo-real-omb2/audio/`). `bajosImport` lo guarda en IndexedDB `sh-bajos`/`inst` (`{id:'omb2-…', name, desc, pack, ord, notes:{midi: bytes}}`); `bSmpEnsure` los decodifica (quita el silencio del MP3 del principio, `bTrimLead`) y suenan como los bajos reales GM (`BP.smp`, ganancia 0,5 porque vienen ~10 dB más fuertes). Panel Bajo → Sonido: fila «Bajos reales OMB2» (8 + «Volver a cargar» + «Quitar»). Un kit con un bajo OMB2 en un aparato sin el zip suena con el sintetizador y lo avisa. No entran en la copia de datos (.shdatos). Prueba: `tests/bajos_omb2.py` (con `OMB2_ZIP`).
- **26.12.58 (16-12-2026): exportar a Koala**: los pads llevan las claves de Koala 2.0.33 (`bitDepth`, `color`, `interpolation`, `quality`, `quantumLoop`) y el grupo de corte (`chokeGroup`). No probado en Koala real.
- **26.12.57 (15-12-2026): BassHead es el bajo de serie** (petición del usuario: «de hecho podría reemplazar al bajo que tenemos en SampledHead App»). `basshead/basshead.js` (motor de BassHead en WebAssembly, el mismo de la MPC y el VST; lo genera `SH-apps/src/basshead/web/build.py`, no editar aquí). `BP.bh = {k, v:[18]}` → `mkBass` usa BassHead (`mkBassHead`): en tiempo real un AudioWorklet con las notas a su hora; en `OfflineAudioContext` (exportar el kit, generador, renders) apunta las notas y las calcula con el motor justo antes de `startRendering` (se envuelve). `bh:null` (kits, escenas y presets antiguos, bajos reales) → el sintetizador de siempre (`mkBassSynth`). Panel Bajo: fila «BassHead» con los 12 presets (de serie «Moog redondo») y la sección «BassHead · ajustes» (15 mandos); con BassHead se ocultan Osciladores, Filtro y Volumen del sintetizador. La escala, raíz y octava son las del panel; todas las exportaciones del bajo (WAV, Koala, Ableton, MPC, SP-404, Move, Melodee) y «Enviar a…» salen con BassHead. Prueba: `SH-apps/src/basshead/tests/shapp_test.py`.
- **26.12.50 (14-12-2026): SampledHead App → SP Live Head y MPC-Head** (petición del usuario: mandar el generador o el Looper con sus sonidos y su secuencia). Generador: botón nuevo «Enviar a MPC-Head» (junto a «Enviar a SP Live Head»): batería, bajo y teclas, cada uno a su banco de pads, y la secuencia a un patrón/secuencia con su tempo. Looper: «Enviar a SP Live Head» y «Enviar a MPC-Head» (`lpToHead`): los pads que suenan (cada banco del sampler a su banco, en el mismo pad), el bajo y las teclas (16 sonidos cada uno, como en el generador) y las notas del bucle (pistas en silencio fuera, duración con la suelta en bajo/teclas/Gate). Menú: «⇢ Banco a MPC-Head». SP Live Head / MPC-Head (`acceptPack`, común): en la MPC el tempo va a la secuencia (antes quedaba en 90) y se abre la pista con notas para ver la secuencia al momento.
- **26.12.26** (04-12-2026): `sp404/sp404link.js` = el de SP Live Head (puerto nativo del programa de Mac, lectura robusta). Comprobado con la SP simulada de TonoPad (conectar, proyectos, leer PADCONF).
- **26.12.17** (04-12-2026): **enviar a SP Live Head** (petición del usuario): en Gen bat./bajo/teclas (sección de exportar, botón «Enviar a SP Live Head», según «Contenido»): los sonidos de batería, los 16 de bajo y los 16 de teclas (en GATE) y la secuencia (notas en pulsos, tempo y largo) como un paquete de sh-core 1.8.1; SP Live Head pone cada grupo en un banco de pads libre y la secuencia en un patrón nuevo. En el Sampler, menú ⋯ › «Banco a SP Live Head» (los pads del banco, cada uno en su mismo pad). Nota: los efectos de bajo y teclas del generador no van en las muestras (como en las exportaciones de kit).
- **26.12.4** (02-12-2026): **pantalla del Sampler rediseñada** (aviso del usuario en el móvil: los botones se salían). Una sola fila: ⇄ Reverse, ↻ Loop, 1×/⊓ One shot/Gate, desplegable de grupo (`#grpsel`; #g1/#g2 siguen ocultos), FX, 16 Lev. y menú ⋯ (`#padmenu`: WAV, Vaciar, → Bajo/Teclas, Duplicar). Resample y deshacer suben a una fila sobre los bancos (`.rsrow`, dentro de `.chips`); el afinador queda solo abajo. **Gesto en el pad** (`padG`): mantener y deslizar arriba/abajo = volumen, a los lados = tono (umbral 14 px, eje fijo). **Editor de notas**: en el móvil se abre en modo ver (✏️ Editar para el lápiz), pellizco con dos dedos (horizontal = ancho de paso, vertical = alto de fila; los dedos del pellizco no dejan notas), ⤢ Entero ajusta el bucle al ancho, y oír un pad en Loop o Gate ya no se queda sonando.
- **26.12.3** (01-12-2026): **Looper.** (1) Arreglos (aviso del usuario en Mac con el teclado): al cerrar el primer bucle ya no se corta lo que suena (`lpPlay(over,keep)`), al dar la vuelta solo se apagan las notas de bajo/teclas que encendió el Looper (`lpVoices`; antes `releaseAll` cortaba lo que tocabas) y un golpe que llega tarde suena hasta 0,5 s tarde en vez de perderse (antes 0,15 s). Con tempo fijado, el bucle se ajusta al tiempo más cercano al cerrarlo. (2) **Cambiar el tempo con algo grabado cambia la velocidad de la secuencia** (`lpStretch`: tiempos y largo × viejo/nuevo; los samples no cambian); ÷2/×2 solo corrigen la lectura. (3) **Editor de notas por pista** (✎ Notas): rejilla con filas de pads/bajo/teclas, poner, quitar, mover (también de fila), alargar, cuantizar, deshacer y bucle vacío nuevo para dibujar desde cero. Los golpes y sueltas se emparejan aunque den la vuelta (`lpeNotes`). Las notas dibujadas van en la capa 0 (el ↶ del Looper no las quita: el editor tiene su propio deshacer).
- **26.12.2** (01-12-2026): **tempo del Looper editable** (petición del usuario): se escribe en el número de BPM (`lp.fix`, se guarda en el proyecto; manda sobre el detectado y también con el Looper vacío, sincroniza el metrónomo; ÷2/×2 lo cambian; «Auto» vuelve al detectado). **Los generadores toman el tempo del Looper** cuando tiene algo grabado o un tempo fijado (`gLpBpm`/`gLpSync`: BPM del generador bloqueado con aviso, «Tempo del estilo» no lo cambia, y al exportar al Looper —sustituir o añadir pista— se usa ese tempo).
- **26.12.1** (01-12-2026): **bajo y teclas desde el banco del sampler** (petición del usuario). El afinador lee la nota de cada pad de un banco (A–D); se elige todo el banco o algunos pads y se crea el banco de Bajo o de Teclas: cada pad toca la nota de su mismo pad del sampler (`BS.map` / `KS.map`, notas MIDI; `mapNote` conserva las distancias y lleva la más grave a la octava elegida). Teclas: acorde de la escala sobre esa nota (fuera de la escala, tríada mayor). Pads sin nota: la escala. Botones en Sampler (→ Bajo / Teclas), Bajo, Teclas, Gen bajo y Gen teclas; «Volver a la escala». Va en kits, proyectos, escenas y deshacer; el generador y las exportaciones usan esas notas (todo pasa por `bMidi` y `kNotes`).
- **26.12.0** (01-12-2026): **versión común de Sampled Head.** Todas las apps (web, escritorio, plataforma, Android y portal) llevan el mismo número AA.MM.N y avanza en todas con cada entrega (`SH-apps/scripts/version.py --next`). Los plugins VST y MPC siguen con su número.
- **26.12.87**: Transcriptor, audios muy largos. Un .m4a de unas 2 horas (114 MB) daba «No se pudo leer el audio» porque `decodeAudioData` lo descomprime entero. Desde 20 MB se leen los bloques AAC (`m4aFrames`, normal o fragmentado) y se decodifican de 10 en 10 minutos (`decodeLong`). Probado con 2 h 30 min en los dos formatos.
  - Un trozo en el que Whisper no escribe nada («token_ids must be a non-empty array») ya no corta el vídeo entero.
  - La gráfica no se desactiva por la música: si ya acertó alguna vez en ese dispositivo, se sigue con ella (`transcriptor.grafica.ok`); quien la tenga apagada por ese falso fallo la recupera una vez (ajustes v4).
- **26.12.86** (23-12-2026): Transcriptor. Un vídeo sin voz (solo música) ya no descarga un informe de error: solo lo dice en su tarjeta.
- **26.12.85** (23-12-2026): Transcriptor. (1) La descarga del modelo de voz **sigue por donde iba** si se corta (Range, hasta 5 cortes seguidos). (2) Con música, Whisper a veces repite un signo o una
  sílaba sin parar («¡¡¡¡…») también con el procesador: ya no se toma por un fallo de la gráfica (solo si pasa al empezar o tres veces seguidas) y esas repeticiones se quitan del texto. A quien se le apagó
  la gráfica con una versión anterior se le vuelve a probar una vez. (3) En Windows los títulos con acentos llegan bien (`--encoding utf-8` en `SH-apps/desktop/app/shared.js`).
- **26.12.84.1** (22-12-2026): Transcriptor. **El audio bajado se guarda** (IndexedDB `transcriptor-archivos`, clave `k|a`) hasta terminar su texto: ni un cierre ni un fallo obligan a bajarlo otra vez.
  Panel **«Llevar la lista a otro dispositivo»**: archivo `.shlista` (`SHLISTA1` + u32 con el largo de la cabecera + JSON + audios, en partes de 120 MB) con los pendientes, lo ya transcrito y, si se quiere,
  los audios; se abre en el otro equipo y sigue por donde iba. Solo cambia esta app; las demás siguen en 26.12.84. No hace falta instalar nada nuevo.
- **26.12.83** (22-12-2026): el segundo plano del Transcriptor funciona también en la **app única SampledHead** de Android (en 26.12.82 solo iba en la suelta). Hace falta instalar el APK nuevo.
- **26.12.82** (22-12-2026), petición del usuario: el Transcriptor **no pierde la lista** si la app se cierra (sigue por donde iba) y **trabaja en segundo plano** con la pantalla apagada, con una notificación del avance. Probado en Chrome con audio real: cierre brusco a mitad (texto final idéntico al de sin cierre), tres cierres seguidos, fallo y reintento, dos ventanas, archivos y enlaces, 360 y 412 px. Android: el código compila contra Android 15; sin probar en un móvil real.
- **26.12.81** (22-12-2026): en Android, los enlaces de YouTube (Transcriptor, Extractor y demás) bajan siempre la **pista de audio original**; antes podía bajar un doblaje automático. Cambio en `MediaFetch.java` de SH-apps: hace falta instalar el APK nuevo. Probado con casos simulados, sin probar con un vídeo real.
- **26.12.80** (22-12-2026), petición del usuario: Transcriptor con **detección automática del idioma**, 29 idiomas para elegir y corte de los bucles de palabras repetidas. Probado con voces en 8 idiomas (procesador, calidades Rápida y Normal) y con la gráfica en inglés; sin probar en un móvil real.
- **26.12.79** (22-12-2026), petición del usuario: Transcriptor con opción de usar la gráfica y tiempo de transcripción en cada resultado.
- **26.12.78** (22-12-2026), petición del usuario: **Transcriptor**, página nueva que pasa a texto un vídeo o audio desde un enlace o un archivo.
- **1.89** (14-12-2026): PumpHead 1.1 (el bombeo baja en curva, sin clic: informe del usuario «aún en fantasma se percibe el bombo»).
- **1.88** (14-12-2026): **PumpHead seguía mal al Generador** (informe del usuario con vídeo: con tempo «Generador» y PumpHead en el canal Teclas, la rejilla se quedaba en el paso 14). `clock()` tomaba `GP_.td` como el instante de arranque, pero es la hora del **siguiente paso programado** (`GP_.nd`, semicorcheas; el Generador programa por delante): la posición salía casi fija (−0,4 negras → paso 14). Ahora manda `beats = GP_.nd/4` en `at = GP_.td` (el AudioWorklet extrapola). Comprobado: el paso de PumpHead coincide con el del Generador (8 de 8 lecturas).
- **1.87** (14-12-2026): BoomHead 1.1 en la pestaña Boom: el Boom se elige por nota (teclado de una octava + octava 1 o 2) o por Hz.
- **1.86** (13-12-2026): pestaña **Pump** con **PumpHead** (bombo, secuenciador y sidechain), siguiendo al Generador, al Looper o un tempo propio.
- **1.85** (13-12-2026): pestaña **Boom** con **BoomHead** (bus de batería al estilo del Drum Buss de Live), en vivo o procesando el pad.
- **1.84** (01-12-2026): «Guardar proyecto» (y los demás «Guardar…»/«Exportar…» que piden un nombre) no hacían nada en las apps de escritorio: Electron no admite `window.prompt()`. Ahora el nombre se pide con un cuadro propio (`shAsk`, promesa) en web, escritorio y Android.
- **1.83** (01-12-2026): soltar un audio en cualquier sitio de la app lo carga (antes solo en la zona/pad; fuera, el navegador abría el archivo y te sacaba de la app).
- **1.82** (01-12-2026): «Cargar desde enlace» acepta YouTube, SoundCloud, Bandcamp y otras webs con `SH.media` (sh-core 1.7.0): en el programa de escritorio con yt-dlp (más de mil webs; se instala solo la primera vez) y en la app Android con NewPipeExtractor (YouTube, SoundCloud, Bandcamp, PeerTube). En el navegador siguen valiendo solo los enlaces directos (con un aviso que lo explica). Probado en Chrome con el puente de escritorio y el de Android simulados; sin probar en el programa ni en el móvil reales.
- **1.81** (27-11-2026), peticiones del usuario:
  - **Teclas = generador**: los efectos y el sonido de la pestaña Teclas no llegaban a las teclas del generador (el generador creaba su propio bus con los valores del momento y sin el lo-fi). Ahora `kApply` actualiza también `G.keysP.bus`, y las teclas del generador entran por `kLo.pre` (el mismo lo-fi SP-1200/SP-202/MPC60 que la pestaña). Al exportar (`gRender`) con lo-fi, primero se graban las teclas solas (con su sidechain) y se les aplica `lofi()`, como en directo. Nota y botón «🎹 Sonido y efectos en Teclas» en el generador.
  - **Ruidos en segundo plano**: con la app oculta, el generador (`bgLook`) y el Looper (`LP_LOOK`) programan 2,2 s por adelantado (antes 0,35/0,25 s; el sistema frena los relojes a ~1 s); `gResync` ya no vuelve a programar encima de lo que ya iba a sonar (golpes dobles) salvo que el reloj se haya quedado atrás; `bgRecover` rehace las cadenas de efectos del generador, bajo y teclas y suelta el sidechain (lo mismo que hacía «parar», que era lo que lo arreglaba). La causa exacta en el móvil no se ha podido ver: probado en Chrome simulando ocultar y volver (sin golpes dobles).
  - **Bajos reales**: `bajos/*.json` (FluidR3_GM de Frank Wen, CC BY 3.0, vía gleitz/midi-js-soundfonts): eléctrico dedos, púa, sin trastes, slap y contrabajo; 11 notas (MIDI 28–58 cada 3 semitonos), MP3 mono 32 kHz 56 kbps, ~280 kB cada uno. `BREAL`, `bSmpEnsure`, `BP.smp`; en `bVoice` la nota usa la grabación más cercana (playbackRate, glide y pitch bend). Se descargan al elegirlos y quedan en la caché del service worker.
  - **SP-404MKII por cable** (Menú › Exportar, hoja `#sp4sheet`): mismo módulo que TonoPad v15 copiado en `sp404/sp404link.js` (protocolo SparkyMK2, GPL-3.0; no cambiarlo aquí sin cambiarlo en TonoPad). Conectar, bancos de la SP, oír, traer pad o banco a pads vacíos (nunca sustituye), enviar un banco o un pad del sampler (renderizado como al exportar, a 48 kHz) con pregunta antes de sustituir y sin escribir en bancos protegidos.
  - **Enviar a Melodee** (Menú › Exportar `#kmld`, y en Bajo/Teclas): el proyecto de MPC Sample (.xpj + _[ProjectData]) subido a `MPC-Sample/Projects` con `SH.melodee` (sh-core 1.6.0) con un nombre libre; en el navegador descarga el zip y explica cómo subirlo.
  - sh-core 1.6.0. Probado en Chrome headless (SP simulada, Melodee simulada, render de teclas con y sin lo-fi, bajo real, segundo plano simulado). **Sin probar**: SP real, MPC real con Melodee, móvil real.
- **1.80** (24-11-2026): el antiguo «Más» (todo seguido: kits, exportar, otras apps, editor, CrazyHead, ajustes) pasa a ser el **menú común «☰ Menú»** de todas las apps (sh-core 1.5.0, `SH.ui.menu`): mismas secciones desplegables y en el mismo orden — Proyecto · Importar · Exportar · Otras apps · Copia de tus datos · Ajustes · Ayuda (guía e informe .txt) —; recuerda la sección abierta; los botones de siempre siguen haciendo lo mismo (el menú los pulsa); «⇄ Apps» va dentro (Otras apps, con el número de recibidos en el botón ☰). Kits en Proyecto; enlace y audio del sistema en Importar; SP-404/MPC/Move/Ableton/Koala en Exportar; editor y CrazyHead en Otras apps; cruce por cero, idioma, MIDI e instalar en Ajustes. Informe .txt nuevo (`SH.report`). Bloque `1.80` al final de `index.html`.
- **1.79** (24-11-2026): **arreglo**: en la app única de Android, al sumar una copia .shdatos antes de abrir el sampler, la base `sampler` quedaba en la versión 2 y el sampler la abría con la 1 → fallaba y no se veía ningún kit, preset ni proyecto. Ahora se abre sin número de versión fijo y crea los almacenes que falten (`openStores`). Con sh-core 1.4.1 (la copia ya no cambia la versión de una base recién creada).
- **1.78** (24-11-2026): Generador → Looper **por partes y pistas** (hoja con bombo/caja/charles/bajo/teclas y la pista de cada uno; con Looper ocupado, «sustituir solo esas pistas» repite el patrón hasta el largo del bucle); Looper **«Juntar»** (`lpJoin`: las pistas elegidas pasan a una con su volumen horneado en `e.v`, lo silenciado queda a 0); pestañas **Gen bat. / Gen bajo / Gen teclas** (mismo panel, `showTab(6|10|11)` fija `G.mode`; el selector de modo se oculta); estilo **MF DOOM (Metal Fingers)**; **Proyecto nuevo** apaga también el mixer (`MXD()`), GlitchHead y los pads de FX; en apps instaladas (Android/escritorio) «Enviar a CrazyHead / al editor» va por la bandeja común de sh-core. Código en el bloque `1.78` al final de `index.html`.
- **1.77** (21-11-2026, mid-box 1.7.0). Secuenciador con vista propia (ED.va/ED.vw en tiempos; lienzo del ancho de la caja, sin scroll):
  pellizco de dos dedos = zoom + desplazamiento anclado al punto medio (mismo patrón que el editor del sampler), un dedo en un hueco = desplazar,
  rueda = zoom (Ctrl o vertical) / desplazar (Mayús u horizontal), barra morada de posición. Herramientas ✋ Mover / ✏️ Lápiz / 🧽 Borrar
  (lápiz: celda de la rejilla, tocar nota = quitar, arrastrar = pintar en la fila o alargar en el bajo; fuerza nueva = M.penVel desde el
  deslizador Fuerza sin selección). Si el segundo dedo llega <400 ms después de editar con el primero, se deshace esa edición. Onda de la toma
  con zoom (TK.va/TK.vw en segundos; picos por vista normalizados al máximo global). El Generador sigue los sonidos del mid-box
  (evento 'mbx:sounds', MIDBOX.sounds(), localStorage sampledhead.genMbLink; primera vez enlazado solo si el Generador tenía vacíos o los DFB;
  gSetSlot y kits sintetizados lo sueltan; botón 🔗). Secciones plegables en mid-box (.mbc>h4), Extractor (.exc>h4) y Glitch (.ghc>h4 y
  .gh-mod por su nombre), con delegación de clics y MutationObserver porque los paneles se montan tarde; estado en sampledhead.fold.mbx/ext/ghx;
  la toma nueva abre su sección (shFoldOpen). Avisos del mid-box (#mbFlash) en la barra superior. Ayuda: sección 31 (ES/EN), renumerada (arregla
  el «48» repetido).
- **1.76** (21-11-2026, mid-box 1.6.0). Copia del usuario (SampledHead_copia_20261121.json): toma de 6 s con altavoz +
  cancelación de eco; la regla de soplido tiraba 7 golpes fuertes (energía que aún crece 20 ms después del inicio
  detectado, por un ruidito previo) y el tempo quedó en 342,75 BPM (eligió «8 compases» en «Dentro hay» para 5,6 s).
  Cambios: **`mainAttack`** (los rasgos se miden desde donde la energía llega a la mitad de su máximo, en 60 ms) y
  **`riseMs`** (soplido = del 10 al 50 % de la energía en > 17 ms; golpes reales ≤ 10 ms, soplidos ~25 ms); en directo
  los golpes fuertes (> 5× umbral) nunca se descartan por soplido; `clickLike` solo con metrónomo encendido y tono > 95 %
  en 1–2 kHz. **`periodOf`** (periodo en segundos, tolerancia ±2,5 % del loop) compartido por `fitLoop` y la selección
  automática de la onda (una vuelta del patrón, sin depender del tempo guardado). Arreglado `rescale` (ajustaba el tempo
  al revés). Regenerar una toma libre vuelve a calcular loop y tempo. **Chips de tempo** en la toma (N = 1, 2, 3, 4, 6, 8
  con 55–190 BPM; ★ = más cerca de 92 BPM, 3 y 6 penalizados) y «Mantener». Cabecera: **÷2, ×2, Tap, ↺ Tempo de la toma**
  (`src.bpm0`). **`src.org`/`src.bpm0`** = qué punto del audio es el tiempo 0 y a qué tempo se sacaron las notas: onda de
  la voz bajo las notas y **Voz** (suena la toma con la secuencia si el tempo es el de la toma). **⤢ Ampliar** (pantalla
  completa, filas 44–90 px) y **zoom** (×1–×8). Arrastre y doble toque del editor en coordenadas de pantalla (antes, al
  redibujarse la tarjeta de la toma, el editor se desplazaba y la nota saltaba filas); filas fijas durante el arrastre.
  Con la toma del usuario: 16 golpes (los 7 fuertes recuperados), 1 compás a 85,25 BPM con las 8 corcheas en su sitio.
- **1.75** (20-11-2026, mid-box 1.5.0). Captura del usuario: en la toma se veían ~20 golpes y solo se marcaron 8 (tenía
  sensibilidad baja, ruido medido −25 dB y cancelación de eco). Cambios: **umbral de la grabación** (`takeGate`: 3× el
  ruido de la propia toma (percentil 10 de 10 ms) y 21 + 3·sens dB por debajo del pico; candidatos con 2,2× ruido / −56 dB
  para mostrarlos en gris); `GATE_OVR` mientras se analiza un audio entero; regla de colas `masked` más corta (100 ms,
  < 25 %); **resta espectral** de la ventana anterior al golpe en `feats(seg, sr, W, pre)` (cola de bombo bajo un hat flojo);
  marcas grises de descartados (`src.rej`) y **toque para añadir/quitar** (`src.force` / `src.drop`, se rehace con
  `tkApply(true)` si la selección estaba marcada o `regenerate(true)`); `fitLoop` busca primero el **periodo en segundos**
  (desfase al que más golpes del mismo tipo se repiten; ≥ 85 % con 3+ vueltas, ≥ 95 % con 2, ninguna sustitución de tipo)
  y de él saca compases y tempo; medida de ruido > −35 dB se rechaza (y se borra si estaba guardada).
  Probado: toma sintética de 30 golpes a 82 BPM con hats a −20…−35 dB pegados a bombos → 30/30 y bien clasificados con
  sensibilidad 3, 5 y 8 (antes 13/30 con sensibilidad 3); 1 compás a 82 BPM exactos. Con soplidos sintéticos se cuela uno
  pegado a un bombo (17 de 16): se quita con un toque.
- **1.74** (20-11-2026): pestaña **Glitch** con GlitchHead 1.0.0 (en vivo en el máster o en un canal del mixer; procesar
  el pad seleccionado al mismo pad o a uno libre, WAV, Enviar a…). En ordenador las 10 pestañas van en una fila.
  sh-core 1.2.1 (GlitchHead en «Enviar a…»).
- **1.73** (20-11-2026, mid-box 1.4.0). Pedido del usuario: marcar bien el loop grabado, poder editar dónde empieza la
  secuencia y un botón para que la selección quede como secuencia final («como Ctrl+J de Ableton»); recordar los sonidos
  elegidos al reabrir; sus sonidos DFB como predeterminados de mid-box y del Generador.
  - **Editor de la toma** (`tkDraw`, `tkBind`, `tkApply`): onda de `src.buf` con los golpes (`src.ons`, de `srcRaw`),
    selección `src.sel = {s, e}` en segundos (inicial = la automática), asas arrastrables, mover la selección entera, imán a
    los golpes (14 px), ajuste fino 2/10 ms, escucha en bucle del audio (`AudioBufferSource.loop`), «Dentro hay» auto/1/2/
    3/4/6/8 compases o mantener tempo (auto = compases cuyo tempo, entre 65 y 170 BPM, se parece más al actual; con la otra
    parte grabada se mantiene el tempo). «Usar esta selección» → notas de dentro desde el inicio, `M.bars`, `M.bpm`.
  - **Región del loop**: `M.ls` (inicio, en tiempos) + `loopBeats()`; `RN(k)` da las notas de la región contadas desde su
    inicio y lo usan reproducción, render, MIDI, Looper, Generador y «Enviar a…». Asa ▶ de inicio en el editor y botones.
    **✂ Consolidar** (`consolidate`, Ctrl+J/Cmd+J): notas de la región → desde 0, el resto se borra (batería y bajo).
  - **Sonidos**: `mbx:slot:N` en el IndexedDB del sampler (canales completos); vacío → por defecto (`def: true`, no se
    guarda); ↺ = volver al de por defecto. Ya no se copian los del Generador al abrir. Proyectos sin sonido en un hueco no
    borran el tuyo. Generador: `gSlotRestore` rellena los huecos vacíos con los DFB y los guarda (`gSlotStore`, mono).
- **1.72** (20-11-2026, mid-box 1.3.0). Vídeo del usuario: con el altavoz del móvil y sin cascos, un «bum» disparaba una
  cadena sin fin (cada ~0,35 s = latencia de ida y vuelta medida, 346 ms): el altavoz vuelve al micro. **Modo altavoz**
  (`M.spk`, de serie en pantallas táctiles): cada sonido propio en directo (`ownSound`) abre una ventana de eco
  [lat − 70 ms, lat + 170 ms] (lat = latencia medida; sin medir, estimada con margen) y los golpes que caen ahí se ignoran
  (`isEcho`, también al analizar la toma con `src.own`); los clics del metrónomo (tono 1–2 kHz) se ignoran
  (`clickLike`). Opción `M.aec` = `echoCancellation` del navegador (de serie no: en la prueba quitó graves al bombo y lo
  convirtió en caja); «Medir latencia» siempre sin cancelación. **Duración del loop** (`fitLoop`, al parar una toma libre o
  al convertir): repetición de 1/2/3/4/6/8 compases (≥ 90 % de coincidencia en los dos sentidos → primera vuelta y tempo
  ajustado con el «uno» de la 2.ª), «uno» final (cae a ±0,35 tiempos de un compás y es como el primero o un bombo → se quita
  y el tempo se ajusta si cambia < 8 %), si no compás entero siguiente (ya no solo 1/2/4/8/16). **Largo editable**:
  `M.bars` admite fracciones (largo en tiempos = `M.bars*4`), final ▼ arrastrable en la cabecera del editor, botones
  ±1 compás / ±1 tiempo, «Buscar el final»; el editor muestra un compás más en sombra. Al Generador: 1, 2 o 4 compases.
- **1.71** (20-11-2026, mid-box 1.2.0, a petición del usuario tras probarlo): **⟳ Regenerar** (vuelve a analizar el audio
  guardado de la toma o del archivo con los ajustes actuales; en sobregrabación conserva lo que había antes: `src.base`),
  **↺ Descartar la toma** (`M.lastTake.before`), **Oír mientras grabo** (`M.monRec`, desmarcado de serie: al grabar no
  suenan los golpes/notas de la voz), la toma se analiza **entera al terminar** (`notesFromSrc`; respaldo: lo detectado en
  directo). Umbral nuevo: sensibilidad 1–10 = −19…−60 dBFS (`drumGate`, `voiceGate`), rechazo de soplidos (`noiseLike`:
  energía que llega a la mitad después del 50 % de la ventana o que crece dentro de ella, o pico flojo) y de colas
  (`masked`: < 33 % del golpe anterior y a menos de 180 ms). **🤫 Medir ruido** (2,5 s → `M.noise`, umbral = 2× ruido).
  **⏱ Medir latencia** (6 clics cada 1 s por el altavoz, el micro los detecta; mediana = ida y vuelta → «Ajuste de
  latencia», máx. 500 ms). El micro encendido solo para grabar se apaga al terminar. Proyectos: `src` guarda `timed`,
  `len` y `base`; ajustes `monRec` y `noise`.
- **1.70** (20-11-2026): **mid-box en los proyectos** (y en el autoguardado): `pjMeta().mbx` = notas de batería y bajo sin
  cuantizar, tempo, compases, parte, qué exportar, nombres de los sonidos, ajustes (sensibilidad, respuesta, latencia, octava,
  escala, metrónomo, cuenta, sobregrabar, imán, rejilla, fuerza de cuantizar) y la calibración (al cargar solo entra si el
  navegador no tiene otra); `pjCapture().mbxAu` = audio mono de los 4
  sonidos de la batería y de la última toma de cada parte (si dura ≤ 90 s) para poder reconvertir. Los proyectos sin
  `mbx` no tocan mid-box. «Nuevo proyecto» también lo vacía (envoltura de `newFxGen`). Los ganchos se instalan al cargar
  `midbox.js`, antes de que se recupere el autoguardado. mid-box 1.1.0.
- **1.69** (20-11-2026): pestaña **mid-box** (voz → batería con bombo/caja/hat cerrado/hat abierto y voz → bajo; en
  directo y desde grabación o audio; calibración; editor sin cuantizar; pad, Looper, Generador, MIDI, WAV, Enviar a…).
  Arreglo: en la vista de ordenador las pestañas **Extractor** y mid-box ocupan todo el ancho (antes los pads seguían a la
  derecha y el panel quedaba estrecho); en ordenador las 9 pestañas van en una fila.
- **1.68** (19-11-2026): los **proyectos guardan el Generador** (`pjMeta.gen` = `scSnap()`, `pjCapture.genAu` = audio de los 4 huecos; los proyectos antiguos sin `gen` no tocan el generador); **Looper → MIDI** (`lpMidiBytes`: pads canal 10 nota 36+n, bajo canal 1, teclas canal 2, tempo del bucle o 120); **Exportar .mid** en la vista previa del conversor de batería (lee la rejilla tal como se ve); **conversor fase 2: audio → bajo** (`cbAnalyze`: paso bajo + YIN cada 12 ms, notas por estabilidad de tono y reataques; `cbTempo`: rejilla de corcheas 70–160 BPM; `cbKey`: tónica y mayor/menor por histograma; notas al grado más cercano de la escala del Bajo; aplica al generador con el bajo bloqueado o exporta .mid con las notas reales). **Break troceado a CrazyHead**: «Enviar pad a CrazyHead» manda los cortes del Chop activo (`cuts` en segundos desde el inicio de la región). Código en el bloque `1.68` al final de `index.html`.
- **1.67** (19-11-2026): «Grabar audio del sistema» solo aparece en ordenador (Chrome/Edge en Windows y Mac; en Mac Chrome solo captura el audio de una pestaña); en móvil se oculta porque Chrome/WebView de Android no tienen getDisplayMedia. Al pulsarlo cierra el menú y avisa si algo falla; Extractor 1.0.1: en móviles/equipos de ≤4 GB descarga el modelo de separación al terminar y usa calidad «Rápida» por defecto (el cierre de la app al final del proceso era memoria); registro de sesión `sh_ex_crumb`: si la app se cierra sola, al volver avisa del paso y descarga un informe .txt.
- **1.66** (19-11-2026): menú Más → «Copia de tus datos»: guarda o recupera kits y ajustes en un archivo `.shdatos` (para pasarlos a SampledHead de escritorio u otro navegador).
- **1.65** (19-11-2026): pestaña **Extractor** (todas las funciones de la idea en una versión), «Enviar pad a…» y
  «Recibido» para todas las apps (sh-core), `sw.js` deja de borrar las cachés de las otras apps.
- 1.64 y anteriores: ver notas del proyecto (Move, CrazyHead, generador, MIDI medido…).

## Reglas permanentes
- **Móvil y zoom (regla de todas las apps de Sampled Head, desde 26.12.7)**: toda zona que se pueda ampliar (rejillas, piano roll, formas de onda, secuenciadores…) se amplía pellizcando con dos dedos y se desplaza con dos dedos; un dedo sigue editando. En el móvil (desde 360 px de ancho): una vista cada vez con pestañas grandes abajo, botones de ~44 px, textos de 12 px o más, etiquetas estrechas, lo poco usado tras «⋯ Más» y nada cortado. Probar con tamaños de móvil y gestos de dos dedos. Detalle en la hoja de SH-apps («Móvil y zoom — REGLA»).
- Entrega `SampledHeadApp_vN.zip` con carpeta, versión en el pie, standalone de un archivo y esta hoja.
- Informe de error .txt automático y botón manual.
- Probar en Chrome headless y decir qué no se ha probado.
- `sh-core.js` se edita solo en `SH-apps/sh-core` y se reparte con `node sh-core/sync.js`.

## Límites conocidos
- 1.81: SP-404MKII y Melodee solo probados contra simuladores; bajos reales con 11 notas (entre medias se transpone hasta ±1,5 semitonos). Con el módulo SP-404 (GPL-3.0) esta app pasa a ser GPL-3.0 como TonoPad.
- Glitch (1.74): probado en Chrome headless (en vivo en máster y canal, procesar, deshacer, pad libre); no oído en un
  móvil real. Los ajustes de GlitchHead no van en los proyectos/kits. Deshacer solo dura mientras la app está abierta.
- mid-box 1.72: probado con eco sintético (bombo + «ecos» a 350 y 700 ms en el micro falso): con modo altavoz y latencia
  346 ms se ignora el eco de 350 ms; detección del largo con 1 compás ×3, 2 compases + «uno» final (88 BPM exactos), compás
  incompleto y 2 compases con variación (se conservan). No probado con el altavoz y el micro reales del móvil.
- mid-box 1.71: con soplidos sintéticos entre golpes, 16/16 golpes en todas las sensibilidades (uno de los hats pegado a un
  soplido sale como abierto). La medida de latencia se probó con clics en un micro falso, no con altavoz y micro reales.
- mid-box (1.69): probado en Chrome headless (Linux) con beatbox y tarareo **sintéticos**: conversión 16/16 golpes bien
  clasificados (error < 1 ms) y 8/8 notas de bajo exactas; directo con micro falso (archivo): 16/16 golpes y 8/8 notas en
  la toma libre, tempo detectado. **No probado con voz real, micro real, móvil real ni Safari/iOS.** La latencia real
  (lo que tarda en sonar en directo y el «Ajuste de latencia» de las tomas a tempo) depende del equipo: no se pudo medir.
  En directo «Rápida» distingue peor el hat abierto del cerrado (la cola aún no ha pasado): al convertir o con
  «Reconvertir la toma» se mira la duración real. Sin auriculares, el altavoz puede disparar golpes.
- mid-box en proyectos: audio de toma > 90 s → solo se guardan las notas. La calibración de un proyecto no sustituye a una que ya tengas en ese navegador (para eso, «Borrar calibración» y volver a cargar el proyecto).
- Conversor audio → bajo (1.68): monofónico; probado solo con un bajo sintético (8 notas a 100 BPM: notas, tempo y rejilla exactos). Con una mezcla completa conviene separar antes el bajo con el Extractor. El tempo se busca entre 70 y 160 BPM (÷2/×2 para corregir).
- Proyectos con generador (1.68): el audio de los huecos ocupa espacio en el almacenamiento del navegador (máx. 6 s mono por hueco).
- Cierre de la app al final del Extractor en móvil (1.67): causa probable = memoria; **no reproducido ni confirmado en un móvil real**. El registro de sesión dirá el paso exacto si vuelve a pasar.
- Audio del sistema: Windows (Chrome/Edge) captura una pestaña o todo el sistema; Mac solo el audio de una pestaña. Móvil: oculto. Alternativa = grabar pantalla e Importar. No probado en Windows/Mac reales ni en el escritorio SampledHead (Electron).
- Probado en Chrome headless (Linux, sin GPU): separación htdemucs por WASM, Basic Pitch por CPU (notas exactas en una
  línea de bajo de prueba), Whisper base con tiempo por palabra (discurso de JFK mezclado con un bajo: frase encontrada y
  5 pads bien cortados), bandeja entre las 8 apps.
- **No probado**: WebGPU real (BS-RoFormer SW, Mel-RoFormer, Whisper large-v3 turbo), móvil real, Safari/iOS, motor local
  en Windows/Mac con GPU, MuScriptor y SAM Audio con modelos reales, canciones reales largas.
- Los tiempos de Whisper base son aproximados: los cortes se ajustan a la energía de la voz, pero conviene revisarlos.
- La clasificación de golpes (bombo/caja/charles) es por bandas de frecuencia, no por IA.
- El tempo y el riff se estiman de las notas; compás 4/4.
- La versión standalone (archivo local) no puede usar los modelos: avisa y remite a la web o a la app de escritorio.
- Licencias de modelos: BS-RoFormer SW y Mel-RoFormer (pesos CC BY-NC-SA / MIT), MuScriptor CC BY-NC 4.0, SAM Audio
  licencia propia de Meta: uso personal y gratuito, sin venta.

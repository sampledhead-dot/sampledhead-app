/* BassHead para la web (Sampled Head) — el mismo motor que la MPC (Melodee) y el VST, compilado a WebAssembly.
 * Lo generan `src/basshead/web/build.py` (tablas y .wasm sacados de core/basshead.h): no editar basshead.js a mano.
 *   BH.ready()                         → Promise: el módulo compilado (una vez)
 *   new BH.Engine(sr)                  → motor síncrono (tras ready): set/get/preset/noteOn/play/release/render(n)
 *   BH.render(opts)                    → Float32Array: notas programadas sin tiempo real (exportar)
 *   BH.node(ctx)                       → Promise<nodo>: AudioWorklet con notas programadas al tiempo del AudioContext
 *   BH.stateWrite / BH.stateRead       → el estado en texto («basshead 1…», igual que Melodee y el VST)
 * Notas: 36 + 16·banco + pad (pad 1 = raíz); play(b, nota MIDI, vel, idx) toca cualquier nota con el sonido del banco b. */
(function (G) {
  'use strict';
  const BH = G.BH = G.BH || {};
  const T = {"NBANKS": 4, "NP": 18, "PARAMS": [{"id": "model", "name": "Bajo", "min": 0, "max": 3, "def": 0, "steps": 4}, {"id": "scale", "name": "Escala", "min": 0, "max": 9, "def": 0, "steps": 10}, {"id": "root", "name": "Raiz", "min": 0, "max": 11, "def": 4, "steps": 12}, {"id": "oct", "name": "Octava", "min": 0, "max": 3, "def": 1, "steps": 4}, {"id": "mode", "name": "Modo", "min": 0, "max": 1, "def": 0, "steps": 2}, {"id": "tone", "name": "Tono", "min": 0, "max": 1, "def": 0.5, "steps": 0}, {"id": "decay", "name": "Decay", "min": 0, "max": 1, "def": 0.5, "steps": 0}, {"id": "char", "name": "Caracter", "min": 0, "max": 1, "def": 0.5, "steps": 0}, {"id": "sub", "name": "Sub", "min": 0, "max": 1, "def": 0.35, "steps": 0}, {"id": "drive", "name": "Saturacion", "min": 0, "max": 1, "def": 0.25, "steps": 0}, {"id": "sattype", "name": "Tipo sat", "min": 0, "max": 2, "def": 0, "steps": 3}, {"id": "comp", "name": "Compresion", "min": 0, "max": 1, "def": 0.35, "steps": 0}, {"id": "wah", "name": "Wah", "min": 0, "max": 2, "def": 0, "steps": 3}, {"id": "wahrate", "name": "Wah ritmo", "min": 0, "max": 8, "def": 3, "steps": 9}, {"id": "wahdepth", "name": "Wah prof", "min": 0, "max": 1, "def": 0.5, "steps": 0}, {"id": "wahres", "name": "Wah reso", "min": 0, "max": 1, "def": 0.5, "steps": 0}, {"id": "level", "name": "Volumen", "min": 0, "max": 1, "def": 0.8, "steps": 0}, {"id": "glide", "name": "Glide", "min": 0, "max": 1, "def": 0, "steps": 0}], "P": {"model": 0, "scale": 1, "root": 2, "oct": 3, "mode": 4, "tone": 5, "decay": 6, "char": 7, "sub": 8, "drive": 9, "sattype": 10, "comp": 11, "wah": 12, "wahrate": 13, "wahdepth": 14, "wahres": 15, "level": 16, "glide": 17}, "MODELS": ["Moog", "Rhodes", "Reese", "FM"], "SCALES": [{"name": "Menor pentatónica", "steps": [0, 3, 5, 7, 10]}, {"name": "Menor", "steps": [0, 2, 3, 5, 7, 8, 10]}, {"name": "Dórica", "steps": [0, 2, 3, 5, 7, 9, 10]}, {"name": "Blues", "steps": [0, 3, 5, 6, 7, 10]}, {"name": "Mayor pentatónica", "steps": [0, 2, 4, 7, 9]}, {"name": "Mayor", "steps": [0, 2, 4, 5, 7, 9, 11]}, {"name": "Mixolidia", "steps": [0, 2, 4, 5, 7, 9, 10]}, {"name": "Menor armónica", "steps": [0, 2, 3, 5, 7, 8, 11]}, {"name": "Frigia", "steps": [0, 1, 3, 5, 7, 8, 10]}, {"name": "Cromática", "steps": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]}], "PRESETS": [{"name": "Moog redondo", "v": [0, 0, 0, 0, 1, 0.35, 0.6, 0.45, 0.4, 0.25, 1, 0.35, 0, 3, 0.5, 0.5, 0.8, 0.25]}, {"name": "Moog G-funk", "v": [0, 0, 0, 0, 1, 0.55, 0.7, 0.6, 0.45, 0.3, 1, 0.4, 0, 3, 0.5, 0.5, 0.8, 0.45]}, {"name": "Moog seco", "v": [0, 0, 0, 0, 0, 0.3, 0.3, 0.35, 0.35, 0.2, 0, 0.45, 0, 3, 0.5, 0.5, 0.8, 0.0]}, {"name": "Rhodes grave", "v": [1, 0, 0, 0, 1, 0.45, 0.6, 0.4, 0.35, 0.15, 1, 0.3, 0, 3, 0.5, 0.5, 0.8, 0.0]}, {"name": "Rhodes con wah", "v": [1, 0, 0, 0, 1, 0.5, 0.6, 0.5, 0.35, 0.2, 1, 0.3, 1, 3, 0.6, 0.55, 0.8, 0.0]}, {"name": "Rhodes sucio", "v": [1, 0, 0, 0, 1, 0.55, 0.55, 0.55, 0.35, 0.45, 1, 0.4, 0, 3, 0.5, 0.5, 0.75, 0.0]}, {"name": "Reese oscuro", "v": [2, 0, 0, 0, 1, 0.3, 0.7, 0.4, 0.3, 0.3, 0, 0.4, 0, 3, 0.5, 0.5, 0.8, 0.0]}, {"name": "Reese wah al tempo", "v": [2, 0, 0, 0, 1, 0.3, 0.7, 0.4, 0.3, 0.35, 0, 0.4, 2, 2, 0.45, 0.4, 0.8, 0.0]}, {"name": "Reese corto", "v": [2, 0, 0, 0, 0, 0.35, 0.35, 0.3, 0.3, 0.3, 2, 0.45, 0, 3, 0.5, 0.5, 0.75, 0.0]}, {"name": "FM eléctrico", "v": [3, 0, 0, 0, 1, 0.45, 0.45, 0.4, 0.35, 0.15, 0, 0.35, 0, 3, 0.5, 0.5, 0.8, 0.0]}, {"name": "FM con pegada", "v": [3, 0, 0, 0, 0, 0.65, 0.35, 0.25, 0.35, 0.2, 1, 0.45, 0, 3, 0.5, 0.5, 0.8, 0.0]}, {"name": "FM suave", "v": [3, 0, 0, 0, 1, 0.25, 0.65, 0.5, 0.4, 0.1, 0, 0.3, 1, 3, 0.35, 0.4, 0.8, 0.1]}], "BANK_PRESET": [0, 3, 6, 9], "BANK_SCALE": [[0, 4, 1], [2, 9, 1], [1, 4, 1], [0, 2, 1]], "WAHRATES": ["1/1", "1/2", "1/4", "1/8", "1/16", "1/4T", "1/8T", "1/16T", "1/4."], "ROOTS": ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"], "LABELS": ["Bajo", "Escala", "Raíz", "Octava", "Modo", "Tono", "Decay", "Carácter", "Sub", "Saturación", "Tipo", "Compresión", "Wah", "Ritmo", "Profundidad", "Resonancia", "Volumen", "Glide"], "PAGES": [["SONIDO", ["model", "tone", "char"]], ["NOTAS", ["scale", "root", "oct"]], ["TOCAR", ["mode", "decay", "glide"]], ["SATURACIÓN", ["drive", "sattype", "comp"]], ["WAH", ["wah", "wahrate", "wahdepth"]], ["SALIDA", ["sub", "wahres", "level"]]]};
  Object.assign(BH, T);
  const WASM_B64 = 'AGFzbQEAAAABdxRgAn19AX1gAX0BfWADf39/AX9gAX0AYAF/AX9gA39/fQBgAn9/AX1gAn9/AGACf30AYAV/f399fwBgAX8AYAR/f31/AGAFf39/f30AYAAAYAN9fH8AYAN/f38AYAN/f38BfWAEf399fQF9YAABf2AEf39/fwF/AkMFA2VudgZiaF9wb3cAAANlbnYGYmhfZXhwAAEDZW52BmJoX2NvcwABA2VudgZiaF9zaW4AAQNlbnYHYmhfdGFuaAABAxYVAgMEBQYHCAkKCwwKDQ4EDxAGERITBAUBcAEBAQUDAQACBggBfwFBsMMECwd+DgZtZW1vcnkCAARpbml0AAYDc2V0AAgDZ2V0AAkGcHJlc2V0AAoGbm90ZU9uAAsHbm90ZU9mZgANBHBsYXkADgdyZWxlYXNlABAGYWxsT2ZmABEJdHJhbnNwb3J0ABIHcHJvY2VzcwATCHNvdW5kaW5nABgHcGFkTm90ZQAZCpJUFZoBAQN/AkAgAkUNACAAIQMgAiEEAkAgAkEHcSIFRQ0AIAJBeHEhBCAAIQMDQCADIAE6AAAgA0EBaiEDIAVBf2oiBQ0ACwsgAkEISQ0AA0AgAyABOgAHIAMgAToABiADIAE6AAUgAyABOgAEIAMgAToAAyADIAE6AAIgAyABOgABIAMgAToAACADQQhqIQMgBEF4aiIEDQALCyAAC6EDAEGgmoCAABCHgICAABpBACAAOALonICAAEEAIAA4AsCcgIAAQQBCADcCzJ2AgABBAEIANwLUnYCAAEEAIAA4AoCegIAAQQBCADcC5J6AgABBAEIANwLsnoCAAEEAQgA3A7ifgIAAQQBCADcDmKGAgABBAEIANwOooICAAEEAQYCAgPx7NgKUo4CAAEEAQgA3AvShgIAAQQBBADYC/JyAgABBAEEAOgDknICAAEEAQQA2ApCdgIAAQQBBADYClJ6AgABBAEEAOgD8nYCAAEEAQQA2AqiegIAAQQBBADYC9KKAgABBAEIANwLEoICAAEEAQgA3AtSfgIAAQQBCADcCtKGAgABBAEIANwOQooCAAEEAQoCAgPyLgIDAv383A5ijgIAAQQBCADcD+KKAgABBAEIANwPwn4CAAEEAQgA3A+CggIAAQQBCADcD0KGAgABBAEIANwKsooCAAEEAQgA3AoyggIAAQQBCADcC/KCAgABBAEIANwLsoYCAAEEAQgA3A8iigIAAQQBBgICA/Hs2AqCjgIAAQQBBADYCgKOAgAALsQsBBn8gAEIANwK8AiAAQqiAgIBwNwK0AkEAIQEgAEEAOgCwAiAAQgA3A6gCIABCgIDuuYSAgNrCADcDoAIgAEKAgICA8KzRkQE3A+ACIABCgICA/As3A9gCIABCgICA/AM3A9ACIABCgIDuuYSAgK7CADcDyAIgAEHEAmpBADsBACAAQegCakEAQeQAEIWAgIAAGiAAQgA3AtQDIABCgIDwkoSAgK7CADcCzAMgAEHcA2pBADsBACAAQoCAgIDwrNGRATcD+AMgAEKAgID8CzcD8AMgAEKAgID8AzcD6AMgAEKAgO65hICArsIANwPgAyAAQYAEakEAQeQAEIWAgIAAGiAAQgA3A4gFIABBgICA/AM2AoQFIABCADcC/AQgAEIBNwL0BCAAQgA3AuwEIABCgIDwkoSAgK7CADcC5AQgAEGQBWpCADcDACAAQZgFakIANwMAIABCADcCpAUgAEGAgID8AzYCoAUgAEGsBWpCADcCACAAQbQFakIANwIAIABCADcDwAUgAEGAgID8AzYCvAUgAEHIBWpCADcDACAAQdAFakIANwMAIABBgICA/AM2AtgFIABB7AVqQgA3AgAgAEHkBWpCADcCACAAQgA3AtwFIABBgICA/AM2AvQFIABCADcD+AUgAEGABmpCADcDACAAQYgGakIANwMAIABBgICA/AM2ApAGIABCADcClAYgAEGcBmpCADcCACAAQaQGakIANwIAIABBgICA/AM2AqwGIABCADcDsAYgAEG4BmpCADcDACAAQcAGakIANwMAIABBgICA/AM2AsgGIABB3AZqQgA3AgAgAEHUBmpCADcCACAAQgA3AswGIABCADcD6AYgAEGAgID8AzYC5AYgAEHwBmpCADcDACAAQfgGakIANwMAIABCADcChAcgAEGAgID8AzYCgAcgAEGMB2pCADcCACAAQZQHakIANwIAIABCADcDoAcgAEGAgID8AzYCnAcgAEGoB2pCADcDACAAQbAHakIANwMAIABCADcCvAcgAEGAgID8AzYCuAcgAEHEB2pCADcCACAAQcwHakIANwIAIABB1AdqQgA3AgAgAEHcB2pBADYCACAAQYCAgPwDNgLgByAAQfQHakIANwIAIABB7AdqQgA3AgAgAEIANwLkByAAQYCAgPwDNgL8ByAAQZAIakIANwMAIABBiAhqQgA3AwAgAEIANwOACCAAQYCAgPwDNgKYCCAAQawIakIANwIAIABBpAhqQgA3AgAgAEIANwKcCCAAQYCAgPwDNgK0CCAAQfAIakEANgIAIABB6AhqQgA3AwAgAEHgCGpCADcDACAAQdgIakIANwMAIABB0AhqQgA3AwAgAEHICGpCADcDACAAQcAIakIANwMAIABCADcDuAggAEH8CGpCgICA/IuAgMC/fzcCACAAQoCAgPyLgIDAv383AvQIIAAhAgNAIAAgAUHIAGxqIgNCzZmz+gM3A0AgA0KAgID4g4CAgD83AzggA0KAgICAgICAoMAANwMwIANCgICAgLDmzNk+NwMoIANCs+bM9YOAgMA+NwMgIANCgICA+IOAgIA/NwMYIANCgICAgICAgIA/NwMQIANCgICAhISAgMA/NwMIIANCADcDACABQQJ0QbCLgIAAaigCAEHMAGxBgI+AgABqIQRBACEFQQAhBgNAAkAgBkF8akF8Sw0AIAIgBWogBCAFakEEaioCADgCAAsCQCAGQQNJDQAgAiAFakEEaiAEIAVqQQhqKgIAOAIACwJAIAZBfmpBfEsNACACIAVqQQhqIAQgBWpBDGoqAgA4AgALIAZBA2ohBiAFQQxqIgVByABHDQALIANBgICA/AM2AgwgAyABQQxsIgVBxIuAgABqKAIAsjgCCCADIAVBwIuAgABqKAIAsjgCBCACQcgAaiECIAFBAWoiAUEERw0ACyAAC0kAAkAgAEEDSw0AIAFBEUsNACAAQcgAbCABQQJ0akGgmoCAAGpDAAAAACABQRhsQYyIgIAAaioCACACliACQwAAAABdGzgCAAsLNgEBfUMAAAAAIQICQCAAQQNLDQAgAUERSw0AIABByABsIAFBAnRqQaCagIAAaioCACECCyACC7UBAQJ/AkAgAEEDSw0AIAFBC0sNACAAQcgAbEGgmoCAAGohAiABQcwAbEGAj4CAAGohA0EAIQBBACEBA0ACQCABQXxqQXxLDQAgAiAAaiADIABqQQRqKgIAOAIACwJAIAFBA0kNACACIABqQQRqIAMgAGpBCGoqAgA4AgALAkAgAUF+akF8Sw0AIAIgAGpBCGogAyAAakEMaioCADgCAAsgAUEDaiEBIABBDGoiAEHIAEcNAAsLC+kCBQN/AX0CfwF9AX8CQCAAQZx/akFASQ0AAkACQCAAQVxqIgJBBHYiA0HIAGwiBEGkmoCAAGoqAgBDAAAAP5IiBYtDAAAAT11FDQAgBaghAAwBC0GAgICAeCEACyAEQayagIAAaioCACEFIARBqJqAgABqIQYCQAJAIABBCSAAQQlIGyIEQQAgBEEAShsiB0ELcQ0AQQUhBAwBC0EGIQQgAEEDRg0AQQxBB0GZBCAHdkEBcRshBAsgBioCACEIIAJBD3EiBiAEQf8BcW4hAAJAAkAgBUMAAAA/kiIFi0MAAABPXUUNACAFqCEJDAELQYCAgIB4IQkLIAAgCWpBDGwhCSAHQTBsIAYgACAEbGtB/wFxQQJ0akHAloCAAGooAgAhAAJAAkAgCEMAAAA/kiIFi0MAAABPXUUNACAFqCEEDAELQYCAgIB4IQQLQaCagIAAIAMgBCAAaiAJakEMaiABIAIQjICAgAALC8sCAgN/AX0gAEEAIAEgAUEDSxsiAUHIAGxqIQUCQAJAAkAgACAAKALwBCIGQZgBbGpBxAJqLQAAIgdFDQAgACgCvAIgAUcNACAFKgJEQwrXIzxfDQEgACAGQZgBbGoiB0HFAmotAABFDQFDAAAAQCACskOrqqo9lEMAALjAkhCAgICAACEIIAdB0AJqQwAAgD8gAyADQwAAgD9eG0PNzEw9lzgCACAAIAQ2ArgCIAAgAjYCtAIgB0HQA2ogCEMAANxDlDgCAA8LIAdFDQELIABBgICA/AM2AvgEIAAgBjYC9AQLIAAgBkEBcyIGNgLwBCAAIAAgBkGYAWxqQcACaiAFIAJDAACAPyADIANDAACAP14bQ83MTD2XEI+AgIAAIAAgBDYCuAIgACABNgK8AiAAIAI2ArQCIAAgAUECdGpBxAhqQYCAgPwDNgIAC7EBAgF/AX0CQCAAQZx/akFASQ0AIABBXGpBACgC2JyAgABHDQBBACgCkJ+AgAAiAUGYAWxB5ZyAgABqQQA6AAACQAJAQQAoAtycgIAAQcgAbEGwmoCAAGoqAgBDAAAAP5IiAotDAAAAT11FDQAgAqghAAwBC0GAgICAeCEACwJAIABBAUcNACABQZgBbCIAQficgIAAaiAAQfScgIAAaioCADgCAAtBAEF/NgLYnICAAAsLFgBBoJqAgAAgACABIAIgAxCMgICAAAuIBwMBfQF/A30CQAJAIAIqAgBDAAAAP5IiBYtDAAAAT11FDQAgBaghBgwBC0GAgICAeCEGCyABIAY2AgAgAUGBAjsBBCABQoCAgPwDNwIcIAFCgICAgICAgMC/fzcCFCABIAQ4AhAgACABIABrQcB9akGYAW1BAnRqQfwEaiACIABrQcgAbTYCACABQwAAAEAgA7JDq6qqPZRDAAC4wJIQgICAgABDAADcQ5QiBTgCkAEgASAFOAIMIAEgBTgCjAEgAUMAAIA/QwAAgL8gAioCREMAAIA+lEMK16M7kiAAKgKgApSVEIGAgIAAkzgClAEgA0Gx893xeWwhAwJAAkAgBEMAAHpElCIEQwAAgE9dIARDAAAAAGBxRQ0AIASpIQYMAQtBACEGCyABIAMgBnNBufPd8XlzNgIkIAIqAhwhBSACKgIYIQcCQAJAIAEoAgAiA0EBRw0AIAIqAhQhCCABQTxqQgA3AgAgAUIANwI0IAFB5syZ+wM2AkQgASoCECEEQ83M3MAgACoCoAIgB0OamZlAlEOamZk/kiIHlJUQgYCAgAAhCSABQcgAaiAEIAhDMzOzPpSUQwAAgD6SOAIAIAEgCTgCVEPNzNzAIAdDMzOzPpQgACoCoAKUlRCBgICAACEHIAFBzABqIAQgBUPNzMw+lEOPwvU9kpQ4AgAgAUHYAGogBzgCAEMAgKzCIAAqAqAClRCBgICAACEFIAFB0ABqIARDAAAAP5Q4AgAgAUHcAGogBTgCACABQeAAakMAwA/EIAAqAqAClRCBgICAADgCACABIAhDzcxMP5RDmpkZP5I4AoQBIAEgBEPNzMw+lDgCKCAAKgKgAiIEQ0jh+j6UQwAAFkSWIQUMAQsgAUIANwJsIAFCgICAgKCKrs8+NwI0IAFBPGpC0vD6+LOPhbc/NwIAIAFB9ABqQgA3AgAgAUKAgID8AzcChAEgAUIANwJkIAFDzczcwCAAKgKgAiAHQwAAUECUQwAAgD6SlJUQgYCAgAA4AlRDzczcwCAAKgKgAiAFQ83MDD+UQ83MTD2SlJUQgYCAgAAhBCABQYCAgPwDNgJEIAFB2ABqIAQ4AgAgASABKgIQQ5qZGT5DCtejPSADQQNGG5Q4AiggACoCoAIiBENI4fo+lEMAAJZDliEFCyAFQ9sPycCUIASVEIGAgIAAIQQgAUEwakEANgIAIAEgBDgCLAujAQIBfwF9AkBBACgC2JyAgAAgAEcNAEEAKAKQn4CAACIBQZgBbEHlnICAAGpBADoAAAJAAkBBACgC3JyAgABByABsQbCagIAAaioCAEMAAAA/kiICi0MAAABPXUUNACACqCEADAELQYCAgIB4IQALAkAgAEEBRw0AIAFBmAFsIgBB+JyAgABqIABB9JyAgABqKgIAOAIAC0EAQX82AticgIAACwsjAEEAQX82AticgIAAQQBBADoA5JyAgABBAEEAOgD8nYCAAAs9AAJAIABDAACgQV8NACAAQwAAyENgDQBBACAAOALEnICAAAtBACABOQPInICAAEEAIAJBAEc6ANCcgIAACyYAQaCagIAAQbCjgIAAIABBgAggAEGACEgbEJSAgIAAQbCjgIAAC6oGBQJ/AXwCfQJ/BX0CQCACQQFIDQAgAEHYA2ohAyAAQcACaiEEIAAqAqQCu0QRERERERGRP6IgACoCoAK7oyIFtiEGA0BDAAAAACEHAkAgAC0AxAJFDQAgACEIAkACQAJAIAQoAgAiCUEASA0AIAlBAUYNASAAIAAoAvwEQcgAbGohCAsgACAEIAgQlYCAgAAhCgwBCyAAIAQQloCAgAAhCgsgACAAKgLUAiIHIAAqAqACIgtDppvEOpSVIgxDAACAPyAMQwAAgD9dGyAKlCIKi0NvEgM6lCAAKgLcAkM7338/lJIiDDgC3AICQCAAKgLYAiINQwAAAABdDQAgByANkyALQ5qZGT+UXw0AIABBADoAxAILAkACQCAHIAtDzcxMPpReIAxDF7dROF1xDQAgByALQwAAoEGUXw0BCyAAQQA6AMQCCyAAIAdDAACAP5I4AtQCIAAqAtACIAqUIAAqAvgEQwAAgD8gACgC8AQblCEHCwJAIAAtANwDRQ0AIAAhCAJAAkACQCADKAIAIglBAEgNACAJQQFGDQEgACAAKAKABUHIAGxqIQgLIAAgAyAIEJWAgIAAIQwMAQsgACADEJaAgIAAIQwLIAAgACoC7AMiCyAAKgKgAiIKQ6abxDqUlSINQwAAgD8gDUMAAIA/XRsgDJQiDItDbxIDOpQgACoC9ANDO99/P5SSIg04AvQDAkAgACoC8AMiDkMAAAAAXQ0AIAsgDpMgCkOamRk/lF8NACAAQQA6ANwDCwJAAkAgCyAKQ83MTD6UXiANQxe3UThdcQ0AIAsgCkMAAKBBlF8NAQsgAEEAOgDcAwsgACALQwAAgD+SOALsAyAAKgLoAyAMlEMAAIA/IAAqAvgEIAAoAvAEQQFGG5QgB5IhBwsCQCAAKgL4BCILQwAAAABfDQAgACALQ///ecMgACoCoAKVkiILOAL4BCALQwAAAABeDQAgAEEANgL4BCAAIAAoAvQEQZgBbGpBxAJqQQA6AAALIAEgACAAKAK8AiAHIAYQl4CAgAA4AgAgACAAKwOoAiAFoDkDqAIgAUEEaiEBIAJBf2oiAg0ACwsL5hMEAn0Bfw59An8gASABKgJoQwAAgD8gACoCoAKVkiIDOAJoIAEgASoCkAEgASoCjAEiBJMgASoClAGUIASSIgQ4AowBAkACQCADQ83MTD1eDQAgASoCZCEDDAELIAFBADYCaCABIAEoAiQiBUENdCAFcyIFQRF2IAVzIgVBBXQgBXMiBTYCJCABQ5qZGb8gASoCZCIDkyAFQf///wdxs0OamZkzlJJDzcxMPpQgA5IiAzgCZAsgAioCHCEGIAIqAhQhByABIAEqAlQgASoCRCIIlDgCRCABIAFB2ABqKgIAIAEqAoQBIgmUOAKEAUMAAIA/IQogA0P67es6lEMAAIA/kiEDAkAgASoCGCILQwAAAABdDQAgCyABKgIUkyAAKgKgAkPNzEw9lJUQgYCAgAAhCgsgAyAElCEDIAIqAhAhDAJAAkACQAJAIAEoAgAOAwACAQILIAEgASoCNCADIAAqAqACIg2VIgSSIgsgC0MAAIC/kiALQwAAgD9dGyIOOAI0IAFBOGoiAiACKgIAIANDTmKAP5QgDZUiD5IiCyALQwAAgL+SIAtDAACAP10bIg04AgAgAUE8aiICIAIqAgAgBJIiCyALQwAAgL+SIAtDAACAP10bIgs4AgACQAJAIA4gBGANAEMAAABAIA4gBJUiEJMgEJRDAACAv5IhEAwBC0MAAAAAIRBDAACAPyAEkyAOYA0AIA5DAACAv5IgBJUiEEMAAABAkiAQlEMAAIA/kiEQCyAOIA6SIQ4gDSANkiERAkACQCANIA9gDQBDAAAAQCANIA+VIg2TIA2UQwAAgL+SIRIMAQtDAAAAACESQwAAgD8gD5MgDWANACANQwAAgL+SIA+VIg1DAAAAQJIgDZRDAACAP5IhEgsgDkMAAIC/kiEPIBFDAACAv5IhESALQwAAAD+SIg4gC0MAAAC/kiAOQwAAgD9dGyEOQwAAgD9DAACAvyALQwAAAD9dGyETAkACQCALIARgDQBDAAAAQCALIASVIguTIAuUQwAAgL+SIQ0MAQtDAAAAACENQwAAgD8gBJMgC2ANACALQwAAgL+SIASVIgtDAAAAQJIgC5RDAACAP5IhDQsgDyAQkyEPIBEgEpMhECANIBOSIQ0CQAJAIA4gBGANAEMAAABAIA4gBJUiBJMgBJRDAACAv5IhCwwBC0MAAAAAIQtDAACAPyAEkyAOYA0AIA5DAACAv5IgBJUiBEMAAABAkiAElEMAAIA/kiELCyABIAEoAiQiAkENdCACcyICQRF2IAJzIgJBBXQgAnMiBTYCJEPSU/vCIAAqAqACIgRDPQrXPpQgB0MAAMBAlEOamZk/kiAJIAaUQwAAYEGUkiADlCIDlkPbD8nAlCADQwAAoEFdGyAElRCBgICAACEDIAFBgAFqIhRDMzNzPyAGQ83MTD6UQwAAgD6SIgQgBEMzM3M/XhtDAAAAAJdDAACAQJQiBDgCACABQfwAaiICQwAAgD8gA5M4AgAgD0NmZuY+lEMK1yO8kiAQQ5qZmT6UkiANIAuTQzMzsz6UkiAFQf///wdxs0MK16MwlJJDzcxMP5QgAUH4AGoiBSoCACAElJMQhICAgAAhAyABIAIqAgAgAyABKgJsEISAgIAAk5QgASoCbJIiAzgCbCABQfAAaiEVIBUgAioCACADEISAgIAAIBUqAgAQhICAgACTlCAVKgIAkiIDOAIAIAFB9ABqIRUgFSACKgIAIAMQhICAgAAgFSoCABCEgICAAJOUIBUqAgCSIgM4AgAgBSACKgIAIAMQhICAgAAgBSoCABCEgICAAJOUIAUqAgCSIgM4AgAgA0MzM7M/lCAUKgIAQwAAgD6UQwAAgD+SlCEDDAILIAEgASoCNCADQ/cGfz+UIAAqAqACIg+VIg6SIgQgBEMAAIC/kiAEQwAAgD9dGyIEOAI0IAFBOGoiAiACKgIAIANDWYaAP5QgD5UiDZIiCyALQwAAgL+SIAtDAACAP10bIgs4AgAgAUE8aiICIAIqAgAgA0MAAAA/lCAPlZIiDyAPQwAAgL+SIA9DAACAP10bIhA4AgACQAJAIAQgDmANAEMAAABAIAQgDpUiDpMgDpRDAACAv5IhDwwBC0MAAAAAIQ9DAACAPyAOkyAEYA0AIARDAACAv5IgDpUiDkMAAABAkiAOlEMAAIA/kiEPCwJAAkAgCyANYA0AQwAAAEAgCyANlSIOkyAOlEMAAIC/kiEODAELQwAAAAAhDkMAAIA/IA2TIAtgDQAgC0MAAIC/kiANlSIOQwAAAECSIA6UQwAAgD+SIQ4LIBBD2w/JQJQQg4CAgAAhDUPSU/vCIAAqAqACIhBDPQrXPpQgB0MAAKBAlEMAAMA/kiAJIAaUQwAAgECUkiADlCIDlkPbD8nAlCADQwAAoEFdGyAQlRCBgICAACEDIAFBgAFqIhRBzZmz+gM2AgAgAUH8AGoiAkMAAIA/IAOTOAIAIA1DAACAPiAGQwAAgD6Uk5QgCyAEkiIDIAOSQwAAAMCSIA8gDpKTQwAAAD+UkkMzMzM/lCABQfgAaiIFKgIAQ83MTL+UkhCEgICAACEDIAEgAioCACADIAEqAmwQhICAgACTlCABKgJskiIDOAJsIAFB8ABqIRUgFSACKgIAIAMQhICAgAAgFSoCABCEgICAAJOUIBUqAgCSIgM4AgAgAUH0AGohFSAVIAIqAgAgAxCEgICAACAVKgIAEISAgIAAk5QgFSoCAJIiAzgCACAFIAIqAgAgAxCEgICAACAFKgIAEISAgIAAk5QgBSoCAJIiAzgCACADQwAAwD+UIBQqAgBDAACAPpRDAACAP5KUIQMMAQsgAUE4aiICIAIqAgAgA0PbD8lAlCAAKgKgApUiBJIiA0PbD8nAkiADIAND2w/JQF4bIgs4AgAgASABKgI0IASSIgND2w/JwJIgAyADQ9sPyUBeGzgCNCABKgIQIQMgASAGQzMzsz6UIAEqAogBlCALkhCDgICAACIEOAKIASABKgI0IAQgAyAJQwAAQD+UQwAAgD6SIAdDZmYmQJRDzczMPpKUlJSSEIOAgIAAQ2ZmZj+UIQMLAkAgASoCKCIEQ28SAzpfDQAgASABKAIkIgJBDXQgAnMiAkERdiACcyICQQV0IAJzIgI2AiQgAUEwaiIFIAUqAgAgAkH///8HcbNDAAAANJRDAACAv5IiBpMgASoCLJQgBpIiBjgCACABQ///+cIgACoCoAKVEIGAgIAAIAEqAiiUOAIoIAYgBJQgA5IhAwtDmplZPyAIQ5qZWT+UkyEEAkACQCAMQwAAAD+SIgaLQwAAAE9dRQ0AIAaoIQEMAQtBgICAgHghAQsgBEMAAACAIAFBAUYbIAiSIAqUIAOUC8wFBwJ9AX8DfQF/An0BfwJ9IAEgASoCkAEgASoCjAEiApMgASoClAGUIAKSIgI4AowBIAEgAkPbD8lAlCAAKgKgApUiAiABKgI0kiIDOAI0IAFBwABqIgQgBCoCACACQzMzW0GUkiIFOAIAIAFBPGoiBCAEKgIAIAJDH4XjQJSSIgY4AgAgAUE4aiIEIAQqAgAgAiACkpIiAjgCAAJAIAND2w/JQF8NACABIAND2w/JwJIiAzgCNAsCQCACQ9sPyUBfDQAgASACQ9sPycCSOAI4CwJAIAZD2w/JQF8NACABIAZD2w/JwJI4AjwLAkAgBUPbD8lAXw0AIAEgBUPbD8nAkjgCQAtDZmZmPyEFAkAgASoCGCICQwAAAABdDQAgAiABKgIUkyAAKgKgAkMK16M9lJUQgYCAgABDZmZmP5QhBSABKgI0IQMLIAEqAkQhAiADEIOAgIAAIQMgAUHIAGoiBCoCACEGIAEqAjgQg4CAgAAhByABQcwAaiIIKgIAIQkgASoCPBCDgICAACEKIAFB0ABqIgsqAgAhDCABKgJAEIOAgIAAIQ0gASABKgJEIAEqAlSUOAJEIAQgBCoCACABQdgAaioCAJQ4AgAgCCAIKgIAIAFB3ABqKgIAlDgCACALIAsqAgAgAUHgAGoqAgCUOAIAIAcgBpQgAyAClJIgCiAJlJIgDSAMlJIiAiAClEMzM7M+lCACkiABKgKEASIClBCEgICAACACQ83MrD+UEISAgIAAlSECAkAgASoCKCIDQ28SAzpfDQAgASABKAIkIgRBDXQgBHMiBEERdiAEcyIEQQV0IARzIgQ2AiQgAUEwaiIIIAgqAgAgBEH///8HcbNDAAAANJRDAACAv5IiBpMgASoCLJQgBpIiBjgCACABQwAAyMIgACoCoAKVEIGAgIAAIAEqAiiUOAIoIAYgA5QgApIhAgsgBSAClAvHEAgBfQF/AX0BfwV9An8BfQF8IAAqAqACIQQCQAJAIAAgAUHIAGxqIgUqAiAiBiAAIAFBAnRqQfQIaiIHKgIAXA0AIAAgAUEcbGoiB0H0BmoqAgAhCCAHQewGaioCACEJIAdB8AZqKgIAIQogB0HoBmoqAgAhCyAHQeQGaioCACEMDAELIAcgBjgCAEPSU/tBIARDZmbmPpQiCSAFKgIgQwAAKMKUQwAAjEKSIgaWQ9sPyUCUIAZDAACgQF0bIASVIgYQgoCAgAAhCCAGEIOAgIAAIQpDAAAgQUMAAAAAEICAgIAAGiAAIAFBHGxqIgdBlAVqQwAAgD8gCkN7CW0/lCIKkyAKQwAAgD+SIgqVOAIAIAdBkAVqIAhDAAAAwJQgCpU4AgAgB0GMBWogCEMAAIA/kiIIQwAAAD+UIAqVIgs4AgAgB0GIBWogCIwgCpU4AgAgB0GEBWogCzgCACAGEIKAgIAAIQogBhCDgICAACEGQwAAIEFDAAAAABCAgICAABogB0GEBmpDAACAPyAGQ3xrwz6UIgaTIAZDAACAP5IiBpU4AgAgB0GABmogCkMAAADAlCAGlTgCACAHQfwFaiAKQwAAgD+SIgpDAAAAP5QgBpUiCDgCACAHQfgFaiAKjCAGlTgCACAHQfQFaiAIOAIAIAlDAAAgQ5ZD2w/JQJQgBJUiBhCCgICAACEKIAdB9AZqQwAAgD8gBhCDgICAAEMAACA/lCIJQwAAIEFDzcxMPRCAgICAACILlSIGkyAGQwAAgD+SIgaVIgg4AgAgB0HwBmogCkMAAADAlCAGlSIKOAIAIAdB7AZqQwAAgD8gCSALlCILkyAGlSIJOAIAIAdB6AZqIAo4AgAgB0HkBmogC0MAAIA/kiAGlSIMOAIAIAohCwsgACABQRxsaiIHQZgFaiINIAdBnAVqIg4qAgAgB0GIBWoqAgAgApSSIAdBkAVqKgIAIAdBhAVqKgIAIAKUIA0qAgCSIgaUkzgCACAOIAdBjAVqKgIAIAKUIAdBlAVqKgIAIAaUkzgCACAHQYgGaiINIAdBjAZqIg4qAgAgB0H4BWoqAgAgBpSSIAdBgAZqKgIAIAdB9AVqKgIAIAaUIA0qAgCSIgKUkzgCACAOIAdB/AVqKgIAIAaUIAdBhAZqKgIAIAKUkzgCACAHQfwGaiINKgIAIQ8gDSAJIAKUIAggDCAClCAHQfgGaiIHKgIAkiIGlJM4AgAgByAPIAsgApSSIAogBpSTOAIAAkACQCAFKgIwQwAAAD+SIgKLQwAAAE9dRQ0AIAKoIQcMAQtBgICAgHghBwsCQCAHQQFIDQACQAJAIAdBAUcNACAAIAFBAnRqQcQIaiIHKgIAIQIgB0MAAIC/IAUqAjhDAAAAv5RD4XoUP5IgBJSVEIGAgIAAIAcqAgCUOAIADAELAkACQCAFKgI0QwAAAD+SIgKLQwAAAE9dRQ0AIAKoIQcMAQtBgICAgHghBwsgB0EJb0ECdEGQloCAAGoqAgAhAgJAAkAgAC0AsAJFDQAgACsDqAIgArujIRAMAQsgACABQQJ0akHkCGoiByAHKgIAIAMgApWSIgJDAACAv5IgAiACQwAAgD9eGyICOAIAIAK7IRALQwAAAD8gECAQnaG2Q9sPyUCUEIKAgIAAQwAAAD+UkyECCyAFKgI4Q5Ik2UCUQwAAIECSQwAAgD8gAiACQwAAgD9eG0MAAAAAlxCAgICAACECIAUqAjwhCkPSU3tCIARDZmbmPpQgAkMAAIxDlCIClkPbD0lAlCACQwAAoEFdGyAElSICEIOAgIAAIQggAhCCgICAACECIAAgAUEcbGoiB0HgB2pDAACAPyAKQz0K1z6UQ83MDD+SIgogCkMAAIA/XhtDAAAAAJdDMzPzv5RDAAAAQJIiCjgCACAHQdwHaiAIIAKVIgI4AgAgB0HkB2pDAACAPyAKIAKSIAKUQwAAgD+SlSIIOAIAIAdB6AdqIAggApQiCjgCACAHQewHaiAKIAKUIgk4AgAgB0HUB2oiDSAKIAYgB0HYB2oiByoCACICkyILlCAIIA0qAgAiBpSSIgggCJIgBpM4AgAgByACIAogBpSSIAkgC5SSIgYgBpIgApM4AgAgBkNmZuY+lCAIQ83MzD+UkiEGCwJAIAUqAiQiAkNvEoM6Xw0AAkACQCAFKgIoQwAAAD+SIgqLQwAAAE9dRQ0AIAqoIQcMAQtBgICAgHghBwsgAiAClEMAAGBBlEMAAIA/kiAGlCEKAkACQAJAAkAgBw4CAAECCyAKEISAgIAAIQoMAgsgCiAKlEOamZk+lCAKkhCEgICAAEMAAAAAEISAgIAAkyEKDAELIApDAACAQJQQhICAgABDzcxMPpRDAACAPyAKQwAAwD+UIgogCkMAAIA/XhtDAACAv5dDzcxMP5SSIQoLIAogAkMAAIA/kpQgAkMAAEA/lEMAAABAQwAAgD8gB0ECRhuUQwAAgD+SlSAGk0MAAIA/IAJDMzOzP5QiAiACQwAAgD9eG0MAAAAAl5QgBpIhBgsCQCAFKgIsIgJDbxKDOl8NACAAIAFBAnRqQdQIaiIHQ///+cIgBJUQgYCAgABDVlUFwSAElRCBgICAACAGiyIEIAcqAgAiCl4bIAogBJOUIASSOAIAQwAAIEEgAkOamZm/lEOamZm+khCAgICAACEEQwAAgD8hCgJAIAcqAgAiCCAEXw0AIAggBJVDAACAPyACQwAAwECUQwAAAECSlUMAAIC/khCAgICAACEKCyAKIAaUQwAAIEEgAkNnZuY+lBCAgICAAJQhBgsgBkMAAKA/lCAFKgJAlAsLAEEAKALYnICAAAt1AQJ/AkACQCAAQQkgAEEJSBsiBEEAIARBAEobIgVBC3ENAEEFIQQMAQtBBiEEIABBA0YNAEEMQQdBmQQgBXZBAXEbIQQLIAEgBUEwbCADIAMgBG0iACAEbGtBAnRqQcCWgIAAaigCAGogACACakEMbGpBDGoLC6gSAQBBgAgLoBLQBgAAcQYAAAAAAAAAAEBAAAAAAAQAAAA4BwAAXgcAAAAAAAAAABBBAAAAAAoAAAABBgAA8AUAAAAAAAAAADBBAACAQAwAAAAGBgAAVwcAAAAAAAAAAEBAAACAPwQAAAA+BwAAgwYAAAAAAAAAAIA/AAAAAAIAAAAzBwAAYgYAAAAAAAAAAIA/AAAAPwAAAAD1BQAA+wUAAAAAAAAAAIA/AAAAPwAAAAAjBgAAGgYAAAAAAAAAAIA/AAAAPwAAAABPBwAAUwcAAAAAAAAAAIA/MzOzPgAAAAAHBwAAtwYAAAAAAAAAAIA/AACAPgAAAAArBwAACgYAAAAAAAAAAABAAAAAAAMAAAAoBgAArAYAAAAAAAAAAIA/MzOzPgAAAAD2BgAA+gYAAAAAAAAAAABAAAAAAAMAAAAjBwAAZwYAAAAAAAAAAABBAABAQAkAAADiBgAA/gYAAAAAAAAAAIA/AAAAPwAAAAATBgAAOQYAAAAAAAAAAIA/AAAAPwAAAADKBgAAwgYAAAAAAAAAAIA/zcxMPwAAAABDBwAASQcAAAAAAAAAAIA/AAAAAAAAAAAAAAAAAwAAAAYAAAAJAAAAAAAAAAQAAAABAAAAAgAAAAkAAAABAAAAAQAAAAQAAAABAAAAAAAAAAIAAAABAAAAUmFpegBkZWNheQBEZWNheQByb290AG9jdABUaXBvIHNhdAB3YWhyZXMAQ2FyYWN0ZXIAY2hhcgBjb21wAFJlZXNlIGNvcnRvAFdhaCByZXNvAFJlZXNlIG9zY3VybwBSZWVzZSB3YWggYWwgdGVtcG8AVG9ubwBXYWggcml0bW8AQmFqbwBSaG9kZXMgc3VjaW8ATW9kbwBNb29nIHJlZG9uZG8ARk0gZWxlY3RyaWNvAE1vb2cgc2VjbwBDb21wcmVzaW9uAFNhdHVyYWNpb24AVm9sdW1lbgBsZXZlbABtb2RlbABNb29nIEctZnVuawB3YWhkZXB0aABSaG9kZXMgY29uIHdhaABXYWgAV2FoIHByb2YAZHJpdmUARk0gc3VhdmUAUmhvZGVzIGdyYXZlAHdhaHJhdGUAc2F0dHlwZQB0b25lAHNjYWxlAG1vZGUAZ2xpZGUAR2xpZGUAc3ViAFN1YgBPY3RhdmEARXNjYWxhAEZNIGNvbiBwZWdhZGEAAAAAAAAAAAAAAAAAAIgGAAAAAAAAAAAAAAAAAAAAAAAAAACAPzMzsz6amRk/ZmbmPs3MzD4AAIA+AACAPzMzsz4AAAAAAABAQAAAAD8AAAA/zcxMPwAAgD7WBgAAAAAAAAAAAAAAAAAAAAAAAAAAgD/NzAw/MzMzP5qZGT9mZuY+mpmZPgAAgD/NzMw+AAAAAAAAQEAAAAA/AAAAP83MTD9mZuY+ogYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAmpmZPpqZmT4zM7M+MzOzPs3MTD4AAAAAZmbmPgAAAAAAAEBAAAAAPwAAAD/NzEw/AAAAABYHAAAAAIA/AAAAAAAAAAAAAAAAAACAP2Zm5j6amRk/zczMPjMzsz6amRk+AACAP5qZmT4AAAAAAABAQAAAAD8AAAA/zcxMPwAAAADrBgAAAACAPwAAAAAAAAAAAAAAAAAAgD8AAAA/mpkZPwAAAD8zM7M+zcxMPgAAgD+amZk+AACAPwAAQECamRk/zcwMP83MTD8AAAAAdgYAAAAAgD8AAAAAAAAAAAAAAAAAAIA/zcwMP83MDD/NzAw/MzOzPmZm5j4AAIA/zczMPgAAAAAAAEBAAAAAPwAAAD8AAEA/AAAAAEIGAAAAAABAAAAAAAAAAAAAAAAAAACAP5qZmT4zMzM/zczMPpqZmT6amZk+AAAAAM3MzD4AAAAAAABAQAAAAD8AAAA/zcxMPwAAAABPBgAAAAAAQAAAAAAAAAAAAAAAAAAAgD+amZk+MzMzP83MzD6amZk+MzOzPgAAAADNzMw+AAAAQAAAAEBmZuY+zczMPs3MTD8AAAAALQYAAAAAAEAAAAAAAAAAAAAAAAAAAAAAMzOzPjMzsz6amZk+mpmZPpqZmT4AAABAZmbmPgAAAAAAAEBAAAAAPwAAAD8AAEA/AAAAAJUGAAAAAEBAAAAAAAAAAAAAAAAAAACAP2Zm5j5mZuY+zczMPjMzsz6amRk+AAAAADMzsz4AAAAAAABAQAAAAD8AAAA/zcxMPwAAAABlBwAAAABAQAAAAAAAAAAAAAAAAAAAAABmZiY/MzOzPgAAgD4zM7M+zcxMPgAAgD9mZuY+AAAAAAAAQEAAAAA/AAAAP83MTD8AAAAADQcAAAAAQEAAAAAAAAAAAAAAAAAAAIA/AACAPmZmJj8AAAA/zczMPs3MzD0AAAAAmpmZPgAAgD8AAEBAMzOzPs3MzD7NzEw/zczMPQAAgEAAAABAAACAPwAAAD8AAIA+q6oqP6uqqj6rqio+AADAPwAAAAAAAAAAAAAAAAAAAAADAAAABQAAAAcAAAAKAAAA/////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAwAAAAUAAAAHAAAACAAAAAoAAAD/////AAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAwAAAAUAAAAHAAAACQAAAAoAAAD/////AAAAAAAAAAAAAAAAAAAAAAAAAAADAAAABQAAAAYAAAAHAAAACgAAAP////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAABAAAAAcAAAAJAAAA/////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAABAAAAAUAAAAHAAAACQAAAAsAAAD/////AAAAAAAAAAAAAAAAAAAAAAAAAAACAAAABAAAAAUAAAAHAAAACQAAAAoAAAD/////AAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAwAAAAUAAAAHAAAACAAAAAsAAAD/////AAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAwAAAAUAAAAHAAAACAAAAAoAAAD/////AAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAgAAAAMAAAAEAAAABQAAAAYAAAAHAAAACAAAAAkAAAAKAAAACwAAAA==';
  const MATH = { bh_sin: Math.sin, bh_cos: Math.cos, bh_exp: Math.exp, bh_log: Math.log, bh_pow: Math.pow, bh_tanh: Math.tanh, bh_sqrt: Math.sqrt, bh_atan2: Math.atan2 };
  BH.bytes = function () { const s = atob(WASM_B64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  let MOD = null, MODP = null;
  BH.ready = function () { return MODP || (MODP = WebAssembly.compile(BH.bytes()).then(m => (MOD = m))); };
  BH.isReady = () => !!MOD;

  BH.Engine = class {
    constructor(sr) {
      if (!MOD) throw new Error('BassHead: llama antes a BH.ready()');
      this.x = new WebAssembly.Instance(MOD, { env: MATH }).exports; if (this.x._initialize) this.x._initialize(); this.sr = sr || 48000; this.x.init(this.sr);
    }
    set(b, i, v) { this.x.set(b, i, v); }
    get(b, i) { return this.x.get(b, i); }
    preset(b, k) { this.x.preset(b, k); }
    setBank(b, vals) { for (let i = 0; i < vals.length && i < BH.NP; i++) this.x.set(b, i, vals[i]); }
    bank(b) { const a = []; for (let i = 0; i < BH.NP; i++) a.push(this.x.get(b, i)); return a; }
    noteOn(n, v) { this.x.noteOn(n, v == null ? 0.85 : v); }
    noteOff(n) { this.x.noteOff(n); }
    play(b, note, v, idx) { this.x.play(b, note, v == null ? 0.85 : v, idx == null ? 1000 + note : idx); }
    release(idx) { this.x.release(idx); }
    allOff() { this.x.allOff(); }
    transport(bpm, beat, playing) { this.x.transport(bpm, beat, playing ? 1 : 0); }
    sounding() { return this.x.sounding(); }
    /** n muestras (las copia en out desde off si se da) */
    render(n, out, off) {
      out = out || new Float32Array(n); off = off || 0;
      for (let p = 0; p < n; p += 1024) {
        const k = Math.min(1024, n - p), ptr = this.x.process(k);
        out.set(new Float32Array(this.x.memory.buffer, ptr, k), off + p);
      }
      return out;
    }
  };

  /** Render sin tiempo real. opts: { sr, frames, banks: {b: [18 valores]}, bpm, events: [{t (s), on: true|false, b, note, vel, idx}] } */
  BH.render = function (o) {
    const E = new BH.Engine(o.sr || 48000), out = new Float32Array(o.frames);
    for (const b in (o.banks || {})) E.setBank(+b, o.banks[b]);
    E.transport(o.bpm || 90, 0, true);
    const ev = (o.events || []).slice().sort((a, b) => a.t - b.t || (a.on === b.on ? 0 : a.on ? 1 : -1));
    let pos = 0;
    for (const e of ev) {
      const f = Math.max(0, Math.min(o.frames, Math.round(e.t * E.sr)));
      if (f > pos) { E.render(f - pos, out, pos); pos = f; }
      if (e.kill) E.allOff();
      else if (e.on) E.play(e.b || 0, e.note, e.vel, e.idx);
      else E.release(e.idx == null ? 1000 + e.note : e.idx);
    }
    if (pos < o.frames) E.render(o.frames - pos, out, pos);
    return out;
  };

  // ---------------- AudioWorklet: el mismo motor en tiempo real, con las notas a su hora (tiempo del AudioContext)
  const PROC = `
const MATH = { bh_sin: Math.sin, bh_cos: Math.cos, bh_exp: Math.exp, bh_log: Math.log, bh_pow: Math.pow, bh_tanh: Math.tanh, bh_sqrt: Math.sqrt, bh_atan2: Math.atan2 };
class BassHeadProc extends AudioWorkletProcessor {
  constructor(o) {
    super(); const p = o.processorOptions || {};
    this.x = new WebAssembly.Instance(new WebAssembly.Module(p.bytes), { env: MATH }).exports; if (this.x._initialize) this.x._initialize(); this.x.init(sampleRate);
    this.q = []; this.snd = -2; this.bpm = 90; this.beat = 0; this.playing = false;
    this.port.onmessage = e => this.msg(e.data);
  }
  msg(d) {
    const x = this.x;
    if (d.t === 'ev') { for (const e of d.ev) this.q.push(e); this.q.sort((a, b) => a.time - b.time || (a.on === b.on ? 0 : a.on ? 1 : -1)); }
    else if (d.t === 'set') x.set(d.b, d.i, d.v);
    else if (d.t === 'bank') for (let i = 0; i < d.v.length; i++) x.set(d.b, i, d.v[i]);
    else if (d.t === 'preset') x.preset(d.b, d.k);
    else if (d.t === 'stop') { this.q = this.q.filter(e => e.time < d.time); this.q.push({ time: d.time, kill: true }); }
    else if (d.t === 'tempo') { this.bpm = d.bpm; if (d.beat != null) this.beat = d.beat; this.playing = !!d.playing; x.transport(this.bpm, this.beat, this.playing ? 1 : 0); }
  }
  run(e) {
    const x = this.x;
    if (e.kill) x.allOff();
    else if (e.on) x.play(e.b || 0, e.note, e.vel == null ? 0.85 : e.vel, e.idx == null ? 1000 + e.note : e.idx);
    else x.release(e.idx == null ? 1000 + e.note : e.idx);
  }
  process(ins, outs) {
    const o = outs[0], L = o[0], n = L.length, t0 = currentTime, x = this.x;
    let pos = 0;
    while (pos < n) {
      let next = n;
      while (this.q.length) {
        const f = Math.round((this.q[0].time - t0) * sampleRate);
        if (f <= pos) { this.run(this.q.shift()); continue; }
        next = Math.min(n, f); break;
      }
      const k = next - pos, ptr = x.process(k);
      L.set(new Float32Array(x.memory.buffer, ptr, k), pos); pos = next;
    }
    for (let c = 1; c < o.length; c++) o[c].set(L);
    const s = x.sounding(); if (s !== this.snd) { this.snd = s; this.port.postMessage({ snd: s }); }
    return true;
  }
}
registerProcessor('basshead', BassHeadProc);`;
  const LOADED = new WeakMap();
  BH.node = async function (ctx) {
    let p = LOADED.get(ctx);
    if (!p) {
      // blob: en https y http; en file:// (versión de un solo archivo abierta desde el disco) el blob no carga → data:
      const url = URL.createObjectURL(new Blob([PROC], { type: 'application/javascript' }));
      p = ctx.audioWorklet.addModule(url).catch(() => ctx.audioWorklet.addModule('data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(PROC)))));
      LOADED.set(ctx, p);
    }
    await p;
    const node = new AudioWorkletNode(ctx, 'basshead', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { bytes: BH.bytes().buffer } });
    node.sounding = -1;
    node.port.onmessage = e => { if (e.data && 'snd' in e.data) { node.sounding = e.data.snd; if (node.onsounding) node.onsounding(e.data.snd); } };
    node.events = ev => node.port.postMessage({ t: 'ev', ev });
    node.on = (time, b, note, vel, idx) => node.events([{ time, on: true, b, note, vel, idx }]);
    node.off = (time, note, idx) => node.events([{ time, on: false, note, idx }]);
    node.stop = time => node.port.postMessage({ t: 'stop', time: time == null ? 0 : time });
    node.set = (b, i, v) => node.port.postMessage({ t: 'set', b, i, v });
    node.bank = (b, v) => node.port.postMessage({ t: 'bank', b, v: Array.from(v) });
    node.preset = (b, k) => node.port.postMessage({ t: 'preset', b, k });
    node.tempo = (bpm, beat, playing) => node.port.postMessage({ t: 'tempo', bpm, beat, playing });
    return node;
  };

  // ---------------- valores de serie y presets (como el motor)
  BH.defaults = function (b) {
    const v = BH.PARAMS.map(p => p.def), pr = BH.PRESETS[BH.BANK_PRESET[b]].v;
    for (let i = 0; i < BH.NP; i++) if (i !== BH.P.scale && i !== BH.P.root && i !== BH.P.oct) v[i] = pr[i];
    v[BH.P.scale] = BH.BANK_SCALE[b][0]; v[BH.P.root] = BH.BANK_SCALE[b][1]; v[BH.P.oct] = BH.BANK_SCALE[b][2];
    return v;
  };
  BH.applyPreset = function (vals, k) { const pr = BH.PRESETS[k].v, v = vals.slice(); for (let i = 0; i < BH.NP; i++) if (i !== BH.P.scale && i !== BH.P.root && i !== BH.P.oct) v[i] = pr[i]; return v; };
  BH.padNote = function (sc, root, oct, pad) {
    sc = Math.max(0, Math.min(BH.SCALES.length - 1, sc | 0)); const st = BH.SCALES[sc].steps, L = st.length;
    return 12 * (oct + 1) + root + 12 * Math.floor(pad / L) + st[pad % L];
  };
  BH.clamp = (i, v) => Math.max(BH.PARAMS[i].min, Math.min(BH.PARAMS[i].max, v));

  // ---------------- estado (texto, igual que core/basshead_state.h)
  BH.stateWrite = function (banks, presetOf) {
    let s = 'basshead 1\n';
    for (let b = 0; b < BH.NBANKS; b++) s += 'b ' + b + ' ' + (presetOf[b] | 0) + banks[b].map(v => ' ' + Number(v).toFixed(5)).join('') + '\n';
    return s;
  };
  BH.stateRead = function (text) {
    if (!/^basshead/.test(String(text || ''))) return null;
    const banks = [0, 1, 2, 3].map(BH.defaults), presetOf = BH.BANK_PRESET.slice();
    String(text).split('\n').slice(1).forEach(line => {
      const m = /^b (\d+) (\d+)(.*)$/.exec(line.trim()); if (!m) return;
      const b = +m[1]; if (b < 0 || b >= BH.NBANKS) return;
      presetOf[b] = (+m[2]) % BH.PRESETS.length;
      m[3].trim().split(/\s+/).forEach((x, i) => { const v = parseFloat(x); if (i < BH.NP && isFinite(v)) banks[b][i] = BH.clamp(i, v); });
    });
    return { banks, presetOf };
  };
  BH.valueText = function (i, v) {
    const k = Math.max(0, Math.round(v)), P = BH.P;
    if (i === P.model) return BH.MODELS[k % BH.MODELS.length];
    if (i === P.scale) return BH.SCALES[k % BH.SCALES.length].name;
    if (i === P.root) return BH.ROOTS[k % 12];
    if (i === P.oct) return String(k);
    if (i === P.mode) return k ? 'Gate' : 'One shot';
    if (i === P.sattype) return ['Cinta', 'Válvula', 'Fuzz'][k % 3];
    if (i === P.wah) return ['Off', 'Envolvente', 'LFO tempo'][Math.min(2, k)];
    if (i === P.wahrate) return BH.WAHRATES[k % BH.WAHRATES.length];
    if (i === P.level) { const db = v > 1e-4 ? 20 * Math.log10(v / 0.8) : -99; return (db >= 0 ? '+' : '') + db.toFixed(1) + ' dB'; }
    return Math.round(v * 100) + ' %';
  };
})(typeof self !== 'undefined' ? self : globalThis);

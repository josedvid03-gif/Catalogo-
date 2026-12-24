/** El recortador que comparten el editor de fotos y "Arma tu pinta". Solo se usa dentro de un worker. */
import * as ort from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import modelo from './recorte.onnx?url'

let sesion: Promise<ort.InferenceSession> | null = null

/** Lo baja y lo deja listo. Llamarlo antes de tener la foto ahorra espera. */
export function abrirRecortador() {
  sesion ??= (async () => {
    ort.env.wasm.numThreads = 1
    ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href }
    const r = await fetch(modelo)
    if (!r.ok) throw new Error('No se pudo bajar el recortador')
    return ort.InferenceSession.create(await r.arrayBuffer(), { executionProviders: ['wasm'] })
  })().catch((e) => {
    // Sin internet un momento: que el próximo intento vuelva a bajar.
    sesion = null
    throw e
  })
  return sesion
}

/** Qué tan seguro está de que cada punto es la prenda. Recibe la foto en 320×320, de 0 a 255, y devuelve lo mismo de 0 a 1. */
export async function mirar(rgb: Float32Array): Promise<Float32Array> {
  const s = await abrirRecortador()
  const n = rgb.length / 3
  let max = 1
  for (const v of rgb) if (v > max) max = v
  const media = [0.485, 0.456, 0.406]
  const desvio = [0.229, 0.224, 0.225]
  const d = new Float32Array(rgb.length)
  for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) d[q * n + i] = (rgb[i * 3 + q] / max - media[q]) / desvio[q]
  const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', d, [1, 3, 320, 320]) })
  return r[s.outputNames[0]].data as Float32Array
}

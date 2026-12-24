/** Worker del recortador: el trabajo pesado va aparte para no trabar el panel. */
import * as ort from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import modelo from './recorte.onnx?url'
import { recortar, type Foto, type Resultado } from './recorte'

export type Respuesta = { ok: true; r: Resultado } | { ok: false; error: string }

let sesion: Promise<ort.InferenceSession> | null = null
const abrir = () => {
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

const mirar = async (rgb: Float32Array) => {
  const s = await abrir()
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

self.onmessage = async (e: MessageEvent<Foto>) => {
  let respuesta: Respuesta
  try {
    respuesta = { ok: true, r: await recortar(e.data, mirar) }
  } catch (error) {
    respuesta = { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
  self.postMessage(respuesta)
}

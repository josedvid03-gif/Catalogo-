/** Worker del recortador: el trabajo pesado va aparte para no trabar el panel. */
import { mirar } from '../recortador'
import { recortar, type Foto, type Resultado } from './recorte'

export type Respuesta = { ok: true; r: Resultado } | { ok: false; error: string }

self.onmessage = async (e: MessageEvent<Foto>) => {
  let respuesta: Respuesta
  try {
    respuesta = { ok: true, r: await recortar(e.data, mirar) }
  } catch (error) {
    respuesta = { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
  self.postMessage(respuesta)
}

import type { Ajustes, Foto } from './motor'
import type { Lado, Prenda, Puntos } from './moldes'
import type { Estado, Pedido, Respuesta } from './obrero'

export { AJUSTES, type Ajustes, type AvisoFoto, type Marca, type Recuadro } from './motor'
export type { Lado, Prenda, Punto, Puntos } from './moldes'
export type { Estado } from './obrero'

const LADO_MAX = 1600

/** Abre la foto derecha (como la muestra el celular) y a un tamaño cómodo de trabajar. */
export async function leerFoto(archivo: Blob): Promise<Foto> {
  const url = URL.createObjectURL(archivo)
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => {
      throw new Error('No se pudo abrir esa foto. Prueba con un JPG o PNG.')
    })
    const e = Math.min(1, LADO_MAX / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.max(1, Math.round(img.naturalWidth * e))
    const h = Math.max(1, Math.round(img.naturalHeight * e))
    const l = document.createElement('canvas')
    l.width = w
    l.height = h
    const c = l.getContext('2d', { willReadFrequently: true })!
    c.imageSmoothingQuality = 'high'
    c.drawImage(img, 0, 0, w, h)
    return { w, h, px: c.getImageData(0, 0, w, h).data }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export class Maniqui {
  private obrero: Worker
  private n = 0
  private espera = new Map<number, { si: (r: Extract<Respuesta, { ok: true }>) => void; no: (e: Error) => void }>()

  constructor(base: string) {
    this.obrero = new Worker(new URL('./obrero.ts', import.meta.url), { type: 'module' })
    this.obrero.onmessage = (e: MessageEvent<Respuesta>) => {
      const p = this.espera.get(e.data.n)
      this.espera.delete(e.data.n)
      if (e.data.ok) p?.si(e.data)
      else p?.no(new Error(e.data.error))
    }
    this.obrero.onerror = (e) => {
      const error = new Error(e.message || 'Este navegador no pudo abrir el editor')
      for (const p of this.espera.values()) p.no(error)
      this.espera.clear()
    }
    this.pedir({ tipo: 'iniciar', base }).catch(() => undefined)
  }

  private pedir(pedido: Pedido, pasar: Transferable[] = []) {
    const n = ++this.n
    return new Promise<Extract<Respuesta, { ok: true }>>((si, no) => {
      this.espera.set(n, { si, no })
      this.obrero.postMessage({ n, pedido }, pasar)
    })
  }

  private estado = async (p: Pedido, pasar?: Transferable[]): Promise<Estado> => (await this.pedir(p, pasar)).estado!

  abrir = (id: number, foto: Foto, prenda: Prenda, lado: Lado) =>
    this.estado({ tipo: 'abrir', id, foto, prenda, lado }, [foto.px.buffer as ArrayBuffer])
  cambiar = (id: number, prenda: Prenda, lado: Lado, puntos?: Puntos) => this.estado({ tipo: 'cambiar', id, prenda, lado, puntos })
  tocar = (id: number, x: number, y: number) => this.estado({ tipo: 'tocar', id, x, y })
  soltar = (id: number) => void this.pedir({ tipo: 'soltar', id }).catch(() => undefined)

  async armar(id: number, ajustes: Ajustes, manda = id): Promise<ImageData> {
    const r = await this.pedir({ tipo: 'armar', id, ajustes, manda })
    return new ImageData(r.imagen!, r.ancho!, r.alto!)
  }

  cerrar() {
    this.obrero.terminate()
    for (const p of this.espera.values()) p.no(new Error('cerrado'))
    this.espera.clear()
  }
}

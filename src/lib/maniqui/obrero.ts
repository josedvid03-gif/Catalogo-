/** Worker del editor: aquí se hace todo el trabajo pesado para no trabar la pantalla. */
import { abrirRecortador, mirar } from '../recortador'
import { Trabajo, type Ajustes, type AvisoFoto, type Foto, type Marca, type MoldeListo, type Recuadro } from './motor'
import { aByte, labDeRgb } from './imagen'
import { ALTO, ANCHO, moldePara, type Lado, type Molde, type Prenda, type Punto, type Puntos } from './moldes'

export type Pedido =
  | { tipo: 'iniciar'; base: string }
  | { tipo: 'abrir'; id: number; foto: Foto; prenda: Prenda; lado: Lado }
  | { tipo: 'cambiar'; id: number; prenda: Prenda; lado: Lado; puntos?: Puntos }
  | { tipo: 'tocar'; id: number; x: number; y: number }
  /** `manda`: la foto que decide el color de la tela, para que frente y espalda salgan iguales. */
  | { tipo: 'armar'; id: number; ajustes: Ajustes; manda: number }
  | { tipo: 'soltar'; id: number }

export interface Estado {
  puntos: Puntos
  marcas: Marca[]
  /** La marca del cuello que se encontró sola. */
  etiqueta: Recuadro | null
  /** Las esquinas de la etiqueta de cartón que se encontró sola. */
  carton: Punto[] | null
  /** Ese cartón estaba en el piso, al lado de la prenda: se cuelga de la manga. */
  alLado: boolean
  avisos: AvisoFoto[]
  telaOscura: boolean
  piso: boolean
  vista: { w: number; h: number; d: Uint8Array } | null
}

export type Respuesta =
  | { n: number; ok: true; estado?: Estado; imagen?: Uint8ClampedArray<ArrayBuffer>; ancho?: number; alto?: number }
  | { n: number; ok: false; error: string }

let base = '/editor/'
/** Una por cada foto abierta: el frente y la espalda. */
const trabajos = new Map<number, Trabajo>()
const listos = new Map<string, Promise<MoldeListo>>()

async function pixeles(url: string) {
  const r = await fetch(url)
  if (!r.ok) throw new Error('No se pudo bajar un molde')
  const i = await createImageBitmap(await r.blob())
  const l = new OffscreenCanvas(ANCHO, ALTO)
  const c = l.getContext('2d', { willReadFrequently: true })!
  c.drawImage(i, 0, 0, ANCHO, ALTO)
  return c.getImageData(0, 0, ANCHO, ALTO).data
}

const moldeListo = (molde: Molde) => {
  let p = listos.get(molde.archivo)
  if (!p) {
    p = Promise.all([pixeles(`${base}${molde.archivo}.jpg`), pixeles(`${base}${molde.archivo}-silueta.png`)]).then(
      ([px, silueta]) => ({ molde, px, silueta }),
    )
    p.catch(() => listos.delete(molde.archivo))
    listos.set(molde.archivo, p)
  }
  return p
}

const estado = (t: Trabajo): Estado => ({
  puntos: t.puntos,
  marcas: t.marcas,
  etiqueta: t.etiqueta,
  carton: t.carton,
  alLado: !!t.suelto && t.prenda !== 'recorte',
  avisos: t.avisos,
  telaOscura: t.telaOscura,
  piso: !!t.tela.piso,
  vista: t.prenda === 'recorte' ? null : t.vistaMarcas(),
})

const lab = (c: [number, number, number] | null) => (c ? labDeRgb(aByte(c[0]), aByte(c[1]), aByte(c[2])) : [4, 0, 0])

/** Dos fotos de la misma prenda nunca salen con la misma luz: manda el color de una, si se parecen. */
function colorComun(t: Trabajo, manda: Trabajo, aj: Ajustes) {
  const propio = t.colorTela(aj)
  if (t === manda) return propio
  const otro = manda.colorTela(aj)
  const [a, b] = [lab(propio), lab(otro)]
  return aj.hoja || Math.hypot((a[0] - b[0]) * 0.6, a[1] - b[1], a[2] - b[2]) < 14 ? otro : propio
}

async function atender(p: Pedido): Promise<Omit<Extract<Respuesta, { ok: true }>, 'n' | 'ok'>> {
  if (p.tipo === 'iniciar') {
    base = p.base
    await abrirRecortador()
    return {}
  }
  if (p.tipo === 'abrir') {
    const t = await Trabajo.abrir(p.foto, p.prenda, p.lado, mirar)
    trabajos.set(p.id, t)
    return { estado: estado(t) }
  }
  if (p.tipo === 'soltar') {
    trabajos.delete(p.id)
    return {}
  }
  const t = trabajos.get(p.id)
  if (!t) throw new Error('Primero elige una foto')
  if (p.tipo === 'cambiar') {
    t.preparar(p.prenda, p.lado, p.puntos)
    return { estado: estado(t) }
  }
  if (p.tipo === 'tocar') {
    t.tocar(p.x, p.y)
    return { estado: estado(t) }
  }
  let imagen: Uint8ClampedArray
  if (t.prenda === 'recorte') imagen = t.armarRecorte(p.ajustes)
  else {
    const c = colorComun(t, trabajos.get(p.manda) ?? t, p.ajustes)
    imagen = t.armar(await moldeListo(moldePara(t.prenda, t.lado, lab(c)[0] < 24)), p.ajustes, c)
  }
  return { imagen: imagen as Uint8ClampedArray<ArrayBuffer>, ancho: ANCHO, alto: ALTO }
}

// Uno por uno, en orden.
let fila: Promise<unknown> = Promise.resolve()
self.onmessage = (e: MessageEvent<{ n: number; pedido: Pedido }>) => {
  const { n, pedido } = e.data
  fila = fila.then(async () => {
    try {
      const r = await atender(pedido)
      self.postMessage({ n, ok: true, ...r }, { transfer: r.imagen ? [r.imagen.buffer] : [] })
    } catch (error) {
      self.postMessage({ n, ok: false, error: error instanceof Error ? error.message : String(error) })
    }
  })
}

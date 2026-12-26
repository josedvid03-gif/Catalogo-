import { useSyncExternalStore } from 'react'
import { borrarFotos } from '../imagenes'
import { BUCKET, datos, mensajeError, supabase, urlFoto } from '../supabase'
import { A_MANO, esCamuflado, parteDeCategoria, type Parte, type Pinta } from './pinta'
import type { Respuesta } from './obrero'
import { esElOtroLado, type Foto, type Recortada, type Resultado } from './recorte'
import fotosAMano from './recortes-fotos.json'

/** Prendas que se están recortando para "Arma tu pinta": una tras otra, mientras se sigue usando la app. */
export interface TrabajoPinta {
  id: string
  nombre: string
  estado: 'espera' | 'recortando' | 'hecho' | 'error'
  pinta?: Pinta
  error?: string
}
interface Encargo {
  id: string
  nombre: string
  categoria: string | null
  foto: string
  /** Si el equipo ya dijo dónde va. */
  parte?: Parte
}

let trabajos: TrabajoPinta[] = []
const encargos = new Map<string, Encargo>()
const oyentes = new Set<() => void>()
let trabajando = false

function publicar(lista: TrabajoPinta[]) {
  trabajos = lista
  oyentes.forEach((o) => o())
}
const cambiar = (id: string, d: Partial<TrabajoPinta>) => publicar(trabajos.map((t) => (t.id === id ? { ...t, ...d } : t)))

/** En cuántas fotos, después de la principal, se busca la espalda. */
const MIRAR = 3
const otrasFotos = (fotos: string[]) => fotos.slice(1, 1 + MIRAR)
const iguales = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/** Falta el recorte de la foto principal, o cambiaron las otras y hay que volver a buscar la espalda. */
export function faltaRecorte(p: { id: string; nombre: string; categoria: string | null; fotos: string[]; pinta?: Pinta | null }) {
  const foto = p.fotos[0]
  if (!foto) return false
  if (p.pinta?.estado === 'fuera') return false
  if (p.pinta && p.pinta.foto !== foto) return true
  if (p.pinta?.estado === 'no') return false
  const deAntes = !p.pinta || p.pinta.ruta?.startsWith('/')
  if (deAntes && A_MANO[p.id])
    return !iguales(p.fotos.slice(0, 1 + MIRAR).map((f) => f.split('/').pop()!), (fotosAMano as Record<string, string[]>)[p.id])
  if (p.pinta) return !iguales(p.pinta.otras ?? [], otrasFotos(p.fotos)) || !p.pinta.medida
  return parteDeCategoria(p.categoria, p.nombre) !== 'ninguna'
}

async function leer(ruta: string): Promise<Foto> {
  const r = await fetch(urlFoto(ruta))
  if (!r.ok) throw new Error('No se pudo abrir la foto')
  const url = URL.createObjectURL(await r.blob())
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const e = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.round(img.naturalWidth * e)
    const h = Math.round(img.naturalHeight * e)
    const l = document.createElement('canvas')
    l.width = w
    l.height = h
    const c = l.getContext('2d', { willReadFrequently: true })!
    c.drawImage(img, 0, 0, w, h)
    return { w, h, px: c.getImageData(0, 0, w, h).data }
  } finally {
    URL.revokeObjectURL(url)
  }
}

let obrero: Worker | null = null
function recortar(foto: Foto): Promise<Resultado> {
  obrero ??= new Worker(new URL('./obrero.ts', import.meta.url), { type: 'module' })
  const w = obrero
  return new Promise<Resultado>((si, no) => {
    const fin = (error: string) => {
      clearTimeout(reloj)
      // Si se dañó, el próximo intento empieza con uno nuevo.
      w.terminate()
      obrero = null
      no(new Error(error))
    }
    const reloj = setTimeout(() => fin('Se demoró demasiado'), 120_000)
    w.onerror = () => fin('Este celular no pudo recortar la foto')
    w.onmessage = (e: MessageEvent<Respuesta>) => {
      if (!e.data.ok) return fin(e.data.error)
      clearTimeout(reloj)
      si(e.data.r)
    }
    w.postMessage(foto, [foto.px.buffer])
  })
}

async function subir(id: string, nombre: 'pinta' | 'espalda', { w, h, px }: Foto): Promise<string> {
  const l = document.createElement('canvas')
  l.width = w
  l.height = h
  l.getContext('2d')!.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0)
  // Safari no sabe crear WebP y entrega un PNG.
  const blob = await new Promise<Blob | null>((ok) => l.toBlob(ok, 'image/webp', 0.84))
  if (!blob) throw new Error('No se pudo guardar el recorte')
  const ruta = `${id}/${nombre}-${Date.now()}.${blob.type === 'image/webp' ? 'webp' : 'png'}`
  const { error } = await supabase.storage.from(BUCKET).upload(ruta, blob, { contentType: blob.type, cacheControl: '31536000' })
  if (error) throw error
  return ruta
}

/** Guarda cómo va la prenda en la ruleta y borra el recorte que ya no se usa. */
export async function guardarPinta(id: string, pinta: Pinta, antes?: Pinta | null) {
  datos(await supabase.from('productos').update({ pinta }).eq('id', id))
  const sobran = archivosDe(antes).filter((r) => !archivosDe(pinta).includes(r))
  if (sobran.length) await borrarFotos(sobran).catch(() => undefined)
}

/** Los recortes que la app guardó de una prenda (los que vienen con la página no se borran). */
export const archivosDe = (pinta?: Pinta | null) =>
  [pinta?.ruta, pinta?.espalda?.ruta].filter((r): r is string => !!r && !r.startsWith('/'))

/** Busca, entre las demás fotos, la de la prenda por detrás. */
async function buscarEspalda(id: string, frente: Recortada, otras: string[]): Promise<Pinta['espalda']> {
  for (const foto of otras) {
    const r = await recortar(await leer(foto))
    if (r && esElOtroLado(frente, r)) return { foto, ruta: await subir(id, 'espalda', r), medida: r.medida }
  }
  return undefined
}

async function hacer(e: Encargo): Promise<Pinta | null> {
  const fila = async () =>
    datos(await supabase.from('productos').select('fotos, pinta').eq('id', e.id).single()) as {
      fotos: string[]
      pinta: Pinta | null
    }
  // También sirve para saber, antes de bajar nada, si la base de datos ya tiene la actualización 18.
  const antes = await fila()
  if (antes.fotos[0] !== e.foto) return null
  const r = await recortar(await leer(e.foto))
  const pinta: Pinta = { foto: e.foto, estado: 'no' }
  if (r) {
    const deCategoria = parteDeCategoria(e.categoria, e.nombre)
    pinta.estado = r.revisar ? 'revisar' : 'lista'
    // La categoría manda; si no dice, el lado que tenía con la foto anterior o la forma del recorte.
    pinta.parte = e.parte ?? (deCategoria === 'arriba' || deCategoria === 'abajo' ? deCategoria : (antes.pinta?.parte ?? r.parte))
    pinta.color = esCamuflado(`${e.nombre} ${e.categoria ?? ''}`) ? 'Camuflado' : r.color
    // Misma foto principal: se respeta lo que el equipo ya había aprobado o cambiado de lado.
    if (antes.pinta?.foto === e.foto && antes.pinta.estado === 'lista') {
      pinta.estado = 'lista'
      pinta.parte = e.parte ?? antes.pinta.parte ?? pinta.parte
    }
    pinta.medida = r.medida
    pinta.ruta = await subir(e.id, 'pinta', r)
    pinta.otras = otrasFotos(antes.fotos)
    // Sin la espalda la prenda igual cuelga: solo que no se voltea.
    pinta.espalda = await buscarEspalda(e.id, r, pinta.otras).catch(() => undefined)
  }
  const ahora = await fila().catch(() => null)
  // Mientras tanto cambiaron la foto principal o borraron la prenda: este recorte ya no sirve.
  if (ahora?.fotos[0] !== e.foto) {
    if (pinta.ruta) await borrarFotos(archivosDe(pinta)).catch(() => undefined)
    return null
  }
  // Con la misma foto principal, los círculos de los detalles siguen en su punto.
  if (ahora.pinta?.foto === e.foto && ahora.pinta.detalles) pinta.detalles = ahora.pinta.detalles
  await guardarPinta(e.id, pinta, ahora.pinta)
  return pinta
}

async function procesar() {
  if (trabajando) return
  trabajando = true
  try {
    for (;;) {
      const t = trabajos.find((x) => x.estado === 'espera')
      const e = t && encargos.get(t.id)
      if (!t || !e) break
      encargos.delete(t.id)
      cambiar(t.id, { estado: 'recortando' })
      let fin: Partial<TrabajoPinta> | null
      try {
        const pinta = await hacer(e)
        fin = pinta && { estado: 'hecho', pinta }
      } catch (error) {
        fin = { estado: 'error', error: mensajeError(error) }
      }
      // Si la volvieron a encargar mientras tanto, sigue en la fila con la foto nueva.
      if (encargos.has(t.id)) cambiar(t.id, { estado: 'espera' })
      else if (fin) cambiar(t.id, fin)
      else publicar(trabajos.filter((x) => x.id !== t.id))
    }
  } finally {
    trabajando = false
    // Ya no hay más: se libera la memoria del celular.
    obrero?.terminate()
    obrero = null
  }
}

export function encolarPinta(e: Encargo) {
  encargos.set(e.id, e)
  const ya = trabajos.find((t) => t.id === e.id)
  if (ya?.estado !== 'recortando')
    publicar([...trabajos.filter((t) => t.id !== e.id), { id: e.id, nombre: e.nombre, estado: 'espera' }])
  void procesar()
}

/** Las que quedaron sin recortar, por ejemplo porque se cerró la app antes de terminar. */
export function encolarPendientes(
  lista: (Parameters<typeof faltaRecorte>[0] & { activo: boolean; publicado: boolean; disponible: number })[],
) {
  for (const p of lista) {
    // Sin la actualización 18 la columna no llega.
    if (!('pinta' in p) || !p.activo || !p.publicado || p.disponible <= 0 || !faltaRecorte(p)) continue
    if (!trabajos.some((t) => t.id === p.id))
      encolarPinta({ id: p.id, nombre: p.nombre, categoria: p.categoria, foto: p.fotos[0] })
  }
}

export const olvidarPinta = (id: string) => publicar(trabajos.filter((t) => t.id !== id))

export function useColaPintas(): TrabajoPinta[] {
  return useSyncExternalStore(
    (o) => {
      oyentes.add(o)
      return () => oyentes.delete(o)
    },
    () => trabajos,
  )
}

import { createClient } from '@supabase/supabase-js'
import { AJUSTES_BASE, TAMANOS_BASE, type Ajustes, type Bloqueos, type Tamano } from './reglas'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configurado = Boolean(url && key)
export const supabase = createClient(url || 'http://localhost', key || 'sin-configurar')

export function urlPublica(ruta: string | null): string | null {
  if (!ruta) return null
  if (/^https?:\/\//.test(ruta) || ruta.startsWith('/')) return ruta
  return supabase.storage.from('publico').getPublicUrl(ruta).data.publicUrl
}

/** Mensaje legible de un error de Supabase o del navegador. */
export function mensajeError(e: unknown): string {
  if (!e) return 'Ocurrió un error. Intenta de nuevo'
  if (typeof e === 'string') return e
  const err = e as { message?: string; code?: string }
  if (err.message?.includes('Failed to fetch') || err.message?.includes('NetworkError')) {
    return 'Sin conexión a internet. Revisa tu señal e intenta de nuevo'
  }
  if (err.code === 'PGRST202' || err.code === '42883' || err.code === 'PGRST205') {
    return 'Falta preparar la base de datos (ver README: schema.sql)'
  }
  return err.message || 'Ocurrió un error. Intenta de nuevo'
}

export interface InfoPublica {
  ajustes: Ajustes
  tamanos: Tamano[]
  /** Días sin cupo o cerrados: se ven pero no se pueden elegir. */
  bloqueos: Bloqueos
  /** Días a los que les quedan pocos cupos (1 a 3). */
  cupos: Record<string, number>
  /** El tamaño (personas) que más se pide, si ya hay datos. */
  masPedido: number | null
  /** Diferencia entre la hora del servidor y la del celular (ms). */
  desfase: number
}

export async function cargarInfoPublica(): Promise<InfoPublica> {
  if (!configurado) return { ajustes: AJUSTES_BASE, tamanos: TAMANOS_BASE, bloqueos: {}, cupos: {}, masPedido: null, desfase: 0 }
  const antes = Date.now()
  const { data, error } = await supabase.rpc('info_publica')
  if (error) throw error
  const d = data as { ahora: string; ajustes: Partial<Ajustes> | null; tamanos: Tamano[]; bloqueos?: Bloqueos; cupos?: Record<string, number> | null; mas_pedido?: number | null }
  const ida = (Date.now() - antes) / 2
  return {
    // Si la base de datos todavía no tiene el abono, se cobra todo (como antes).
    ajustes: { ...AJUSTES_BASE, abono: 0, ...(d.ajustes ?? {}) },
    tamanos: d.tamanos,
    bloqueos: d.bloqueos ?? {},
    cupos: d.cupos ?? {},
    masPedido: d.mas_pedido ?? null,
    desfase: Math.round(Date.parse(d.ahora) + ida - Date.now()),
  }
}

export interface PedidoCreado {
  id: string
  numero: number
  creado: string
  entrega: string
  personas: number
  precio_lechona: number
  lata_nombre: string | null
  lata_precio: number
  envio: number
  total: number
  vigente_hasta: string
  lat: number | null
  lng: number | null
  /** Código del enlace de seguimiento (los pedidos de antes de la fase 4 no lo traen). */
  codigo?: string
  /** Lo que pagó al pedir (abono o todo). Sin el dato: pagó todo. */
  abono?: number
}

/** Achica las fotos grandes del celular antes de subirlas (el PDF va tal cual). */
async function prepararArchivo(f: File): Promise<{ blob: Blob; ext: string; tipo: string }> {
  const ext = (f.name.split('.').pop() || '').toLowerCase()
  if (f.type === 'application/pdf' || ext === 'pdf') return { blob: f, ext: 'pdf', tipo: 'application/pdf' }
  try {
    const bmp = await createImageBitmap(f)
    const escala = Math.min(1, 1800 / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * escala)
    canvas.height = Math.round(bmp.height * escala)
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85))
    if (blob) return { blob, ext: 'jpg', tipo: 'image/jpeg' }
  } catch {
    // Formato que el navegador no sabe abrir (p. ej. HEIC): se sube el original.
  }
  const conocida = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'].includes(ext) ? ext : 'jpg'
  return { blob: f, ext: conocida, tipo: f.type || 'image/jpeg' }
}

export async function subirComprobante(f: File): Promise<string> {
  const { blob, ext, tipo } = await prepararArchivo(f)
  if (blob.size > 10 * 1024 * 1024) throw new Error('El comprobante pesa más de 10 MB. Toma una captura de pantalla')
  const ruta = `pedidos/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from('comprobantes').upload(ruta, blob, { contentType: tipo, upsert: false })
  if (error) throw error
  return ruta
}

export async function crearPedido(p: Record<string, unknown>): Promise<PedidoCreado> {
  if (!configurado) throw new Error('La página aún no está conectada a la base de datos (falta configurar Supabase)')
  const { data, error } = await supabase.rpc('crear_pedido', { p })
  if (error) throw error
  return data as PedidoCreado
}

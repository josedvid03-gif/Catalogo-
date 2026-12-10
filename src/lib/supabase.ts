import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configurado = Boolean(url && key)

export const supabase = createClient(url || 'http://localhost', key || 'sin-configurar')

export const BUCKET = 'productos'

export function urlFoto(ruta: string): string {
  // Archivos que vienen con la página (ej. '/video/portada.mp4') o enlaces completos.
  if (ruta.startsWith('/') || /^https?:\/\//.test(ruta)) return ruta
  return supabase.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl
}

/** Anchos que Vercel tiene permitidos para achicar fotos (iguales a "images.sizes" en vercel.json). */
const ANCHOS = [256, 384, 640, 1080, 1600] as const
type Ancho = (typeof ANCHOS)[number]
/** Solo en la página publicada (Vercel); en el computador de pruebas no existe el servicio. */
const optimizar =
  typeof location !== 'undefined' && /(^|\.)almafuerte\.co$|\.vercel\.app$/.test(location.hostname)
const ORIGEN_FOTOS = url ? `${url.replace(/\/$/, '')}/storage/v1/object/public/` : null

/** La foto en un ancho dado y en formato liviano (WebP/AVIF), servida por Vercel. */
export function urlFotoAncho(ruta: string, ancho: Ancho): string {
  const original = urlFoto(ruta)
  if (!optimizar || !ORIGEN_FOTOS || !original.startsWith(ORIGEN_FOTOS)) return original
  return `/_vercel/image?url=${encodeURIComponent(original)}&w=${ancho}&q=75`
}

/** src + srcSet + sizes para un <img>: el navegador baja solo el tamaño que necesita. */
export function fotoResponsive(ruta: string, sizes: string, anchos: readonly Ancho[] = [384, 640, 1080]) {
  const src = urlFotoAncho(ruta, anchos[Math.min(1, anchos.length - 1)])
  if (src === urlFoto(ruta)) return { src }
  return { src, srcSet: anchos.map((a) => `${urlFotoAncho(ruta, a)} ${a}w`).join(', '), sizes }
}

/** Si Vercel no pudiera entregar una foto achicada, se carga la original. */
export function respaldoFotos() {
  document.addEventListener(
    'error',
    (e) => {
      const img = e.target
      if (!(img instanceof HTMLImageElement) || !img.currentSrc.includes('/_vercel/image')) return
      const original = new URL(img.currentSrc, location.href).searchParams.get('url')
      if (!original) return
      img.removeAttribute('srcset')
      img.removeAttribute('sizes')
      img.src = original
    },
    true,
  )
}

/** Convierte errores de Supabase/Postgres en un mensaje legible. */
export function mensajeError(e: unknown): string {
  if (!e) return 'Error desconocido'
  if (typeof e === 'string') return e
  const err = e as { message?: string; code?: string }
  if (err.code === '23505') return 'Ya existe un registro igual (revisa tallas/colores repetidos)'
  if (err.code === '23514' && err.message?.includes('metodo_pago')) {
    return 'Para usar Nequi como método de pago falta la actualización 03 de la base de datos (ver README)'
  }
  if (err.code === 'PGRST205' || err.code === '42P01' || err.code === 'PGRST204' || err.code === '42703') {
    return 'Falta actualizar la base de datos: en Supabase → SQL Editor ejecuta el archivo de supabase/actualizaciones (ver README)'
  }
  if (err.message?.includes('Failed to fetch')) return 'Sin conexión a internet. Intenta de nuevo'
  return err.message || 'Error desconocido'
}

/** Lanza el error de una respuesta de Supabase o devuelve sus datos. */
export function datos<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw res.error
  return res.data as T
}

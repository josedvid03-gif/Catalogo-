import { useSyncExternalStore } from 'react'
import { crearVideoEstado, type DatosEstado, type Pedido, type Plantilla } from './estado'

/** Un video de la fila: se crean uno tras otro mientras se sigue usando la app. */
export interface TrabajoVideo {
  id: string
  nombre: string
  foto: string | null
  estado: 'espera' | 'creando' | 'listo' | 'error'
  avance: number
  archivo?: File
  error?: string
}

interface Encargo {
  id: string
  nombre: string
  foto: string | null
  fotos: DatosEstado[]
  plantilla: Plantilla
  pedido: Pedido
  segundos: number
}

let trabajos: TrabajoVideo[] = []
const encargos = new Map<string, Encargo>()
const oyentes = new Set<() => void>()
let trabajando = false

function cambiar(id: string, datos: Partial<TrabajoVideo>) {
  trabajos = trabajos.map((t) => (t.id === id ? { ...t, ...datos } : t))
  oyentes.forEach((o) => o())
}
function publicar(lista: TrabajoVideo[]) {
  trabajos = lista
  oyentes.forEach((o) => o())
}

/** Avisa al terminar si la app no está a la vista (solo si ya diste permiso de notificaciones). */
async function avisarListos(n: number) {
  try {
    if (!document.hidden || typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    const reg = await navigator.serviceWorker?.ready
    const titulo = n === 1 ? 'Tu video está listo' : `Tus ${n} videos están listos`
    if (reg) await reg.showNotification(titulo, { body: 'Entra para compartirlos en tus estados', tag: 'videos-listos', data: { url: '/productos/estado', sinRecargar: true } })
    else new Notification(titulo)
  } catch {
    /* sin notificaciones: igual quedan en la lista */
  }
}

async function procesar() {
  if (trabajando) return
  trabajando = true
  let hechos = 0
  try {
    for (;;) {
      const t = trabajos.find((x) => x.estado === 'espera')
      if (!t) break
      const e = encargos.get(t.id)
      if (!e) {
        cambiar(t.id, { estado: 'error', error: 'Se perdió el encargo' })
        continue
      }
      cambiar(t.id, { estado: 'creando', avance: 0 })
      let ultimo = 0
      try {
        const archivo = await crearVideoEstado([e.fotos], e.plantilla, e.pedido, e.segundos, (a) => {
          // Pocas actualizaciones para no frenar la creación.
          if (a - ultimo >= 0.02 || a === 1) {
            ultimo = a
            cambiar(t.id, { avance: a })
          }
        })
        // Si mientras tanto lo quitaron de la lista, se descarta.
        if (!trabajos.some((x) => x.id === t.id)) continue
        cambiar(t.id, { estado: 'listo', avance: 1, archivo })
        hechos++
      } catch (err) {
        cambiar(t.id, { estado: 'error', error: err instanceof Error ? err.message : 'No se pudo crear el video' })
      } finally {
        encargos.delete(t.id)
      }
    }
  } finally {
    trabajando = false
  }
  if (hechos > 0) void avisarListos(trabajos.filter((x) => x.estado === 'listo').length)
}

/** Agrega videos a la fila (uno por prenda) y empieza si no estaba creando. */
export function encolarVideos(lista: Omit<Encargo, 'id'>[]) {
  const nuevos = lista.map((x) => ({ ...x, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` }))
  for (const n of nuevos) encargos.set(n.id, n)
  publicar([
    ...trabajos,
    ...nuevos.map<TrabajoVideo>((n) => ({ id: n.id, nombre: n.nombre, foto: n.foto, estado: 'espera', avance: 0 })),
  ])
  void procesar()
}

/** Quita un video de la lista (si está en espera, ya no se crea). */
export function quitarVideo(id: string) {
  encargos.delete(id)
  publicar(trabajos.filter((t) => t.id !== id))
}

/** Limpia los terminados (listos o con error). */
export function limpiarTerminados() {
  publicar(trabajos.filter((t) => t.estado === 'espera' || t.estado === 'creando'))
}

/** La fila de videos, para mostrarla en cualquier pantalla. */
export function useColaVideos(): TrabajoVideo[] {
  return useSyncExternalStore(
    (o) => {
      oyentes.add(o)
      return () => oyentes.delete(o)
    },
    () => trabajos,
  )
}

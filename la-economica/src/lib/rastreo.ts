/**
 * Ubicación en vivo de los conductores: cuándo mandarla, cómo decir hace
 * cuánto se vio y qué decirle al cliente. Sin dependencias, para probarlo
 * solo (npm test).
 */
import { distanciaKm, textoDistancia } from './rutas.ts'
import type { Punto } from './ubicacion.ts'

export interface Fix extends Punto {
  /** Cuándo se mandó (ms). */
  t: number
}

/** Cada cuánto se manda aunque el conductor esté quieto (para que se vea "hace 1 min" y no "sin señal"). */
export const LATIDO_MS = 25_000
/** Si se movió harto, se manda antes, pero nunca más seguido que esto. */
const MINIMO_MS = 8_000
const MOVIDO_KM = 0.08

/** ¿Toca mandar esta posición? Sí si nunca se ha mandado, si pasó el latido o si se movió más de 80 m. */
export function debeEnviar(ultimo: Fix | null, nuevo: Punto, ahora: number): boolean {
  if (!ultimo) return true
  const pasado = ahora - ultimo.t
  if (pasado >= LATIDO_MS) return true
  return pasado >= MINIMO_MS && distanciaKm(ultimo, nuevo) >= MOVIDO_KM
}

/** Se considera "en vivo" si se vio hace menos de 10 minutos. */
export const EN_VIVO_MS = 10 * 60_000

/** "hace un momento", "hace 3 min", "hace 1 h 5 min" */
export function textoHace(ms: number): string {
  const min = Math.floor(Math.max(0, ms) / 60_000)
  if (min < 1) return 'hace un momento'
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  return `hace ${h} h${min % 60 ? ` ${min % 60} min` : ''}`
}

/** Lo que ve el cliente cuando su lechona va en camino. */
export function textoCercania(conductor: string | null, km: number | null, paradasAntes: number | null): { titulo: string; detalle: string | null } {
  const quien = conductor || 'El conductor'
  const titulo =
    km == null
      ? `${quien} va con tu lechona`
      : km < 0.3
        ? `¡${quien} está llegando! 🎉`
        : `${quien} está a ${textoDistancia(km)} de tu casa`
  const detalle =
    paradasAntes == null
      ? null
      : paradasAntes === 0
        ? 'Tu entrega es la siguiente.'
        : `Tiene ${paradasAntes} ${paradasAntes === 1 ? 'entrega' : 'entregas'} antes de la tuya.`
  return { titulo, detalle }
}

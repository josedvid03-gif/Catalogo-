/**
 * Página de seguimiento del cliente (/seguimiento/<codigo>): en qué va su pedido.
 * Sin dependencias, para probarla sola (npm test).
 */

export type EstadoSeguimiento = 'nuevo' | 'confirmado' | 'preparando' | 'en_camino' | 'entregado' | 'cancelado'

export interface DatosSeguimiento {
  ahora: string
  numero: number
  estado: EstadoSeguimiento
  creado: string
  entrega: string
  entregado_at: string | null
  personas: number
  lata_nombre: string | null
  total: number
  /** Lo que pagó al pedir (sin el dato: todo). */
  abono?: number
  saldo_pagado?: boolean
  direccion: string
  barrio: string | null
  nombre: string
  conductor: string | null
  /** En camino: a cuántos km va el conductor (si su página mandó la ubicación hace poco). */
  conductor_km?: number | null
  conductor_visto?: string | null
  /** En camino: cuántas entregas tiene el conductor antes de esta. */
  paradas_antes?: number | null
  negocio: string
  whatsapp_negocio: string | null
}

export type ClavePaso = 'pago' | 'horno' | 'camino' | 'entregada'

export interface PasoSeguimiento {
  clave: ClavePaso
  titulo: string
  estado: 'hecho' | 'actual' | 'pendiente'
}

const PASOS: [ClavePaso, string][] = [
  ['pago', 'Pago'],
  ['horno', 'Horno'],
  ['camino', 'En camino'],
  ['entregada', 'Entregada'],
]

/** Cuántos pasos ya terminaron en cada estado y si el siguiente está en curso. */
const AVANCE: Record<EstadoSeguimiento, [hechos: number, enCurso: boolean]> = {
  nuevo: [0, true],
  confirmado: [1, false],
  preparando: [1, true],
  en_camino: [2, true],
  entregado: [4, false],
  cancelado: [0, false],
}

/** Los 4 pasos del pedido, marcando cuáles ya pasaron y en cuál va. Cancelado: ninguno. */
export function pasosSeguimiento(estado: EstadoSeguimiento): PasoSeguimiento[] {
  const [hechos, enCurso] = AVANCE[estado]
  return PASOS.map(([clave, titulo], j) => ({
    clave,
    titulo,
    estado: j < hechos ? 'hecho' : j === hechos && enCurso ? 'actual' : 'pendiente',
  }))
}

/**
 * Qué tan avanzado se dibuja el paso en curso (0 a 1): en el horno, según lo
 * que falta para la entrega; en camino, según a cuántos km va el conductor.
 * Es un dibujo aproximado: el dato exacto va en el texto.
 */
export function avanceDibujo(d: Pick<DatosSeguimiento, 'estado' | 'ahora' | 'entrega' | 'conductor_km'>): number {
  const limitar = (v: number) => Math.min(0.94, Math.max(0.08, v))
  if (d.estado === 'preparando') return limitar(1 - (Date.parse(d.entrega) - Date.parse(d.ahora)) / (14 * 3_600_000))
  if (d.estado === 'en_camino') return d.conductor_km == null ? 0.5 : limitar(1 - Number(d.conductor_km) / 12)
  return 0
}

/** Frase grande de arriba y la explicación, según el estado. */
export function mensajeSeguimiento(d: Pick<DatosSeguimiento, 'estado' | 'nombre' | 'conductor'>): {
  titulo: string
  detalle: string
} {
  const n = d.nombre || 'Hola'
  switch (d.estado) {
    case 'nuevo':
      return {
        titulo: `${n}, recibimos tu pedido`,
        detalle: 'Estamos revisando tu comprobante de pago. Te confirmamos por WhatsApp en un momento.',
      }
    case 'confirmado':
      return {
        titulo: '¡Tu pago está confirmado!',
        detalle: 'Tu lechona quedó agendada. La empezamos a preparar con tiempo para que llegue a la hora.',
      }
    case 'preparando':
      return {
        titulo: 'Estamos preparando tu lechona',
        detalle: 'Ya está en el horno. Cuando salga para tu casa te avisamos.',
      }
    case 'en_camino':
      return {
        titulo: '¡Tu lechona va en camino!',
        detalle: d.conductor
          ? `${d.conductor} la lleva. Ten a la mano a quien la va a recibir.`
          : 'Ten a la mano a quien la va a recibir.',
      }
    case 'entregado':
      return { titulo: '¡Entregada! Buen provecho', detalle: 'Gracias por tu compra. Esperamos que la disfruten.' }
    case 'cancelado':
      return {
        titulo: 'Este pedido fue cancelado',
        detalle: 'Si tienes dudas o quieres reprogramarlo, escríbenos por WhatsApp.',
      }
  }
}

/** Enlace que se comparte con el cliente. */
export function enlaceSeguimiento(codigo: string, origen: string): string {
  return `${origen.replace(/\/+$/, '')}/seguimiento/${codigo}`
}

/** Un código válido: 32 o más letras hex (lo que genera la base de datos). */
export function codigoValido(codigo: string | undefined | null): codigo is string {
  return typeof codigo === 'string' && /^[0-9a-f]{32,64}$/.test(codigo)
}

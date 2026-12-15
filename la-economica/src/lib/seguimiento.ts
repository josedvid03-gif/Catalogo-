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

export interface PasoSeguimiento {
  clave: Exclude<EstadoSeguimiento, 'cancelado'>
  titulo: string
  estado: 'hecho' | 'actual' | 'pendiente'
}

const ORDEN: PasoSeguimiento['clave'][] = ['nuevo', 'confirmado', 'preparando', 'en_camino', 'entregado']

const TITULO: Record<PasoSeguimiento['clave'], string> = {
  nuevo: 'Pedido recibido',
  confirmado: 'Pago confirmado',
  preparando: 'Preparando tu lechona',
  en_camino: 'Va en camino',
  entregado: 'Entregado',
}

/** Los 5 pasos del pedido, marcando cuáles ya pasaron y en cuál va. Cancelado: ninguno. */
export function pasosSeguimiento(estado: EstadoSeguimiento): PasoSeguimiento[] {
  const i = estado === 'cancelado' ? -1 : ORDEN.indexOf(estado)
  return ORDEN.map((clave, j) => ({
    clave,
    titulo: TITULO[clave],
    // "Entregado" es el final: cuando llega ahí ya está hecho, no "en curso".
    estado: j < i || (j === i && clave === 'entregado') ? 'hecho' : j === i ? 'actual' : 'pendiente',
  }))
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

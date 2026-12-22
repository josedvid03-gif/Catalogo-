/**
 * Mensajes de WhatsApp para los clientes, según cómo va su pedido.
 * Por ahora el administrador los envía a mano desde el panel (pantalla Hoy);
 * más adelante esta misma lista se puede mandar sola con la API de WhatsApp de Meta.
 * Sin dependencias, para probarla sola (npm test).
 */
import { cop, fechaHoraLarga, saldoPendiente } from './reglas.ts'
import { codigoValido, enlaceSeguimiento } from './seguimiento.ts'
import { INSTAGRAM } from './redes.ts'

export type TipoAviso = 'confirmado' | 'recordatorio' | 'en_camino' | 'entregado' | 'cancelado'

/** "recibido" ya no se manda (la página se lo dice al cliente al pedir); queda en el historial de antes. */
export const NOMBRE_AVISO: Record<TipoAviso | 'recibido', string> = {
  recibido: 'Pedido recibido',
  confirmado: 'Pago confirmado',
  recordatorio: 'Recordatorio del día antes',
  en_camino: 'Va en camino',
  entregado: 'Gracias por tu compra',
  cancelado: 'Pedido cancelado',
}

export interface PedidoAviso {
  id: string
  numero: number
  created_at: string
  cliente_nombre: string
  cliente_celular: string
  direccion: string
  barrio: string | null
  entrega: string
  personas: number
  total: number
  estado: 'nuevo' | 'confirmado' | 'preparando' | 'en_camino' | 'entregado' | 'cancelado'
  /** Código del enlace de seguimiento del cliente. */
  codigo?: string | null
  /** Lo que pagó al pedir; sin el dato, pagó todo. */
  abono?: number | null
  saldo_pagado_at?: string | null
}

export interface AvisoEnviado {
  pedido_id: string
  tipo: TipoAviso | 'recibido'
  enviado_at: string
  enviado_por: string | null
  omitido: boolean
}

export interface Aviso {
  pedido: PedidoAviso
  tipo: TipoAviso
  texto: string
}

const H = 3_600_000

/** El mensaje que toca según el estado del pedido (solo el más reciente). */
const POR_ESTADO: Record<PedidoAviso['estado'], TipoAviso | null> = {
  nuevo: null, // falta revisar el pago: el botón "Pago OK y avisar" confirma y avisa de una vez
  confirmado: 'confirmado',
  preparando: 'confirmado',
  en_camino: 'en_camino',
  entregado: 'entregado',
  cancelado: 'cancelado',
}

/** Los mensajes que llevan el enlace para que el cliente vea cómo va su pedido. */
const CON_ENLACE: TipoAviso[] = ['confirmado', 'recordatorio', 'en_camino']

export function textoAviso(tipo: TipoAviso, p: PedidoAviso, negocio: string, origen = ''): string {
  const base = textoBase(tipo, p, negocio)
  if (tipo === 'entregado') return origen ? `${base}\n\nPara tu próxima celebración, pide aquí: ${origen}/` : base
  if (!origen || !codigoValido(p.codigo) || !CON_ENLACE.includes(tipo)) return base
  return `${base}\n\nMira cómo va tu pedido aquí: ${enlaceSeguimiento(p.codigo, origen)}`
}

function textoBase(tipo: TipoAviso, p: PedidoAviso, negocio: string): string {
  const nombre = p.cliente_nombre.trim().split(/\s+/)[0]
  const fecha = fechaHoraLarga(Date.parse(p.entrega))
  const lugar = [p.direccion, p.barrio].filter(Boolean).join(', ')
  const saldo = saldoPendiente(p)
  switch (tipo) {
    // Es el primer mensaje que recibe el cliente: dice de quién es y cuál pedido.
    case 'confirmado':
      // Pedido agregado a mano sin abono: no se le confirma un pago que no hizo.
      if (saldo > 0 && !p.abono) {
        return (
          `¡Hola ${nombre}! 👋 Somos ${negocio}, por tu pedido N.° ${p.numero}. ✅ Tu lechona para ${p.personas} personas ` +
          `queda agendada para el ${fecha} en ${lugar}. El total de ${cop(saldo)} lo pagas al recibir, en efectivo o por Nequi. ` +
          `Si necesitas cambiar algo, escríbenos por aquí.`
        )
      }
      if (saldo > 0) {
        return (
          `¡Hola ${nombre}! 👋 Somos ${negocio}, por tu pedido N.° ${p.numero}. ✅ Confirmamos tu abono de ${cop(p.abono ?? 0)}. Tu lechona para ${p.personas} personas ` +
          `queda agendada para el ${fecha} en ${lugar}. El saldo de ${cop(saldo)} lo pagas al recibir, en efectivo o por Nequi. ` +
          `Si necesitas cambiar algo, escríbenos por aquí.`
        )
      }
      return (
        `¡Hola ${nombre}! 👋 Somos ${negocio}, por tu pedido N.° ${p.numero}. ✅ Confirmamos tu pago de ${cop(p.total)}. Tu lechona para ${p.personas} personas ` +
        `queda agendada para el ${fecha} en ${lugar}. Si necesitas cambiar algo, escríbenos por aquí.`
      )
    case 'recordatorio':
      return (
        `Hola ${nombre}, te recordamos que tu lechona para ${p.personas} personas llega el ${fecha} a ${lugar}. ` +
        `¿Habrá alguien para recibirla? 🐷` +
        (saldo > 0 ? ` Ten listo el saldo de ${cop(saldo)} (efectivo o Nequi).` : '')
      )
    case 'en_camino':
      return (
        `¡${nombre}, tu lechona va en camino! 🚗 Llega en un rato a ${lugar}. Ten a la mano a quien la va a recibir.` +
        (saldo > 0 ? ` Recuerda tener listo el saldo de ${cop(saldo)} (efectivo o Nequi).` : '')
      )
    case 'entregado':
      return (
        `¡Gracias por tu pedido, ${nombre}! 🙏 Esperamos que hayan disfrutado la lechona. ` +
        `¿Nos cuentas qué tal les pareció? Tu opinión nos ayuda mucho. ` +
        `Y si subes una foto, etiquétanos en Instagram @${INSTAGRAM} 📸🐷`
      )
    case 'cancelado':
      return `Hola ${nombre}, tu pedido N.° ${p.numero} quedó cancelado. Si tienes dudas o quieres reprogramarlo, escríbenos por aquí.`
  }
}

/** El pago no aparece: se le pide otra vez, sin cambiar nada del pedido. */
export function textoSinPago(p: Pick<PedidoAviso, 'cliente_nombre' | 'numero' | 'abono' | 'total'>, negocio: string): string {
  return (
    `Hola ${p.cliente_nombre.trim().split(/\s+/)[0]}, somos ${negocio}. Revisamos y todavía no nos aparece el pago de ` +
    `${cop(p.abono ?? p.total)} de tu pedido N.° ${p.numero}. ¿Nos envías otra vez el comprobante, por favor?`
  )
}

/** "Voy en camino", mandado por el conductor desde su celular al salir (el cliente no conoce ese número: se presenta). */
export function textoSalida(
  conductor: string,
  p: { cliente_nombre: string; direccion: string; barrio: string | null; saldo: number; codigo?: string | null },
  negocio: string,
  origen = '',
): string {
  const lugar = [p.direccion, p.barrio].filter(Boolean).join(', ')
  const base =
    `Hola ${p.cliente_nombre.trim().split(/\s+/)[0]}, soy ${conductor.trim().split(/\s+/)[0]} de ${negocio}. ` +
    `¡Ya voy en camino con tu lechona! 🚚🐷 Llego en un rato a ${lugar}.` +
    (p.saldo > 0 ? ` Ten listo el saldo de ${cop(p.saldo)} (efectivo o Nequi).` : '')
  return origen && codigoValido(p.codigo) ? `${base}\n\nMira por dónde voy aquí: ${enlaceSeguimiento(p.codigo, origen)}` : base
}

/**
 * Mensajes pendientes por enviar, del más urgente al menos urgente.
 * - Uno por el estado actual del pedido (si ya se mandó o se omitió, no sale).
 * - El recordatorio, el día antes de la entrega, si el pedido se hizo con más de un día de anticipación.
 * Los pedidos entregados o cancelados hace más de 3 días ya no generan mensajes.
 */
export function avisosPendientes(
  pedidos: PedidoAviso[],
  enviados: Pick<AvisoEnviado, 'pedido_id' | 'tipo'>[],
  ahora: number,
  negocio: string,
  origen = '',
): Aviso[] {
  const hechos = new Set(enviados.map((e) => `${e.pedido_id}:${e.tipo}`))
  const lista: (Aviso & { orden: number })[] = []
  const agregar = (p: PedidoAviso, tipo: TipoAviso, orden: number) => {
    if (!hechos.has(`${p.id}:${tipo}`)) lista.push({ pedido: p, tipo, texto: textoAviso(tipo, p, negocio, origen), orden })
  }
  for (const p of pedidos) {
    const entrega = Date.parse(p.entrega)
    if ((p.estado === 'entregado' || p.estado === 'cancelado') && entrega < ahora - 72 * H) continue
    const tipo = POR_ESTADO[p.estado]
    if (tipo) agregar(p, tipo, entrega)
    const anticipacion = entrega - Date.parse(p.created_at)
    if (
      (p.estado === 'confirmado' || p.estado === 'preparando') &&
      anticipacion > 30 * H &&
      entrega > ahora + 2 * H &&
      entrega <= ahora + 30 * H
    ) {
      agregar(p, 'recordatorio', entrega - 0.5)
    }
  }
  return lista.sort((a, b) => a.orden - b.orden).map(({ orden: _o, ...a }) => a)
}

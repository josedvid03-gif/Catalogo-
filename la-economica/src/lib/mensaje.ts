import { cop, fechaCorta, fechaHoraLarga, saldoDe, type Ajustes } from './reglas'
import type { PedidoCreado } from './supabase'
import { enlaceMaps, enlaceWaze } from './ubicacion'
import { codigoValido, enlaceSeguimiento } from './seguimiento'

export interface DatosCliente {
  nombre: string
  celular: string
  direccion: string
  barrio: string
  indicaciones: string
  metodo: 'nequi' | 'transferencia'
}

/** Texto del pedido que le llega al negocio por WhatsApp. */
export function mensajePedido(p: PedidoCreado, c: DatosCliente, a: Ajustes, origen = globalThis.location?.origin ?? ''): string {
  const lineas = [
    `🐷 *Pedido N.° ${p.numero} · ${a.nombre_negocio}*`,
    '',
    `• Lechona para ${p.personas} personas: ${cop(p.precio_lechona)}`,
    ...(p.lata_precio > 0 ? [`• ${p.lata_nombre || 'Finca lata'}: ${cop(p.lata_precio)}`] : []),
    `• Envío en Bogotá: ${cop(p.envio)}`,
    `*Total: ${cop(p.total)}*`,
    ...(saldoDe(p) > 0 ? [`💵 Abono: ${cop(p.abono ?? p.total)} · *Saldo al recibir: ${cop(saldoDe(p))}* (efectivo o Nequi)`] : []),
    `_${a.incluye}_`,
    '',
    `📅 *Entrega:* ${fechaHoraLarga(Date.parse(p.entrega))}`,
    `📍 *Dirección:* ${[c.direccion, c.barrio].filter(Boolean).join(', ')}`,
    ...(c.indicaciones ? [`📝 ${c.indicaciones}`] : []),
    ...(p.lat != null && p.lng != null
      ? [`🗺️ Google Maps: ${enlaceMaps({ lat: p.lat, lng: p.lng })}`, `🚗 Waze: ${enlaceWaze({ lat: p.lat, lng: p.lng })}`]
      : []),
    `👤 ${c.nombre} · ${c.celular}`,
    '',
    `💳 Pagué ${saldoDe(p) > 0 ? 'el abono' : 'el total'} por *${c.metodo === 'nequi' ? 'Nequi' : 'transferencia'}* y subí el comprobante en la página.`,
    `Cotización vigente hasta el ${fechaCorta(Date.parse(p.vigente_hasta))}.`,
    ...(codigoValido(p.codigo) && origen ? ['', `🔎 Cómo va mi pedido: ${enlaceSeguimiento(p.codigo, origen)}`] : []),
  ]
  return lineas.join('\n')
}

/**
 * Pedidos que no entraron por la página (WhatsApp, llamada o los que ya iban
 * andando): el equipo los escribe en el panel.
 * Sin dependencias, para probarlo solo (npm test).
 */
import { celularValido, diaColombia, instanteColombia, soloDigitos, type Ajustes, type Tamano } from './reglas.ts'
import type { Punto } from './ubicacion.ts'

/** Marca en nota_interna: estos pedidos se pueden corregir en el panel. */
export const A_MANO = 'Agregado a mano'

export interface DatosManual {
  nombre: string
  celular: string
  personas: number
  /** AAAA-MM-DD */
  fecha: string
  /** HH:MM */
  hora: string
  direccion: string
  barrio: string
  indicaciones: string
  punto: Punto | null
  total: number
  abono: number
  metodo: 'nequi' | 'transferencia'
}

type Reglas = Pick<Ajustes, 'envio' | 'lata_nombre' | 'lata_precio' | 'lata_desde'>

const lataDe = (personas: number, a: Reglas) => (personas >= a.lata_desde ? a.lata_precio : 0)

/** Lo que cobraría la página por ese tamaño: lechona, lata y envío. */
export function totalSugerido(personas: number, tamanos: Tamano[], a: Reglas): number {
  const t = tamanos.find((x) => x.personas === personas)
  return t ? t.precio + lataDe(personas, a) + a.envio : 0
}

export function instanteManual(d: Pick<DatosManual, 'fecha' | 'hora'>): number {
  const [h, m] = d.hora.split(':').map(Number)
  return instanteColombia(d.fecha, h * 60 + m)
}

export type ErroresManual = Partial<Record<keyof DatosManual, string>>

export function revisarManual(d: DatosManual, a: Reglas): ErroresManual {
  const e: ErroresManual = {}
  if (d.nombre.trim().length < 2) e.nombre = 'Escribe el nombre'
  if (!celularValido(d.celular)) e.celular = 'Escribe un celular de 10 dígitos'
  if (!d.personas) e.personas = 'Elige el tamaño'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha)) e.fecha = 'Elige el día'
  if (!/^\d{2}:\d{2}/.test(d.hora)) e.hora = 'Elige la hora'
  if (d.direccion.trim().length < 5) e.direccion = 'Escribe la dirección'
  if (d.total <= lataDe(d.personas, a) + a.envio) e.total = 'Escribe el valor total del pedido'
  if (d.total > 0 && d.abono > d.total) e.abono = 'El abono no puede ser mayor que el total'
  return e
}

/** Las columnas del pedido. Si acordaron otro precio, la diferencia queda en el valor de la lechona. */
export function filaManual(d: DatosManual, a: Reglas) {
  const lata = lataDe(d.personas, a)
  const texto = (s: string) => s.trim().replace(/\s+/g, ' ')
  return {
    cliente_nombre: texto(d.nombre),
    cliente_celular: soloDigitos(d.celular).slice(-10),
    direccion: texto(d.direccion),
    barrio: texto(d.barrio) || null,
    indicaciones: texto(d.indicaciones) || null,
    lat: d.punto?.lat ?? null,
    lng: d.punto?.lng ?? null,
    entrega: new Date(instanteManual(d)).toISOString(),
    personas: d.personas,
    precio_lechona: d.total - lata - a.envio,
    lata_nombre: lata > 0 ? a.lata_nombre : null,
    lata_precio: lata,
    envio: a.envio,
    total: d.total,
    abono: d.abono,
    metodo_pago: d.metodo,
  }
}

/** Preguntas antes de guardar: día lleno o cerrado. La lechonería decide; la página de clientes no deja. */
export function dudasDelDia(entregas: string[], fecha: string, cupo: number, cerrado: boolean): string | null {
  if (cerrado) return 'Ese día está cerrado en el calendario. ¿Agregar el pedido de todas formas?'
  const n = entregas.filter((e) => diaColombia(Date.parse(e)) === fecha).length
  if (cupo > 0 && n >= cupo) return `Ese día ya tiene ${n} ${n === 1 ? 'lechona' : 'lechonas'} y el cupo es ${cupo}. ¿Agregar el pedido de todas formas?`
  return null
}

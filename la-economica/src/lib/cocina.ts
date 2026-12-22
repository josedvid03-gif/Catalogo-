/**
 * Cocina: a qué hora empezar cada lechona, cuántas hay cada día y el
 * calendario del mes. Sin dependencias, para probarlo solo (npm test).
 */
import { diaColombia, horaTexto } from './reglas.ts'

export type EstadoPedido = 'nuevo' | 'confirmado' | 'preparando' | 'en_camino' | 'entregado' | 'cancelado'

export const NOMBRE_ESTADO: Record<EstadoPedido, string> = {
  nuevo: 'Pago sin confirmar',
  confirmado: 'Pago confirmado',
  preparando: 'Preparando',
  en_camino: 'En camino',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
}

export interface PedidoCocina {
  id: string
  numero: number
  entrega: string
  personas: number
  lata_nombre: string | null
  lata_precio: number
  estado: EstadoPedido
  cliente_nombre: string
  barrio: string | null
  direccion: string
  conductor_id?: string | null
}

const HORA = 3_600_000
const DIA = 86_400_000
const NOMBRES_DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** Hora a la que hay que empezar a preparar: la entrega menos las horas de preparación. */
export function inicioPreparacion(entregaMs: number, horasPreparacion: number): number {
  return entregaMs - horasPreparacion * HORA
}

/** "hoy 6:00 p. m.", "mañana 8:00 a. m.", "ayer 9:00 p. m." o "vie 18, 10:00 a. m.". */
export function cuandoCorto(ms: number, ahora: number): string {
  const dia = diaColombia(ms)
  const hoy = diaColombia(ahora)
  const hora = horaTexto(ms)
  if (dia === hoy) return `hoy ${hora}`
  if (dia === diaColombia(ahora + DIA)) return `mañana ${hora}`
  if (dia === diaColombia(ahora - DIA)) return `ayer ${hora}`
  const semana = new Date(dia + 'T12:00:00Z').getUTCDay()
  return `${NOMBRES_DIA[semana]} ${Number(dia.slice(8))}, ${hora}`
}

// ---------------------------------------------------------------------------
//  Cada día: cuántas lechonas, de qué tamaño y si se llenó el cupo
// ---------------------------------------------------------------------------

export interface ResumenDia {
  dia: string
  lechonas: number
  personas: number
  latas: number
  /** [personas, cuántas] del tamaño más grande al más pequeño. */
  porTamano: [number, number][]
  /** Pedidos del día (sin cancelados) por hora de entrega. */
  pedidos: PedidoCocina[]
}

/** Agrupa los pedidos (sin cancelados) por día de entrega en Colombia. */
export function resumenPorDia(pedidos: PedidoCocina[]): Map<string, ResumenDia> {
  const m = new Map<string, ResumenDia>()
  for (const p of pedidos) {
    if (p.estado === 'cancelado') continue
    const dia = diaColombia(Date.parse(p.entrega))
    let r = m.get(dia)
    if (!r) {
      r = { dia, lechonas: 0, personas: 0, latas: 0, porTamano: [], pedidos: [] }
      m.set(dia, r)
    }
    r.lechonas++
    r.personas += p.personas
    if (p.lata_precio > 0) r.latas++
    r.pedidos.push(p)
  }
  for (const r of m.values()) {
    const cuenta = new Map<number, number>()
    for (const p of r.pedidos) cuenta.set(p.personas, (cuenta.get(p.personas) ?? 0) + 1)
    r.porTamano = [...cuenta.entries()].sort((a, b) => b[0] - a[0])
    r.pedidos.sort((a, b) => Date.parse(a.entrega) - Date.parse(b.entrega) || a.numero - b.numero)
  }
  return m
}

export type NivelCupo = 'vacio' | 'libre' | 'casi' | 'lleno'

/** Color del día en el calendario según el cupo (0 = sin límite). */
export function nivelCupo(lechonas: number, cupo: number): NivelCupo {
  if (lechonas === 0) return 'vacio'
  if (cupo <= 0) return 'libre'
  if (lechonas >= cupo) return 'lleno'
  return lechonas >= Math.ceil(cupo * 0.75) ? 'casi' : 'libre'
}

// ---------------------------------------------------------------------------
//  Calendario del mes (semanas de lunes a domingo)
// ---------------------------------------------------------------------------

/** "2026-12" → "diciembre 2026" */
export function nombreMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number)
  return `${MESES[m - 1]} ${y}`
}

/** Suma meses a "AAAA-MM". */
export function sumarMes(mes: string, n: number): string {
  const [y, m] = mes.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}

/** Semanas del mes: cada una con 7 días "AAAA-MM-DD" o null fuera del mes. */
export function semanasDelMes(mes: string): (string | null)[][] {
  const [y, m] = mes.split('-').map(Number)
  const diasMes = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const primero = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7 // lunes = 0
  const celdas: (string | null)[] = Array(primero).fill(null)
  for (let d = 1; d <= diasMes; d++) celdas.push(`${mes}-${String(d).padStart(2, '0')}`)
  while (celdas.length % 7) celdas.push(null)
  const semanas: (string | null)[][] = []
  for (let i = 0; i < celdas.length; i += 7) semanas.push(celdas.slice(i, i + 7))
  return semanas
}

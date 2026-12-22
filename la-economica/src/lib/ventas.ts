/**
 * Reporte de ventas: totales por semana, mes o año, por tamaño, por día y
 * para Excel. Cuenta por el DÍA DE ENTREGA (cuando se vende la lechona).
 * Sin dependencias, para probarlo solo (npm test).
 */
import { diaColombia, saldoDe, type MetodoSaldo } from './reglas.ts'

export type TipoPeriodo = 'semana' | 'mes' | 'anio'

export interface Rango {
  tipo: TipoPeriodo
  /** Primer día, "AAAA-MM-DD" (Colombia). */
  desde: string
  /** Día siguiente al último (no incluido). */
  hasta: string
  titulo: string
}

export interface PedidoVenta {
  numero: number
  created_at: string
  entrega: string
  cliente_nombre: string
  cliente_celular: string
  barrio: string | null
  personas: number
  precio_lechona: number
  lata_nombre: string | null
  lata_precio: number
  envio: number
  total: number
  metodo_pago: 'nequi' | 'transferencia'
  /** Lo que pagó al pedir; sin el dato, pagó todo. */
  abono?: number | null
  saldo_metodo?: 'efectivo' | 'nequi' | 'transferencia' | null
  saldo_pagado_at?: string | null
  estado: 'nuevo' | 'confirmado' | 'preparando' | 'en_camino' | 'entregado' | 'cancelado'
}

/** Se cuenta como venta cuando el pago ya está confirmado (y no se canceló). */
export const VENDIDO: ReadonlySet<PedidoVenta['estado']> = new Set(['confirmado', 'preparando', 'en_camino', 'entregado'])

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']

function partes(dia: string): [number, number, number] {
  const [y, m, d] = dia.split('-').map(Number)
  return [y, m, d]
}
function fecha(y: number, m: number, d: number): string {
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10)
}
export function sumarDias(dia: string, n: number): string {
  const [y, m, d] = partes(dia)
  return fecha(y, m, d + n)
}
function diaSemana(dia: string): number {
  const [y, m, d] = partes(dia)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** El periodo (semana de lunes a domingo, mes o año) que contiene ese día. */
export function rangoPeriodo(tipo: TipoPeriodo, dia: string): Rango {
  const [y, m, d] = partes(dia)
  if (tipo === 'anio') return { tipo, desde: fecha(y, 1, 1), hasta: fecha(y + 1, 1, 1), titulo: String(y) }
  if (tipo === 'mes') {
    const t = `${MESES[m - 1][0].toUpperCase()}${MESES[m - 1].slice(1)} ${y}`
    return { tipo, desde: fecha(y, m, 1), hasta: fecha(y, m + 1, 1), titulo: t }
  }
  const lunes = fecha(y, m, d - ((diaSemana(dia) + 6) % 7))
  const domingo = sumarDias(lunes, 6)
  const [, m1, d1] = partes(lunes)
  const [y2, m2, d2] = partes(domingo)
  const titulo =
    m1 === m2 ? `${d1} – ${d2} ${MESES_CORTOS[m2 - 1]} ${y2}` : `${d1} ${MESES_CORTOS[m1 - 1]} – ${d2} ${MESES_CORTOS[m2 - 1]} ${y2}`
  return { tipo, desde: lunes, hasta: sumarDias(lunes, 7), titulo }
}

/** El periodo anterior (-1) o siguiente (+1). */
export function moverPeriodo(r: Rango, pasos: number): Rango {
  if (r.tipo === 'semana') return rangoPeriodo('semana', sumarDias(r.desde, 7 * pasos))
  const [y, m] = partes(r.desde)
  return r.tipo === 'mes' ? rangoPeriodo('mes', fecha(y, m + pasos, 1)) : rangoPeriodo('anio', fecha(y + pasos, 1, 1))
}

export interface Suma {
  n: number
  total: number
}

export interface Barra {
  clave: string
  /** Debajo de la barra ("lun", "15", "E"). Vacío si no cabe. */
  corta: string
  /** Al tocarla ("lun 15 dic", "diciembre"). */
  larga: string
  n: number
  total: number
}

export interface Resumen {
  ventas: number
  lechonas: number
  personas: number
  /** Venta promedio por pedido. */
  ticket: number
  envios: number
  latas: Suma
  porConfirmar: Suma
  cancelados: Suma
  /** Saldos de pedidos vendidos que todavía no se cobran. */
  porCobrar: Suma
  porTamano: (Suma & { personas: number })[]
  /** Plata que ya entró, por donde entró: el abono (o todo) al pedir y el saldo al recibir. */
  recibido: Record<MetodoSaldo, Suma>
  barrios: { barrio: string; n: number }[]
  barras: Barra[]
}

/** Pedidos con entrega dentro del periodo (todos los estados). */
export function delPeriodo<T extends Pick<PedidoVenta, 'entrega'>>(pedidos: T[], r: Rango): T[] {
  return pedidos.filter((p) => {
    const d = diaColombia(Date.parse(p.entrega))
    return d >= r.desde && d < r.hasta
  })
}

export function resumenVentas(pedidos: PedidoVenta[], r: Rango): Resumen {
  const dentro = delPeriodo(pedidos, r)
  const vendidos = dentro.filter((p) => VENDIDO.has(p.estado))
  const suma = (ps: PedidoVenta[]): Suma => ({ n: ps.length, total: ps.reduce((s, p) => s + p.total, 0) })

  const tamanos = new Map<number, Suma>()
  const barrios = new Map<string, { barrio: string; n: number }>()
  const recibido: Record<MetodoSaldo, Suma> = { nequi: { n: 0, total: 0 }, transferencia: { n: 0, total: 0 }, efectivo: { n: 0, total: 0 } }
  const entro = (m: MetodoSaldo, valor: number) => {
    if (valor <= 0) return
    recibido[m].n++
    recibido[m].total += valor
  }
  for (const p of vendidos) {
    const t = tamanos.get(p.personas) ?? { n: 0, total: 0 }
    t.n++
    t.total += p.total
    tamanos.set(p.personas, t)
    entro(p.metodo_pago, p.abono ?? p.total)
    if (p.saldo_pagado_at && p.saldo_metodo) entro(p.saldo_metodo, saldoDe(p))
    const nombre = (p.barrio ?? '').trim()
    if (nombre) {
      // "Kennedy", "kennedy " y "KENNEDY" son el mismo barrio.
      const k = nombre.toLocaleLowerCase('es')
      const b = barrios.get(k) ?? { barrio: nombre, n: 0 }
      b.n++
      barrios.set(k, b)
    }
  }

  const ventas = vendidos.reduce((s, p) => s + p.total, 0)
  const latas = vendidos.filter((p) => p.lata_precio > 0)
  return {
    ventas,
    lechonas: vendidos.length,
    personas: vendidos.reduce((s, p) => s + p.personas, 0),
    ticket: vendidos.length ? Math.round(ventas / vendidos.length) : 0,
    envios: vendidos.reduce((s, p) => s + p.envio, 0),
    latas: { n: latas.length, total: latas.reduce((s, p) => s + p.lata_precio, 0) },
    porConfirmar: suma(dentro.filter((p) => p.estado === 'nuevo')),
    porCobrar: sumaSaldos(vendidos.filter((p) => !p.saldo_pagado_at)),
    cancelados: suma(dentro.filter((p) => p.estado === 'cancelado')),
    porTamano: [...tamanos].map(([personas, s]) => ({ personas, ...s })).sort((a, b) => a.personas - b.personas),
    recibido,
    barrios: [...barrios.values()].sort((a, b) => b.n - a.n || a.barrio.localeCompare(b.barrio, 'es')).slice(0, 5),
    barras: barras(vendidos, r),
  }
}

function sumaSaldos(ps: PedidoVenta[]): Suma {
  const con = ps.filter((p) => saldoDe(p) > 0)
  return { n: con.length, total: con.reduce((s, p) => s + saldoDe(p), 0) }
}

function barras(vendidos: PedidoVenta[], r: Rango): Barra[] {
  const lista: Barra[] = []
  if (r.tipo === 'anio') {
    const [y] = partes(r.desde)
    for (let m = 1; m <= 12; m++) {
      lista.push({ clave: `${y}-${String(m).padStart(2, '0')}`, corta: MESES[m - 1][0].toUpperCase(), larga: `${MESES[m - 1]} ${y}`, n: 0, total: 0 })
    }
  } else {
    for (let d = r.desde; d < r.hasta; d = sumarDias(d, 1)) {
      const [, m, dd] = partes(d)
      const corta = r.tipo === 'semana' ? DIAS_CORTOS[diaSemana(d)] : dd === 1 || dd % 5 === 0 ? String(dd) : ''
      lista.push({ clave: d, corta, larga: `${DIAS_CORTOS[diaSemana(d)]} ${dd} ${MESES_CORTOS[m - 1]}`, n: 0, total: 0 })
    }
  }
  const porClave = new Map(lista.map((b) => [b.clave, b]))
  for (const p of vendidos) {
    const d = diaColombia(Date.parse(p.entrega))
    const b = porClave.get(r.tipo === 'anio' ? d.slice(0, 7) : d)
    if (b) {
      b.n++
      b.total += p.total
    }
  }
  return lista
}

/** Cambio en % frente al periodo anterior; null si antes no hubo ventas. */
export function variacion(actual: number, anterior: number): number | null {
  if (anterior <= 0) return null
  return Math.round(((actual - anterior) / anterior) * 100)
}

/** "$ 1,2 M", "$ 850 mil", "$ 0": para las etiquetas cortas de la gráfica. */
export function copCorto(n: number): string {
  if (n >= 1_000_000) {
    const m = n / 1_000_000
    return `$ ${(m >= 10 ? Math.round(m) : Math.round(m * 10) / 10).toString().replace('.', ',')} M`
  }
  if (n >= 1_000) return `$ ${Math.round(n / 1_000)} mil`
  return `$ ${Math.round(n)}`
}

const NOMBRE_ESTADO: Record<PedidoVenta['estado'], string> = {
  nuevo: 'Pago sin confirmar',
  confirmado: 'Pago confirmado',
  preparando: 'Preparando',
  en_camino: 'En camino',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
}

/**
 * Archivo para Excel: separado por punto y coma (así lo abre Excel en
 * Colombia) y con BOM para que salgan bien las tildes.
 */
export function csvVentas(pedidos: PedidoVenta[]): string {
  const celda = (v: string | number) => {
    const s = String(v)
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const fechaHora = (iso: string) => {
    const ms = Date.parse(iso)
    const d = diaColombia(ms)
    const h = new Date(ms - 5 * 3_600_000).toISOString().slice(11, 16)
    return `${d} ${h}`
  }
  const filas = [
    ['Número', 'Pedido hecho', 'Entrega', 'Cliente', 'Celular', 'Barrio', 'Personas', 'Lechona', 'Finca lata', 'Envío', 'Total', 'Abono', 'Saldo', 'Pago', 'Saldo cobrado', 'Estado'],
    ...[...pedidos]
      .sort((a, b) => a.entrega.localeCompare(b.entrega) || a.numero - b.numero)
      .map((p) => [
        p.numero,
        fechaHora(p.created_at),
        fechaHora(p.entrega),
        p.cliente_nombre,
        p.cliente_celular,
        p.barrio ?? '',
        p.personas,
        p.precio_lechona,
        p.lata_precio,
        p.envio,
        p.total,
        p.abono ?? p.total,
        saldoDe(p),
        p.metodo_pago === 'nequi' ? 'Nequi' : 'Transferencia',
        saldoDe(p) === 0 ? '' : p.saldo_pagado_at ? `Sí (${p.saldo_metodo ?? ''})` : 'No',
        NOMBRE_ESTADO[p.estado],
      ]),
  ]
  return '﻿' + filas.map((f) => f.map(celda).join(';')).join('\r\n') + '\r\n'
}

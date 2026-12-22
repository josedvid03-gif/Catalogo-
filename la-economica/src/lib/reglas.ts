/**
 * Reglas del negocio: precios, cotización y horarios de entrega.
 * Sin dependencias, para poder probarlas solas (npm test).
 * El servidor (crear_pedido en supabase/schema.sql) vuelve a validar todo.
 */

export interface Tamano {
  personas: number
  precio: number
}

export interface Ajustes {
  nombre_negocio: string
  whatsapp: string | null
  envio: number
  /** Mínimo de horas entre el pedido y la entrega (compras + cocina + margen). */
  anticipacion_horas: number
  /** Horas de cocina: se empieza a cocinar esto antes de la entrega. */
  horas_cocina: number
  /** Horas de compras antes de empezar a cocinar. */
  horas_compras: number
  hora_desde: number
  hora_hasta: number
  intervalo_min: number
  dias_adelante: number
  vigencia_dias: number
  incluye: string
  lata_nombre: string
  lata_precio: number
  lata_desde: number
  /** Máximo de lechonas por día de entrega (0 = sin límite). */
  cupo_diario: number
  /** Abono para separar el pedido; el resto se paga al recibir (0 = se paga todo antes). */
  abono: number
  nequi_numero: string | null
  nequi_titular: string | null
  nequi_qr: string | null
  banco_nombre: string | null
  banco_tipo: string | null
  banco_numero: string | null
  banco_titular: string | null
  banco_documento: string | null
}

/** Catálogo y ajustes de fábrica (los mismos que siembra schema.sql). */
export const TAMANOS_BASE: Tamano[] = [
  { personas: 10, precio: 160_000 },
  { personas: 20, precio: 290_000 },
  { personas: 30, precio: 340_000 },
  { personas: 40, precio: 360_000 },
  { personas: 50, precio: 410_000 },
  { personas: 60, precio: 440_000 },
  { personas: 70, precio: 470_000 },
  { personas: 80, precio: 510_000 },
  { personas: 100, precio: 580_000 },
  { personas: 120, precio: 660_000 },
  { personas: 150, precio: 720_000 },
]

export const AJUSTES_BASE: Ajustes = {
  nombre_negocio: 'La Mejor Lechonería',
  whatsapp: null,
  envio: 30_000,
  anticipacion_horas: 18,
  horas_cocina: 14,
  horas_compras: 2,
  hora_desde: 8,
  hora_hasta: 18,
  intervalo_min: 60,
  dias_adelante: 30,
  vigencia_dias: 3,
  incluye: 'Incluye platos, tenedores y arepas.',
  lata_nombre: 'Finca lata',
  lata_precio: 30_000,
  lata_desde: 70,
  cupo_diario: 0,
  abono: 50_000,
  nequi_numero: null,
  nequi_titular: null,
  nequi_qr: null,
  banco_nombre: null,
  banco_tipo: 'Ahorros',
  banco_numero: null,
  banco_titular: null,
  banco_documento: null,
}

// ---------------------------------------------------------------------------
//  Dinero y cotización
// ---------------------------------------------------------------------------

/** "$ 410.000": pesos colombianos sin decimales. */
export function cop(n: number): string {
  const entero = Math.round(n || 0)
  const signo = entero < 0 ? '-' : ''
  return `${signo}$ ${Math.abs(entero).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`
}

/** Igual que cop, pero el signo nunca queda en una línea y el número en otra. */
export const pesos = (n: number): string => cop(n).replace(' ', '\u00a0')

export interface Linea {
  concepto: string
  valor: number
  nota?: string
}

export interface Cotizacion {
  personas: number
  lineas: Linea[]
  total: number
  /** Milisegundos: hasta cuándo vale la cotización. */
  vigenteHasta: number
}

export function cotizar(t: Tamano, a: Ajustes, ahora: number): Cotizacion {
  const lineas: Linea[] = [
    { concepto: `Lechona para ${t.personas} personas`, valor: t.precio, nota: a.incluye },
  ]
  if (t.personas >= a.lata_desde && a.lata_precio > 0) {
    lineas.push({ concepto: a.lata_nombre, valor: a.lata_precio, nota: `Desde ${a.lata_desde} personas` })
  }
  lineas.push({ concepto: 'Envío en Bogotá', valor: a.envio })
  return {
    personas: t.personas,
    lineas,
    total: lineas.reduce((s, l) => s + l.valor, 0),
    vigenteHasta: ahora + a.vigencia_dias * 86_400_000,
  }
}

// ---------------------------------------------------------------------------
//  Abono y saldo: el pedido se separa con el abono y el resto se paga al recibir
// ---------------------------------------------------------------------------

/** Qué paga el cliente al pedir: solo el abono o todo. */
export type Pago = 'abono' | 'total'

/** Cómo se pagó el saldo al recibir. */
export type MetodoSaldo = 'efectivo' | 'nequi' | 'transferencia'

export const NOMBRE_METODO_SALDO: Record<MetodoSaldo, string> = {
  efectivo: 'efectivo',
  nequi: 'Nequi',
  transferencia: 'transferencia',
}

/** El abono que separa el pedido. Si no hay abono o alcanza para todo, es el total. */
export function valorAbono(total: number, a: Pick<Ajustes, 'abono'>): number {
  return a.abono > 0 && a.abono < total ? a.abono : total
}

/** Lo que el cliente paga ahora, según lo que eligió. */
export function pagoAhora(total: number, a: Pick<Ajustes, 'abono'>, pago: Pago): number {
  return pago === 'total' ? total : valorAbono(total, a)
}

/** Saldo del pedido (lo que falta después del abono). Los pedidos de antes del abono no traen el dato: pagaron todo. */
export function saldoDe(p: { total: number; abono?: number | null }): number {
  return Math.max(0, p.total - (p.abono ?? p.total))
}

/** Saldo que todavía falta cobrar (0 si ya se cobró o si pagó todo). */
export function saldoPendiente(p: { total: number; abono?: number | null; saldo_pagado_at?: string | null }): number {
  return p.saldo_pagado_at ? 0 : saldoDe(p)
}

// ---------------------------------------------------------------------------
//  Hora de Colombia (UTC−5 todo el año, sin horario de verano)
// ---------------------------------------------------------------------------

const DESFASE_MS = 5 * 3_600_000
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const ZONA = 'America/Bogota'

/** Fecha "AAAA-MM-DD" en Colombia del instante dado. */
export function diaColombia(ms: number): string {
  return new Date(ms - DESFASE_MS).toISOString().slice(0, 10)
}

/** Instante (ms) de una fecha y hora de Colombia. */
export function instanteColombia(dia: string, minutos: number): number {
  const [y, m, d] = dia.split('-').map(Number)
  return Date.UTC(y, m - 1, d) + minutos * 60_000 + DESFASE_MS
}

function sumarDias(dia: string, n: number): string {
  const [y, m, d] = dia.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

export function horaTexto(ms: number): string {
  return new Date(ms)
    .toLocaleTimeString('es-CO', { timeZone: ZONA, hour: 'numeric', minute: '2-digit', hour12: true })
    .replace(/\s+/g, '\u00a0') // la hora nunca se parte en dos líneas
}

/** "sábado 19 de diciembre" */
export function fechaLarga(ms: number): string {
  return new Date(ms).toLocaleDateString('es-CO', {
    timeZone: ZONA,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

/** "sábado 19 de diciembre, 12:00 p. m." */
export function fechaHoraLarga(ms: number): string {
  return `${fechaLarga(ms)}, ${horaTexto(ms)}`
}

/** "19 dic 2026" */
export function fechaCorta(ms: number): string {
  const [y, m, d] = diaColombia(ms).split('-').map(Number)
  return `${d} ${MESES[m - 1]} ${y}`
}

// ---------------------------------------------------------------------------
//  Horarios de entrega válidos
// ---------------------------------------------------------------------------

export interface Turno {
  /** Instante en ms. */
  ms: number
  iso: string
  hora: string
}

/** Días que no se pueden elegir: sin cupo o cerrados por el negocio. */
export type Bloqueo = 'lleno' | 'cerrado'
export type Bloqueos = Record<string, Bloqueo>

export interface DiaEntrega {
  dia: string
  /** "Hoy", "Mañana" o "Sáb". */
  nombre: string
  /** "19 dic" */
  fecha: string
  turnos: Turno[]
  /** Si viene, el día se muestra pero no se puede elegir. */
  bloqueo?: Bloqueo
}

const NOMBRES_DIA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

/** Primer instante en que se puede entregar: ahora + horas de anticipación. */
export function minimoEntrega(ahora: number, a: Ajustes): number {
  return ahora + a.anticipacion_horas * 3_600_000
}

/**
 * Días con al menos un turno válido y sus turnos: dentro del horario de
 * entrega y con las horas de anticipación que toma preparar la lechona.
 */
export function diasDeEntrega(ahora: number, a: Ajustes, bloqueos: Bloqueos = {}): DiaEntrega[] {
  const minimo = minimoEntrega(ahora, a)
  const hoy = diaColombia(ahora)
  const manana = sumarDias(hoy, 1)
  const paso = Math.max(15, a.intervalo_min)
  const dias: DiaEntrega[] = []
  for (let i = 0; i <= a.dias_adelante; i++) {
    const dia = sumarDias(hoy, i)
    const turnos: Turno[] = []
    for (let min = a.hora_desde * 60; min <= a.hora_hasta * 60; min += paso) {
      const ms = instanteColombia(dia, min)
      if (ms >= minimo) turnos.push({ ms, iso: new Date(ms).toISOString(), hora: horaTexto(ms) })
    }
    if (turnos.length === 0) continue
    const [, m, d] = dia.split('-').map(Number)
    const semana = new Date(dia + 'T12:00:00Z').getUTCDay()
    dias.push({
      dia,
      nombre: dia === hoy ? 'Hoy' : dia === manana ? 'Mañana' : NOMBRES_DIA[semana],
      fecha: `${d} ${MESES[m - 1]}`,
      turnos,
      ...(bloqueos[dia] ? { bloqueo: bloqueos[dia] } : {}),
    })
  }
  return dias
}

/** Primer día que el cliente sí puede elegir. */
export function primerDiaLibre(dias: DiaEntrega[]): DiaEntrega | undefined {
  return dias.find((d) => !d.bloqueo)
}

/** ¿Sigue siendo válida esta hora de entrega? (el tiempo pasa y los días se llenan mientras el cliente llena el pedido) */
export function entregaValida(iso: string | null, ahora: number, a: Ajustes, bloqueos: Bloqueos = {}): boolean {
  if (!iso) return false
  const ms = Date.parse(iso)
  return diasDeEntrega(ahora, a, bloqueos).some((d) => !d.bloqueo && d.turnos.some((t) => t.ms === ms))
}

// ---------------------------------------------------------------------------
//  Datos del cliente
// ---------------------------------------------------------------------------

export function soloDigitos(s: string): string {
  return s.replace(/\D/g, '')
}

/** Celular colombiano: 10 dígitos que empiezan por 3 (acepta +57 delante). */
export function celularValido(s: string): boolean {
  const d = soloDigitos(s).replace(/^57(?=3\d{9}$)/, '')
  return /^3\d{9}$/.test(d)
}

export function numeroWhatsapp(tel: string): string {
  const d = soloDigitos(tel)
  return d.length === 10 && d.startsWith('3') ? '57' + d : d
}

export function enlaceWhatsapp(tel: string, texto: string): string {
  return `https://wa.me/${numeroWhatsapp(tel)}?text=${encodeURIComponent(texto)}`
}

/**
 * Pantalla "Hoy" del panel: junta pagos por revisar, mensajes por enviar,
 * cocina y entregas en una sola lista de tareas, sin repetir nada.
 * Sin dependencias, para probarla sola (npm test).
 */
import { avisosPendientes, type Aviso, type AvisoEnviado, type PedidoAviso } from './avisos.ts'
import { inicioPreparacion } from './cocina.ts'
import { diaColombia, horaTexto } from './reglas.ts'

const H = 3_600_000
const DIA = 24 * H
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

export interface PedidoHoy extends PedidoAviso {
  conductor_id?: string | null
}

export type TipoTarea = 'pago' | 'mensaje' | 'empezar' | 'salida' | 'entrega' | 'cerrar'
export type GrupoTarea = 'avisar' | 'cocina' | 'entregas' | 'cerrar'

export interface TareaHoy<P extends PedidoHoy = PedidoHoy> {
  clave: string
  tipo: TipoTarea
  grupo: GrupoTarea
  pedido: P
  /** Solo en los mensajes: cuál y con qué texto. */
  aviso?: Aviso
  /** Solo en "empezar": hora de cocinar y de salir a comprar. */
  inicio?: number
  compras?: number
  /** La marca el conductor desde su página: aquí solo se informa. */
  conductor?: boolean
}

export interface TareasHoy<P extends PedidoHoy = PedidoHoy> {
  /** Lo que alguien tiene que hacer: es el número que sale junto a "Hoy". */
  porHacer: TareaHoy<P>[]
  /** Va en marcha o toca mañana: se ve, pero no cuenta. */
  luego: TareaHoy<P>[]
  /** La siguiente entrega, para cuando no hay nada por hacer. */
  proxima: P | null
}

export const abierto = (p: Pick<PedidoHoy, 'estado'>): boolean => p.estado !== 'entregado' && p.estado !== 'cancelado'

/** El día de entrega ya pasó y el pedido sigue sin cerrar. */
export const vencido = (p: Pick<PedidoHoy, 'estado' | 'entrega'>, ahora: number): boolean =>
  abierto(p) && diaColombia(Date.parse(p.entrega)) < diaColombia(ahora)

/** Dar las gracias solo tiene sentido los días siguientes a la entrega. */
export const conGracias = (p: Pick<PedidoHoy, 'entrega'>, ahora: number): boolean => Date.parse(p.entrega) >= ahora - 72 * H

const ORDEN: GrupoTarea[] = ['avisar', 'cocina', 'entregas', 'cerrar']

export function tareasDeHoy<P extends PedidoHoy>(
  pedidos: P[],
  enviados: Pick<AvisoEnviado, 'pedido_id' | 'tipo' | 'enviado_at' | 'omitido'>[],
  ahora: number,
  o: { negocio: string; origen?: string; horasCocina: number; horasCompras: number },
): TareasHoy<P> {
  const hoy = diaColombia(ahora)
  const manana = diaColombia(ahora + DIA)
  const porHacer: (TareaHoy<P> & { orden: number })[] = []
  const luego: (TareaHoy<P> & { orden: number })[] = []
  const vivos = pedidos.filter((p) => !vencido(p, ahora))

  for (const p of pedidos) {
    if (!abierto(p)) continue
    const entrega = Date.parse(p.entrega)
    const base = { clave: `${p.id}:${p.estado}`, pedido: p, orden: entrega }
    if (vencido(p, ahora)) {
      porHacer.push({ ...base, tipo: 'cerrar', grupo: 'cerrar' })
      continue
    }
    const dia = diaColombia(entrega)
    if (p.estado === 'nuevo') {
      // Va antes que los mensajes: sin el pago revisado no se confirma nada.
      porHacer.push({ ...base, tipo: 'pago', grupo: 'avisar', orden: entrega - 1e13 })
    } else if (p.estado === 'confirmado') {
      const inicio = inicioPreparacion(entrega, o.horasCocina)
      const compras = inicio - o.horasCompras * H
      const t = { ...base, tipo: 'empezar' as const, grupo: 'cocina' as const, inicio, compras }
      if (diaColombia(compras) <= hoy) porHacer.push(t)
      else if (diaColombia(compras) === manana) luego.push(t)
    } else {
      // Con conductor, él avisa y marca desde su página. Si pasa una hora y no lo hizo, vuelve a ser tarea.
      const conductor = Boolean(p.conductor_id) && ahora < entrega + H
      const t = { ...base, tipo: p.estado === 'preparando' ? ('salida' as const) : ('entrega' as const), grupo: 'entregas' as const, conductor }
      if (conductor || (p.estado === 'preparando' && dia > hoy)) luego.push(t)
      else porHacer.push(t)
    }
  }

  const pendientes = avisosPendientes(vivos, enviados, ahora, o.negocio, o.origen)
  for (const a of pendientes) {
    if (a.tipo === 'recordatorio') {
      // La confirmación ya dice el día, la hora y el saldo: no se le escribe dos veces seguidas.
      if (pendientes.some((x) => x.pedido.id === a.pedido.id && x.tipo === 'confirmado')) continue
      const c = enviados.find((e) => e.pedido_id === a.pedido.id && e.tipo === 'confirmado' && !e.omitido)
      if (c && Date.parse(c.enviado_at) > ahora - 12 * H) continue
    }
    porHacer.push({ clave: `${a.pedido.id}:m:${a.tipo}`, tipo: 'mensaje', grupo: 'avisar', pedido: a.pedido as P, aviso: a, orden: Date.parse(a.pedido.entrega) })
  }

  const ordenar = (l: (TareaHoy<P> & { orden: number })[]): TareaHoy<P>[] =>
    l
      .sort((a, b) => ORDEN.indexOf(a.grupo) - ORDEN.indexOf(b.grupo) || a.orden - b.orden || a.pedido.numero - b.pedido.numero)
      .map(({ orden: _o, ...t }) => t)
  const proxima = pedidos.filter((p) => abierto(p) && Date.parse(p.entrega) > ahora).sort((a, b) => Date.parse(a.entrega) - Date.parse(b.entrega))[0]
  return { porHacer: ordenar(porHacer), luego: ordenar(luego), proxima: proxima ?? null }
}

/** "Hoy", "Mañana" o "Vie 25 dic". */
export function diaCercano(ms: number, ahora: number): string {
  const dia = diaColombia(ms)
  if (dia === diaColombia(ahora)) return 'Hoy'
  if (dia === diaColombia(ahora + DIA)) return 'Mañana'
  if (dia === diaColombia(ahora - DIA)) return 'Ayer'
  const [, mes, d] = dia.split('-').map(Number)
  return `${DIAS[new Date(dia + 'T12:00:00Z').getUTCDay()]} ${d} ${MESES[mes - 1]}`
}

/** "Mañana, 11:00 a. m." */
export const cuandoEs = (ms: number, ahora: number): string => `${diaCercano(ms, ahora)}, ${horaTexto(ms)}`

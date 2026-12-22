import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { mensajeError, supabase } from '../lib/supabase'
import { AJUSTES_BASE, diaColombia, saldoDe, type Ajustes, type MetodoSaldo, type Tamano } from '../lib/reglas'
import { textoAviso, type Aviso, type AvisoEnviado, type TipoAviso } from '../lib/avisos'
import { conGracias, tareasDeHoy, type TareasHoy } from '../lib/hoy'
import type { EstadoPedido } from '../lib/cocina'

export interface PedidoFila {
  id: string
  numero: number
  created_at: string
  cliente_nombre: string
  cliente_celular: string
  direccion: string
  barrio: string | null
  indicaciones: string | null
  lat: number | null
  lng: number | null
  entrega: string
  personas: number
  precio_lechona: number
  lata_nombre: string | null
  lata_precio: number
  envio: number
  total: number
  metodo_pago: 'nequi' | 'transferencia'
  comprobante: string | null
  estado: EstadoPedido
  codigo?: string | null
  abono?: number | null
  saldo_metodo?: MetodoSaldo | null
  saldo_pagado_at?: string | null
  conductor_id?: string | null
  orden_ruta?: number | null
  nota_interna?: string | null
}

export interface ConductorCorto {
  id: string
  nombre: string
  activo: boolean
}

export interface DatosPanel {
  pedidos: PedidoFila[]
  enviados: AvisoEnviado[]
  ajustes: Ajustes
  tamanos: Tamano[]
  conductores: ConductorCorto[]
  tareas: TareasHoy<PedidoFila>
  reloj: number
  cargado: boolean
  error: string | null
  /** El pedido abierto que ya se buscó (para saber si no existe). */
  buscado: string | null
  recargar: () => Promise<void>
  /** Deja un pedido viejo a la mano mientras se mira (sale de la búsqueda, no de la carga normal). */
  fijar: (id: string | null, p?: PedidoFila) => void
  /** Guarda un cambio y lo muestra de una vez. Devuelve si se pudo. */
  actualizar: (p: PedidoFila, cambio: Partial<PedidoFila>) => Promise<boolean>
  /** Cambia el estado y deja marcado el mensaje que se abre en WhatsApp, en un solo toque. */
  pasar: (p: PedidoFila, cambio: Partial<PedidoFila>, tipo: TipoAviso | null) => Promise<void>
  asignar: (p: PedidoFila, conductorId: string | null) => Promise<boolean>
  armar: (tipo: TipoAviso, p: PedidoFila) => Aviso
  /** Si a ese pedido le falta ese mensaje. */
  falta: (tipo: TipoAviso, p: PedidoFila) => boolean
  marcar: (pedidoId: string, tipo: TipoAviso, omitido: boolean) => Promise<void>
  desmarcar: (pedidoId: string, tipo: AvisoEnviado['tipo']) => void
}

const VACIAS: PedidoFila[] = []

/** Todo lo que usa el panel, cargado una vez y en vivo: lo que cambia en un celular se ve en los demás. */
export function usePanel(): DatosPanel {
  const [pedidos, setPedidos] = useState<PedidoFila[]>(VACIAS)
  const [enviados, setEnviados] = useState<AvisoEnviado[]>([])
  const [ajustes, setAjustes] = useState<Ajustes>(AJUSTES_BASE)
  const [tamanos, setTamanos] = useState<Tamano[]>([])
  const [conductores, setConductores] = useState<ConductorCorto[]>([])
  const [error, setError] = useState<string | null>(null)
  /** Lo último que no se pudo guardar: sigue a la vista hasta el próximo cambio. */
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null)
  const [buscado, setBuscado] = useState<string | null>(null)
  const [cargado, setCargado] = useState(false)
  const [reloj, setReloj] = useState(() => Date.now())
  const fijo = useRef<string | null>(null)
  const turno = useRef(0)

  const recargar = useCallback(async () => {
    const mio = ++turno.current
    try {
      // Lo que falta por entregar (sin límite de fecha: nada se pierde) y lo de los últimos días.
      const desde = new Date(Date.now() - 4 * 86_400_000).toISOString()
      const filtro = [`entrega.gte.${desde}`, `created_at.gte.${desde}`, 'estado.not.in.(entregado,cancelado)']
      if (fijo.current) filtro.push(`id.eq.${fijo.current}`)
      const [r1, r3, r4, r5] = await Promise.all([
        supabase.from('pedidos').select('*').or(filtro.join(',')).order('entrega'),
        supabase.from('ajustes').select('*').eq('id', 1).single(),
        supabase.from('conductores').select('id, nombre, activo').order('nombre'),
        supabase.from('tamanos').select('personas, precio').eq('activo', true).order('personas'),
      ])
      for (const r of [r1, r3, r4, r5]) if (r.error) throw r.error
      const ps = r1.data as PedidoFila[]
      const r2 = ps.length
        ? await supabase.from('avisos_enviados').select('*').in('pedido_id', ps.map((p) => p.id))
        : { data: [], error: null }
      if (r2.error) throw r2.error
      if (mio !== turno.current) return // ya hay otra carga más nueva en camino
      setPedidos(ps)
      setBuscado(fijo.current)
      setEnviados(r2.data as AvisoEnviado[])
      const a = r3.data as Ajustes
      // Sin horas de cocina guardadas (base de antes), se cuenta con la anticipación.
      setAjustes({ ...AJUSTES_BASE, ...a, horas_cocina: a.horas_cocina ?? a.anticipacion_horas, horas_compras: a.horas_compras ?? 0 })
      setConductores(r4.data as ConductorCorto[])
      setTamanos(r5.data as Tamano[])
      setReloj(Date.now())
      setError(null)
    } catch (e) {
      if (mio === turno.current) setError(mensajeError(e))
    } finally {
      setCargado(true)
    }
  }, [])

  useEffect(() => {
    void recargar()
    const canal = supabase.channel('panel')
    for (const table of ['pedidos', 'avisos_enviados', 'conductores']) {
      canal.on('postgres_changes', { event: '*', schema: 'public', table }, () => void recargar())
    }
    canal.subscribe()
    // Cada minuto y al volver a la app: los recordatorios y la cocina se mueven solos con la hora.
    const id = setInterval(recargar, 60_000)
    const alVolver = () => document.visibilityState === 'visible' && void recargar()
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', alVolver)
      supabase.removeChannel(canal)
    }
  }, [recargar])

  /** Muestra el error y vuelve a lo que de verdad quedó guardado. */
  const fallo = (e: unknown) => {
    setErrorGuardar(mensajeError(e))
    void recargar()
  }

  const fijar = useCallback(
    (id: string | null, p?: PedidoFila) => {
      fijo.current = id
      if (p) setPedidos((ps) => (ps.some((x) => x.id === p.id) ? ps : [...ps, p]))
      if (id) void recargar()
    },
    [recargar],
  )

  const actualizar = async (p: PedidoFila, cambio: Partial<PedidoFila>, junto?: Promise<void>): Promise<boolean> => {
    setErrorGuardar(null)
    setPedidos((ps) => ps.map((x) => (x.id === p.id ? { ...x, ...cambio } : x)))
    const { error } = await supabase.from('pedidos').update(cambio).eq('id', p.id)
    await junto
    if (error) fallo(error)
    else void recargar()
    return !error
  }

  const marcar = async (pedidoId: string, tipo: TipoAviso, omitido: boolean) => {
    setErrorGuardar(null)
    const enviado_at = new Date().toISOString()
    setEnviados((es) => [...es.filter((e) => !(e.pedido_id === pedidoId && e.tipo === tipo)), { pedido_id: pedidoId, tipo, omitido, enviado_at, enviado_por: null }])
    const { error } = await supabase.from('avisos_enviados').upsert({ pedido_id: pedidoId, tipo, omitido, enviado_at })
    if (error) fallo(error)
  }

  const desmarcar = (pedidoId: string, tipo: AvisoEnviado['tipo']) => {
    setEnviados((es) => es.filter((x) => !(x.pedido_id === pedidoId && x.tipo === tipo)))
    supabase
      .from('avisos_enviados')
      .delete()
      .eq('pedido_id', pedidoId)
      .eq('tipo', tipo)
      .then(({ error }) => error && fallo(error))
  }

  const pasar = async (p: PedidoFila, cambio: Partial<PedidoFila>, tipo: TipoAviso | null) => {
    const mensaje = tipo ? marcar(p.id, tipo, false) : undefined
    // Si el cambio no se guardó, el mensaje tampoco queda como enviado.
    if (!(await actualizar(p, cambio, mensaje)) && tipo) desmarcar(p.id, tipo)
  }

  const asignar = (p: PedidoFila, conductorId: string | null) => {
    // Va al final de la ruta que ese conductor ya tiene ese día.
    const dia = diaColombia(Date.parse(p.entrega))
    const suyas = pedidos.filter((x) => x.id !== p.id && x.conductor_id === conductorId && diaColombia(Date.parse(x.entrega)) === dia)
    const ultimo = Math.max(0, ...suyas.map((x) => x.orden_ruta ?? 0))
    return actualizar(p, { conductor_id: conductorId, orden_ruta: conductorId ? ultimo + 1 : null })
  }

  const negocio = ajustes.nombre_negocio
  const origen = window.location.origin
  const tareas = useMemo(
    () => tareasDeHoy(pedidos, enviados, reloj, { negocio, origen, horasCocina: ajustes.horas_cocina, horasCompras: ajustes.horas_compras }),
    [pedidos, enviados, reloj, negocio, origen, ajustes.horas_cocina, ajustes.horas_compras],
  )

  const armar = (tipo: TipoAviso, p: PedidoFila): Aviso => ({ pedido: p, tipo, texto: textoAviso(tipo, p, negocio, origen) })
  const falta = (tipo: TipoAviso, p: PedidoFila) =>
    !enviados.some((e) => e.pedido_id === p.id && e.tipo === tipo) && (tipo !== 'entregado' || conGracias(p, reloj))

  return {
    pedidos, enviados, ajustes, tamanos, conductores, tareas, reloj, cargado, error: errorGuardar ?? error, buscado,
    recargar, fijar, actualizar, pasar, asignar, armar, falta, marcar, desmarcar,
  }
}

/** Cómo se cobró el saldo (null: todavía no). */
export const cobro = (metodo: MetodoSaldo | null): Partial<PedidoFila> => ({
  saldo_metodo: metodo,
  saldo_pagado_at: metodo ? new Date().toISOString() : null,
})

export const nombreCorto = (p: Pick<PedidoFila, 'cliente_nombre'>) => p.cliente_nombre.trim().split(/\s+/)[0]
export const debe = (p: PedidoFila) => (p.saldo_pagado_at ? 0 : saldoDe(p))

import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { configurado, mensajeError, supabase, urlPublica } from '../lib/supabase'
import {
  AJUSTES_BASE, NOMBRE_METODO_SALDO, cop, enlaceWhatsapp, fechaHoraLarga, diaColombia, saldoDe,
  type Ajustes, type MetodoSaldo, type Tamano,
} from '../lib/reglas'
import { Campo, Copiar } from '../components/Comunes'
import { enlaceMaps, enlaceMapsTexto, enlaceWaze, enlaceWazeTexto } from '../lib/ubicacion'
import { agruparAvisos, avisosPendientes, NOMBRE_AVISO, textoAviso, type Aviso, type AvisoEnviado, type PedidoAviso } from '../lib/avisos'
import { Cocina } from './Cocina'
import { Rutas } from './Rutas'
import { Ventas } from './Ventas'
import { AvisoNuevos, useAlertaPedidos } from '../components/AlertaPedidos'
import { codigoValido, enlaceSeguimiento } from '../lib/seguimiento'
import { InstalarPanel } from '../components/Instalar'
import { AvisosPush } from '../components/AvisosPush'

const ESTADOS = [
  ['nuevo', 'Nuevo'],
  ['confirmado', 'Pago confirmado'],
  ['preparando', 'Preparando'],
  ['en_camino', 'En camino'],
  ['entregado', 'Entregado'],
  ['cancelado', 'Cancelado'],
] as const
type Estado = (typeof ESTADOS)[number][0]

interface PedidoFila {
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
  estado: Estado
  codigo?: string | null
  abono?: number | null
  saldo_metodo?: MetodoSaldo | null
  saldo_pagado_at?: string | null
}

export default function Admin() {
  const [session, setSession] = useState<Session | null>(null)
  const [listo, setListo] = useState(false)
  const [autorizado, setAutorizado] = useState<boolean | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setListo(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) {
      setAutorizado(null)
      return
    }
    supabase.rpc('es_equipo').then(({ data }) => setAutorizado(Boolean(data)))
  }, [session])

  if (!configurado) return <div className="admin"><p className="caja-error">Falta configurar Supabase (ver README).</p></div>
  if (!listo) return <div className="cargando">Cargando…</div>
  if (!session) return <Login />
  if (autorizado === null) return <div className="cargando">Cargando…</div>
  if (!autorizado) {
    return (
      <div className="admin">
        <div className="tarjeta">
          <p>
            El correo <strong>{session.user.email}</strong> no está en el equipo. Agrégalo en Supabase (tabla <code>equipo</code>).
          </p>
          <button className="btn btn-secundario" onClick={() => supabase.auth.signOut()}>
            Salir
          </button>
        </div>
      </div>
    )
  }
  return <Panel email={session.user.email ?? ''} />
}

function Login() {
  const [email, setEmail] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const entrar = async (e: FormEvent) => {
    e.preventDefault()
    setOcupado(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: clave })
    setOcupado(false)
    if (error) setError(error.message.includes('Invalid login') ? 'Correo o contraseña incorrectos' : mensajeError(error))
  }

  return (
    <div className="admin">
      <form className="tarjeta login" onSubmit={entrar}>
        <img className="login-logo" src="/logo-192.png" alt="La Mejor Lechonería" width="120" height="120" />
        <h1>La Mejor Lechonería · Panel</h1>
        <Campo etiqueta="Correo">
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Campo>
        <Campo etiqueta="Contraseña">
          <input type="password" autoComplete="current-password" required value={clave} onChange={(e) => setClave(e.target.value)} />
        </Campo>
        {error && <p className="campo-error">{error}</p>}
        <button className="btn btn-primario btn-bloque" disabled={ocupado}>
          {ocupado ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  )
}

type Pestana = 'pedidos' | 'cocina' | 'rutas' | 'mensajes' | 'ventas' | 'ajustes'

const PESTANAS: [Pestana, string, string][] = [
  ['pedidos', '📋', 'Pedidos'],
  ['cocina', '🔥', 'Cocina'],
  ['rutas', '🚚', 'Rutas'],
  ['mensajes', '💬', 'Mensajes'],
  ['ventas', '📊', 'Ventas'],
  ['ajustes', '⚙️', 'Ajustes'],
]

function Panel({ email }: { email: string }) {
  const [pestana, setPestana] = useState<Pestana>('pedidos')
  const avisos = useAvisos()
  const alerta = useAlertaPedidos()
  return (
    <div className="admin">
      <header className="admin-cabecera">
        <img src="/logo-192.png" alt="" width="38" height="38" />
        <strong>La Mejor Lechonería</strong>
        <nav>
          {PESTANAS.map(([clave, icono, nombre]) => (
            <button key={clave} className={pestana === clave ? 'sel' : ''} onClick={() => setPestana(clave)}>
              <span className="pestana-icono" aria-hidden="true">
                {icono}
              </span>
              <span className="pestana-nombre">
                {nombre}
                {clave === 'mensajes' && avisos.pendientes.length > 0 && <span className="globo">{avisos.pendientes.length}</span>}
              </span>
            </button>
          ))}
        </nav>
        <button
          className={`btn-campana${alerta.sonido ? '' : ' apagada'}`}
          onClick={alerta.alternarSonido}
          title={alerta.sonido ? 'Sonido de pedidos nuevos: encendido (toca para apagar)' : 'Sonido de pedidos nuevos: apagado (toca para encender)'}
          aria-label={alerta.sonido ? 'Apagar el sonido de pedidos nuevos' : 'Encender el sonido de pedidos nuevos'}
          aria-pressed={alerta.sonido}
        >
          {alerta.sonido ? '🔔' : '🔕'}
        </button>
        <button className="btn-enlace" onClick={() => supabase.auth.signOut()} title={email}>
          Salir
        </button>
      </header>
      <AvisoNuevos alerta={alerta} ver={() => setPestana('pedidos')} compacto={pestana !== 'pedidos'} />
      {pestana === 'pedidos' && <Pedidos avisos={avisos} />}
      {pestana === 'cocina' && <Cocina alCambiar={avisos.recargar} irAAjustes={() => setPestana('ajustes')} irAPedidos={() => setPestana('pedidos')} />}
      {pestana === 'rutas' && <Rutas />}
      {pestana === 'mensajes' && <Mensajes avisos={avisos} />}
      {pestana === 'ventas' && <Ventas />}
      {pestana === 'ajustes' && <AjustesForm />}
    </div>
  )
}

// ---------------------------------------------------------------------------
//  Pedidos (en vivo)
// ---------------------------------------------------------------------------

/**
 * Filtro de búsqueda para Supabase: un número busca por N.° de pedido y por
 * celular; un texto, por nombre, barrio y dirección. Vacío o muy corto: null.
 */
function filtroDeBusqueda(texto: string): string | null {
  const t = texto.trim().replace(/[,()*%\\"]/g, ' ').replace(/\s+/g, ' ').trim()
  if (t.length < 2) return null
  const digitos = t.replace(/\D/g, '')
  if (digitos.length >= 2 && digitos.length === t.replace(/[\s.#-]/g, '').length) {
    const n = Number(digitos)
    return [digitos.length <= 7 ? `numero.eq.${n}` : null, `cliente_celular.ilike.*${digitos}*`].filter(Boolean).join(',')
  }
  return ['cliente_nombre', 'barrio', 'direccion'].map((c) => `${c}.ilike.*${t}*`).join(',')
}

function Pedidos({ avisos }: { avisos: Avisos }) {
  const [filtro, setFiltro] = useState<'proximos' | 'todos'>('proximos')
  const [texto, setTexto] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [pedidos, setPedidos] = useState<PedidoFila[] | null>(null)
  const [enlaces, setEnlaces] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    try {
      let q = supabase.from('pedidos').select('*')
      const filtroBusqueda = filtroDeBusqueda(busqueda)
      if (filtroBusqueda) {
        // Buscar en todos los pedidos (no solo los próximos).
        q = q.or(filtroBusqueda).order('created_at', { ascending: false }).limit(50)
      } else if (filtro === 'proximos') {
        // Sin límite de fecha: lo que quedó sin cerrar de otros días sale primero, no se pierde.
        q = q.not('estado', 'in', '(entregado,cancelado)').order('entrega')
      } else {
        q = q.order('created_at', { ascending: false }).limit(200)
      }
      const { data, error } = await q
      if (error) throw error
      const filas = data as PedidoFila[]
      setPedidos(filas)
      setError(null)
      const rutas = filas.map((p) => p.comprobante).filter((r): r is string => Boolean(r))
      if (rutas.length) {
        const { data: firmados } = await supabase.storage.from('comprobantes').createSignedUrls(rutas, 3600)
        const m: Record<string, string> = {}
        for (const f of firmados ?? []) if (f.path && f.signedUrl) m[f.path] = f.signedUrl
        setEnlaces(m)
      }
    } catch (e) {
      setError(mensajeError(e))
    }
  }, [filtro, busqueda])

  // Espera a que deje de escribir para buscar.
  useEffect(() => {
    const id = setTimeout(() => setBusqueda(texto), 350)
    return () => clearTimeout(id)
  }, [texto])

  useEffect(() => {
    cargar()
    const canal = supabase
      .channel('pedidos-panel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, () => cargar())
      .subscribe()
    const id = setInterval(cargar, 60_000)
    return () => {
      clearInterval(id)
      supabase.removeChannel(canal)
    }
  }, [cargar])

  /** Guarda un cambio del pedido y lo muestra de una vez. Devuelve si se pudo. */
  const actualizar = async (p: PedidoFila, cambio: Partial<PedidoFila>): Promise<boolean> => {
    setPedidos((ps) => ps?.map((x) => (x.id === p.id ? { ...x, ...cambio } : x)) ?? null)
    const { error } = await supabase.from('pedidos').update(cambio).eq('id', p.id)
    if (error) {
      void cargar().then(() => setError(mensajeError(error))) // recargar borra el error: se muestra después
    }
    avisos.recargar()
    return !error
  }

  /** Cambio a mano desde la lista: pregunta antes de lo que no se debe tocar por error. */
  const cambiarEstado = (p: PedidoFila, estado: Estado) => {
    const pagado = cop(p.abono ?? p.total)
    if (
      estado === 'cancelado' &&
      !confirm(`¿Cancelar el pedido N.° ${p.numero} de ${p.cliente_nombre}? Ese día vuelve a quedar con cupo para otro cliente.\n\nEl cliente subió un comprobante por ${pagado}: acuerden qué pasa con ese pago.`)
    )
      return
    if (
      p.estado === 'nuevo' &&
      ['preparando', 'en_camino', 'entregado'].includes(estado) &&
      !confirm(`El pago del pedido N.° ${p.numero} no está confirmado. ¿Ya revisaste que llegaron ${pagado}?`)
    )
      return
    void actualizar(p, { estado })
  }

  /** "Pago OK y avisar": confirma el pago y deja marcado el mensaje que se abre en WhatsApp. */
  const confirmarPago = async (a: Aviso, p: PedidoFila) => {
    avisos.marcar(a, false)
    if (!(await actualizar(p, { estado: 'confirmado' }))) {
      avisos.desmarcar({ pedido_id: p.id, tipo: a.tipo, omitido: false, enviado_at: '', enviado_por: null })
    }
  }

  const cambiarCobro = (p: PedidoFila, metodo: MetodoSaldo | null) =>
    actualizar(p, { saldo_metodo: metodo, saldo_pagado_at: metodo ? new Date().toISOString() : null })

  const hoy = diaColombia(Date.now())

  return (
    <section className="admin-seccion">
      <AvisosPush compacto />
      <div className="filtros filtros-pedidos">
        <button className={filtro === 'proximos' && !busqueda ? 'sel' : ''} onClick={() => (setFiltro('proximos'), setTexto(''))}>
          Por entregar
        </button>
        <button className={filtro === 'todos' && !busqueda ? 'sel' : ''} onClick={() => (setFiltro('todos'), setTexto(''))}>
          Todos
        </button>
        <input
          type="search"
          className="buscar-pedidos"
          placeholder="🔎 Buscar N.°, nombre, celular o barrio"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          aria-label="Buscar pedidos"
        />
      </div>
      {filtroDeBusqueda(busqueda) && pedidos && (
        <p className="sutil">
          {pedidos.length === 0 ? 'Ningún pedido coincide con' : `${pedidos.length === 50 ? '50 o más' : pedidos.length} ${pedidos.length === 1 ? 'pedido coincide' : 'pedidos coinciden'} con`}{' '}
          «{busqueda.trim()}».{' '}
          <button className="btn-enlace" onClick={() => setTexto('')}>
            Borrar búsqueda
          </button>
        </p>
      )}
      {error && <p className="caja-error">{error}</p>}
      {!pedidos ? (
        <div className="cargando">Cargando pedidos…</div>
      ) : pedidos.length === 0 ? (
        filtroDeBusqueda(busqueda) ? null : <p className="vacio">No hay pedidos {filtro === 'proximos' ? 'por entregar' : 'todavía'}.</p>
      ) : (
        <ul className="lista-pedidos">
          {pedidos.map((p) => (
            <li key={p.id} className={`tarjeta pedido estado-${p.estado}`}>
              <div className="pedido-cabeza">
                <strong>N.° {p.numero}</strong>
                <select value={p.estado} onChange={(e) => cambiarEstado(p, e.target.value as Estado)}>
                  {ESTADOS.map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <p className="pedido-entrega">📅 {fechaHoraLarga(Date.parse(p.entrega))}</p>
              {diaColombia(Date.parse(p.entrega)) < hoy && p.estado !== 'entregado' && p.estado !== 'cancelado' && (
                <p className="chip-aviso atrasado">⚠️ El día de entrega ya pasó: márcalo Entregado o Cancelado</p>
              )}
              <p>
                <strong>
                  {p.personas} personas{p.lata_precio > 0 && ` + ${p.lata_nombre}`}
                </strong>{' '}
                · {cop(p.total)}
              </p>
              <p>
                📍 {[p.direccion, p.barrio].filter(Boolean).join(', ')}
                {p.indicaciones && <span className="sutil"> · {p.indicaciones}</span>}
              </p>
              <p>
                👤 {p.cliente_nombre} · {p.cliente_celular}
              </p>
              <Cobro p={p} cambiar={(m) => cambiarCobro(p, m)} />
              <div className="pedido-acciones">
                {p.comprobante && enlaces[p.comprobante] ? (
                  <a className="btn btn-secundario" href={enlaces[p.comprobante]} target="_blank" rel="noreferrer">
                    Ver comprobante ({p.metodo_pago === 'nequi' ? 'Nequi' : 'transf.'})
                  </a>
                ) : (
                  <span className="sutil">Sin comprobante</span>
                )}
                {p.estado === 'nuevo' && <PagoOk a={avisos.armar('confirmado', p)} confirmar={(a) => confirmarPago(a, p)} />}
                {avisos.pendientes
                  .filter((a) => a.pedido.id === p.id)
                  .map((a) => (
                    <a
                      key={a.tipo}
                      className="btn btn-whatsapp"
                      href={enlaceWhatsapp(a.pedido.cliente_celular, a.texto)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => avisos.marcar(a, false)}
                    >
                      💬 Avisar: {NOMBRE_AVISO[a.tipo]}
                    </a>
                  ))}
                <a
                  className="btn btn-secundario"
                  href={enlaceWhatsapp(p.cliente_celular, `Hola ${p.cliente_nombre.split(' ')[0]}, `)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Escribir
                </a>
              </div>
              {/* Lo que se usa de vez en cuando va plegado para que la lista sea corta. */}
              <details className="pedido-mas">
                <summary>Mapa, enlace de seguimiento y desglose</summary>
                <p className="sutil">
                  Lechona {cop(p.precio_lechona)}
                  {p.lata_precio > 0 && ` + ${p.lata_nombre} ${cop(p.lata_precio)}`} + envío {cop(p.envio)} = {cop(p.total)}
                </p>
                <Ubicacion p={p} />
                {codigoValido(p.codigo) && (
                  <div className="pedido-acciones">
                    <Copiar texto={enlaceSeguimiento(p.codigo, window.location.origin)} etiqueta="🔗 Copiar enlace de seguimiento" />
                  </div>
                )}
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Un solo toque: confirma el pago y abre WhatsApp con "Confirmamos tu abono…". */
function PagoOk({ a, confirmar }: { a: Aviso; confirmar: (a: Aviso) => void }) {
  return (
    <a
      className="btn btn-whatsapp"
      href={enlaceWhatsapp(a.pedido.cliente_celular, a.texto)}
      target="_blank"
      rel="noreferrer"
      onClick={() => confirmar(a)}
    >
      ✅ Pago OK y avisar
    </a>
  )
}

/** Abono y saldo del pedido: cuánto falta cobrar al entregar y cómo se cobró. */
function Cobro({ p, cambiar }: { p: PedidoFila; cambiar: (m: MetodoSaldo | null) => void }) {
  const saldo = saldoDe(p)
  if (saldo === 0) return <p className="cobro cobro-listo">💳 Pagó todo al pedir</p>
  if (p.saldo_pagado_at) {
    return (
      <p className="cobro cobro-listo">
        ✓ Saldo de {cop(saldo)} cobrado
        {p.saldo_metodo ? ` en ${NOMBRE_METODO_SALDO[p.saldo_metodo]}` : ''} · {horaCorta(p.saldo_pagado_at)}{' '}
        <button className="btn-enlace" onClick={() => cambiar(null)}>
          Deshacer
        </button>
      </p>
    )
  }
  return (
    <div className="cobro cobro-pendiente">
      <span>
        💵 <strong>Cobrar {cop(saldo)}</strong> <span className="sutil">(abonó {cop(p.abono ?? 0)})</span>
      </span>
      <select value="" onChange={(e) => e.target.value && cambiar(e.target.value as MetodoSaldo)} aria-label="Marcar saldo cobrado">
        <option value="">Ya cobré…</option>
        <option value="efectivo">Cobrado en efectivo</option>
        <option value="nequi">Pagó por Nequi</option>
        <option value="transferencia">Pagó por transferencia</option>
      </select>
    </div>
  )
}

// ---------------------------------------------------------------------------
//  Mensajes a clientes: se envían a mano por WhatsApp y quedan marcados
//  para todo el equipo. (Más adelante: envío automático con la API de Meta.)
// ---------------------------------------------------------------------------

interface Avisos {
  pendientes: Aviso[]
  enviados: AvisoEnviado[]
  pedidos: Map<string, PedidoAviso>
  error: string | null
  cargado: boolean
  recargar: () => void
  /** El mensaje de un pedido, listo para mandar. */
  armar: (tipo: Aviso['tipo'], p: PedidoAviso) => Aviso
  marcar: (a: Aviso, omitido: boolean) => void
  desmarcar: (e: AvisoEnviado) => void
}

function useAvisos(): Avisos {
  const [pedidos, setPedidos] = useState<PedidoAviso[]>([])
  const [enviados, setEnviados] = useState<AvisoEnviado[]>([])
  const [negocio, setNegocio] = useState('La Mejor Lechonería')
  const [error, setError] = useState<string | null>(null)
  const [cargado, setCargado] = useState(false)
  const [reloj, setReloj] = useState(() => Date.now())

  const recargar = useCallback(async () => {
    try {
      const desde = new Date(Date.now() - 4 * 86_400_000).toISOString()
      const r1 = await supabase
        .from('pedidos')
        .select('*')
        .or(`entrega.gte.${desde},created_at.gte.${desde}`)
      if (r1.error) throw r1.error
      const ps = r1.data as PedidoAviso[]
      const ids = ps.map((p) => p.id)
      const r2 = ids.length
        ? await supabase.from('avisos_enviados').select('*').in('pedido_id', ids)
        : { data: [], error: null }
      if (r2.error) throw r2.error
      setPedidos(ps)
      setEnviados(r2.data as AvisoEnviado[])
      setError(null)
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setCargado(true)
    }
  }, [])

  useEffect(() => {
    recargar()
    supabase
      .from('ajustes')
      .select('nombre_negocio')
      .eq('id', 1)
      .single()
      .then(({ data }) => data?.nombre_negocio && setNegocio(data.nombre_negocio))
    const canal = supabase
      .channel('avisos-panel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, () => recargar())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'avisos_enviados' }, () => recargar())
      .subscribe()
    // Cada minuto: los recordatorios del día antes aparecen solos.
    const id = setInterval(() => {
      setReloj(Date.now())
      recargar()
    }, 60_000)
    return () => {
      clearInterval(id)
      supabase.removeChannel(canal)
    }
  }, [recargar])

  const pendientes = useMemo(() => avisosPendientes(pedidos, enviados, reloj, negocio, window.location.origin), [pedidos, enviados, reloj, negocio])
  const porId = useMemo(() => new Map(pedidos.map((p) => [p.id, p])), [pedidos])

  const armar = (tipo: Aviso['tipo'], p: PedidoAviso): Aviso => ({ pedido: p, tipo, texto: textoAviso(tipo, p, negocio, window.location.origin) })

  const marcar = (a: Aviso, omitido: boolean) => {
    const fila: AvisoEnviado = { pedido_id: a.pedido.id, tipo: a.tipo, omitido, enviado_at: new Date().toISOString(), enviado_por: null }
    setEnviados((es) => [...es.filter((e) => !(e.pedido_id === fila.pedido_id && e.tipo === fila.tipo)), fila])
    supabase
      .from('avisos_enviados')
      .upsert({ pedido_id: fila.pedido_id, tipo: fila.tipo, omitido, enviado_at: fila.enviado_at })
      .then(({ error }) => {
        if (error) {
          void recargar().then(() => setError(mensajeError(error))) // recargar borra el error: se muestra después
        }
      })
  }

  const desmarcar = (e: AvisoEnviado) => {
    setEnviados((es) => es.filter((x) => !(x.pedido_id === e.pedido_id && x.tipo === e.tipo)))
    supabase
      .from('avisos_enviados')
      .delete()
      .eq('pedido_id', e.pedido_id)
      .eq('tipo', e.tipo)
      .then(({ error }) => {
        if (error) {
          void recargar().then(() => setError(mensajeError(error))) // recargar borra el error: se muestra después
        }
      })
  }

  return { pendientes, enviados, pedidos: porId, error, cargado, recargar, armar, marcar, desmarcar }
}

function Mensajes({ avisos }: { avisos: Avisos }) {
  const recientes = avisos.enviados
    .filter((e) => avisos.pedidos.has(e.pedido_id) && Date.parse(e.enviado_at) > Date.now() - 86_400_000)
    .sort((a, b) => b.enviado_at.localeCompare(a.enviado_at))
  const grupos = agruparAvisos(avisos.pendientes, Date.now())

  return (
    <section className="admin-seccion">
      <p className="campo-ayuda">
        Mensajes para los clientes según cómo va su pedido. Toca <strong>Enviar por WhatsApp</strong>: se abre el chat con el
        mensaje listo, solo dale enviar. Queda marcado para todo el equipo.
      </p>
      {avisos.error && <p className="caja-error">{avisos.error}</p>}
      {!avisos.cargado ? (
        <div className="cargando">Cargando…</div>
      ) : avisos.pendientes.length === 0 ? (
        <p className="ok">✓ Todo al día: no hay mensajes por enviar.</p>
      ) : (
        <>
          {grupos.pronto.length > 0 && (
            <>
              <h3 className="subtitulo">Entregas de hoy y mañana ({grupos.pronto.length})</h3>
              <ul className="lista-pedidos">
                {grupos.pronto.map((a) => (
                  <TarjetaAviso key={`${a.pedido.id}:${a.tipo}`} a={a} marcar={avisos.marcar} />
                ))}
              </ul>
            </>
          )}
          {grupos.despues.length > 0 && (
            <>
              {/* Siguen siendo para enviar ya (p. ej. "pago confirmado"); solo van después. */}
              <h3 className="subtitulo">Entregas más adelante ({grupos.despues.length})</h3>
              <ul className="lista-pedidos">
                {grupos.despues.map((a) => (
                  <TarjetaAviso key={`${a.pedido.id}:${a.tipo}`} a={a} marcar={avisos.marcar} />
                ))}
              </ul>
            </>
          )}
        </>
      )}

      {recientes.length > 0 && (
        <>
          <h3 className="subtitulo">Enviados en las últimas 24 horas</h3>
          <ul className="lista-enviados">
            {recientes.map((e) => {
              const p = avisos.pedidos.get(e.pedido_id)!
              return (
                <li key={`${e.pedido_id}:${e.tipo}`}>
                  <span>
                    {e.omitido ? '⏭️' : '✓'} N.° {p.numero} · {p.cliente_nombre.split(' ')[0]} · {NOMBRE_AVISO[e.tipo]}
                    <span className="sutil">
                      {' '}
                      · {e.omitido ? 'no se envió' : 'enviado'} {horaCorta(e.enviado_at)}
                      {e.enviado_por ? ` por ${e.enviado_por.split('@')[0]}` : ''}
                    </span>
                  </span>
                  <button className="btn-enlace" onClick={() => avisos.desmarcar(e)}>
                    Volver a pendientes
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}

function horaCorta(iso: string) {
  return new Date(iso).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' })
}

function TarjetaAviso({ a, marcar }: { a: Aviso; marcar: (a: Aviso, omitido: boolean) => void }) {
  const [texto, setTexto] = useState(a.texto)
  const p = a.pedido
  return (
    <li className={`tarjeta aviso aviso-${a.tipo}`}>
      <div className="pedido-cabeza">
        <span className="etiqueta-aviso">{NOMBRE_AVISO[a.tipo]}</span>
        <span className="sutil">N.° {p.numero}</span>
      </div>
      <p>
        <strong>{p.cliente_nombre}</strong> · {p.cliente_celular}
        <br />
        <span className="sutil">Entrega: {fechaHoraLarga(Date.parse(p.entrega))}</span>
      </p>
      <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={6} aria-label="Mensaje" />
      <div className="pedido-acciones">
        <a
          className="btn btn-whatsapp"
          href={enlaceWhatsapp(p.cliente_celular, texto)}
          target="_blank"
          rel="noreferrer"
          onClick={() => marcar({ ...a, texto }, false)}
        >
          Enviar por WhatsApp
        </a>
        <button className="btn btn-secundario" onClick={() => marcar(a, true)}>
          No hace falta
        </button>
      </div>
    </li>
  )
}

// ---------------------------------------------------------------------------
//  Ajustes: envío, pagos, horarios y precios
// ---------------------------------------------------------------------------

type Texto = keyof Pick<
  Ajustes,
  'nombre_negocio' | 'whatsapp' | 'incluye' | 'lata_nombre' | 'nequi_numero' | 'nequi_titular' | 'banco_nombre' | 'banco_tipo' | 'banco_numero' | 'banco_titular' | 'banco_documento'
>
type Numero = keyof Pick<
  Ajustes,
  | 'envio' | 'anticipacion_horas' | 'hora_desde' | 'hora_hasta' | 'intervalo_min' | 'dias_adelante' | 'vigencia_dias'
  | 'lata_precio' | 'lata_desde' | 'cupo_diario' | 'abono' | 'horas_cocina' | 'horas_compras'
>

interface TamanoFila extends Tamano {
  activo: boolean
}

function AjustesForm() {
  const [a, setA] = useState<Ajustes | null>(null)
  const [tamanos, setTamanos] = useState<TamanoFila[]>([])
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  // Las horas de cocina y compras existen después de volver a correr schema.sql.
  const [conCocina, setConCocina] = useState(false)

  useEffect(() => {
    ;(async () => {
      const [r1, r2] = await Promise.all([
        supabase.from('ajustes').select('*').eq('id', 1).single(),
        supabase.from('tamanos').select('*').order('personas'),
      ])
      if (r1.error || r2.error) return setError(mensajeError(r1.error || r2.error))
      setA({ ...AJUSTES_BASE, ...(r1.data as Ajustes) })
      setConCocina('horas_cocina' in (r1.data as object))
      setTamanos(r2.data as TamanoFila[])
    })()
  }, [])

  if (error && !a) return <p className="caja-error">{error}</p>
  if (!a) return <div className="cargando">Cargando…</div>

  const txt = (k: Texto, etiqueta: string, ayuda?: string) => (
    <Campo etiqueta={etiqueta} ayuda={ayuda}>
      <input value={a[k] ?? ''} onChange={(e) => setA({ ...a, [k]: e.target.value })} />
    </Campo>
  )
  const num = (k: Numero, etiqueta: string, ayuda?: string) => (
    <Campo etiqueta={etiqueta} ayuda={ayuda}>
      <input
        inputMode="numeric"
        value={a[k]}
        onChange={(e) => setA({ ...a, [k]: Number(e.target.value.replace(/\D/g, '')) || 0 })}
      />
    </Campo>
  )

  const subirQr = async (f: File) => {
    setError(null)
    const ext = (f.name.split('.').pop() || 'png').toLowerCase()
    const ruta = `qr-nequi-${Date.now()}.${ext}`
    const { error } = await supabase.storage.from('publico').upload(ruta, f, { contentType: f.type, upsert: true })
    if (error) return setError(mensajeError(error))
    setA({ ...a, nequi_qr: ruta })
  }

  const guardar = async () => {
    setOcupado(true)
    setMensaje(null)
    setError(null)
    try {
      if (a.hora_hasta < a.hora_desde) throw new Error('La última hora de entrega debe ser después de la primera')
      if (conCocina && a.anticipacion_horas < a.horas_compras + a.horas_cocina)
        throw new Error(`La anticipación debe ser de al menos ${a.horas_compras + a.horas_cocina} horas (compras + cocina)`)
      const vacio = (s: string | null) => (s && s.trim() ? s.trim() : null)
      const { error: e1 } = await supabase
        .from('ajustes')
        .update({
          nombre_negocio: a.nombre_negocio.trim() || 'La Mejor Lechonería',
          whatsapp: vacio(a.whatsapp),
          envio: a.envio,
          anticipacion_horas: a.anticipacion_horas,
          hora_desde: a.hora_desde,
          hora_hasta: a.hora_hasta,
          intervalo_min: a.intervalo_min,
          dias_adelante: a.dias_adelante,
          cupo_diario: a.cupo_diario,
          abono: a.abono,
          ...(conCocina ? { horas_cocina: a.horas_cocina, horas_compras: a.horas_compras } : {}),
          vigencia_dias: a.vigencia_dias,
          incluye: a.incluye.trim(),
          lata_nombre: a.lata_nombre.trim() || 'Finca lata',
          lata_precio: a.lata_precio,
          lata_desde: a.lata_desde,
          nequi_numero: vacio(a.nequi_numero),
          nequi_titular: vacio(a.nequi_titular),
          nequi_qr: a.nequi_qr,
          banco_nombre: vacio(a.banco_nombre),
          banco_tipo: vacio(a.banco_tipo),
          banco_numero: vacio(a.banco_numero),
          banco_titular: vacio(a.banco_titular),
          banco_documento: vacio(a.banco_documento),
          updated_at: new Date().toISOString(),
        })
        .eq('id', 1)
      if (e1) throw e1
      const { error: e2 } = await supabase.from('tamanos').upsert(tamanos)
      if (e2) throw e2
      setMensaje('✓ Guardado. Los clientes ya ven los cambios.')
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setOcupado(false)
    }
  }

  const qr = urlPublica(a.nequi_qr)

  return (
    <section className="admin-seccion">
      <InstalarPanel />
      <AvisosPush />
      <p className="sutil ajustes-intro">Toca una sección para abrirla. Al terminar, toca <strong>Guardar cambios</strong>.</p>
      <Grupo titulo="Negocio, envío y abono" resumen={`Envío ${cop(a.envio)} · abono ${a.abono > 0 ? cop(a.abono) : 'no'}`}>
        {txt('nombre_negocio', 'Nombre del negocio', 'Sale en los mensajes, las rutas y los PDF')}
        {txt('whatsapp', 'WhatsApp que recibe los pedidos', 'Ej. 300 123 4567')}
        {num('envio', 'Envío en Bogotá ($)', `Hoy: ${cop(a.envio)}`)}
        {num(
          'abono',
          'Abono para separar el pedido ($)',
          a.abono > 0
            ? `El cliente paga ${cop(a.abono)} (o todo, si quiere) y el resto al recibir. 0 = se paga todo antes.`
            : 'Hoy: el cliente paga todo al pedir. Escribe el valor del abono para separar con abono.',
        )}
        {num('vigencia_dias', 'Días de vigencia de la cotización')}
        {txt('incluye', 'Qué incluye la lechona')}
      </Grupo>

      <Grupo
        titulo="Horarios y cupo"
        resumen={`${a.anticipacion_horas} h antes · ${a.cupo_diario > 0 ? `${a.cupo_diario} por día` : 'sin cupo'}`}
      >
        {conCocina && num('horas_compras', 'Horas de compras', 'Se sale a comprar esto antes de empezar a cocinar')}
        {conCocina && num('horas_cocina', 'Horas de cocina', 'Se empieza a cocinar esto antes de la entrega')}
        {num(
          'anticipacion_horas',
          'Anticipación mínima para pedir (horas)',
          conCocina
            ? `Compras + cocina = ${a.horas_compras + a.horas_cocina} h. Deja un margen: el cliente solo ve horarios desde ${a.anticipacion_horas} h después de pedir.`
            : 'El cliente solo ve horarios desde estas horas después de pedir.',
        )}
        {num('hora_desde', 'Primera hora de entrega (0–23)', 'Ej. 8 = 8:00 a. m.')}
        {num('hora_hasta', 'Última hora de entrega (0–23)', 'Ej. 18 = 6:00 p. m.')}
        <Campo etiqueta="Cada cuánto hay turno">
          <select value={a.intervalo_min} onChange={(e) => setA({ ...a, intervalo_min: Number(e.target.value) })}>
            <option value={30}>Cada 30 minutos</option>
            <option value={60}>Cada hora</option>
            <option value={120}>Cada 2 horas</option>
          </select>
        </Campo>
        {num('dias_adelante', 'Hasta cuántos días adelante se puede pedir')}
        {num(
          'cupo_diario',
          'Máximo de lechonas por día',
          a.cupo_diario > 0
            ? `Cuando un día llega a ${a.cupo_diario}, los clientes lo ven "Agotado". 0 = sin límite.`
            : 'Hoy: sin límite. Escribe cuántas lechonas alcanzan a preparar en un día.',
        )}
      </Grupo>

      <Grupo titulo="Precios" resumen={`${tamanos.filter((t) => t.activo).length} tamaños visibles`}>
        <ul className="tabla-precios">
          {tamanos.map((t, i) => (
            <li key={t.personas}>
              <span>{t.personas} personas</span>
              <input
                inputMode="numeric"
                value={t.precio}
                aria-label={`Precio ${t.personas} personas`}
                onChange={(e) => {
                  const precio = Number(e.target.value.replace(/\D/g, '')) || 0
                  setTamanos((ts) => ts.map((x, j) => (j === i ? { ...x, precio } : x)))
                }}
              />
              <label className="activo">
                <input
                  type="checkbox"
                  checked={t.activo}
                  onChange={(e) => setTamanos((ts) => ts.map((x, j) => (j === i ? { ...x, activo: e.target.checked } : x)))}
                />
                Visible
              </label>
            </li>
          ))}
        </ul>
        {txt('lata_nombre', 'Nombre del cobro aparte')}
        {num('lata_precio', 'Valor del cobro aparte ($)')}
        {num('lata_desde', 'Se cobra desde (personas)')}
      </Grupo>

      <Grupo titulo="Nequi" resumen={a.nequi_numero || 'sin número'}>
        {txt('nequi_numero', 'Número Nequi')}
        {txt('nequi_titular', 'Titular', 'Como aparece en Nequi')}
        <Campo etiqueta="Código QR">
          <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && subirQr(e.target.files[0])} />
        </Campo>
        {qr && (
          <div className="qr-admin">
            <img src={qr} alt="QR de Nequi" />
            <button className="btn-enlace" onClick={() => setA({ ...a, nequi_qr: null })}>
              Quitar QR
            </button>
          </div>
        )}
      </Grupo>

      <Grupo titulo="Transferencia bancaria" resumen={a.banco_nombre || 'sin cuenta'}>
        {txt('banco_nombre', 'Banco', 'Ej. Bancolombia')}
        {txt('banco_tipo', 'Tipo de cuenta', 'Ahorros o Corriente')}
        {txt('banco_numero', 'Número de cuenta')}
        {txt('banco_titular', 'Titular')}
        {txt('banco_documento', 'Documento del titular (opcional)', 'Ej. CC 1.234.567')}
      </Grupo>

      {error && <p className="caja-error">{error}</p>}
      {mensaje && <p className="ok">{mensaje}</p>}
      <button className="btn btn-primario btn-bloque guardar" onClick={guardar} disabled={ocupado}>
        {ocupado ? 'Guardando…' : 'Guardar cambios'}
      </button>
    </section>
  )
}

/** Sección plegable de Ajustes: el título y un resumen de cómo está hoy. */
function Grupo({ titulo, resumen, children }: { titulo: string; resumen: string; children: ReactNode }) {
  return (
    <details className="tarjeta grupo-ajustes">
      <summary>
        <span className="grupo-titulo">{titulo}</span>
        <span className="grupo-resumen">{resumen}</span>
      </summary>
      <div className="grupo-cuerpo">{children}</div>
    </details>
  )
}

/** Botones para llegar: abrir en Google Maps o Waze, copiar la ubicación o mandársela al conductor. */
function Ubicacion({ p }: { p: PedidoFila }) {
  const punto = p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null
  const textoDireccion = [p.direccion, p.barrio, 'Bogotá'].filter(Boolean).join(', ')
  const maps = punto ? enlaceMaps(punto) : enlaceMapsTexto(textoDireccion)
  const waze = punto ? enlaceWaze(punto) : enlaceWazeTexto(textoDireccion)
  const ficha = [
    `Pedido N.° ${p.numero} · La Mejor Lechonería`,
    `Entrega: ${fechaHoraLarga(Date.parse(p.entrega))}`,
    `Lechona para ${p.personas} personas`,
    `Dirección: ${[p.direccion, p.barrio].filter(Boolean).join(', ')}`,
    ...(p.indicaciones ? [`Indicaciones: ${p.indicaciones}`] : []),
    `Recibe: ${p.cliente_nombre} · ${p.cliente_celular}`,
    `Google Maps: ${maps}`,
    `Waze: ${waze}`,
  ].join('\n')
  return (
    <div className="ubicacion-admin">
      <span className="sutil">{punto ? '📍 Ubicación marcada por el cliente' : '⚠️ Sin punto en el mapa: se busca por la dirección escrita'}</span>
      <div className="pedido-acciones">
        <a className="btn btn-mapa" href={maps} target="_blank" rel="noreferrer">
          Google Maps
        </a>
        <a className="btn btn-mapa" href={waze} target="_blank" rel="noreferrer">
          Waze
        </a>
        <Copiar texto={ficha} etiqueta="Copiar ubicación" />
        <a className="btn btn-secundario" href={`https://wa.me/?text=${encodeURIComponent(ficha)}`} target="_blank" rel="noreferrer">
          Enviar al conductor
        </a>
      </div>
    </div>
  )
}

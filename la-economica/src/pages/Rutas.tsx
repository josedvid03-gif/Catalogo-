import { Suspense, lazy, useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { mensajeError, supabase } from '../lib/supabase'
import { celularValido, cop, diaColombia, enlaceWhatsapp, fechaLarga, horaTexto, instanteColombia, saldoDe } from '../lib/reglas'
import { NOMBRE_ESTADO, type EstadoPedido } from '../lib/cocina'
import {
  distanciaKm, enlaceRutaMaps, ordenarRuta, ordenSugerido, porCobrar, punto, queLleva, textoDistancia, textoRuta, tokenNuevo,
  type Parada,
} from '../lib/rutas'
import { Copiar } from '../components/Comunes'

const MapaConductores = lazy(() => import('../components/MapaConductores'))

const DIA = 86_400_000
const COLUMNAS =
  'id, numero, entrega, personas, lata_nombre, lata_precio, cliente_nombre, cliente_celular, direccion, barrio, indicaciones, lat, lng, estado, orden_ruta, conductor_id, total, abono, saldo_metodo, saldo_pagado_at'

interface Conductor {
  id: string
  nombre: string
  celular: string
  activo: boolean
  token: string
}

interface ParadaFila extends Parada {
  conductor_id: string | null
}

export function enlaceConductor(token: string): string {
  return `${window.location.origin}/conductor/${token}`
}

/**
 * Rutas: asignar las entregas del día a cada conductor, ordenarlas y
 * mandarle la ruta por WhatsApp. El conductor la ve en su enlace privado.
 */
export function Rutas() {
  const hoy = diaColombia(Date.now())
  const [dia, setDia] = useState(hoy)
  const [conductores, setConductores] = useState<Conductor[] | null>(null)
  const [paradas, setParadas] = useState<ParadaFila[]>([])
  const [negocio, setNegocio] = useState('La Mejor Lechonería')
  const [error, setError] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    try {
      const desde = new Date(instanteColombia(dia, 0)).toISOString()
      const hasta = new Date(instanteColombia(dia, 0) + DIA).toISOString()
      const [r1, r2, r3] = await Promise.all([
        supabase.from('conductores').select('id, nombre, celular, activo, token').order('nombre'),
        supabase.from('pedidos').select(COLUMNAS).gte('entrega', desde).lt('entrega', hasta).neq('estado', 'cancelado'),
        supabase.from('ajustes').select('nombre_negocio').eq('id', 1).single(),
      ])
      if (r1.error) throw r1.error
      if (r2.error) throw r2.error
      setConductores(r1.data as Conductor[])
      setParadas(r2.data as ParadaFila[])
      if (r3.data?.nombre_negocio) setNegocio(r3.data.nombre_negocio)
      setError(null)
    } catch (e) {
      setError(mensajeError(e))
    }
  }, [dia])

  useEffect(() => {
    cargar()
    const canal = supabase
      .channel('rutas-panel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, () => cargar())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conductores' }, () => cargar())
      .subscribe()
    const id = setInterval(cargar, 60_000)
    return () => {
      clearInterval(id)
      supabase.removeChannel(canal)
    }
  }, [cargar])

  const fallo = (e: unknown) => {
    void cargar().then(() => setError(mensajeError(e))) // recargar borra el error: se muestra después
  }

  /** Guarda varios cambios de pedidos a la vez (y los muestra de una vez). */
  const guardarParadas = async (cambios: { id: string; conductor_id?: string | null; orden_ruta: number | null }[]) => {
    setParadas((ps) => ps.map((p) => ({ ...p, ...cambios.find((c) => c.id === p.id) })))
    const resultados = await Promise.all(
      cambios.map(({ id, ...c }) => supabase.from('pedidos').update(c).eq('id', id)),
    )
    const e = resultados.find((r) => r.error)?.error
    if (e) fallo(e)
  }

  const asignar = (p: ParadaFila, conductorId: string | null) => {
    // Va al final de la ruta del conductor nuevo.
    const enRuta = paradas.filter((x) => x.conductor_id === conductorId && conductorId && x.id !== p.id)
    const ultimo = Math.max(0, ...enRuta.map((x) => x.orden_ruta ?? 0))
    guardarParadas([{ id: p.id, conductor_id: conductorId, orden_ruta: conductorId ? ultimo + 1 : null }])
  }

  const reordenar = (lista: ParadaFila[]) => guardarParadas(lista.map((p, i) => ({ id: p.id, orden_ruta: i + 1 })))

  const mover = (lista: ParadaFila[], i: number, paso: -1 | 1) => {
    const j = i + paso
    if (j < 0 || j >= lista.length) return
    const nueva = [...lista]
    ;[nueva[i], nueva[j]] = [nueva[j], nueva[i]]
    reordenar(nueva)
  }

  const porConductor = useMemo(() => {
    const m = new Map<string | null, ParadaFila[]>()
    for (const p of paradas) {
      const k = p.conductor_id ?? null
      m.set(k, [...(m.get(k) ?? []), p])
    }
    for (const [k, v] of m) m.set(k, k ? ordenarRuta(v) : ordenarRuta(v.map((p) => ({ ...p, orden_ruta: null }))))
    return m
  }, [paradas])

  if (!conductores) return error ? <p className="caja-error">{error}</p> : <div className="cargando">Cargando rutas…</div>

  // Lo ya entregado sin conductor (por ejemplo, lo recogió el cliente) no hay que asignarlo: solo se cuenta.
  const sinConductor = porConductor.get(null) ?? []
  const sinAsignar = sinConductor.filter((p) => p.estado !== 'entregado')
  const entregadasSinConductor = sinConductor.length - sinAsignar.length
  const activos = conductores.filter((c) => c.activo)
  const titulo = fechaLarga(instanteColombia(dia, 12 * 60))
  const manana = diaColombia(Date.now() + DIA)
  const rutasHoy =
    dia === hoy
      ? conductores
          .filter((c) => porConductor.get(c.id)?.length)
          .map((c) => ({ id: c.id, nombre: c.nombre, pendientes: (porConductor.get(c.id) ?? []).filter((p) => p.estado !== 'entregado') }))
      : []

  const elegirConductor = (p: ParadaFila) => (
    <select
      className="select-conductor"
      value={p.conductor_id ?? ''}
      onChange={(e) => asignar(p, e.target.value || null)}
      aria-label={`Conductor del pedido ${p.numero}`}
    >
      <option value="">{p.conductor_id ? 'Quitar conductor' : 'Asignar a…'}</option>
      {conductores
        .filter((c) => c.activo || c.id === p.conductor_id)
        .map((c) => (
          <option key={c.id} value={c.id}>
            🚚 {c.nombre}
          </option>
        ))}
    </select>
  )

  return (
    <section className="admin-seccion rutas">
      {error && <p className="caja-error">{error}</p>}

      <div className="tarjeta">
        <div className="filtros">
          <button className={dia === hoy ? 'sel' : ''} onClick={() => setDia(hoy)}>
            Hoy
          </button>
          <button className={dia === manana ? 'sel' : ''} onClick={() => setDia(manana)}>
            Mañana
          </button>
          <input type="date" className="fecha-ruta" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} aria-label="Otro día" />
        </div>
        <h3 className="titulo-dia">{titulo.charAt(0).toUpperCase() + titulo.slice(1)}</h3>
        <p className="sutil">
          {paradas.length === 0
            ? 'No hay entregas este día.'
            : `${paradas.length} ${paradas.length === 1 ? 'entrega' : 'entregas'}${sinAsignar.length ? ` · ${sinAsignar.length} sin conductor` : ' · todas asignadas ✓'}${entregadasSinConductor ? ` · ${entregadasSinConductor} ya entregada${entregadasSinConductor === 1 ? '' : 's'} sin conductor` : ''}`}
        </p>
        {activos.length === 0 && <p className="ok">Agrega tus conductores abajo para poder asignarles las entregas.</p>}
      </div>

      {rutasHoy.some((r) => r.pendientes.length > 0) && (
        <Suspense fallback={<div className="tarjeta cargando">Cargando mapa…</div>}>
          <MapaConductores rutas={rutasHoy} />
        </Suspense>
      )}

      {sinAsignar.length > 0 && (
        <div className="tarjeta ruta sin-asignar">
          <h3>Sin conductor ({sinAsignar.length})</h3>
          <ol className="paradas">
            {sinAsignar.map((p) => (
              <ParadaAdmin key={p.id} p={p}>
                {elegirConductor(p)}
              </ParadaAdmin>
            ))}
          </ol>
        </div>
      )}

      {conductores.map((c) => {
        const lista = porConductor.get(c.id)
        if (!lista?.length) return null
        const pendientes = lista.filter((p) => p.estado !== 'entregado')
        const maps = enlaceRutaMaps(pendientes)
        const texto = textoRuta(c.nombre, titulo, lista, enlaceConductor(c.token), negocio)
        const aCobrar = lista.reduce((s, p) => s + porCobrar(p), 0)
        const cobrado = lista.filter((p) => p.saldo_pagado_at && p.total != null).reduce((s, p) => s + saldoDe({ total: p.total!, abono: p.abono }), 0)
        return (
          <div key={c.id} className="tarjeta ruta">
            <div className="cocina-titulo">
              <h3>🚚 {c.nombre}</h3>
              <span className="sutil">
                {lista.length} {lista.length === 1 ? 'entrega' : 'entregas'}
                {lista.length - pendientes.length > 0 && ` · ${lista.length - pendientes.length} entregada${lista.length - pendientes.length === 1 ? '' : 's'}`}
              </span>
            </div>
            {(aCobrar > 0 || cobrado > 0) && (
              <p className="ruta-cobro">
                {aCobrar > 0 && (
                  <span>
                    💵 Por cobrar: <strong>{cop(aCobrar)}</strong>
                  </span>
                )}
                {cobrado > 0 && <span className="sutil">✓ Ya cobró {cop(cobrado)}</span>}
              </p>
            )}
            <div className="ruta-acciones">
              <a className="btn btn-whatsapp" href={enlaceWhatsapp(c.celular, texto)} target="_blank" rel="noreferrer">
                Enviar ruta
              </a>
              {maps && (
                <a className="btn btn-mapa" href={maps} target="_blank" rel="noreferrer">
                  Ruta en Maps
                </a>
              )}
              <button className="btn btn-secundario" onClick={() => reordenar(ordenSugerido(lista))} disabled={lista.length < 2}>
                Ordenar por hora y cercanía
              </button>
            </div>
            <ol className="paradas">
              {lista.map((p, i) => {
                const antes = i > 0 ? punto(lista[i - 1]) : null
                const aqui = punto(p)
                return (
                  <ParadaAdmin key={p.id} p={p} n={i + 1} distancia={antes && aqui ? textoDistancia(distanciaKm(antes, aqui)) : null}>
                    <div className="parada-controles">
                      <button className="btn-mover" onClick={() => mover(lista, i, -1)} disabled={i === 0} aria-label="Subir">
                        ↑
                      </button>
                      <button className="btn-mover" onClick={() => mover(lista, i, 1)} disabled={i === lista.length - 1} aria-label="Bajar">
                        ↓
                      </button>
                      {elegirConductor(p)}
                    </div>
                  </ParadaAdmin>
                )
              })}
            </ol>
          </div>
        )
      })}

      <Conductores conductores={conductores} recargar={cargar} fallo={fallo} />
    </section>
  )
}

function ParadaAdmin({ p, n, distancia, children }: { p: ParadaFila; n?: number; distancia?: string | null; children: ReactNode }) {
  const estado = p.estado as EstadoPedido
  return (
    <li className={`parada estado-${p.estado}`}>
      {n != null && <span className="parada-num">{n}</span>}
      <div className="parada-info">
        <div className="parada-linea">
          <strong className="parada-hora">{horaTexto(Date.parse(p.entrega))}</strong>
          <span className={`chip-estado estado-${p.estado}`}>{NOMBRE_ESTADO[estado] ?? p.estado}</span>
        </div>
        <span>
          {queLleva(p)} · N.° {p.numero}
        </span>
        {porCobrar(p) > 0 && <span className="parada-cobro">💵 Cobrar {cop(porCobrar(p))}</span>}
        <span className="sutil">
          📍 {[p.direccion, p.barrio].filter(Boolean).join(', ')}
          {!punto(p) && ' (sin punto en el mapa)'}
          {distancia && ` · a ${distancia} de la anterior`}
        </span>
        {children}
      </div>
    </li>
  )
}

function Conductores({ conductores, recargar, fallo }: { conductores: Conductor[]; recargar: () => void; fallo: (e: unknown) => void }) {
  const [nombre, setNombre] = useState('')
  const [celular, setCelular] = useState('')
  const [aviso, setAviso] = useState<string | null>(null)

  const agregar = async (e: FormEvent) => {
    e.preventDefault()
    setAviso(null)
    if (nombre.trim().length < 2) return setAviso('Escribe el nombre del conductor')
    if (!celularValido(celular)) return setAviso('Escribe un celular de 10 dígitos (ej. 300 123 4567)')
    const { error } = await supabase.from('conductores').insert({ nombre: nombre.trim(), celular: celular.replace(/\D/g, '') })
    if (error) return fallo(error)
    setNombre('')
    setCelular('')
    recargar()
  }

  const cambiar = async (c: Conductor, cambios: Partial<Conductor>) => {
    const { error } = await supabase.from('conductores').update(cambios).eq('id', c.id)
    if (error) return fallo(error)
    recargar()
  }

  const quitar = async (c: Conductor) => {
    if (!confirm(`¿Quitar a ${c.nombre}? Sus entregas quedan sin conductor y su enlace deja de servir.`)) return
    const { error } = await supabase.from('conductores').delete().eq('id', c.id)
    if (error) return fallo(error)
    recargar()
  }

  return (
    <div className="tarjeta">
      <h3>Conductores</h3>
      <p className="campo-ayuda">
        Cada conductor tiene un <strong>enlace privado</strong> donde ve sus entregas de hoy y mañana, abre Maps o Waze, llama al
        cliente y marca <em>en camino</em> y <em>entregado</em>. No necesita cuenta ni contraseña: no compartas su enlace con nadie más.
      </p>
      {conductores.length > 0 && (
        <ul className="lista-conductores">
          {conductores.map((c) => {
            const enlace = enlaceConductor(c.token)
            return (
              <li key={c.id} className={c.activo ? '' : 'inactivo'}>
                <div>
                  <strong>{c.nombre}</strong>
                  <span className="sutil">
                    {' '}
                    · {c.celular}
                    {!c.activo && ' · apagado'}
                  </span>
                </div>
                <div className="pedido-acciones">
                  {c.activo && (
                    <>
                      <a
                        className="btn btn-whatsapp"
                        href={enlaceWhatsapp(c.celular, `Hola ${c.nombre.split(' ')[0]}, este es tu enlace para ver tus entregas de La Mejor Lechonería:\n${enlace}`)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Enviar enlace
                      </a>
                      <Copiar texto={enlace} etiqueta="Copiar enlace" />
                    </>
                  )}
                  <button
                    className="btn-enlace"
                    onClick={() => {
                      if (confirm(`¿Cambiar el enlace de ${c.nombre}? El enlace viejo deja de servir y hay que mandarle el nuevo.`)) {
                        cambiar(c, { token: tokenNuevo() })
                      }
                    }}
                  >
                    Cambiar enlace
                  </button>
                  <button className="btn-enlace" onClick={() => cambiar(c, { activo: !c.activo })}>
                    {c.activo ? 'Apagar' : 'Encender'}
                  </button>
                  <button className="btn-enlace" onClick={() => quitar(c)}>
                    Quitar
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <form className="nuevo-conductor" onSubmit={agregar}>
        <input placeholder="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} aria-label="Nombre del conductor" />
        <input
          placeholder="Celular"
          inputMode="tel"
          value={celular}
          onChange={(e) => setCelular(e.target.value)}
          aria-label="Celular del conductor"
        />
        <button className="btn btn-primario">Agregar</button>
      </form>
      {aviso && <p className="campo-error">{aviso}</p>}
    </div>
  )
}

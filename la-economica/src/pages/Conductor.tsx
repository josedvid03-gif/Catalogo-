import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { configurado, mensajeError, supabase } from '../lib/supabase'
import { NOMBRE_METODO_SALDO, cop, diaColombia, enlaceWhatsapp, fechaLarga, horaTexto, saldoDe, type MetodoSaldo } from '../lib/reglas'
import { distanciaKm, enlaceRutaMaps, enlacesParada, punto, queLleva, textoDistancia, type Parada } from '../lib/rutas'
import { textoSalida } from '../lib/avisos'
import { CompartirUbicacion } from '../components/CompartirUbicacion'

interface Entrega extends Parada {
  entregado_at: string | null
  /** Código de seguimiento, para el mensaje al cliente. */
  codigo?: string | null
}

interface Datos {
  ahora: string
  conductor: string
  negocio: string | null
  whatsapp_negocio: string | null
  entregas: Entrega[]
}

const DIA = 86_400_000
const DESHACER_MIN = 15

/**
 * Página del conductor (/conductor/<enlace>): sus entregas de hoy y mañana en
 * orden, con Maps, Waze, llamar al cliente y marcar "salí" y "entregado".
 */
export default function Conductor() {
  const { token = '' } = useParams()
  const [datos, setDatos] = useState<Datos | null>(null)
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'invalido' | 'error'>('cargando')
  const [error, setError] = useState<string | null>(null)
  const [dia, setDia] = useState<'hoy' | 'manana'>('hoy')
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [reloj, setReloj] = useState(() => Date.now())
  /** Hora del servidor menos la del celular (por si el reloj del celular está corrido). */
  const [desfase, setDesfase] = useState(0)

  const cargar = useCallback(async () => {
    try {
      const { data, error } = await supabase.rpc('conductor_entregas', { p_token: token })
      if (error) throw error
      if (!data) {
        setEstado('invalido')
        return
      }
      setDatos(data as Datos)
      setDesfase(Date.parse((data as Datos).ahora) - Date.now())
      setEstado('listo')
      setError(null)
    } catch (e) {
      setError(mensajeError(e))
      setEstado((s) => (s === 'listo' ? s : 'error'))
    }
  }, [token])

  useEffect(() => {
    cargar()
    const id = setInterval(() => {
      setReloj(Date.now())
      cargar()
    }, 60_000)
    const alVolver = () => document.visibilityState === 'visible' && cargar()
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [cargar])

  const ahora = reloj + desfase
  const hoy = diaColombia(ahora)
  const manana = diaColombia(ahora + DIA)
  // "Hoy" también trae lo que quedó sin marcar de días anteriores.
  const delDia = useCallback(
    (d: 'hoy' | 'manana') =>
      (datos?.entregas ?? []).filter((e) => {
        const suyo = diaColombia(Date.parse(e.entrega))
        return d === 'hoy' ? suyo <= hoy : suyo === manana
      }),
    [datos, hoy, manana],
  )
  const lista = useMemo(() => delDia(dia), [delDia, dia])

  const cobrar = async (e: Entrega, metodo: MetodoSaldo | null) => {
    setOcupado(e.id)
    try {
      const { data, error } = await supabase.rpc('conductor_cobrar', { p_token: token, p_pedido: e.id, p_metodo: metodo })
      if (error) throw error
      const r = data as { saldo_metodo: string | null; saldo_pagado_at: string | null }
      setDatos((d) => d && { ...d, entregas: d.entregas.map((x) => (x.id === e.id ? { ...x, ...r } : x)) })
    } catch (err) {
      alert(mensajeError(err))
      cargar()
    } finally {
      setOcupado(null)
    }
  }

  const marcar = async (e: Entrega, nuevo: 'en_camino' | 'entregado') => {
    setOcupado(e.id)
    try {
      const { data, error } = await supabase.rpc('conductor_marcar', { p_token: token, p_pedido: e.id, p_estado: nuevo })
      if (error) throw error
      const r = data as { estado: string; entregado_at: string | null }
      setDatos((d) => d && { ...d, entregas: d.entregas.map((x) => (x.id === e.id ? { ...x, ...r } : x)) })
    } catch (err) {
      alert(mensajeError(err))
      cargar()
    } finally {
      setOcupado(null)
    }
  }

  if (!configurado) return <Marco><p className="caja-error">La página aún no está conectada a la base de datos.</p></Marco>
  if (estado === 'cargando') return <Marco><div className="cargando">Cargando tus entregas…</div></Marco>
  if (estado === 'invalido') {
    return (
      <Marco>
        <div className="tarjeta">
          <h3>Este enlace ya no sirve</h3>
          <p className="sutil">Pídele a la lechonería que te mande tu enlace de entregas otra vez.</p>
        </div>
      </Marco>
    )
  }
  if (!datos) {
    return (
      <Marco>
        <div className="caja-error">
          <p>{error ?? 'No pudimos cargar tus entregas.'}</p>
          <button className="btn btn-secundario" onClick={cargar}>
            Intentar de nuevo
          </button>
        </div>
      </Marco>
    )
  }

  const pendientes = lista.filter((e) => e.estado !== 'entregado')
  const pendientesHoy = datos.entregas.some(
    (e) => diaColombia(Date.parse(e.entrega)) === hoy && ['confirmado', 'preparando', 'en_camino'].includes(e.estado),
  )
  const ruta = enlaceRutaMaps(pendientes)
  const negocio = datos.negocio || 'La Mejor Lechonería'
  const saldo = (e: Entrega) => (e.total == null ? 0 : saldoDe({ total: e.total, abono: e.abono }))
  const porCobrar = lista.filter((e) => !e.saldo_pagado_at).reduce((s, e) => s + saldo(e), 0)
  const cobrados = lista.filter((e) => e.saldo_pagado_at)
  const efectivo = cobrados.filter((e) => e.saldo_metodo === 'efectivo').reduce((s, e) => s + saldo(e), 0)
  const otros = cobrados.filter((e) => e.saldo_metodo !== 'efectivo').reduce((s, e) => s + saldo(e), 0)

  return (
    <Marco>
      <section className="intro">
        <h1>Hola, {datos.conductor.split(' ')[0]} 🚚</h1>
        <p>Tus entregas de {negocio}. Sigue el orden de arriba hacia abajo.</p>
      </section>
      {error && <p className="caja-error">{error}</p>}

      <CompartirUbicacion token={token} pendientes={pendientesHoy} />

      <div className="filtros">
        <button className={dia === 'hoy' ? 'sel' : ''} onClick={() => setDia('hoy')}>
          Hoy ({delDia('hoy').length})
        </button>
        <button className={dia === 'manana' ? 'sel' : ''} onClick={() => setDia('manana')}>
          Mañana ({delDia('manana').length})
        </button>
      </div>

      {lista.length === 0 ? (
        <p className="vacio">No tienes entregas {dia === 'hoy' ? 'hoy' : 'mañana'}.</p>
      ) : (
        <>
          <p className="sutil centro">
            {fechaLarga(dia === 'hoy' ? ahora : ahora + DIA)} · {pendientes.length === 0 ? '¡Todas entregadas! 🎉' : `${pendientes.length} por entregar`}
          </p>
          {(porCobrar > 0 || cobrados.length > 0) && (
            <div className="tarjeta caja-cobros">
              {porCobrar > 0 && (
                <p>
                  💵 Por cobrar: <strong>{cop(porCobrar)}</strong>
                </p>
              )}
              {efectivo > 0 && (
                <p>
                  Efectivo en tu bolsillo: <strong>{cop(efectivo)}</strong> <span className="sutil">(entrégalo en la lechonería)</span>
                </p>
              )}
              {otros > 0 && <p className="sutil">Pagado por Nequi o transferencia: {cop(otros)}</p>}
            </div>
          )}
          {ruta && (
            <a className="btn btn-mapa btn-bloque" href={ruta} target="_blank" rel="noreferrer">
              🗺️ Ver la ruta completa en Google Maps
            </a>
          )}
          <ol className="entregas-conductor">
            {lista.map((e, i) => {
              const antes = i > 0 ? punto(lista[i - 1]) : null
              const aqui = punto(e)
              const { maps, waze } = enlacesParada(e)
              const nombre = e.cliente_nombre.split(' ')[0]
              const hecha = e.estado === 'entregado'
              const puedeDeshacer = hecha && e.entregado_at && Date.parse(e.entregado_at) > ahora - DESHACER_MIN * 60_000
              const s = saldo(e)
              const falta = s > 0 && !e.saldo_pagado_at
              const puedeDeshacerCobro = e.saldo_pagado_at && Date.parse(e.saldo_pagado_at) > ahora - DESHACER_MIN * 60_000
              return (
                <li key={e.id} className={`tarjeta entrega-c estado-${e.estado}`}>
                  <div className="entrega-cabeza">
                    <span className="parada-num">{hecha ? '✓' : i + 1}</span>
                    <div>
                      <strong className="entrega-hora">{horaTexto(Date.parse(e.entrega))}</strong>
                      <span className="sutil"> · N.° {e.numero}</span>
                    </div>
                    {antes && aqui && <span className="sutil entrega-dist">{textoDistancia(distanciaKm(antes, aqui))}</span>}
                  </div>
                  {!hecha && diaColombia(Date.parse(e.entrega)) < hoy && (
                    <p className="chip-aviso atrasado">⚠️ Era para el {fechaLarga(Date.parse(e.entrega))}: si ya la entregaste, márcala</p>
                  )}
                  <p className="entrega-que">{queLleva(e)}</p>
                  <p>
                    📍 <strong>{e.direccion}</strong>
                    {e.barrio && `, ${e.barrio}`}
                    {e.indicaciones && (
                      <>
                        <br />
                        <span className="sutil">📝 {e.indicaciones}</span>
                      </>
                    )}
                  </p>
                  <p>
                    👤 {e.cliente_nombre} · {e.cliente_celular}
                  </p>
                  {e.estado === 'nuevo' && (
                    <p className="caja-error">⚠️ Este pedido aún no tiene el pago confirmado. Llama a la lechonería antes de entregarlo.</p>
                  )}
                  {s > 0 &&
                    (e.saldo_pagado_at ? (
                      <div className="cobro-c cobrado">
                        <span>
                          ✓ Cobrado {cop(s)}
                          {e.saldo_metodo ? ` en ${NOMBRE_METODO_SALDO[e.saldo_metodo as MetodoSaldo] ?? e.saldo_metodo}` : ''}
                        </span>
                        {puedeDeshacerCobro && !hecha && (
                          <button className="btn-enlace" onClick={() => cobrar(e, null)} disabled={ocupado === e.id}>
                            Deshacer
                          </button>
                        )}
                      </div>
                    ) : e.estado === 'en_camino' ? (
                      <div className="cobro-c">
                        <p className="cobro-c-titulo">
                          💵 Cobra <strong>{cop(s)}</strong>
                        </p>
                        <p className="sutil">¿Cómo te pagó?</p>
                        <div className="cobro-c-botones">
                          {(['efectivo', 'nequi', 'transferencia'] as const).map((m) => (
                            <button key={m} className="btn btn-secundario" disabled={ocupado === e.id} onClick={() => cobrar(e, m)}>
                              {m === 'efectivo' ? '💵 Efectivo' : m === 'nequi' ? '📱 Nequi' : '🏦 Transf.'}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      !hecha && <p className="cobro-aviso">💵 Al entregar cobras {cop(s)}</p>
                    ))}
                  {!hecha && (
                    <div className="entrega-botones">
                      <a className="btn btn-mapa" href={maps} target="_blank" rel="noreferrer">
                        Google Maps
                      </a>
                      <a className="btn btn-mapa" href={waze} target="_blank" rel="noreferrer">
                        Waze
                      </a>
                      <a className="btn btn-secundario" href={`tel:${e.cliente_celular}`}>
                        📞 Llamar
                      </a>
                      <a
                        className="btn btn-secundario"
                        href={enlaceWhatsapp(e.cliente_celular, `Hola ${nombre}, soy ${datos.conductor.split(' ')[0]} de ${negocio}. `)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        WhatsApp
                      </a>
                    </div>
                  )}
                  {hecha ? (
                    <div className="entrega-hecha">
                      <span>✓ Entregado{e.entregado_at ? ` a las ${horaTexto(Date.parse(e.entregado_at))}` : ''}</span>
                      {puedeDeshacer && (
                        <button className="btn-enlace" onClick={() => marcar(e, 'en_camino')} disabled={ocupado === e.id}>
                          Deshacer
                        </button>
                      )}
                    </div>
                  ) : e.estado === 'en_camino' ? (
                    <>
                      <button
                        className="btn btn-whatsapp btn-bloque"
                        disabled={ocupado === e.id || falta}
                        onClick={() => confirm(`¿Entregaste la lechona N.° ${e.numero} a ${nombre}?`) && marcar(e, 'entregado')}
                      >
                        {ocupado === e.id ? 'Guardando…' : '✓ Entregado'}
                      </button>
                      {falta && <p className="campo-ayuda centro">Primero anota cómo te pagó el saldo.</p>}
                    </>
                  ) : ocupado === e.id || e.estado === 'nuevo' ? (
                    <button className="btn btn-primario btn-bloque" disabled>
                      {ocupado === e.id ? 'Guardando…' : '🚚 Salí, avisar al cliente'}
                    </button>
                  ) : (
                    // Un solo toque: marca "en camino" y abre el mensaje para el cliente.
                    <a
                      className="btn btn-primario btn-bloque"
                      href={enlaceWhatsapp(
                        e.cliente_celular,
                        textoSalida(datos.conductor, { ...e, saldo: falta ? s : 0 }, negocio, window.location.origin),
                      )}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => marcar(e, 'en_camino')}
                    >
                      🚚 Salí, avisar al cliente
                    </a>
                  )}
                </li>
              )
            })}
          </ol>
        </>
      )}

      {datos.whatsapp_negocio && (
        <a
          className="btn btn-secundario btn-bloque"
          href={enlaceWhatsapp(datos.whatsapp_negocio, `Hola, soy ${datos.conductor} (conductor). `)}
          target="_blank"
          rel="noreferrer"
        >
          Escribir a la lechonería
        </a>
      )}
      <button className="btn-enlace centro" onClick={cargar}>
        Actualizar
      </button>
    </Marco>
  )
}

function Marco({ children }: { children: ReactNode }) {
  return (
    <div className="pagina conductor">
      <header className="cabecera">
        <div className="marca">
          <img className="marca-logo" src="/logo-192.png" alt="" width="58" height="58" />
          <div className="marca-textos">
            <span className="marca-nombre">La Mejor Lechonería</span>
            <span className="marca-sub">Entregas · conductor</span>
          </div>
        </div>
      </header>
      <main className="contenido">{children}</main>
    </div>
  )
}

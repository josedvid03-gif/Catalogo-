import { BotonInstagram, PieRedes } from '../components/Comunes'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { configurado, mensajeError, supabase } from '../lib/supabase'
import { cop, enlaceWhatsapp, fechaHoraLarga, horaTexto, saldoDe } from '../lib/reglas'
import { codigoValido, mensajeSeguimiento, pasosSeguimiento, type DatosSeguimiento } from '../lib/seguimiento'
import { textoCercania, textoHace } from '../lib/rastreo'

const ICONO: Record<DatosSeguimiento['estado'], string> = {
  nuevo: '🧾',
  confirmado: '✅',
  preparando: '🔥',
  en_camino: '🚚',
  entregado: '🐷',
  cancelado: '✖️',
}

/**
 * Seguimiento del cliente (/seguimiento/<codigo>): en qué va su pedido.
 * Se actualiza sola cada minuto y al volver a la página.
 */
export default function Seguimiento() {
  const { codigo = '' } = useParams()
  const [datos, setDatos] = useState<DatosSeguimiento | null>(null)
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'invalido' | 'error'>('cargando')
  const [error, setError] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    if (!codigoValido(codigo)) {
      setEstado('invalido')
      return
    }
    try {
      const { data, error } = await supabase.rpc('seguimiento', { p_codigo: codigo })
      if (error) throw error
      if (!data) {
        setEstado('invalido')
        return
      }
      setDatos(data as DatosSeguimiento)
      setEstado('listo')
      setError(null)
    } catch (e) {
      setError(mensajeError(e))
      setEstado((s) => (s === 'listo' ? s : 'error'))
    }
  }, [codigo])

  // En camino se actualiza cada 30 s (para ver acercarse al conductor); si no, cada minuto.
  const enCamino = datos?.estado === 'en_camino'
  useEffect(() => {
    cargar()
    const id = setInterval(cargar, enCamino ? 30_000 : 60_000)
    const alVolver = () => document.visibilityState === 'visible' && cargar()
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [cargar, enCamino])

  if (!configurado) return <Marco><p className="caja-error">La página aún no está conectada a la base de datos.</p></Marco>
  if (estado === 'cargando') return <Marco><div className="cargando">Buscando tu pedido…</div></Marco>
  if (estado === 'invalido') {
    return (
      <Marco>
        <div className="tarjeta">
          <h3>No encontramos este pedido</h3>
          <p className="sutil">Revisa que el enlace esté completo, o escríbenos por WhatsApp con tu número de pedido.</p>
          <Link className="btn btn-primario btn-bloque" to="/">
            Ir a la página de pedidos
          </Link>
        </div>
      </Marco>
    )
  }
  if (!datos) {
    return (
      <Marco>
        <div className="caja-error">
          <p>{error ?? 'No pudimos cargar tu pedido.'}</p>
          <button className="btn btn-secundario" onClick={cargar}>
            Intentar de nuevo
          </button>
        </div>
      </Marco>
    )
  }

  const m = mensajeSeguimiento(datos)
  const pasos = pasosSeguimiento(datos.estado)
  const cancelado = datos.estado === 'cancelado'
  const saldo = saldoDe(datos)

  return (
    <Marco>
      <section className={`tarjeta seg-estado seg-${datos.estado}`} aria-live="polite">
        <div className="seg-icono" aria-hidden="true">
          {ICONO[datos.estado]}
        </div>
        <p className="seg-numero">Pedido N.° {datos.numero}</p>
        <h1>{m.titulo}</h1>
        <p>{m.detalle}</p>
      </section>

      {datos.estado === 'en_camino' && (datos.conductor_km != null || datos.paradas_antes != null) && (
        <Cercania datos={datos} />
      )}

      {!cancelado && (
        <ol className="tarjeta seg-pasos">
          {pasos.map((p) => (
            <li key={p.clave} className={`seg-paso ${p.estado}`} aria-current={p.estado === 'actual' ? 'step' : undefined}>
              <span className="seg-punto" aria-hidden="true">
                {p.estado === 'hecho' ? '✓' : ''}
              </span>
              <span className="seg-texto">
                {p.titulo}
                {p.clave === 'entregado' && datos.entregado_at && (
                  <small> · a las {horaTexto(Date.parse(datos.entregado_at))}</small>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}

      <section className="tarjeta resumen">
        <dl className="detalle">
          <dt>Entrega</dt>
          <dd>{fechaHoraLarga(Date.parse(datos.entrega))}</dd>
          <dt>Lechona</dt>
          <dd>
            Para {datos.personas} personas{datos.lata_nombre ? ` + ${datos.lata_nombre}` : ''}
          </dd>
          <dt>Dirección</dt>
          <dd>{[datos.direccion, datos.barrio].filter(Boolean).join(', ')}</dd>
          <dt>Total</dt>
          <dd>{cop(datos.total)}</dd>
          {saldo > 0 && !cancelado && (
            <>
              <dt>Abono</dt>
              <dd>{cop(datos.abono ?? 0)} pagado</dd>
              <dt>Saldo</dt>
              <dd>
                {datos.saldo_pagado ? (
                  <>{cop(saldo)} · pagado ✓</>
                ) : (
                  <strong>{cop(saldo)} al recibir (efectivo o Nequi)</strong>
                )}
              </dd>
            </>
          )}
        </dl>
      </section>

      {datos.whatsapp_negocio && (
        <a
          className="btn btn-whatsapp btn-bloque"
          href={enlaceWhatsapp(datos.whatsapp_negocio, `Hola, tengo una pregunta sobre mi pedido N.° ${datos.numero}. `)}
          target="_blank"
          rel="noreferrer"
        >
          Escribir a {datos.negocio || 'La Mejor Lechonería'}
        </a>
      )}
      <p className="campo-ayuda centro">Esta página se actualiza sola. Guárdala para revisar cómo va tu pedido.</p>
      <Link className="btn-enlace centro" to="/">
        Hacer otro pedido
      </Link>
    </Marco>
  )
}

function Cercania({ datos }: { datos: DatosSeguimiento }) {
  const km = datos.conductor_km == null ? null : Number(datos.conductor_km)
  const c = textoCercania(datos.conductor, km, datos.paradas_antes ?? null)
  return (
    <section className="tarjeta seg-cercania" aria-live="polite">
      <div>
        <strong>{c.titulo}</strong>
        {c.detalle && <p>{c.detalle}</p>}
        {datos.conductor_visto && (
          <p className="sutil">Actualizado {textoHace(Date.parse(datos.ahora) - Date.parse(datos.conductor_visto))}</p>
        )}
      </div>
    </section>
  )
}

function Marco({ children }: { children: ReactNode }) {
  return (
    <div className="pagina seguimiento">
      <header className="cabecera">
        <div className="marca">
          <img className="marca-logo" src="/logo-192.png" alt="" width="58" height="58" />
          <div className="marca-textos">
            <span className="marca-nombre">La Mejor Lechonería</span>
            <span className="marca-sub">Tu pedido</span>
          </div>
          <BotonInstagram />
        </div>
      </header>
      <main className="contenido">{children}</main>
      <PieRedes />
    </div>
  )
}

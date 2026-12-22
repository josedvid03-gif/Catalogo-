import { BotonInstagram, PieRedes } from '../components/Comunes'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { configurado, mensajeError, supabase } from '../lib/supabase'
import { enlaceWhatsapp, fechaHoraLarga, horaTexto, pesos, saldoDe } from '../lib/reglas'
import { avanceDibujo, codigoValido, mensajeSeguimiento, pasosSeguimiento, type DatosSeguimiento } from '../lib/seguimiento'
import { Escena } from '../components/Escena'
import { textoCercania, textoHace } from '../lib/rastreo'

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
      <section className="seg-estado">
        {datos.estado !== 'cancelado' && <Escena estado={datos.estado} avance={avanceDibujo(datos)} texto={m.titulo} />}
        {!cancelado && (
          <ol className="linea-pasos" aria-label="Pasos del pedido">
            {pasos.map((p) => (
              <li
                key={p.clave}
                className={p.estado === 'pendiente' ? '' : p.estado === 'hecho' ? 'ya' : 'ya actual'}
                aria-current={p.estado === 'actual' ? 'step' : undefined}
              >
                {p.titulo}
              </li>
            ))}
          </ol>
        )}
        <div aria-live="polite">
          <span className="antetitulo">Pedido N.° {datos.numero}</span>
          <h1>{m.titulo}</h1>
          {datos.estado === 'en_camino' && (datos.conductor_km != null || datos.paradas_antes != null) && <Cercania datos={datos} />}
          <p>
            {m.detalle}
            {datos.estado === 'entregado' && datos.entregado_at && <> Llegó a las {horaTexto(Date.parse(datos.entregado_at))}</>}
          </p>
        </div>
      </section>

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
          <dd>{pesos(datos.total)}</dd>
          {saldo > 0 && !cancelado && (
            <>
              {Boolean(datos.abono) && (
                <>
                  <dt>Abono</dt>
                  <dd>{pesos(datos.abono ?? 0)} pagado</dd>
                </>
              )}
              <dt>{datos.abono ? 'Saldo' : 'Por pagar'}</dt>
              <dd>
                {datos.saldo_pagado ? (
                  <>{pesos(saldo)} · pagado</>
                ) : (
                  <strong>{pesos(saldo)} al recibir (efectivo o Nequi)</strong>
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
    <div className="seg-cercania">
      <strong>{c.titulo}</strong>
      <p>
        {c.detalle}
        {datos.conductor_visto && <> Actualizado {textoHace(Date.parse(datos.ahora) - Date.parse(datos.conductor_visto))}.</>}
      </p>
    </div>
  )
}

function Marco({ children }: { children: ReactNode }) {
  return (
    <div className="pagina cliente seguimiento">
      <header className="cabecera">
        <div className="marca">
          <img className="marca-logo" src="/logo-192.png" alt="" width="40" height="40" />
          <span className="marca-nombre">La Mejor Lechonería</span>
          <BotonInstagram />
        </div>
      </header>
      <main className="contenido">{children}</main>
      <PieRedes />
    </div>
  )
}

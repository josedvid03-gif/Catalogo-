import { useState } from 'react'
import { NOMBRE_METODO_SALDO, fechaHoraLarga, pesos, saldoDe } from '../lib/reglas'
import { NOMBRE_AVISO, type TipoAviso } from '../lib/avisos'
import { NOMBRE_ESTADO, type EstadoPedido } from '../lib/cocina'
import { cuandoEs, vencido } from '../lib/hoy'
import { A_MANO } from '../lib/manual'
import { codigoValido, enlaceSeguimiento } from '../lib/seguimiento'
import { enlaceMaps, enlaceMapsTexto, enlaceWaze, enlaceWazeTexto } from '../lib/ubicacion'
import { Copiar } from '../components/Comunes'
import { AlWhatsapp, Avisar, CobrarSaldo, Empezar, Entrega, Escribirle, RevisarPago, Salida } from './Acciones'
import { Comprobante } from './Comprobante'
import { cobro, debe, nombreCorto, type DatosPanel, type PedidoFila } from './usePanel'

const PASOS: [EstadoPedido, string][] = [
  ['nuevo', 'Pago'],
  ['preparando', 'Horno'],
  ['en_camino', 'En camino'],
  ['entregado', 'Entregada'],
]
/** En qué paso va: con el pago confirmado, lo que sigue es el horno. */
const PASO: Record<EstadoPedido, number> = { nuevo: 0, confirmado: 1, preparando: 1, en_camino: 2, entregado: 3, cancelado: -1 }

export function Detalle({ p, panel, corregir }: { p: PedidoFila; panel: DatosPanel; corregir: () => void }) {
  const [fallo, setFallo] = useState(false)
  const entrega = Date.parse(p.entrega)
  const saldo = saldoDe(p)
  const activo = p.estado !== 'entregado' && p.estado !== 'cancelado'
  const conductores = panel.conductores.filter((c) => c.activo || c.id === p.conductor_id)
  const paso = PASO[p.estado]
  const enviados = panel.enviados.filter((e) => e.pedido_id === p.id).sort((a, b) => a.enviado_at.localeCompare(b.enviado_at))
  const suelto = panel.tareas.porHacer.find((t) => t.tipo === 'mensaje' && t.pedido.id === p.id)?.aviso
  const cierra: TipoAviso | null = p.estado === 'entregado' || p.estado === 'cancelado' ? p.estado : null

  /** Cambio a mano: pregunta antes de lo que no se debe tocar por error. */
  const cambiarEstado = async (estado: EstadoPedido) => {
    const pagado = pesos(p.abono ?? p.total)
    if (
      estado === 'cancelado' &&
      !confirm(
        `¿Cancelar el pedido N.° ${p.numero} de ${p.cliente_nombre}? Ese día vuelve a quedar con cupo para otro cliente.` +
          ((p.abono ?? p.total) > 0 ? `\n\nEl cliente pagó ${pagado}: acuerden qué pasa con ese pago.` : ''),
      )
    )
      return
    if (
      p.estado === 'nuevo' &&
      ['preparando', 'en_camino', 'entregado'].includes(estado) &&
      !confirm(`El pago del pedido N.° ${p.numero} no está confirmado. ¿Ya revisaste que llegaron ${pagado}?`)
    )
      return
    setFallo(!(await panel.actualizar(p, { estado })))
  }

  return (
    <section>
      <p className="ante">N.° {p.numero}</p>
      <h1>
        {nombreCorto(p)}, {p.personas} personas
      </h1>
      {p.estado === 'cancelado' ? (
        <p className="nada">Este pedido está cancelado.</p>
      ) : (
        <ol className="linea-pasos" aria-label="En qué va">
          {PASOS.map(([, nombre], i) => (
            <li key={nombre} className={i < paso || p.estado === 'entregado' ? 'ya' : i === paso ? 'actual' : ''} aria-current={i === paso ? 'step' : undefined}>
              {nombre}
            </li>
          ))}
        </ol>
      )}
      {vencido(p, panel.reloj) && <p className="urgente">El día de entrega ya pasó. Márcalo como entregado o cancélalo abajo.</p>}

      {vencido(p, panel.reloj) || p.estado === 'en_camino' ? (
        <Entrega p={p} panel={panel}>
          <Escribirle p={p} />
        </Entrega>
      ) : p.estado === 'nuevo' ? (
        <RevisarPago p={p} panel={panel} />
      ) : p.estado === 'confirmado' ? (
        <Empezar p={p} panel={panel}>
          <Escribirle p={p} />
        </Empezar>
      ) : p.estado === 'preparando' ? (
        <Salida p={p} panel={panel}>
          <Escribirle p={p} />
        </Salida>
      ) : cierra && panel.falta(cierra, p) ? (
        <Avisar p={p} panel={panel} tipo={cierra} boton={cierra === 'entregado' ? 'Dar las gracias' : 'Avisar la cancelación'}>
          <Escribirle p={p} />
        </Avisar>
      ) : (
        <Escribirle p={p} />
      )}

      <dl className="detalle">
        <dt>Entrega</dt>
        <dd>
          {cuandoEs(entrega, panel.reloj)}
          <span className="sutil">{fechaHoraLarga(entrega).replace(/,.*/, '')}</span>
        </dd>
        <dt>Cliente</dt>
        <dd>
          {p.cliente_nombre}
          <a href={`tel:${p.cliente_celular}`}>{p.cliente_celular}</a>
        </dd>
        <dt>Lechona</dt>
        <dd>
          {p.personas} personas{p.lata_precio > 0 && ` y ${p.lata_nombre ?? 'Finca lata'}`}
        </dd>
        <Direccion p={p} />
        <dt>Conductor</dt>
        <dd>
          {conductores.length === 0 ? (
            <span className="sutil">Agrégalos en Más, Rutas</span>
          ) : (
            <select
              className="en-linea" value={p.conductor_id ?? ''} disabled={!activo}
              onChange={(e) => void panel.asignar(p, e.target.value || null)} aria-label="Conductor"
            >
              <option value="">Sin conductor</option>
              {conductores.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          )}
        </dd>
        <dt>Total</dt>
        <dd>
          {pesos(p.total)}
          <span className="sutil">
            Lechona {pesos(p.precio_lechona)}
            {p.lata_precio > 0 && `, ${p.lata_nombre} ${pesos(p.lata_precio)}`}, envío {pesos(p.envio)}
          </span>
        </dd>
        <dt>Pagó al pedir</dt>
        <dd>
          {p.abono === 0 ? 'Nada todavía' : `${pesos(p.abono ?? p.total)} por ${p.metodo_pago === 'nequi' ? 'Nequi' : 'transferencia'}`}
          {(p.comprobante || p.nota_interna !== A_MANO) && <Comprobante p={p} />}
        </dd>
        {saldo > 0 && (
          <>
            <dt>{p.saldo_pagado_at ? 'Saldo' : 'Por cobrar'}</dt>
            <dd>
              {pesos(saldo)}
              {p.saldo_pagado_at ? (
                <>
                  <span className="sutil">
                    Cobrado{p.saldo_metodo ? ` en ${NOMBRE_METODO_SALDO[p.saldo_metodo]}` : ''}, {cuandoEs(Date.parse(p.saldo_pagado_at), panel.reloj).toLowerCase()}
                  </span>
                  <button className="btn-enlace" onClick={() => void panel.actualizar(p, cobro(null))}>
                    Deshacer
                  </button>
                </>
              ) : (
                debe(p) > 0 && p.estado !== 'cancelado' && <CobrarSaldo p={p} panel={panel} />
              )}
            </dd>
          </>
        )}
        {(enviados.length > 0 || suelto) && (
          <>
            <dt>Mensajes</dt>
            <dd>
              {enviados.map((e) => (
                <span key={e.tipo} className="mensaje">
                  {NOMBRE_AVISO[e.tipo]}
                  <span className="sutil">
                    {e.omitido ? 'omitido' : `enviado ${cuandoEs(Date.parse(e.enviado_at), panel.reloj).toLowerCase()}`}
                  </span>
                  <button className="btn-enlace" onClick={() => panel.desmarcar(p.id, e.tipo)}>
                    {e.omitido ? 'Volver a pendientes' : 'No salió'}
                  </button>
                </span>
              ))}
              {suelto && suelto.tipo !== cierra && (
                <span className="mensaje">
                  {NOMBRE_AVISO[suelto.tipo]}
                  <AlWhatsapp p={p} texto={suelto.texto} clase="btn-enlace" alTocar={() => void panel.marcar(p.id, suelto.tipo, false)}>
                    Enviar
                  </AlWhatsapp>
                </span>
              )}
            </dd>
          </>
        )}
      </dl>

      {codigoValido(p.codigo) && p.estado !== 'cancelado' && <Copiar texto={enlaceSeguimiento(p.codigo, window.location.origin)} etiqueta="Copiar enlace de seguimiento" />}

      {p.nota_interna === A_MANO && (
        <button className="btn-enlace" onClick={corregir}>
          Corregir los datos
        </button>
      )}
      <details className="plegable">
        <summary>Corregir estado o cancelar</summary>
        <label className="campo">
          <span className="campo-etiqueta">Estado del pedido</span>
          <select value={p.estado} onChange={(e) => void cambiarEstado(e.target.value as EstadoPedido)}>
            {(Object.keys(NOMBRE_ESTADO) as EstadoPedido[]).map((e) => (
              <option key={e} value={e}>
                {NOMBRE_ESTADO[e]}
              </option>
            ))}
          </select>
        </label>
        <p className="sutil">Aquí solo cambia el estado. Si hay que avisarle al cliente, el mensaje queda en Hoy.</p>
        {fallo && <p className="campo-error">No se pudo guardar. Revisa la conexión e intenta otra vez.</p>}
      </details>
    </section>
  )
}

/** Dirección con sus mapas y la ficha para mandarle a quien entrega. */
function Direccion({ p }: { p: PedidoFila }) {
  const punto = p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null
  const escrita = [p.direccion, p.barrio, 'Bogotá'].filter(Boolean).join(', ')
  const maps = punto ? enlaceMaps(punto) : enlaceMapsTexto(escrita)
  const waze = punto ? enlaceWaze(punto) : enlaceWazeTexto(escrita)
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
    <>
      <dt>Dirección</dt>
      <dd>
        {[p.direccion, p.barrio].filter(Boolean).join(', ')}
        {p.indicaciones && <span className="sutil">{p.indicaciones}</span>}
        {!punto && <span className="sutil">Sin punto en el mapa: se busca por la dirección</span>}
        <span className="enlaces">
          <a href={maps} target="_blank" rel="noreferrer">
            Maps
          </a>
          <a href={waze} target="_blank" rel="noreferrer">
            Waze
          </a>
          <a href={`https://wa.me/?text=${encodeURIComponent(ficha)}`} target="_blank" rel="noreferrer">
            Compartir
          </a>
        </span>
      </dd>
    </>
  )
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import { mensajeError, supabase } from '../lib/supabase'
import { cop, diaColombia, instanteColombia } from '../lib/reglas'
import {
  copCorto,
  csvVentas,
  delPeriodo,
  moverPeriodo,
  rangoPeriodo,
  resumenVentas,
  variacion,
  type Barra,
  type PedidoVenta,
  type Rango,
  type TipoPeriodo,
} from '../lib/ventas'

const COLUMNAS =
  'numero, created_at, entrega, cliente_nombre, cliente_celular, barrio, personas, precio_lechona, lata_nombre, lata_precio, envio, total, abono, saldo_metodo, saldo_pagado_at, metodo_pago, estado'

const FRENTE_A: Record<TipoPeriodo, string> = { semana: 'frente a la semana anterior', mes: 'frente al mes anterior', anio: 'frente al año anterior' }
const SIN_ANTES: Record<TipoPeriodo, string> = { semana: 'la semana anterior', mes: 'el mes anterior', anio: 'el año anterior' }

/** Pestaña Ventas: cuánto se vendió, de qué tamaños, qué días, y el archivo para Excel. */
export function Ventas() {
  const [rango, setRango] = useState<Rango>(() => rangoPeriodo('mes', diaColombia(Date.now())))
  const [pedidos, setPedidos] = useState<PedidoVenta[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [barraSel, setBarraSel] = useState<string | null>(null)

  const previo = useMemo(() => moverPeriodo(rango, -1), [rango])

  const cargar = useCallback(async () => {
    try {
      // Este periodo y el anterior, para comparar.
      const { data, error } = await supabase
        .from('pedidos')
        .select(COLUMNAS)
        .gte('entrega', new Date(instanteColombia(previo.desde, 0)).toISOString())
        .lt('entrega', new Date(instanteColombia(rango.hasta, 0)).toISOString())
        .order('entrega')
        .limit(10000)
      if (error) throw error
      setPedidos(data as PedidoVenta[])
      setError(null)
    } catch (e) {
      setError(mensajeError(e))
    }
  }, [previo, rango])

  useEffect(() => {
    cargar()
    const canal = supabase
      .channel('ventas-panel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, () => cargar())
      .subscribe()
    return () => {
      supabase.removeChannel(canal)
    }
  }, [cargar])

  const r = useMemo(() => (pedidos ? resumenVentas(pedidos, rango) : null), [pedidos, rango])
  const antes = useMemo(() => (pedidos ? resumenVentas(pedidos, previo) : null), [pedidos, previo])

  const cambiarTipo = (tipo: TipoPeriodo) => {
    setRango(rangoPeriodo(tipo, diaColombia(Date.now())))
    setBarraSel(null)
  }
  const mover = (pasos: number) => {
    setRango((x) => moverPeriodo(x, pasos))
    setBarraSel(null)
  }
  const esActual = rango.desde <= diaColombia(Date.now()) && diaColombia(Date.now()) < rango.hasta

  const descargar = () => {
    if (!pedidos) return
    const blob = new Blob([csvVentas(delPeriodo(pedidos, rango))], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ventas-la-mejor-lechoneria-${rango.desde}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section className="admin-seccion ventas">
      <div className="tarjeta">
        <div className="filtros">
          {(['semana', 'mes', 'anio'] as const).map((t) => (
            <button key={t} className={rango.tipo === t ? 'sel' : ''} onClick={() => cambiarTipo(t)}>
              {t === 'semana' ? 'Semana' : t === 'mes' ? 'Mes' : 'Año'}
            </button>
          ))}
        </div>
        <div className="periodo">
          <button className="btn-mover" onClick={() => mover(-1)} aria-label="Periodo anterior">
            ‹
          </button>
          <h3>{rango.titulo}</h3>
          <button className="btn-mover" onClick={() => mover(1)} aria-label="Periodo siguiente">
            ›
          </button>
        </div>
        {!esActual && (
          <button className="btn-enlace" onClick={() => cambiarTipo(rango.tipo)}>
            Volver a {rango.tipo === 'semana' ? 'esta semana' : rango.tipo === 'mes' ? 'este mes' : 'este año'}
          </button>
        )}
      </div>

      {error && <p className="caja-error">{error}</p>}
      {!r || !antes ? (
        !error && <div className="cargando">Cargando ventas…</div>
      ) : (
        <>
          <div className="tarjeta venta-principal">
            <span className="venta-etiqueta">Vendido (abono o pago confirmado)</span>
            <strong className="venta-cifra">{cop(r.ventas)}</strong>
            <Comparacion actual={r.ventas} anterior={antes.ventas} tipo={rango.tipo} />
            <div className="venta-datos">
              <Dato valor={String(r.lechonas)} nombre={r.lechonas === 1 ? 'lechona' : 'lechonas'} />
              <Dato valor={r.personas.toLocaleString('es-CO')} nombre="personas" />
              <Dato valor={copCorto(r.ticket)} nombre="por pedido" />
            </div>
            <ul className="venta-lineas">
              <li>
                <span>Finca latas</span>
                <span>
                  {r.latas.n} · {cop(r.latas.total)}
                </span>
              </li>
              <li>
                <span>Envíos cobrados</span>
                <span>{cop(r.envios)}</span>
              </li>
              {r.porCobrar.n > 0 && (
                <li className="pendiente">
                  <span>Saldos por cobrar al entregar</span>
                  <span>
                    {r.porCobrar.n} · {cop(r.porCobrar.total)}
                  </span>
                </li>
              )}
              {r.efectivo.n > 0 && (
                <li>
                  <span>Saldos cobrados en efectivo</span>
                  <span>
                    {r.efectivo.n} · {cop(r.efectivo.total)}
                  </span>
                </li>
              )}
              {r.porConfirmar.n > 0 && (
                <li className="pendiente">
                  <span>Pago sin confirmar (no cuenta)</span>
                  <span>
                    {r.porConfirmar.n} · {cop(r.porConfirmar.total)}
                  </span>
                </li>
              )}
              {r.cancelados.n > 0 && (
                <li className="sutil">
                  <span>Cancelados</span>
                  <span>
                    {r.cancelados.n} · {cop(r.cancelados.total)}
                  </span>
                </li>
              )}
            </ul>
          </div>

          <div className="tarjeta">
            <h3>{rango.tipo === 'anio' ? 'Ventas por mes' : 'Ventas por día'}</h3>
            <Grafica barras={r.barras} sel={barraSel} elegir={setBarraSel} />
          </div>

          <div className="tarjeta">
            <h3>Por tamaño</h3>
            {r.porTamano.length === 0 ? (
              <p className="sutil">Sin ventas en este periodo.</p>
            ) : (
              <table className="tabla-tamanos">
                <thead>
                  <tr>
                    <th>Tamaño</th>
                    <th>Lechonas</th>
                    <th>Vendido</th>
                  </tr>
                </thead>
                <tbody>
                  {r.porTamano.map((t) => {
                    const max = Math.max(...r.porTamano.map((x) => x.n))
                    return (
                      <tr key={t.personas}>
                        <td>{t.personas} pers.</td>
                        <td>
                          <span className="barra-fila">
                            <span className="barra-pista" aria-hidden="true">
                              <span className="barra-h" style={{ width: `${(t.n / max) * 100}%` }} />
                            </span>
                            <span className="barra-h-num">{t.n}</span>
                          </span>
                        </td>
                        <td>{cop(t.total)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>

          {r.lechonas > 0 && (
            <div className="tarjeta">
              <h3>Cómo pagaron al pedir</h3>
              <ul className="venta-lineas">
                {(['nequi', 'transferencia'] as const).map((m) => (
                  <li key={m}>
                    <span>{m === 'nequi' ? 'Nequi' : 'Transferencia'}</span>
                    <span>
                      {r.metodos[m].n} · {cop(r.metodos[m].total)} · {Math.round((r.metodos[m].total / r.ventas) * 100)} %
                    </span>
                  </li>
                ))}
              </ul>
              {r.barrios.length > 0 && (
                <>
                  <h3>Barrios que más piden</h3>
                  <ol className="lista-barrios">
                    {r.barrios.map((b) => (
                      <li key={b.barrio}>
                        <span>{b.barrio}</span>
                        <span>
                          {b.n} {b.n === 1 ? 'pedido' : 'pedidos'}
                        </span>
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          )}

          <button className="btn btn-secundario btn-bloque" onClick={descargar}>
            ⬇ Descargar para Excel
          </button>
          <p className="campo-ayuda">
            Cuenta por el <strong>día de entrega</strong>. Suma el valor total de los pedidos con el abono o el pago confirmado (en
            preparación, en camino o entregados también), aunque el saldo se cobre al entregar. El archivo trae todos los pedidos del periodo, con su estado.
          </p>
        </>
      )}
    </section>
  )
}

function Dato({ valor, nombre }: { valor: string; nombre: string }) {
  return (
    <div className="venta-dato">
      <strong>{valor}</strong>
      <span>{nombre}</span>
    </div>
  )
}

function Comparacion({ actual, anterior, tipo }: { actual: number; anterior: number; tipo: TipoPeriodo }) {
  const v = variacion(actual, anterior)
  if (v === null) return <span className="venta-comp sutil">Sin ventas {SIN_ANTES[tipo]} para comparar</span>
  const clase = v > 0 ? 'sube' : v < 0 ? 'baja' : ''
  return (
    <span className={`venta-comp ${clase}`}>
      {v > 0 ? '▲' : v < 0 ? '▼' : '='} {Math.abs(v)} % {FRENTE_A[tipo]} ({cop(anterior)})
    </span>
  )
}

/** Barras de un solo color. Al tocar una barra se ve su valor arriba. */
function Grafica({ barras, sel, elegir }: { barras: Barra[]; sel: string | null; elegir: (c: string | null) => void }) {
  const max = Math.max(0, ...barras.map((b) => b.total))
  const elegida = barras.find((b) => b.clave === sel)
  const total = barras.reduce((s, b) => s + b.total, 0)
  const n = barras.reduce((s, b) => s + b.n, 0)
  if (max === 0) return <p className="sutil">Sin ventas en este periodo.</p>
  return (
    <div className="grafica">
      <p className="grafica-valor" aria-live="polite">
        {elegida ? (
          <>
            <strong>{elegida.larga}</strong>: {elegida.n} {elegida.n === 1 ? 'lechona' : 'lechonas'} · {cop(elegida.total)}
          </>
        ) : (
          <span className="sutil">
            Toca una barra para ver el detalle · {n} {n === 1 ? 'lechona' : 'lechonas'} en total
          </span>
        )}
      </p>
      <div className="grafica-area">
        <span className="grafica-max">{copCorto(max)}</span>
        <div className="grafica-barras" style={{ gridTemplateColumns: `repeat(${barras.length}, 1fr)` }}>
          {barras.map((b) => (
            <button
              key={b.clave}
              className={`grafica-col${b.clave === sel ? ' sel' : ''}`}
              onClick={() => elegir(b.clave === sel ? null : b.clave)}
              aria-label={`${b.larga}: ${b.n} lechonas, ${cop(b.total)}`}
              title={`${b.larga}: ${cop(b.total)}`}
            >
              <span className="grafica-barra" style={{ height: b.total ? `max(3px, ${(b.total / max) * 100}%)` : 0 }} />
            </button>
          ))}
        </div>
        <div className="grafica-ejes" style={{ gridTemplateColumns: `repeat(${barras.length}, 1fr)` }} aria-hidden="true">
          {barras.map((b) => (
            <span key={b.clave}>{b.corta}</span>
          ))}
        </div>
      </div>
      <p className="sutil grafica-total">Total: {cop(total)}</p>
    </div>
  )
}

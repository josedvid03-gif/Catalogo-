import { useCallback, useEffect, useMemo, useState } from 'react'
import { mensajeError, supabase } from '../lib/supabase'
import { diaColombia, fechaLarga, horaTexto, instanteColombia } from '../lib/reglas'
import {
  cuandoCorto, inicioPreparacion, nivelCupo, NOMBRE_ESTADO, nombreMes, resumenPorDia, semanasDelMes, sumarMes, tareasCocina,
  type EstadoPedido, type PedidoCocina, type ResumenDia, type Tarea,
} from '../lib/cocina'

const DIA = 86_400_000
const COLUMNAS = 'id, numero, entrega, personas, lata_nombre, lata_precio, estado, cliente_nombre, barrio, direccion, conductor_id'

interface Cerrado {
  dia: string
  motivo: string | null
}

/**
 * Cocina: qué lechona empezar y a qué hora, el calendario del mes con el
 * cupo de cada día y el detalle de lo que sale cada día.
 */
export function Cocina({ alCambiar, irAAjustes, irAPedidos }: { alCambiar: () => void; irAAjustes: () => void; irAPedidos: () => void }) {
  const [reloj, setReloj] = useState(() => Date.now())
  const hoy = diaColombia(reloj)
  const [mes, setMes] = useState(() => hoy.slice(0, 7))
  const [diaSel, setDiaSel] = useState(hoy)
  const [pedidos, setPedidos] = useState<PedidoCocina[] | null>(null)
  const [cerrados, setCerrados] = useState<Cerrado[]>([])
  const [horas, setHoras] = useState(14)
  const [compras, setCompras] = useState(2)
  const [cupo, setCupo] = useState(0)
  /** Conductores activos: ellos mismos avisan cuando salen. */
  const [conductores, setConductores] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    try {
      // El mes que se ve, y siempre desde ayer hasta pasado mañana para "Qué preparar".
      const inicioMes = instanteColombia(`${mes}-01`, 0)
      const finMes = instanteColombia(`${sumarMes(mes, 1)}-01`, 0)
      const ahora = Date.now()
      const desde = Math.min(inicioMes, instanteColombia(diaColombia(ahora - DIA), 0))
      const hasta = Math.max(finMes, instanteColombia(diaColombia(ahora + 3 * DIA), 0))
      const [r1, r2, r3, r4] = await Promise.all([
        supabase
          .from('pedidos')
          .select(COLUMNAS)
          .gte('entrega', new Date(desde).toISOString())
          .lt('entrega', new Date(hasta).toISOString())
          .order('entrega'),
        supabase.from('dias_cerrados').select('dia, motivo').gte('dia', diaColombia(desde)).lt('dia', diaColombia(hasta)),
        supabase.from('ajustes').select('*').eq('id', 1).single(),
        supabase.from('conductores').select('id, nombre').eq('activo', true),
      ])
      if (r1.error) throw r1.error
      if (r2.error) throw r2.error
      if (r3.error) throw r3.error
      if (r4.error) throw r4.error
      setPedidos(r1.data as PedidoCocina[])
      setCerrados(r2.data as Cerrado[])
      // horas_cocina llega al volver a correr schema.sql; antes de eso se usa la anticipación.
      setHoras(r3.data.horas_cocina ?? r3.data.anticipacion_horas)
      setCompras(r3.data.horas_compras ?? 0)
      setCupo(r3.data.cupo_diario ?? 0)
      setConductores(Object.fromEntries((r4.data as { id: string; nombre: string }[]).map((c) => [c.id, c.nombre.split(' ')[0]])))
      setError(null)
    } catch (e) {
      setError(mensajeError(e))
    }
  }, [mes])

  useEffect(() => {
    cargar()
    const canal = supabase
      .channel('cocina-panel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, () => cargar())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dias_cerrados' }, () => cargar())
      .subscribe()
    // Cada minuto: lo que toca empezar se mueve solo.
    const id = setInterval(() => {
      setReloj(Date.now())
      cargar()
    }, 60_000)
    return () => {
      clearInterval(id)
      supabase.removeChannel(canal)
    }
  }, [cargar])

  const tareas = useMemo(() => tareasCocina(pedidos ?? [], reloj, horas, compras), [pedidos, reloj, horas, compras])
  const porDia = useMemo(() => resumenPorDia(pedidos ?? []), [pedidos])
  const cerradoPorDia = useMemo(() => new Map(cerrados.map((c) => [c.dia, c])), [cerrados])

  const cambiarEstado = async (p: PedidoCocina, estado: EstadoPedido) => {
    setPedidos((ps) => ps?.map((x) => (x.id === p.id ? { ...x, estado } : x)) ?? null)
    const { error } = await supabase.from('pedidos').update({ estado }).eq('id', p.id)
    if (error) {
      void cargar().then(() => setError(mensajeError(error))) // recargar borra el error: se muestra después
    }
    alCambiar()
  }

  const cerrarDia = async (dia: string, motivo: string) => {
    setCerrados((cs) => [...cs.filter((c) => c.dia !== dia), { dia, motivo: motivo || null }])
    const { error } = await supabase.from('dias_cerrados').upsert({ dia, motivo: motivo.trim() || null })
    if (error) {
      void cargar().then(() => setError(mensajeError(error))) // recargar borra el error: se muestra después
    }
  }

  const abrirDia = async (dia: string) => {
    setCerrados((cs) => cs.filter((c) => c.dia !== dia))
    const { error } = await supabase.from('dias_cerrados').delete().eq('dia', dia)
    if (error) {
      void cargar().then(() => setError(mensajeError(error))) // recargar borra el error: se muestra después
    }
  }

  if (!pedidos) {
    return error ? <p className="caja-error">{error}</p> : <div className="cargando">Cargando cocina…</div>
  }

  const resumenSel = porDia.get(diaSel)

  return (
    <section className="admin-seccion cocina">
      {error && <p className="caja-error">{error}</p>}

      <div className="tarjeta">
        <div className="cocina-titulo">
          <h3>🔥 Qué preparar</h3>
          <span className="sutil">
            Hasta mañana · {compras > 0 && `${compras} h de compras + `}
            {horas} h de cocina antes de la entrega
          </span>
        </div>
        {tareas.porEmpezar.length === 0 && tareas.enPreparacion.length === 0 ? (
          <p className="ok">✓ Nada por empezar hasta mañana.</p>
        ) : (
          <ul className="tareas">
            {tareas.porEmpezar.map((t) => (
              <TareaFila key={t.pedido.id} t={t} ahora={reloj} cambiarEstado={cambiarEstado} revisarPago={irAPedidos} />
            ))}
          </ul>
        )}
        {tareas.enPreparacion.length > 0 && (
          <>
            <h4 className="cocina-sub">En preparación</h4>
            <ul className="tareas">
              {tareas.enPreparacion.map((t) => (
                <TareaFila
                  key={t.pedido.id}
                  t={t}
                  ahora={reloj}
                  cambiarEstado={cambiarEstado}
                  revisarPago={irAPedidos}
                  conductor={conductores[t.pedido.conductor_id ?? '']}
                />
              ))}
            </ul>
          </>
        )}
        {tareas.despues > 0 && (
          <p className="sutil">
            Y {tareas.despues} {tareas.despues === 1 ? 'lechona más' : 'lechonas más'} para después: míralas en el calendario.
          </p>
        )}
      </div>

      <div className="tarjeta">
        <div className="calendario-cabeza">
          <button className="btn-mes" onClick={() => setMes(sumarMes(mes, -1))} aria-label="Mes anterior">
            ‹
          </button>
          <h3>{nombreMes(mes)}</h3>
          <button className="btn-mes" onClick={() => setMes(sumarMes(mes, 1))} aria-label="Mes siguiente">
            ›
          </button>
        </div>
        <div className="calendario" role="grid" aria-label={`Calendario de ${nombreMes(mes)}`}>
          {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => (
            <span key={i} className="cal-semana">
              {d}
            </span>
          ))}
          {semanasDelMes(mes)
            .flat()
            .map((dia, i) => {
              if (!dia) return <span key={i} />
              const r = porDia.get(dia)
              const n = r?.lechonas ?? 0
              const cerrado = cerradoPorDia.has(dia)
              const nivel = nivelCupo(n, cupo)
              const clases = [
                'cal-dia',
                `cupo-${nivel}`,
                cerrado ? 'cerrado' : '',
                dia === hoy ? 'hoy' : '',
                dia === diaSel ? 'sel' : '',
                dia < hoy ? 'pasado' : '',
              ]
              return (
                <button
                  key={dia}
                  className={clases.filter(Boolean).join(' ')}
                  onClick={() => setDiaSel(dia)}
                  aria-pressed={dia === diaSel}
                  aria-label={`${fechaLarga(instanteColombia(dia, 12 * 60))}: ${n} ${n === 1 ? 'lechona' : 'lechonas'}${cerrado ? ', cerrado' : ''}`}
                >
                  <span className="cal-num">{Number(dia.slice(8))}</span>
                  {cerrado ? (
                    <span className="cal-cuenta">✕</span>
                  ) : n > 0 ? (
                    <span className="cal-cuenta">{cupo > 0 ? `${n}/${cupo}` : n}</span>
                  ) : null}
                </button>
              )
            })}
        </div>
        <p className="cal-leyenda">
          <span className="punto cupo-libre" /> Con pedidos
          {cupo > 0 && (
            <>
              <span className="punto cupo-casi" /> Casi lleno
              <span className="punto cupo-lleno" /> Lleno
            </>
          )}
          <span className="punto cerrado" /> Cerrado
        </p>
        <p className="sutil">
          {cupo > 0 ? `Cupo: ${cupo} lechonas por día. ` : 'Sin cupo diario. '}
          <button className="btn-enlace en-linea" onClick={irAAjustes}>
            Cambiar en Ajustes
          </button>
        </p>
      </div>

      <DetalleDia
        key={diaSel}
        dia={diaSel}
        hoy={hoy}
        r={resumenSel}
        cupo={cupo}
        horas={horas}
        ahora={reloj}
        cerrado={cerradoPorDia.get(diaSel) ?? null}
        cerrar={cerrarDia}
        abrir={abrirDia}
      />
    </section>
  )
}

function TareaFila({
  t,
  ahora,
  cambiarEstado,
  revisarPago,
  conductor,
}: {
  t: Tarea
  ahora: number
  cambiarEstado: (p: PedidoCocina, e: EstadoPedido) => void
  revisarPago: () => void
  /** Nombre del conductor asignado, si tiene. */
  conductor?: string
}) {
  const p = t.pedido
  const enHorno = p.estado === 'preparando'
  return (
    <li className={`tarea${t.atrasada ? ' atrasada' : ''}${enHorno ? ' en-horno' : ''}`}>
      <div className="tarea-hora">
        {enHorno ? (
          <>
            <span>Entregar</span>
            <strong>{cuandoCorto(t.entrega, ahora)}</strong>
          </>
        ) : (
          <>
            <span>{t.atrasada ? '⚠️ Debía empezar' : 'Cocinar'}</span>
            <strong>{cuandoCorto(t.inicio, ahora)}</strong>
          </>
        )}
      </div>
      <div className="tarea-info">
        <strong>
          {p.personas} personas{p.lata_precio > 0 && ` + ${p.lata_nombre ?? 'Finca lata'}`}
        </strong>
        <span className="sutil">
          N.° {p.numero} · {p.cliente_nombre.split(' ')[0]}
          {p.barrio ? ` · ${p.barrio}` : ''}
          {!enHorno && ` · entrega ${cuandoCorto(t.entrega, ahora)}`}
        </span>
        {!enHorno && t.compras < t.inicio && (
          <span className={t.compras <= ahora && !t.atrasada ? 'chip-compras ya' : 'chip-compras'}>
            🛒 {t.compras <= ahora && !t.atrasada ? 'Hora de comprar' : `Compras ${cuandoCorto(t.compras, ahora)}`}
          </span>
        )}
        {t.sinPago && <span className="chip-aviso">Pago sin confirmar</span>}
      </div>
      {enHorno && conductor ? (
        // El conductor marca la salida en su página: así el cliente ve "va en camino" cuando de verdad salió.
        <p className="tarea-boton tarea-salida">
          🚚 {conductor} avisa al salir ·{' '}
          <button className="btn-enlace en-linea" onClick={() => cambiarEstado(p, 'en_camino')}>
            Ya salió
          </button>
        </p>
      ) : enHorno ? (
        <button className="btn btn-primario tarea-boton" onClick={() => cambiarEstado(p, 'en_camino')}>
          Ya salió a entregar
        </button>
      ) : t.sinPago ? (
        <button className="btn btn-secundario tarea-boton" onClick={revisarPago}>
          Revisar el pago
        </button>
      ) : (
        <button className="btn btn-primario tarea-boton" onClick={() => cambiarEstado(p, 'preparando')}>
          Empezar
        </button>
      )}
    </li>
  )
}

function DetalleDia({
  dia,
  hoy,
  r,
  cupo,
  horas,
  ahora,
  cerrado,
  cerrar,
  abrir,
}: {
  dia: string
  hoy: string
  r: ResumenDia | undefined
  cupo: number
  horas: number
  ahora: number
  cerrado: Cerrado | null
  cerrar: (dia: string, motivo: string) => void
  abrir: (dia: string) => void
}) {
  const [motivo, setMotivo] = useState('')
  const titulo = fechaLarga(instanteColombia(dia, 12 * 60))
  const n = r?.lechonas ?? 0
  const pasado = dia < hoy

  return (
    <div className="tarjeta detalle-dia">
      <div className="cocina-titulo">
        <h3>{titulo.charAt(0).toUpperCase() + titulo.slice(1)}</h3>
        {cerrado ? (
          <span className="chip-cerrado">Cerrado</span>
        ) : (
          cupo > 0 && (
            <span className={`chip-cupo cupo-${nivelCupo(n, cupo)}`}>
              {n} de {cupo}
            </span>
          )
        )}
      </div>

      {n === 0 ? (
        <p className="sutil">No hay lechonas para este día.</p>
      ) : (
        <>
          <p className="dia-totales">
            <strong>
              {n} {n === 1 ? 'lechona' : 'lechonas'}
            </strong>{' '}
            · {r!.personas} personas{r!.latas > 0 && ` · ${r!.latas} ${r!.latas === 1 ? 'Finca lata' : 'Finca latas'}`}
          </p>
          <ul className="por-tamano">
            {r!.porTamano.map(([personas, cuantas]) => (
              <li key={personas}>
                <strong>{cuantas} ×</strong> {personas} personas
              </li>
            ))}
          </ul>
          <ul className="dia-pedidos">
            {r!.pedidos.map((p) => {
              const entrega = Date.parse(p.entrega)
              return (
                <li key={p.id} className={`estado-${p.estado}`}>
                  <span className="dia-pedido-hora">{horaTexto(entrega)}</span>
                  <span>
                    <strong>{p.personas} p.</strong> · N.° {p.numero} · {p.cliente_nombre.split(' ')[0]}
                    {p.barrio ? ` · ${p.barrio}` : ''}
                    <br />
                    <span className="sutil">
                      {NOMBRE_ESTADO[p.estado]}
                      {(p.estado === 'nuevo' || p.estado === 'confirmado') &&
                        ` · cocinar ${cuandoCorto(inicioPreparacion(entrega, horas), ahora)}`}
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>
        </>
      )}

      {!pasado &&
        (cerrado ? (
          <div className="cerrar-dia">
            <p>
              🚫 Este día está cerrado{cerrado.motivo ? ` (${cerrado.motivo})` : ''}: los clientes no lo pueden elegir.
            </p>
            <button className="btn btn-secundario" onClick={() => abrir(dia)}>
              Abrir este día
            </button>
          </div>
        ) : (
          <div className="cerrar-dia">
            <input
              placeholder="Motivo (opcional): festivo, descanso…"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              aria-label="Motivo para cerrar el día"
            />
            <button
              className="btn btn-secundario"
              onClick={() => {
                if (n > 0 && !confirm(`Este día ya tiene ${n} ${n === 1 ? 'pedido' : 'pedidos'}. Esos pedidos siguen en pie; solo se dejan de recibir nuevos. ¿Cerrar el día?`)) return
                cerrar(dia, motivo)
              }}
            >
              Cerrar este día
            </button>
          </div>
        ))}
    </div>
  )
}

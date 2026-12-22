import { useCallback, useEffect, useMemo, useState } from 'react'
import { mensajeError, supabase } from '../lib/supabase'
import { diaColombia, fechaLarga, horaTexto, instanteColombia } from '../lib/reglas'
import {
  cuandoCorto, inicioPreparacion, nivelCupo, NOMBRE_ESTADO, nombreMes, resumenPorDia, semanasDelMes, sumarMes,
  type PedidoCocina, type ResumenDia,
} from '../lib/cocina'

const COLUMNAS = 'id, numero, entrega, personas, lata_nombre, lata_precio, estado, cliente_nombre, barrio, direccion, conductor_id'

interface Cerrado {
  dia: string
  motivo: string | null
}

/** Calendario del mes: el cupo de cada día, lo que sale ese día y los días cerrados. */
export function Calendario({ irAAjustes, abrir }: { irAAjustes: () => void; abrir: (id: string) => void }) {
  const [reloj, setReloj] = useState(() => Date.now())
  const hoy = diaColombia(reloj)
  const [mes, setMes] = useState(() => hoy.slice(0, 7))
  const [diaSel, setDiaSel] = useState(hoy)
  const [pedidos, setPedidos] = useState<PedidoCocina[] | null>(null)
  const [cerrados, setCerrados] = useState<Cerrado[]>([])
  const [horas, setHoras] = useState(14)
  const [cupo, setCupo] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    try {
      const desde = instanteColombia(`${mes}-01`, 0)
      const hasta = instanteColombia(`${sumarMes(mes, 1)}-01`, 0)
      const [r1, r2, r3] = await Promise.all([
        supabase
          .from('pedidos')
          .select(COLUMNAS)
          .gte('entrega', new Date(desde).toISOString())
          .lt('entrega', new Date(hasta).toISOString())
          .order('entrega'),
        supabase.from('dias_cerrados').select('dia, motivo').gte('dia', diaColombia(desde)).lt('dia', diaColombia(hasta)),
        supabase.from('ajustes').select('*').eq('id', 1).single(),
      ])
      if (r1.error) throw r1.error
      if (r2.error) throw r2.error
      if (r3.error) throw r3.error
      setPedidos(r1.data as PedidoCocina[])
      setCerrados(r2.data as Cerrado[])
      // horas_cocina llega al volver a correr schema.sql; antes de eso se usa la anticipación.
      setHoras(r3.data.horas_cocina ?? r3.data.anticipacion_horas)
      setCupo(r3.data.cupo_diario ?? 0)
      setError(null)
    } catch (e) {
      setError(mensajeError(e))
    }
  }, [mes])

  useEffect(() => {
    cargar()
    const canal = supabase
      .channel('calendario-panel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, () => cargar())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dias_cerrados' }, () => cargar())
      .subscribe()
    const id = setInterval(() => {
      setReloj(Date.now())
      cargar()
    }, 60_000)
    return () => {
      clearInterval(id)
      supabase.removeChannel(canal)
    }
  }, [cargar])

  const porDia = useMemo(() => resumenPorDia(pedidos ?? []), [pedidos])
  const cerradoPorDia = useMemo(() => new Map(cerrados.map((c) => [c.dia, c])), [cerrados])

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
    return error ? <p className="caja-error">{error}</p> : <div className="cargando">Cargando calendario…</div>
  }

  const resumenSel = porDia.get(diaSel)

  return (
    <section className="calendario-seccion">
      {error && <p className="caja-error">{error}</p>}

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
                    <span className="cal-cuenta">cerrado</span>
                  ) : n > 0 ? (
                    <span className="cal-cuenta">{cupo > 0 ? `${n}/${cupo}` : n}</span>
                  ) : null}
                </button>
              )
            })}
        </div>
        <p className="sutil">
          {cupo > 0 ? `Cupo: ${cupo} ${cupo === 1 ? 'lechona' : 'lechonas'} por día. ` : 'Sin cupo diario. '}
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
        verPedido={abrir}
      />
    </section>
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
  verPedido,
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
  verPedido: (id: string) => void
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
          <ul className="filas">
            {r!.pedidos.map((p) => {
              const entrega = Date.parse(p.entrega)
              return (
                <li key={p.id}>
                  <button className="fila" onClick={() => verPedido(p.id)}>
                    <span className="fila-titulo">
                      <strong>{horaTexto(entrega)}</strong>
                      <span className="etiqueta">{NOMBRE_ESTADO[p.estado]}</span>
                    </span>
                    <span className="fila-sub">
                      {[p.cliente_nombre.split(' ')[0], `${p.personas} personas`, p.barrio].filter(Boolean).join(', ')}
                      {(p.estado === 'nuevo' || p.estado === 'confirmado') && `. Hornear ${cuandoCorto(inicioPreparacion(entrega, horas), ahora)}`}
                    </span>
                  </button>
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
              Este día está cerrado{cerrado.motivo ? ` (${cerrado.motivo})` : ''}: los clientes no lo pueden elegir.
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

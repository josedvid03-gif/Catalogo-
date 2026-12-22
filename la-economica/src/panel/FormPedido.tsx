import { Suspense, lazy, useState, type FormEvent } from 'react'
import { mensajeError, supabase } from '../lib/supabase'
import { diaColombia, horaTexto, instanteColombia, pesos } from '../lib/reglas'
import { A_MANO, dudasDelDia, filaManual, revisarManual, totalSugerido, type DatosManual, type ErroresManual } from '../lib/manual'
import { Campo } from '../components/Comunes'
import type { EstadoPedido } from '../lib/cocina'
import type { DatosPanel, PedidoFila } from './usePanel'

const Mapa = lazy(() => import('../components/Mapa'))

const COMO_VA: [EstadoPedido, string][] = [
  ['confirmado', 'Por hornear'],
  ['preparando', 'En el horno'],
  ['en_camino', 'En camino'],
]

const deFila = (p: PedidoFila): DatosManual => {
  const ms = Date.parse(p.entrega)
  const minutos = Math.round((ms - instanteColombia(diaColombia(ms), 0)) / 60_000)
  return {
    nombre: p.cliente_nombre, celular: p.cliente_celular, personas: p.personas, fecha: diaColombia(ms),
    hora: `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`,
    direccion: p.direccion, barrio: p.barrio ?? '', indicaciones: p.indicaciones ?? '',
    punto: p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null,
    total: p.total, abono: p.abono ?? p.total, metodo: p.metodo_pago,
  }
}

const soloNumero = (s: string) => Number(s.replace(/\D/g, '')) || 0
const conPuntos = (n: number) => (n ? pesos(n).replace(/^\$\s/, '') : '')

/**
 * Pedidos que llegaron por WhatsApp o llamada, o que ya iban andando antes de
 * la página. Quedan iguales a los demás: cocina, rutas, mensajes y ventas.
 */
export function FormPedido({ panel, pedido, listo, ver }: { panel: DatosPanel; pedido?: PedidoFila; listo: () => void; ver: (p: PedidoFila) => void }) {
  const { ajustes, tamanos } = panel
  const [vacio] = useState<DatosManual>(() => ({
    nombre: '', celular: '', personas: 0, fecha: '', hora: '', direccion: '', barrio: '', indicaciones: '', punto: null, total: 0, abono: ajustes.abono, metodo: 'nequi',
  }))
  const [d, setD] = useState<DatosManual>(() => (pedido ? deFila(pedido) : vacio))
  const [estado, setEstado] = useState<EstadoPedido>('confirmado')
  const [yaSabe, setYaSabe] = useState(true)
  const [errores, setErrores] = useState<ErroresManual>({})
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [conMapa, setConMapa] = useState(Boolean(pedido?.lat))
  const [agregado, setAgregado] = useState<PedidoFila | null>(null)

  const poner = (c: Partial<DatosManual>) => {
    setD((x) => ({ ...x, ...c }))
    setErrores((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in c))))
  }
  const sugerido = totalSugerido(d.personas, tamanos, ajustes)
  const opciones = [...new Set([...tamanos.map((t) => t.personas), ...(pedido ? [pedido.personas] : [])])].sort((a, b) => a - b)
  const pasada = d.fecha && d.fecha < diaColombia(panel.reloj)

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const mal = revisarManual(d, ajustes)
    setErrores(mal)
    setError(null)
    const primero = Object.keys(mal)[0]
    if (primero) {
      document.querySelector<HTMLElement>(`[data-campo="${primero}"] :is(input, select)`)?.focus()
      return
    }
    setOcupado(true)
    try {
      if (!pedido || d.fecha !== diaColombia(Date.parse(pedido.entrega))) {
        const { data: cerrado } = await supabase.from('dias_cerrados').select('dia').eq('dia', d.fecha).maybeSingle()
        const otros = panel.pedidos.filter((p) => p.estado !== 'cancelado' && p.id !== pedido?.id).map((p) => p.entrega)
        const duda = dudasDelDia(otros, d.fecha, ajustes.cupo_diario, Boolean(cerrado))
        if (duda && !confirm(duda)) return
      }
      const fila = filaManual(d, ajustes)
      if (pedido) {
        const { error } = await supabase.from('pedidos').update(fila).eq('id', pedido.id)
        if (error) throw error
        await panel.recargar()
        listo()
        return
      }
      const activos = panel.conductores.filter((c) => c.activo)
      const { data, error } = await supabase
        .from('pedidos')
        .insert({
          ...fila,
          estado,
          nota_interna: A_MANO,
          vigente_hasta: new Date(Date.now() + ajustes.vigencia_dias * 86_400_000).toISOString(),
          // Con un solo conductor se le asigna de una vez, igual que a los pedidos de la página.
          conductor_id: activos.length === 1 ? activos[0].id : null,
        })
        .select()
        .single()
      if (error) throw error
      const nuevo = data as PedidoFila
      if (yaSabe) await panel.marcar(nuevo.id, estado === 'en_camino' ? 'en_camino' : 'confirmado', true)
      await panel.recargar()
      setAgregado(nuevo)
      window.scrollTo(0, 0)
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setOcupado(false)
    }
  }

  if (agregado) {
    return (
      <section>
        <p className="ante">Pedido N.° {agregado.numero}</p>
        <h1>Quedó agregado</h1>
        <p className="nada">
          {agregado.cliente_nombre}, {agregado.personas} personas. {yaSabe ? 'Ya está en la lista con los demás.' : 'En Hoy quedó listo el mensaje para confirmarle.'}
        </p>
        <div className="acciones">
          <button
            className="btn btn-primario"
            onClick={() => {
              setD(vacio)
              setEstado('confirmado')
              setConMapa(false)
              setAgregado(null)
            }}
          >
            Agregar otro
          </button>
          <button className="btn-enlace" onClick={() => ver(agregado)}>
            Ver este pedido
          </button>
        </div>
      </section>
    )
  }

  const campo = (k: 'nombre' | 'celular' | 'direccion' | 'barrio' | 'indicaciones', etiqueta: string, mas: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div data-campo={k}>
      <Campo etiqueta={etiqueta} error={errores[k]}>
        <input value={d[k]} onChange={(e) => poner({ [k]: e.target.value })} autoComplete="off" {...mas} />
      </Campo>
    </div>
  )

  return (
    <section>
      <h1>{pedido ? `Corregir N.° ${pedido.numero}` : 'Agregar pedido'}</h1>
      {!pedido && <p className="nada">Para los que llegaron por WhatsApp o llamada, o que ya tienen andando.</p>}
      <form className="formulario" onSubmit={guardar} noValidate>
        {campo('nombre', 'Nombre del cliente')}
        {campo('celular', 'Celular', { inputMode: 'tel', placeholder: '300 123 4567' })}
        <div data-campo="personas">
          <Campo etiqueta="Tamaño" error={errores.personas}>
            <select
              value={d.personas || ''}
              onChange={(e) => {
                const personas = Number(e.target.value)
                // El total sigue al tamaño, salvo que ya hayan escrito otro acordado.
                poner({ personas, ...(d.total === 0 || d.total === sugerido ? { total: totalSugerido(personas, tamanos, ajustes) } : {}) })
              }}
            >
              <option value="" disabled>
                Elegir
              </option>
              {opciones.map((n) => (
                <option key={n} value={n}>
                  {n} personas
                </option>
              ))}
            </select>
          </Campo>
        </div>
        <div className="dos-campos">
          <div data-campo="fecha">
            <Campo etiqueta="Día de entrega" error={errores.fecha}>
              <input type="date" value={d.fecha} onChange={(e) => poner({ fecha: e.target.value })} />
            </Campo>
          </div>
          <div data-campo="hora">
            <Campo etiqueta="Hora" error={errores.hora}>
              <select value={d.hora} onChange={(e) => poner({ hora: e.target.value })}>
                <option value="" disabled>
                  Elegir
                </option>
                {horas(d.hora).map((h) => (
                  <option key={h} value={h}>
                    {horaTexto(instanteColombia('2026-01-01', Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))))}
                  </option>
                ))}
              </select>
            </Campo>
          </div>
        </div>
        {pasada && <p className="sutil">Ese día ya pasó. El pedido va a quedar en Hoy para cerrarlo.</p>}
        {campo('direccion', 'Dirección', { placeholder: 'Calle 80 # 20-15, apto 301' })}
        {campo('barrio', 'Barrio (opcional)')}
        {campo('indicaciones', 'Indicaciones (opcional)', { placeholder: 'Torre, portería, quién recibe' })}
        {conMapa ? (
          <Suspense fallback={<div className="mapa mapa-cargando">Cargando mapa…</div>}>
            <Mapa punto={d.punto} cambiar={(punto) => poner({ punto })} direccion={d.direccion} barrio={d.barrio} />
          </Suspense>
        ) : (
          <button type="button" className="btn-enlace" onClick={() => setConMapa(true)}>
            Marcar el punto en el mapa (opcional)
          </button>
        )}
        <div className="dos-campos">
          <div data-campo="total">
            <Campo
              etiqueta="Total del pedido" error={errores.total}
              ayuda={sugerido === 0 ? 'Con envío incluido' : d.total === sugerido ? 'Precio de la página, con envío' : `En la página: ${pesos(sugerido)}`}
            >
              <input inputMode="numeric" value={conPuntos(d.total)} onChange={(e) => poner({ total: soloNumero(e.target.value) })} />
            </Campo>
          </div>
          <div data-campo="abono">
            <Campo etiqueta="Ya pagó" error={errores.abono} ayuda={d.total > d.abono ? `Falta cobrar ${pesos(d.total - d.abono)}` : d.total > 0 ? 'Pagó todo' : 'Escribe 0 si no ha pagado'}>
              <input inputMode="numeric" value={d.abono === 0 ? '0' : conPuntos(d.abono)} onChange={(e) => poner({ abono: soloNumero(e.target.value) })} />
            </Campo>
          </div>
        </div>
        {d.abono > 0 && <Opciones titulo="Por dónde pagó" valor={d.metodo} cambiar={(metodo) => poner({ metodo })} lista={[['nequi', 'Nequi'], ['transferencia', 'Transferencia']]} />}
        {!pedido && (
          <>
            <Opciones titulo="Cómo va" valor={estado} cambiar={setEstado} lista={COMO_VA} />
            <label className="casilla">
              <input type="checkbox" checked={yaSabe} onChange={(e) => setYaSabe(e.target.checked)} />
              <span>
                El cliente ya sabe que su pedido está confirmado
                <span className="sutil">Si lo quitas, en Hoy queda listo el mensaje con su enlace de seguimiento.</span>
              </span>
            </label>
          </>
        )}
        {error && <p className="caja-error">{error}</p>}
        <button className="btn btn-primario btn-bloque" disabled={ocupado}>
          {ocupado ? 'Guardando…' : pedido ? 'Guardar cambios' : 'Agregar pedido'}
        </button>
      </form>
    </section>
  )
}

/** Cada media hora de 6 a. m. a 9 p. m.; la hora que ya tenga el pedido siempre está. */
function horas(actual: string): string[] {
  const l = Array.from({ length: 31 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
  return actual && !l.includes(actual) ? [...l, actual].sort() : l
}

function Opciones<T extends string>({ titulo, valor, cambiar, lista }: { titulo: string; valor: T; cambiar: (v: T) => void; lista: [T, string][] }) {
  return (
    <fieldset className="opciones">
      <legend className="campo-etiqueta">{titulo}</legend>
      <div className="filtros">
        {lista.map(([v, t]) => (
          <button key={v} type="button" className={v === valor ? 'sel' : ''} aria-pressed={v === valor} onClick={() => cambiar(v)}>
            {t}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

import { useEffect, useState } from 'react'
import { mensajeError, supabase } from '../lib/supabase'
import { pesos } from '../lib/reglas'
import { abierto, cuandoEs, vencido } from '../lib/hoy'
import type { EstadoPedido } from '../lib/cocina'
import { debe, nombreCorto, type DatosPanel, type PedidoFila } from './usePanel'

const ESTADO_CORTO: Record<EstadoPedido, string> = {
  nuevo: 'Revisar pago',
  confirmado: 'Confirmado',
  preparando: 'En el horno',
  en_camino: 'En camino',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
}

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

export interface Vista {
  texto: string
  todos: boolean
}

export function Pedidos({
  panel, vista, cambiar, abrir, agregar, calendario,
}: {
  panel: DatosPanel
  vista: Vista
  cambiar: (v: Vista) => void
  abrir: (p: PedidoFila) => void
  agregar: () => void
  calendario: () => void
}) {
  const { texto, todos } = vista
  const [busqueda, setBusqueda] = useState(texto)
  const [hallados, setHallados] = useState<PedidoFila[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const filtro = filtroDeBusqueda(busqueda)

  // Espera a que deje de escribir para buscar.
  useEffect(() => {
    const id = setTimeout(() => setBusqueda(texto), 350)
    return () => clearTimeout(id)
  }, [texto])

  // Por entregar ya está cargado; buscar y ver todos sí consultan (y se refrescan cuando algo cambia).
  useEffect(() => {
    if (!filtro && !todos) return setHallados(null)
    let vivo = true
    const q = supabase.from('pedidos').select('*').order('created_at', { ascending: false })
    ;(filtro ? q.or(filtro).limit(50) : q.limit(200)).then(({ data, error }) => {
      if (!vivo) return
      if (!error) setHallados(data as PedidoFila[])
      setError(error ? mensajeError(error) : null)
    })
    return () => {
      vivo = false
    }
  }, [filtro, todos, panel.pedidos])

  const consulta = Boolean(filtro) || todos
  const lista = consulta ? hallados : panel.cargado ? panel.pedidos.filter(abierto).sort((a, b) => a.entrega.localeCompare(b.entrega)) : null

  return (
    <section>
      <div className="titulo-con-accion">
        <h1>Pedidos</h1>
        <button className="btn btn-primario" onClick={agregar}>
          Agregar pedido
        </button>
      </div>
      <input
        type="search" className="buscar" placeholder="Buscar por nombre, celular o número" value={texto}
        onChange={(e) => cambiar({ ...vista, texto: e.target.value })} aria-label="Buscar pedidos"
      />
      <div className="filtros">
        <button className={!todos ? 'sel' : ''} aria-pressed={!todos} onClick={() => cambiar({ texto: '', todos: false })}>
          Por entregar
        </button>
        <button className={todos ? 'sel' : ''} aria-pressed={todos} onClick={() => cambiar({ texto: '', todos: true })}>
          Todos
        </button>
        <button className="btn-enlace" onClick={calendario}>
          Calendario
        </button>
      </div>
      {error && <p className="caja-error">{error}</p>}
      {filtro && lista && (
        <p className="sutil" role="status">
          {lista.length === 0 ? 'Ningún pedido coincide con' : `${lista.length === 50 ? '50 o más' : lista.length} ${lista.length === 1 ? 'pedido coincide' : 'pedidos coinciden'} con`} «{busqueda.trim()}».
        </p>
      )}
      {!lista ? (
        !error && <p className="nada">Cargando pedidos…</p>
      ) : lista.length === 0 && !filtro ? (
        <p className="nada">No hay pedidos {todos ? 'todavía' : 'por entregar'}. Si ya tienes alguno por WhatsApp, agrégalo arriba.</p>
      ) : (
        <ul className="filas">
          {lista.map((p) => {
            const tarde = vencido(p, panel.reloj)
            return (
              <li key={p.id}>
                <button className="fila" onClick={() => abrir(p)}>
                  <span className="fila-titulo">
                    <strong>{cuandoEs(Date.parse(p.entrega), panel.reloj)}</strong>
                    <span className={`etiqueta${tarde ? ' urgente' : abierto(p) ? '' : ' cerrada'}`}>{tarde ? 'Por cerrar' : ESTADO_CORTO[p.estado]}</span>
                  </span>
                  <span className="fila-sub">
                    {[nombreCorto(p), `${p.personas} personas`, p.barrio].filter(Boolean).join(', ')}
                    {p.estado !== 'cancelado' && (
                      <>
                        <br />
                        {debe(p) > 0 ? `Cobrar ${pesos(debe(p))}${abierto(p) ? ' al entregar' : ': falta anotar el pago'}` : 'Pagado completo'}
                      </>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

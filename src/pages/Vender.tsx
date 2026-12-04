import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, datos, mensajeError } from '../lib/supabase'
import { useAvisar } from '../lib/aviso'
import { cop } from '../lib/format'
import type { LineaCarrito, MetodoPago } from '../lib/types'
import { Carrito, itemsParaRPC, totalCarrito } from '../components/Carrito'
import { BotonAccion, CajaError, Total, Vacio } from '../components/Comunes'
import { SelectorMetodo } from '../components/MetodoPago'
import { Icono } from '../components/Icono'
import { SelectorCliente, clienteVacio } from '../components/SelectorCliente'
import { vincularCliente } from '../lib/clientes'
import { MePidieron } from '../components/MePidieron'

export function Vender() {
  const avisar = useAvisar()
  const [lineas, setLineas] = useState<LineaCarrito[]>([])
  const [cliente, setCliente] = useState(clienteVacio())
  const [metodo, setMetodo] = useState<MetodoPago>('efectivo')
  const [nota, setNota] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [reinicio, setReinicio] = useState(0)
  const [ultima, setUltima] = useState<{ total: number; numero: number } | null>(null)
  const [mePidieron, setMePidieron] = useState(false)

  const total = totalCarrito(lineas)
  const ganancia = lineas.reduce((s, l) => s + l.cantidad * (l.precio - l.item.costo), 0)

  const registrar = async () => {
    setError(null)
    try {
      const id = datos(
        await supabase.rpc('registrar_venta', {
          p_items: itemsParaRPC(lineas),
          p_cliente: cliente.nombre,
          p_metodo: metodo,
          p_nota: nota,
        }),
      ) as string
      // Guardar el cliente para su historial (si falla, la venta igual queda registrada).
      try {
        const clienteId = await vincularCliente(cliente)
        if (clienteId) await supabase.from('ventas').update({ cliente_id: clienteId }).eq('id', id)
      } catch {
        /* sin tabla de clientes todavía */
      }
      const venta = datos(await supabase.from('ventas').select('numero, total').eq('id', id).single()) as {
        numero: number
        total: number
      }
      setUltima(venta)
      avisar(`Venta #${venta.numero} registrada`)
      setLineas([])
      setCliente(clienteVacio())
      setNota('')
      setMetodo('efectivo')
      setReinicio((n) => n + 1)
    } catch (e) {
      setError(mensajeError(e))
      setReinicio((n) => n + 1)
    }
  }

  return (
    <div className="pagina">
      <div className="titulo-pagina">
        <h1>Vender</h1>
        <div className="acciones">
          <button className="btn" onClick={() => setMePidieron(true)} title="Anotar algo que te pidieron y no tenías">
            <Icono nombre="mas" /> Me pidieron
          </button>
          <Link to="/apartados/nuevo" className="btn">
            <Icono nombre="apartados" /> Apartar
          </Link>
        </div>
      </div>
      <MePidieron abierta={mePidieron} onCerrar={() => setMePidieron(false)} />

      {ultima && lineas.length === 0 && (
        <div className="exito">
          <Icono nombre="check" />
          <span>
            Venta #{ultima.numero} por <strong>{cop(ultima.total)}</strong> registrada.
          </span>
          <Link to="/ventas" className="enlace">
            Ver ventas
          </Link>
        </div>
      )}

      <Carrito key={reinicio} lineas={lineas} setLineas={setLineas} />

      {lineas.length === 0 ? (
        <Vacio icono="prendas">Busca y toca las prendas que se llevan.</Vacio>
      ) : (
        <section className="tarjeta">
          <Total etiqueta="Total a cobrar" valor={total} fuerte />
          <p className="sutil">Ganancia de esta venta: {cop(ganancia)}</p>
          <div className="campo">
            <span>Método de pago</span>
            <SelectorMetodo valor={metodo} onChange={setMetodo} />
          </div>
          <SelectorCliente valor={cliente} onChange={setCliente} />
          <label className="campo">
            <span>Nota (opcional)</span>
            <input value={nota} onChange={(e) => setNota(e.target.value)} />
          </label>
          {error && <CajaError mensaje={error} />}
          <BotonAccion className="btn btn-primario btn-bloque" onClick={registrar}>
            Registrar venta · {cop(total)}
          </BotonAccion>
        </section>
      )}
    </div>
  )
}

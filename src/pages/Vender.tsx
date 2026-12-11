import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase, datos, mensajeError } from '../lib/supabase'
import { useCarga } from '../lib/hooks'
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
import { DESCUENTO_SOCIO, precioSocio } from '../components/ListaSocios'

interface Socio {
  id: string
  nombre: string
  descuento_socio: number | null
}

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

  // Venta a socio (revendedor): toma el precio con su descuento, igual que la lista de precios socios.
  const [params, setParams] = useSearchParams()
  const [aSocio, setASocio] = useState(() => !!params.get('socio'))
  const [socioId, setSocioId] = useState(() => params.get('socio') ?? '')
  const socios = useCarga(
    async () => {
      const r = await supabase.from('clientes').select('id, nombre, descuento_socio').eq('socio', true).order('nombre')
      return r.error ? { lista: [] as Socio[], falta: true } : { lista: r.data as Socio[], falta: false }
    },
    [],
    { alVolver: false },
  )
  const socio = aSocio ? socios.data?.lista.find((s) => s.id === socioId) : undefined
  const descuento = socio?.descuento_socio ?? DESCUENTO_SOCIO
  const precioDe = socio ? (i: { precio: number }) => precioSocio(i.precio, descuento, true) : undefined

  // Al elegir o quitar el socio, todo el carrito pasa a su precio (o vuelve al precio normal).
  useEffect(() => {
    setLineas((ls) =>
      ls.map((l) => ({ ...l, precio: socio ? precioSocio(l.item.precio, descuento, true) : l.item.precio })),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socio?.id, descuento])

  const cambiarModo = (socioSi: boolean) => {
    setASocio(socioSi)
    if (!socioSi) {
      setSocioId('')
      if (params.get('socio')) setParams({}, { replace: true })
    } else if (!socioId && socios.data?.lista.length === 1) {
      setSocioId(socios.data.lista[0].id)
    }
  }

  const total = totalCarrito(lineas)
  const ganancia = lineas.reduce((s, l) => s + l.cantidad * (l.precio - l.item.costo), 0)
  const publico = lineas.reduce((s, l) => s + l.cantidad * l.item.precio, 0)

  const registrar = async () => {
    setError(null)
    try {
      const id = datos(
        await supabase.rpc('registrar_venta', {
          p_items: itemsParaRPC(lineas),
          p_cliente: socio ? socio.nombre : cliente.nombre,
          p_metodo: metodo,
          p_nota: socio ? [`Venta a socio · ${descuento} %`, nota.trim()].filter(Boolean).join(' · ') : nota,
        }),
      ) as string
      if (socio) {
        // Queda a nombre del socio y marcada como venta a socio.
        try {
          datos(await supabase.from('ventas').update({ cliente_id: socio.id, a_socio: true }).eq('id', id))
        } catch {
          avisar('La venta quedó registrada, pero no se pudo marcar como venta a socio', 'error')
        }
      } else {
        // Guardar el cliente para su historial (si falla, la venta igual queda registrada).
        try {
          const clienteId = await vincularCliente(cliente)
          if (clienteId) await supabase.from('ventas').update({ cliente_id: clienteId }).eq('id', id)
        } catch {
          /* sin tabla de clientes todavía */
        }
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
      cambiarModo(false)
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

      <div className="pestanas" role="tablist" aria-label="Tipo de venta">
        <button role="tab" aria-selected={!aSocio} className={!aSocio ? 'activa' : ''} onClick={() => cambiarModo(false)}>
          Venta normal
        </button>
        <button role="tab" aria-selected={aSocio} className={aSocio ? 'activa' : ''} onClick={() => cambiarModo(true)}>
          Venta a socio
        </button>
      </div>

      {aSocio && (
        <section className="tarjeta venta-socio">
          {socios.data?.falta ? (
            <p className="texto-aviso">
              Para vender a socios falta la actualización 17 de la base de datos: en Supabase → SQL Editor ejecuta el archivo{' '}
              <strong>supabase/actualizaciones/17-socios.sql</strong>.
            </p>
          ) : socios.data && socios.data.lista.length === 0 ? (
            <p className="sutil">
              Aún no tienes socios. En <Link to="/clientes">Clientes</Link> abre al revendedor, toca <em>Editar</em> y marca{' '}
              <strong>Es socio</strong>.
            </p>
          ) : (
            <>
              <label className="campo">
                <span>Socio</span>
                <select value={socioId} onChange={(e) => setSocioId(e.target.value)}>
                  <option value="">Elige el socio…</option>
                  {socios.data?.lista.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre} · {s.descuento_socio ?? DESCUENTO_SOCIO} %
                    </option>
                  ))}
                </select>
              </label>
              <p className="sutil">
                {socio
                  ? `Las prendas entran con ${descuento} % de descuento, redondeado a miles (igual que la lista de precios socios).`
                  : 'Al elegirlo, las prendas toman su precio de socio.'}
              </p>
            </>
          )}
        </section>
      )}

      <Carrito key={reinicio} lineas={lineas} setLineas={setLineas} precioDe={precioDe} />

      {lineas.length === 0 ? (
        <Vacio icono="prendas">Busca y toca las prendas que se llevan.</Vacio>
      ) : (
        <section className="tarjeta">
          {socio && (
            <div className="venta-socio-resumen">
              <span>
                Precio público <strong>{cop(publico)}</strong>
              </span>
              <span>
                Descuento socio {descuento} % <strong>−{cop(publico - total)}</strong>
              </span>
            </div>
          )}
          <Total etiqueta={socio ? `Total a cobrar a ${socio.nombre}` : 'Total a cobrar'} valor={total} fuerte />
          <p className="sutil">Tu ganancia en esta venta: {cop(ganancia)}</p>
          <div className="campo">
            <span>Método de pago</span>
            <SelectorMetodo valor={metodo} onChange={setMetodo} />
          </div>
          {!aSocio && <SelectorCliente valor={cliente} onChange={setCliente} />}
          <label className="campo">
            <span>Nota (opcional)</span>
            <input value={nota} onChange={(e) => setNota(e.target.value)} />
          </label>
          {error && <CajaError mensaje={error} />}
          {aSocio && !socio && <p className="texto-aviso">Elige el socio para registrar la venta.</p>}
          <BotonAccion className="btn btn-primario btn-bloque" onClick={registrar} disabled={aSocio && !socio}>
            {socio ? 'Registrar venta a socio' : 'Registrar venta'} · {cop(total)}
          </BotonAccion>
        </section>
      )}
    </div>
  )
}

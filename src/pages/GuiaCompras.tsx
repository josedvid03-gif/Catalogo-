import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, datos } from '../lib/supabase'
import { useCarga } from '../lib/hooks'
import { cop, num, ordenTalla } from '../lib/format'
import { GENEROS, type Genero } from '../lib/types'
import { CajaError, Cargando, Vacio } from '../components/Comunes'
import { Icono } from '../components/Icono'
import { MePidieron } from '../components/MePidieron'
import { claveCategoria } from './catalogo/categorias'

interface ItemR {
  producto_id: string | null
  cantidad: number
  precio_unit: number
  /** PostgREST lo manda como objeto; por si acaso también se acepta lista. */
  variantes: { talla: string } | { talla: string }[] | null
}
interface VentaR {
  fecha: string
  venta_items: ItemR[]
}
interface ProductoR {
  id: string
  categoria: string | null
  marca: string | null
  genero?: Genero | null
  precio: number
  created_at: string
  activo: boolean
}
interface PedidoR {
  fecha: string
  categoria: string | null
  talla: string | null
  genero: Genero | null
  marca: string | null
  nota: string | null
  cantidad: number
}

const PERIODOS = [
  { dias: 30, texto: '30 días' },
  { dias: 90, texto: '3 meses' },
  { dias: 365, texto: '1 año' },
]
const RANGOS = [
  { hasta: 100_000, texto: 'Menos de $100 mil' },
  { hasta: 150_000, texto: '$100 – 150 mil' },
  { hasta: 250_000, texto: '$150 – 250 mil' },
  { hasta: 400_000, texto: '$250 – 400 mil' },
  { hasta: Infinity, texto: 'Más de $400 mil' },
]

/** "m" → "M"; "" → "Sin talla"; "unica" → "Única". */
function talla(t: string | null | undefined): string {
  const x = (t ?? '').trim()
  if (!x) return 'Sin talla'
  if (/^[uú]nica$/i.test(x)) return 'Única'
  return x.toUpperCase()
}

interface Consejo {
  tipo: 'traer' | 'parar'
  texto: string
  peso: number
}

/** Qué traer: ventas por talla y prenda, lo que piden y no hay, y lo que buscan en el catálogo. */
export function GuiaCompras() {
  const [dias, setDias] = useState(90)
  const [anotar, setAnotar] = useState(false)

  const carga = useCarga(async () => {
    const desde = new Date(Date.now() - dias * 86_400_000).toISOString()
    const [vs, ps, inv, pp, dd] = await Promise.all([
      supabase
        .from('ventas')
        .select('fecha, venta_items(producto_id, cantidad, precio_unit, variantes(talla))')
        .eq('anulada', false)
        .gte('fecha', desde),
      supabase.from('productos').select('*'),
      supabase.from('inventario').select('producto_id, talla, disponible').eq('activo', true),
      supabase.from('pedidos_perdidos').select('*').gte('fecha', desde).order('fecha', { ascending: false }),
      supabase.from('demanda_dia').select('valor, cantidad').eq('tipo', 'busqueda_sin').gte('dia', desde.slice(0, 10)),
    ])
    return {
      ventas: datos(vs) as unknown as VentaR[],
      productos: datos(ps) as ProductoR[],
      inventario: datos(inv) as { producto_id: string; talla: string; disponible: number }[],
      // Sin la actualización 14 todavía no hay "Me pidieron" ni búsquedas.
      falta14: Boolean(pp.error),
      pedidos: pp.error ? [] : (pp.data as PedidoR[]),
      busquedas: dd.error ? [] : (dd.data as { valor: string; cantidad: number }[]),
    }
  }, [dias])

  const r = useMemo(() => {
    if (!carga.data) return null
    const { ventas, productos, inventario, pedidos, busquedas } = carga.data
    const prod = new Map(productos.map((p) => [p.id, p]))

    // Nombre bonito de cada categoría (la forma más usada).
    const formas = new Map<string, Map<string, number>>()
    const anotarForma = (c: string | null) => {
      const t = c?.trim()
      if (!t) return
      const k = claveCategoria(t)
      const m = formas.get(k) ?? new Map<string, number>()
      const bonita = t.charAt(0).toUpperCase() + t.slice(1)
      m.set(bonita, (m.get(bonita) ?? 0) + 1)
      formas.set(k, m)
    }
    productos.forEach((p) => anotarForma(p.categoria))
    pedidos.forEach((p) => anotarForma(p.categoria))
    const cat = (c: string | null | undefined) => {
      const t = c?.trim()
      if (!t) return 'Sin categoría'
      const m = formas.get(claveCategoria(t))
      return m ? [...m].sort((a, b) => b[1] - a[1])[0][0] : t
    }

    // Tallas: vendidas, pedidas sin stock y disponibles.
    const tallas = new Map<string, { vendidas: number; pedidas: number; stock: number }>()
    const t = (k: string) => {
      const x = tallas.get(k) ?? { vendidas: 0, pedidas: 0, stock: 0 }
      tallas.set(k, x)
      return x
    }
    // Prenda + talla: lo que más se vende.
    const combos = new Map<string, { categoria: string; talla: string; unidades: number; dias: number; stock: number }>()
    const combo = (c: string, tl: string) => {
      const k = `${c}|${tl}`
      const x = combos.get(k) ?? { categoria: c, talla: tl, unidades: 0, dias: 0, stock: 0 }
      combos.set(k, x)
      return x
    }
    const generos = new Map<string, { vendidas: number; stock: number; pedidas: number }>()
    const g = (k: string) => {
      const x = generos.get(k) ?? { vendidas: 0, stock: 0, pedidas: 0 }
      generos.set(k, x)
      return x
    }
    const rangos = RANGOS.map((x) => ({ ...x, vendidas: 0, stock: 0 }))
    const rango = (precio: number) => rangos.find((x) => precio < x.hasta)!
    const categorias = new Map<string, { vendidas: number; stock: number }>()
    const c = (k: string) => {
      const x = categorias.get(k) ?? { vendidas: 0, stock: 0 }
      categorias.set(k, x)
      return x
    }

    let unidades = 0
    let vendido = 0
    for (const v of ventas) {
      for (const it of v.venta_items) {
        const p = it.producto_id ? prod.get(it.producto_id) : undefined
        const tl = talla((Array.isArray(it.variantes) ? it.variantes[0] : it.variantes)?.talla)
        const ct = cat(p?.categoria)
        unidades += it.cantidad
        vendido += it.cantidad * it.precio_unit
        t(tl).vendidas += it.cantidad
        const cb = combo(ct, tl)
        cb.unidades += it.cantidad
        if (p) cb.dias += it.cantidad * Math.max(0, (Date.parse(v.fecha) - Date.parse(p.created_at)) / 86_400_000)
        g(p?.genero ?? 'sin').vendidas += it.cantidad
        rango(it.precio_unit).vendidas += it.cantidad
        c(ct).vendidas += it.cantidad
      }
    }
    for (const i of inventario) {
      if (i.disponible <= 0) continue
      const p = prod.get(i.producto_id)
      const tl = talla(i.talla)
      const ct = cat(p?.categoria)
      t(tl).stock += i.disponible
      combo(ct, tl).stock += i.disponible
      g(p?.genero ?? 'sin').stock += i.disponible
      if (p) rango(p.precio).stock += i.disponible
      c(ct).stock += i.disponible
    }

    // Lo que pidieron y no había, agrupado.
    const pedidosAgrupados = new Map<string, { categoria: string; talla: string; genero: Genero | null; veces: number; notas: string[] }>()
    for (const p of pedidos) {
      const tl = p.talla ? talla(p.talla) : ''
      const ct = p.categoria ? cat(p.categoria) : ''
      if (tl) t(tl).pedidas += p.cantidad
      g(p.genero ?? 'sin').pedidas += p.cantidad
      const k = `${ct}|${tl}|${p.genero ?? ''}`
      const x = pedidosAgrupados.get(k) ?? { categoria: ct, talla: tl, genero: p.genero, veces: 0, notas: [] }
      x.veces += p.cantidad
      const extra = [p.marca, p.nota].filter(Boolean).join(' · ')
      if (extra && x.notas.length < 3) x.notas.push(extra)
      pedidosAgrupados.set(k, x)
    }
    const listaPedidos = [...pedidosAgrupados.values()].sort((a, b) => b.veces - a.veces)

    const terminos = new Map<string, number>()
    for (const b of busquedas) terminos.set(b.valor, (terminos.get(b.valor) ?? 0) + b.cantidad)
    const listaBusquedas = [...terminos].sort((a, b) => b[1] - a[1]).slice(0, 10)

    // Consejos automáticos.
    const consejos: Consejo[] = []
    for (const [tl, x] of tallas) {
      const demanda = x.vendidas + x.pedidas
      if (tl === 'Sin talla' || demanda < 2 || x.stock > 1) continue
      const partes = [x.vendidas && `vendiste ${x.vendidas}`, x.pedidas && `te pidieron ${x.pedidas}`].filter(Boolean)
      consejos.push({
        tipo: 'traer',
        peso: demanda * 2,
        texto: `Talla ${tl}: ${partes.join(' y ')}, y ${x.stock === 0 ? 'no te queda ninguna' : 'solo te queda 1'}.`,
      })
    }
    for (const x of combos.values()) {
      if (x.unidades < 2 || x.stock > 0 || x.categoria === 'Sin categoría') continue
      const rapido = x.unidades ? Math.round(x.dias / x.unidades) : null
      consejos.push({
        tipo: 'traer',
        peso: x.unidades * 2 + (rapido !== null && rapido <= 15 ? 2 : 0),
        texto: `${x.categoria}${x.talla !== 'Sin talla' ? ` talla ${x.talla}` : ''}: se vendieron ${x.unidades}${
          rapido !== null ? (rapido < 1 ? ' (el mismo día que entraron)' : ` (en ~${rapido} días)`) : ''
        } y no te queda ninguna.`,
      })
    }
    for (const x of listaPedidos) {
      if (x.veces < 2) continue
      const que = [x.categoria || 'Prenda', x.talla && `talla ${x.talla}`, x.genero && GENEROS[x.genero].toLowerCase()].filter(Boolean).join(' ')
      consejos.push({ tipo: 'traer', peso: x.veces * 2 + 1, texto: `Te pidieron ${x.veces} veces: ${que}.` })
    }
    for (const [valor, n] of listaBusquedas) {
      if (n < 3) continue
      consejos.push({ tipo: 'traer', peso: n, texto: `En el catálogo buscaron "${valor}" ${n} veces y no encontraron nada.` })
    }
    for (const [ct, x] of categorias) {
      if (ct === 'Sin categoría' || x.stock < 4 || x.vendidas > 0) continue
      consejos.push({ tipo: 'parar', peso: x.stock, texto: `${ct}: tienes ${x.stock} y no se vendió ninguna en este periodo.` })
    }

    return {
      unidades,
      vendido,
      tallas: [...tallas].sort((a, b) => ordenTalla(a[0] === 'Sin talla' ? '~' : a[0]) - ordenTalla(b[0] === 'Sin talla' ? '~' : b[0])),
      combos: [...combos.values()].filter((x) => x.unidades > 0).sort((a, b) => b.unidades - a.unidades || a.dias - b.dias).slice(0, 8),
      generos: [...generos].sort((a, b) => b[1].vendidas - a[1].vendidas),
      rangos,
      pedidos: listaPedidos,
      busquedas: listaBusquedas,
      traer: consejos.filter((x) => x.tipo === 'traer').sort((a, b) => b.peso - a.peso).slice(0, 6),
      parar: consejos.filter((x) => x.tipo === 'parar').sort((a, b) => b.peso - a.peso).slice(0, 3),
    }
  }, [carga.data])

  if (carga.error) return <CajaError mensaje={carga.error} reintentar={carga.recargar} />
  // Tallas que se venden o piden, con barras; las que solo tienen stock van en una línea aparte.
  const tallasActivas = r?.tallas.filter(([, x]) => x.vendidas > 0 || x.pedidas > 0) ?? []
  const tallasQuietas = r?.tallas.filter(([, x]) => x.vendidas === 0 && x.pedidas === 0 && x.stock > 0) ?? []
  const maxTalla = Math.max(1, ...tallasActivas.map(([, x]) => Math.max(x.vendidas, x.pedidas, x.stock)))
  const enDias = (d: number) => (d < 1 ? 'el mismo día' : `~${Math.round(d)} día${Math.round(d) === 1 ? '' : 's'}`)
  const maxRango = Math.max(1, ...(r?.rangos.map((x) => x.vendidas) ?? []))

  return (
    <div className="pagina guia">
      <div className="titulo-pagina">
        <Link to="/reportes" className="btn-icono" aria-label="Volver">
          <Icono nombre="atras" />
        </Link>
        <h1>Guía de compras</h1>
        <div className="acciones">
          <button className="btn" onClick={() => setAnotar(true)}>
            <Icono nombre="mas" /> Me pidieron
          </button>
        </div>
      </div>
      <p className="sutil">
        Qué tallas y prendas se venden, qué te piden y no tienes, y qué buscan en el catálogo. Úsala antes de salir a
        comprar.
      </p>

      <div className="chips">
        {PERIODOS.map((p) => (
          <button key={p.dias} className={`chip ${dias === p.dias ? 'chip-activo' : ''}`} onClick={() => setDias(p.dias)}>
            Últimos {p.texto}
          </button>
        ))}
      </div>

      {carga.data?.falta14 && (
        <p className="alerta-linea">
          Para anotar lo que te piden y contar las búsquedas del catálogo falta la actualización 14 de la base de datos.
          Las ventas ya se ven abajo.
        </p>
      )}

      {!r ? (
        <Cargando />
      ) : (
        <>
          <section className="tarjeta guia-consejos">
            <h2>Qué traer</h2>
            {r.traer.length === 0 ? (
              <p className="sutil">
                Todavía no hay suficientes datos para recomendar. Registra las ventas en la app y anota con{' '}
                <strong>Me pidieron</strong> lo que te piden y no tienes.
              </p>
            ) : (
              <ul className="guia-lista">
                {r.traer.map((x) => (
                  <li key={x.texto} className="guia-traer">
                    <Icono nombre="check" tam={16} /> {x.texto}
                  </li>
                ))}
              </ul>
            )}
            {r.parar.length > 0 && (
              <>
                <h3 className="guia-subtitulo">No traigas más por ahora</h3>
                <ul className="guia-lista">
                  {r.parar.map((x) => (
                    <li key={x.texto} className="guia-parar">
                      <Icono nombre="alerta" tam={16} /> {x.texto}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="sutil guia-resumen">
              Periodo: {num(r.unidades)} prendas vendidas · {cop(r.vendido)}
            </p>
          </section>

          <section className="tarjeta">
            <h2>Tallas</h2>
            {r.tallas.length === 0 ? (
              <Vacio icono="prendas">Aún no hay datos de tallas.</Vacio>
            ) : (
              <>
                <div className="guia-leyenda">
                  <span className="guia-punto vendidas" /> Vendidas
                  <span className="guia-punto pedidas" /> Te pidieron
                  <span className="guia-punto stock" /> Tienes ahora
                </div>
                <ul className="guia-tallas">
                  {tallasActivas.map(([tl, x]) => (
                    <li key={tl}>
                      <strong>{tl}</strong>
                      <div className="guia-barras">
                        {(['vendidas', 'pedidas', 'stock'] as const).map((k) => (
                          <span key={k} className={`guia-barra ${k}`}>
                            <span style={{ width: `${(x[k] / maxTalla) * 100}%` }} />
                            <em>{x[k]}</em>
                          </span>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
                {tallasActivas.length === 0 && <p className="sutil">Ninguna talla vendida ni pedida en este periodo.</p>}
                {tallasQuietas.length > 0 && (
                  <p className="sutil guia-quietas">
                    Sin ventas ni pedidos, pero con stock:{' '}
                    {tallasQuietas.map(([tl, x]) => `${tl} (${x.stock})`).join(', ')}
                  </p>
                )}
              </>
            )}
          </section>

          <section className="tarjeta">
            <h2>Lo que más se vende</h2>
            <p className="sutil">Prenda y talla, con los días que tardó en venderse desde que entró.</p>
            {r.combos.length === 0 ? (
              <Vacio icono="ventas">Aún no hay ventas en este periodo.</Vacio>
            ) : (
              <div className="tabla-scroll">
                <table className="tabla-caja guia-tabla">
                  <thead>
                    <tr>
                      <th>Prenda</th>
                      <th>Vendidas</th>
                      <th>Se vende en</th>
                      <th>Tienes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.combos.map((x) => (
                      <tr key={`${x.categoria}|${x.talla}`}>
                        <th>
                          {x.categoria}
                          {x.talla !== 'Sin talla' && <span className="sutil"> · {x.talla}</span>}
                        </th>
                        <td>{x.unidades}</td>
                        <td>{enDias(x.dias / x.unidades)}</td>
                        <td className={x.stock === 0 ? 'tono-mal' : ''}>{x.stock}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="tarjeta">
            <h2>Te pidieron y no tenías</h2>
            {carga.data?.falta14 ? (
              <p className="sutil">Disponible cuando corras la actualización 14.</p>
            ) : r.pedidos.length === 0 ? (
              <p className="sutil">
                Nada anotado en este periodo. Cuando alguien te pida algo que no tienes, toca <strong>Me pidieron</strong>{' '}
                (aquí o en Vender).
              </p>
            ) : (
              <ul className="guia-pedidos">
                {r.pedidos.map((x) => (
                  <li key={`${x.categoria}|${x.talla}|${x.genero}`}>
                    <span className="guia-veces">{x.veces}×</span>
                    <span>
                      <strong>{[x.categoria || 'Prenda', x.talla && `talla ${x.talla}`].filter(Boolean).join(' · ')}</strong>
                      {x.genero && <span className="sutil"> · {GENEROS[x.genero]}</span>}
                      {x.notas.length > 0 && <span className="sutil guia-notas">{x.notas.join(' / ')}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="tarjeta">
            <h2>Buscaron en el catálogo y no encontraron</h2>
            {carga.data?.falta14 ? (
              <p className="sutil">Disponible cuando corras la actualización 14.</p>
            ) : r.busquedas.length === 0 ? (
              <p className="sutil">Nada todavía. Se cuenta solo cuando un cliente busca algo y no le sale ninguna prenda.</p>
            ) : (
              <div className="chips guia-busquedas">
                {r.busquedas.map(([v, n]) => (
                  <span key={v} className="chip">
                    {v} <strong>{n}</strong>
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="tarjeta">
            <h2>Hombre y mujer</h2>
            <div className="tabla-scroll">
              <table className="tabla-caja guia-tabla">
                <thead>
                  <tr>
                    <th>Para</th>
                    <th>Vendidas</th>
                    <th>Te pidieron</th>
                    <th>Tienes</th>
                  </tr>
                </thead>
                <tbody>
                  {r.generos.map(([k, x]) => (
                    <tr key={k}>
                      <th>{k === 'sin' ? 'Sin clasificar' : GENEROS[k as Genero]}</th>
                      <td>{x.vendidas}</td>
                      <td>{x.pedidas}</td>
                      <td>{x.stock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tarjeta">
            <h2>Precios que se venden</h2>
            <ul className="barras-h">
              {r.rangos.map((x) => (
                <li key={x.texto}>
                  <div className="fila-total">
                    <strong>{x.texto}</strong>
                    <span>
                      {x.vendidas} vendidas · {x.stock} en stock
                    </span>
                  </div>
                  <div className="barra-h">
                    <span style={{ width: `${(x.vendidas / maxRango) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      {carga.cargando && r && <Cargando texto="Actualizando…" />}
      <MePidieron
        abierta={anotar}
        onCerrar={() => {
          setAnotar(false)
          void carga.recargar()
        }}
      />
    </div>
  )
}

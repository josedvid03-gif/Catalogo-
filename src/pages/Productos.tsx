import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, datos, mensajeError } from '../lib/supabase'
import { useAvisar } from '../lib/aviso'
import { useCarga } from '../lib/hooks'
import { useAjustes } from '../lib/sesion'
import { buscaCodigo, codigoPrenda, cop, ordenTalla, porcentajeRebaja } from '../lib/format'
import type { ItemInventario, Producto } from '../lib/types'
import { encolarPendientes, useColaPintas } from '../lib/pinta/cola'
import { BotonAccion, CajaError, Cargando, Foto, Vacio } from '../components/Comunes'
import { Icono } from '../components/Icono'

interface Fila extends Producto {
  stock: number
  disponible: number
  reservado: number
  variantes: number
  /** Tallas de la prenda con lo disponible de cada una ("" = variante sin talla). */
  tallas: { talla: string; disponible: number }[]
  sinTalla: boolean
}

function normalizar(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

export function Productos() {
  const ajustes = useAjustes()
  const [busqueda, setBusqueda] = useState('')
  const [categoria, setCategoria] = useState('')
  const [marca, setMarca] = useState('')
  const [archivados, setArchivados] = useState(false)
  const [soloSinFoto, setSoloSinFoto] = useState(false)
  const [soloSinTalla, setSoloSinTalla] = useState(false)
  const [soloSinMarca, setSoloSinMarca] = useState(false)

  const carga = useCarga(async () => {
    const [productos, inv] = await Promise.all([
      supabase.from('productos').select('*').order('nombre'),
      supabase.from('inventario').select('producto_id, talla, stock, disponible, reservado'),
    ])
    const filas = datos(productos) as Producto[]
    const items = datos(inv) as Pick<ItemInventario, 'producto_id' | 'talla' | 'stock' | 'disponible' | 'reservado'>[]
    return filas.map<Fila>((p) => {
      const vs = items.filter((i) => i.producto_id === p.id)
      // Misma talla en varios colores: se junta en una sola.
      const porTalla = new Map<string, number>()
      for (const v of vs) {
        const t = (v.talla ?? '').trim()
        porTalla.set(t, (porTalla.get(t) ?? 0) + Math.max(0, v.disponible))
      }
      const tallas = [...porTalla.entries()]
        .filter(([t]) => t)
        .map(([talla, disponible]) => ({ talla, disponible }))
        .sort((a, b) => ordenTalla(a.talla) - ordenTalla(b.talla))
      return {
        ...p,
        stock: vs.reduce((s, v) => s + v.stock, 0),
        disponible: vs.reduce((s, v) => s + v.disponible, 0),
        reservado: vs.reduce((s, v) => s + v.reservado, 0),
        variantes: vs.length,
        tallas,
        sinTalla: vs.length === 0 || porTalla.has(''),
      }
    })
  })

  // Las que quedaron sin recorte para "Arma tu pinta" se ponen al día solas.
  useEffect(() => encolarPendientes(carga.data ?? []), [carga.data])
  const recortando = useColaPintas().filter((t) => t.estado === 'espera' || t.estado === 'recortando').length

  const categorias = useMemo(
    () => [...new Set((carga.data ?? []).map((p) => p.categoria).filter(Boolean) as string[])].sort(),
    [carga.data],
  )

  const marcas = useMemo(
    () => [...new Set((carga.data ?? []).map((p) => p.marca).filter(Boolean) as string[])].sort(),
    [carga.data],
  )

  const visibles = useMemo(() => {
    const q = normalizar(busqueda.trim())
    const codigo = buscaCodigo(busqueda)
    return (carga.data ?? []).filter(
      (p) =>
        p.activo !== archivados &&
        (!soloSinFoto || p.fotos.length === 0) &&
        (!soloSinTalla || p.sinTalla) &&
        (!soloSinMarca || !p.marca?.trim()) &&
        (!categoria || p.categoria === categoria) &&
        (!marca || p.marca === marca) &&
        (!q ||
          (codigo !== null && p.id.replace(/-/g, '').startsWith(codigo)) ||
          normalizar(`${p.nombre} ${p.categoria ?? ''} ${p.marca ?? ''} ${p.descripcion ?? ''}`).includes(q)),
    )
  }, [carga.data, busqueda, categoria, marca, archivados, soloSinFoto, soloSinTalla, soloSinMarca])

  const sinCosto = (carga.data ?? []).filter((p) => p.activo && p.costo === 0).length
  // Solo cuenta si la base de datos ya tiene la actualización 12 (la columna llega aunque esté vacía).
  const sinGenero = (carga.data ?? []).filter((p) => p.activo && 'genero' in p && !p.genero).length
  const sinFoto = (carga.data ?? []).filter((p) => p.activo && p.fotos.length === 0).length
  const sinTalla = (carga.data ?? []).filter((p) => p.activo === !archivados && p.sinTalla).length
  const sinMarca = (carga.data ?? []).filter((p) => p.activo === !archivados && !p.marca?.trim()).length
  // Prendas con foto y con unidades disponibles que todavía no se ven en el catálogo.
  const ocultasConFoto = (carga.data ?? []).filter(
    (p) => p.activo && !p.publicado && p.fotos.length > 0 && p.disponible > 0,
  )
  const avisar = useAvisar()
  const publicarConFoto = async () => {
    try {
      datos(
        await supabase
          .from('productos')
          .update({ publicado: true })
          .in(
            'id',
            ocultasConFoto.map((p) => p.id),
          ),
      )
      avisar(`${ocultasConFoto.length} prenda${ocultasConFoto.length === 1 ? '' : 's'} publicada${ocultasConFoto.length === 1 ? '' : 's'} en el catálogo`)
      await carga.recargar()
    } catch (e) {
      avisar(mensajeError(e), 'error')
    }
  }

  return (
    <div className="pagina">
      <div className="titulo-pagina">
        <h1>Productos</h1>
        <div className="acciones">
          <Link to="/productos/estado" className="btn">
            <Icono nombre="camara" /> Estado
          </Link>
          <Link to="/productos/drop" className="btn">
            <Icono nombre="reloj" /> Drop
          </Link>
          <Link to="/productos/promociones" className="btn" aria-label="Promociones">
            <Icono nombre="porcentaje" /> Promos
          </Link>
          <Link to="/productos/importar" className="btn">
            Importar
          </Link>
          <Link to="/productos/revista" className="btn">
            <Icono nombre="descargar" /> Catálogo PDF
          </Link>
          <Link to="/productos/nuevo" className="btn btn-primario">
            <Icono nombre="mas" /> Nuevo
          </Link>
        </div>
      </div>

      <div className="filtros">
        <div className="buscador">
          <Icono nombre="buscar" />
          <input
            type="search"
            placeholder="Buscar producto o código AF-…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            aria-label="Buscar producto"
          />
        </div>
        <div className="fila-filtros">
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoría">
            <option value="">Todas las categorías</option>
            {categorias.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          {marcas.length > 0 && (
            <select value={marca} onChange={(e) => setMarca(e.target.value)} aria-label="Marca">
              <option value="">Todas las marcas</option>
              {marcas.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
          <label className="interruptor">
            <input type="checkbox" checked={soloSinFoto} onChange={(e) => setSoloSinFoto(e.target.checked)} />
            <span>Sin foto</span>
          </label>
          <label className="interruptor">
            <input type="checkbox" checked={soloSinTalla} onChange={(e) => setSoloSinTalla(e.target.checked)} />
            <span>Sin talla{sinTalla > 0 && ` (${sinTalla})`}</span>
          </label>
          <label className="interruptor">
            <input type="checkbox" checked={soloSinMarca} onChange={(e) => setSoloSinMarca(e.target.checked)} />
            <span>Sin marca{sinMarca > 0 && ` (${sinMarca})`}</span>
          </label>
          <label className="interruptor">
            <input type="checkbox" checked={archivados} onChange={(e) => setArchivados(e.target.checked)} />
            <span>Archivados</span>
          </label>
        </div>
      </div>

      {ocultasConFoto.length > 0 && (
        <div className="alerta-linea alerta-info alerta-accion">
          <Icono nombre="ojo" />
          <span>
            {ocultasConFoto.length} prenda{ocultasConFoto.length === 1 ? '' : 's'} con foto no se ve
            {ocultasConFoto.length === 1 ? '' : 'n'} en el catálogo
          </span>
          <BotonAccion className="btn btn-sm btn-primario" onClick={publicarConFoto}>
            Publicar
          </BotonAccion>
        </div>
      )}

      {recortando > 0 && (
        <div className="alerta-linea alerta-info" role="status">
          <span className="spinner" />
          Recortando {recortando} prenda{recortando === 1 ? '' : 's'} para “Arma tu pinta”
        </div>
      )}

      {sinFoto > 0 && (
        <Link to="/productos/fotos" className="alerta-linea alerta-info">
          <Icono nombre="camara" />
          {sinFoto} producto{sinFoto === 1 ? '' : 's'} sin foto · Fotos rápidas
        </Link>
      )}

      {sinGenero > 0 && (
        <Link to="/productos/genero" className="alerta-linea alerta-info">
          <Icono nombre="etiqueta" />
          {sinGenero} producto{sinGenero === 1 ? '' : 's'} sin Hombre / Mujer · Clasificarlos
        </Link>
      )}

      {sinCosto > 0 && (
        <Link to="/productos/costos" className="alerta-linea">
          <Icono nombre="alerta" />
          {sinCosto} producto{sinCosto === 1 ? '' : 's'} sin costo de compra · Ponerlos
        </Link>
      )}

      {carga.error && <CajaError mensaje={carga.error} reintentar={carga.recargar} />}
      {carga.cargando && !carga.data && <Cargando />}
      {carga.data && visibles.length === 0 && (
        <Vacio icono="prendas">
          {carga.data.length === 0 ? (
            <>
              Aún no tienes productos. <Link to="/productos/nuevo">Crea el primero</Link> o{' '}
              <Link to="/productos/importar">impórtalos desde Excel</Link>.
            </>
          ) : (
            'No hay productos con esos filtros.'
          )}
        </Vacio>
      )}

      <div className="rejilla-productos">
        {visibles.map((p) => (
          <Link key={p.id} to={`/productos/${p.id}`} className="tarjeta-producto">
            <Foto ruta={p.fotos[0]} alt={p.nombre} className="foto-producto" />
            <div className="tarjeta-producto-info">
              <strong className="nombre-producto">{p.nombre}</strong>
              {p.marca?.trim() ? (
                <span className="sutil marca-producto">{p.marca}</span>
              ) : (
                <span className="marca-producto texto-aviso">Sin marca</span>
              )}
              {(p.tallas.length > 0 || p.sinTalla) && (
                <span className="tallas-producto" aria-label="Tallas">
                  {p.tallas.map((t) => (
                    <span
                      key={t.talla}
                      className={`talla-mini ${t.disponible === 0 ? 'agotada' : ''}`}
                      title={t.disponible === 0 ? `${t.talla}: agotada` : `${t.talla}: ${t.disponible} disponible${t.disponible === 1 ? '' : 's'}`}
                    >
                      {t.talla}
                    </span>
                  ))}
                  {p.sinTalla && <span className="talla-mini falta">Sin talla</span>}
                </span>
              )}
              <span className="precio">
                {cop(p.precio)}
                {p.precio_antes && p.precio_antes > p.precio ? (
                  <s className="precio-antes"> {cop(p.precio_antes)}</s>
                ) : null}
              </span>
              <span className="sutil">
                {p.disponible} disponible{p.disponible === 1 ? '' : 's'}
                {p.reservado > 0 && ` · ${p.reservado} apartado${p.reservado === 1 ? '' : 's'}`}
                {` · ${codigoPrenda(p.id)}`}
              </span>
              <div className="etiquetas">
                {p.disponible === 0 ? (
                  <span className="etiqueta etiqueta-mal">Agotado</span>
                ) : p.disponible <= ajustes.stock_minimo ? (
                  <span className="etiqueta etiqueta-aviso">Poco stock</span>
                ) : null}
                {p.precio_antes && p.precio_antes > p.precio ? (
                  <span className="etiqueta etiqueta-rebaja">-{porcentajeRebaja(p.precio, p.precio_antes)}%</span>
                ) : null}
                {!p.publicado && <span className="etiqueta">Oculto en catálogo</span>}
                {p.publicado && p.lanzamiento && new Date(p.lanzamiento).getTime() > Date.now() && (
                  <span className="etiqueta etiqueta-aviso">
                    Drop {new Date(p.lanzamiento).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}
                  </span>
                )}
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}

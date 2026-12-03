import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, datos, mensajeError } from '../lib/supabase'
import { useCarga } from '../lib/hooks'
import { useAvisar } from '../lib/aviso'
import { GENEROS, type Genero, type Producto } from '../lib/types'
import { CajaError, Cargando, Foto, Vacio } from '../components/Comunes'
import { Icono } from '../components/Icono'

type Fila = Pick<Producto, 'id' | 'nombre' | 'categoria' | 'marca' | 'fotos' | 'genero'>

/** Marcar rápido cada prenda como de hombre, mujer o unisex (un toque y queda guardado). */
export function Clasificar() {
  const avisar = useAvisar()
  const [verTodas, setVerTodas] = useState(false)
  const [cambios, setCambios] = useState<Record<string, Genero | null>>({})

  const carga = useCarga(async () => {
    const r = await supabase
      .from('productos')
      .select('id, nombre, categoria, marca, fotos, genero')
      .eq('activo', true)
      .order('categoria')
      .order('nombre')
    // Sin la actualización 12 no existe la columna genero.
    if (r.error?.code === '42703') return { falta12: true, filas: [] as Fila[] }
    return { falta12: false, filas: datos(r) as Fila[] }
  })
  const filas = useMemo(
    () => (carga.data?.filas ?? []).map((p) => (p.id in cambios ? { ...p, genero: cambios[p.id] } : p)),
    [carga.data, cambios],
  )
  const sinClasificar = filas.filter((p) => !p.genero).length
  // Las que se clasifican en esta visita siguen a la vista hasta salir de la página.
  const lista = verTodas ? filas : filas.filter((p) => !(carga.data?.filas.find((x) => x.id === p.id)?.genero))

  const elegir = async (p: Fila, g: Genero) => {
    const nuevo = p.genero === g ? null : g
    setCambios((c) => ({ ...c, [p.id]: nuevo }))
    try {
      datos(await supabase.from('productos').update({ genero: nuevo }).eq('id', p.id))
    } catch (e) {
      setCambios((c) => ({ ...c, [p.id]: p.genero ?? null }))
      avisar(mensajeError(e), 'error')
    }
  }

  return (
    <div className="pagina formulario">
      <div className="titulo-pagina">
        <Link to="/productos" className="btn-icono" aria-label="Volver">
          <Icono nombre="atras" />
        </Link>
        <h1>Hombre / Mujer</h1>
      </div>
      <p className="sutil">
        Toca para quién es cada prenda y queda guardado. En el catálogo salen en las secciones Hombre y Mujer, y las unisex
        en las dos.
      </p>

      {carga.error && <CajaError mensaje={carga.error} reintentar={carga.recargar} />}
      {carga.cargando && !carga.data && <Cargando />}
      {carga.data?.falta12 && (
        <p className="alerta-linea">Para esto falta la actualización 12 de la base de datos (ver README).</p>
      )}

      {carga.data && !carga.data.falta12 && (
        <>
          <div className="chips">
            <button className={`chip ${!verTodas ? 'chip-activo' : ''}`} onClick={() => setVerTodas(false)}>
              Sin clasificar ({sinClasificar})
            </button>
            <button className={`chip ${verTodas ? 'chip-activo' : ''}`} onClick={() => setVerTodas(true)}>
              Todas ({filas.length})
            </button>
          </div>

          {lista.length === 0 ? (
            <Vacio icono="prendas">Todas las prendas están clasificadas.</Vacio>
          ) : (
            <ul className="lista-promo">
              {lista.map((p) => (
                <li key={p.id}>
                  <Foto ruta={p.fotos[0]} alt={p.nombre} className="foto-sm" />
                  <div className="costo-info">
                    <Link to={`/productos/${p.id}`} className="costo-nombre">
                      {p.nombre}
                    </Link>
                    <span className="sutil">{[p.categoria, p.marca].filter(Boolean).join(' · ')}</span>
                    <div className="genero-opciones">
                      {(Object.keys(GENEROS) as Genero[]).map((g) => (
                        <button
                          key={g}
                          className={`chip ${p.genero === g ? 'chip-activo' : ''}`}
                          onClick={() => void elegir(p, g)}
                          aria-pressed={p.genero === g}
                        >
                          {GENEROS[g]}
                        </button>
                      ))}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

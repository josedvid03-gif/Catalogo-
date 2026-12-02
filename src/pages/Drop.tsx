import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, datos, mensajeError } from '../lib/supabase'
import { useCarga } from '../lib/hooks'
import { useAvisar } from '../lib/aviso'
import { cop } from '../lib/format'
import type { Producto } from '../lib/types'
import { BotonAccion, CajaError, Cargando, Foto, Vacio } from '../components/Comunes'
import { Icono } from '../components/Icono'

type Fila = Pick<Producto, 'id' | 'nombre' | 'categoria' | 'marca' | 'precio' | 'fotos' | 'publicado' | 'created_at' | 'lanzamiento'>

/** ISO → valor para <input type="datetime-local"> en la hora del celular. */
function horaLocal(d: Date): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

/** Por defecto: el próximo viernes a las 7:00 p. m. */
function proximoViernes(): string {
  const d = new Date()
  d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7 || 7))
  d.setHours(19, 0, 0, 0)
  return horaLocal(d)
}

const fechaLarga = (d: string | Date) =>
  new Date(d).toLocaleString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })

const programada = (p: Fila) => Boolean(p.lanzamiento && new Date(p.lanzamiento).getTime() > Date.now())

/** Programar un drop: elegir prendas y la fecha en que salen juntas en el catálogo. */
export function Drop() {
  const avisar = useAvisar()
  const [fecha, setFecha] = useState(proximoViernes)
  const [busqueda, setBusqueda] = useState('')
  const [elegidos, setElegidos] = useState<Set<string>>(new Set())

  const carga = useCarga(async () => {
    const r = await supabase
      .from('productos')
      .select('id, nombre, categoria, marca, precio, fotos, publicado, created_at, lanzamiento')
      .eq('activo', true)
      .order('created_at', { ascending: false })
    // Sin la actualización 11 no existe la columna lanzamiento.
    if (r.error?.code === '42703') return { falta11: true, filas: [] as Fila[] }
    return { falta11: false, filas: datos(r) as Fila[] }
  })
  const todos = useMemo(() => carga.data?.filas ?? [], [carga.data])
  const enDrop = todos.filter(programada).sort((a, b) => a.lanzamiento!.localeCompare(b.lanzamiento!))
  const q = busqueda.trim().toLowerCase()
  const lista = todos.filter(
    (p) => !programada(p) && (!q || `${p.nombre} ${p.marca ?? ''} ${p.categoria ?? ''}`.toLowerCase().includes(q)),
  )
  const fechaValida = Boolean(fecha) && new Date(fecha).getTime() > Date.now()
  const yaVisibles = todos.filter((p) => elegidos.has(p.id) && p.publicado).length

  const alternar = (id: string) =>
    setElegidos((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const cambiar = async (ids: string[], lanzamiento: string | null, mensaje: string) => {
    try {
      datos(await supabase.from('productos').update({ lanzamiento, publicado: true }).in('id', ids))
      avisar(mensaje)
      setElegidos(new Set())
      await carga.recargar()
    } catch (e) {
      avisar(mensajeError(e), 'error')
    }
  }

  const programar = () =>
    cambiar(
      [...elegidos],
      new Date(fecha).toISOString(),
      `Drop programado: ${elegidos.size} prenda${elegidos.size === 1 ? '' : 's'} el ${fechaLarga(fecha)}`,
    )

  return (
    <div className="pagina formulario">
      <div className="titulo-pagina">
        <Link to="/productos" className="btn-icono" aria-label="Volver">
          <Icono nombre="atras" />
        </Link>
        <h1>Drop</h1>
      </div>
      <p className="sutil">
        Elige prendas y la fecha en que salen. Hasta esa hora no se ven en el catálogo: arriba sale "Próximo drop" con
        cuenta regresiva y las fotos borrosas. A la hora exacta aparecen solas en Novedades.
      </p>

      {carga.error && <CajaError mensaje={carga.error} reintentar={carga.recargar} />}
      {carga.cargando && !carga.data && <Cargando />}
      {carga.data?.falta11 && (
        <p className="alerta-linea">Para programar drops falta la actualización 11 de la base de datos (ver README).</p>
      )}

      {carga.data && !carga.data.falta11 && (
        <>
          <section className="tarjeta">
            <div className="tarjeta-cabeza">
              <h2>Programado ({enDrop.length})</h2>
              {enDrop.length > 0 && (
                <BotonAccion
                  className="btn btn-sm"
                  onClick={async () => {
                    if (!confirm('¿Cancelar el drop? Las prendas salen en el catálogo de una vez.')) return
                    await cambiar(
                      enDrop.map((p) => p.id),
                      null,
                      'Drop cancelado: las prendas ya están en el catálogo',
                    )
                  }}
                >
                  Cancelar drop
                </BotonAccion>
              )}
            </div>
            {enDrop.length === 0 ? (
              <p className="sutil">No hay ningún drop programado. El catálogo no muestra cuenta regresiva.</p>
            ) : (
              <>
                <p>
                  Sale el <strong>{fechaLarga(enDrop[0].lanzamiento!)}</strong>
                </p>
                <ul className="lista-promo">
                  {enDrop.map((p) => (
                    <li key={p.id}>
                      <Foto ruta={p.fotos[0]} alt={p.nombre} className="foto-sm" />
                      <div className="costo-info">
                        <Link to={`/productos/${p.id}`} className="costo-nombre">
                          {p.nombre}
                        </Link>
                        <span className="sutil">
                          {cop(p.precio)}
                          {p.lanzamiento !== enDrop[0].lanzamiento && ` · sale el ${fechaLarga(p.lanzamiento!)}`}
                        </span>
                      </div>
                      <BotonAccion
                        className="btn btn-sm"
                        onClick={() => cambiar([p.id], null, `${p.nombre} ya está en el catálogo`)}
                      >
                        Sacar
                      </BotonAccion>
                    </li>
                  ))}
                </ul>
                <BotonAccion
                  className="btn btn-bloque"
                  onClick={() =>
                    cambiar(
                      enDrop.map((p) => p.id),
                      new Date().toISOString(),
                      '¡Drop lanzado! Ya está en Novedades',
                    )
                  }
                >
                  Lanzar ya
                </BotonAccion>
              </>
            )}
          </section>

          <section className="tarjeta">
            <h2>Nuevo drop</h2>
            <label className="campo">
              <span>¿Cuándo sale?</span>
              <input type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </label>
            {fecha && !fechaValida && <p className="texto-error">Elige una fecha y hora que todavía no haya pasado.</p>}

            <div className="buscador">
              <Icono nombre="buscar" />
              <input
                type="search"
                placeholder="Buscar prenda o marca…"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                aria-label="Buscar"
              />
            </div>
            <p className="sutil">Las más recientes salen primero.</p>

            {lista.length === 0 ? (
              <Vacio icono="prendas">No hay prendas con esa búsqueda.</Vacio>
            ) : (
              <ul className="lista-promo">
                {lista.map((p) => (
                  <li key={p.id} className={elegidos.has(p.id) ? 'elegido' : ''}>
                    <label className="promo-fila">
                      <input type="checkbox" checked={elegidos.has(p.id)} onChange={() => alternar(p.id)} />
                      <Foto ruta={p.fotos[0]} alt={p.nombre} className="foto-sm" />
                      <span className="costo-info">
                        <span className="costo-nombre">{p.nombre}</span>
                        <span className="sutil">
                          {cop(p.precio)} · {p.publicado ? 'ya está en el catálogo' : 'no publicada'}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {yaVisibles > 0 && (
              <p className="alerta-linea alerta-info">
                {yaVisibles === 1 ? '1 prenda elegida ya está' : `${yaVisibles} prendas elegidas ya están`} en el catálogo: se
                ocultan hasta el drop.
              </p>
            )}
          </section>

          <div className="barra-guardar">
            <BotonAccion
              className="btn btn-primario btn-bloque"
              disabled={elegidos.size === 0 || !fechaValida}
              onClick={programar}
            >
              {elegidos.size === 0
                ? 'Elige las prendas del drop'
                : `Programar drop de ${elegidos.size} prenda${elegidos.size === 1 ? '' : 's'}`}
            </BotonAccion>
          </div>
        </>
      )}
    </div>
  )
}

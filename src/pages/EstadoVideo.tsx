import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, datos } from '../lib/supabase'
import { useCarga } from '../lib/hooks'
import { useAvisar } from '../lib/aviso'
import { useAjustes } from '../lib/sesion'
import { cop } from '../lib/format'
import { crearVideoEstado, PEDIDOS, PLANTILLAS, puedeGrabarVideo, type DatosEstado, type Pedido, type Plantilla } from '../lib/estado'
import { encolarVideos, limpiarTerminados, quitarVideo, useColaVideos, type TrabajoVideo } from '../lib/colaVideos'
import type { Producto } from '../lib/types'
import { CajaError, Cargando, Foto, Vacio } from '../components/Comunes'
import { Icono } from '../components/Icono'

type Fila = Pick<Producto, 'id' | 'nombre' | 'marca' | 'genero' | 'precio' | 'precio_antes' | 'fotos'> & { disponible: number }

const SEGUNDOS = [2, 3, 4]
/** WhatsApp e Instagram cortan los estados/historias de más de 60 segundos. */
const MAX_SEGUNDOS = 60
/** Videos individuales que se pueden pedir de una vez. */
const MAX_INDIVIDUALES = 30

/** Video para estados: va pasando varias prendas con la misma plantilla. */
export function EstadoVideo() {
  const avisar = useAvisar()
  const ajustes = useAjustes()
  const [plantilla, setPlantilla] = useState<Plantilla>('portada')
  const [pedido, setPedido] = useState<Pedido>('interno')
  const [segundos, setSegundos] = useState(3)
  const [todasLasFotos, setTodasLasFotos] = useState(true)
  const [busqueda, setBusqueda] = useState('')
  const [elegidas, setElegidas] = useState<string[]>([])
  const [avance, setAvance] = useState<number | null>(null)
  const [video, setVideo] = useState<File | null>(null)
  const [vista, setVista] = useState<string | null>(null)
  // "uno": un solo video con todas las prendas; "varios": un video por prenda (se crean en fila).
  const cola = useColaVideos()
  const [modo, setModo] = useState<'uno' | 'varios'>(() => (cola.length > 0 ? 'varios' : 'uno'))

  const carga = useCarga(async () => {
    const [ps, inv] = await Promise.all([
      supabase.from('productos').select('*').eq('activo', true).order('created_at', { ascending: false }),
      supabase.from('inventario').select('producto_id, disponible'),
    ])
    const items = datos(inv) as { producto_id: string; disponible: number }[]
    return (datos(ps) as Producto[])
      .filter((p) => p.fotos.length > 0)
      .map<Fila>((p) => ({
        ...p,
        disponible: items.filter((i) => i.producto_id === p.id).reduce((s, i) => s + i.disponible, 0),
      }))
      .filter((p) => p.disponible > 0)
  })
  const todas = useMemo(() => carga.data ?? [], [carga.data])
  const fotosDe = (p: Fila) => (todasLasFotos ? p.fotos.slice(0, 4) : p.fotos.slice(0, 1))
  const duracion = (ids: string[]) =>
    ids.reduce((s, id) => s + fotosDe(todas.find((p) => p.id === id) ?? ({ fotos: [] } as unknown as Fila)).length, 0) * segundos
  const q = busqueda.trim().toLowerCase()
  const lista = todas.filter((p) => !q || `${p.nombre} ${p.marca ?? ''}`.toLowerCase().includes(q))

  useEffect(() => {
    if (!video) return setVista(null)
    const u = URL.createObjectURL(video)
    setVista(u)
    return () => URL.revokeObjectURL(u)
  }, [video])

  const alternar = (id: string) => {
    setVideo(null)
    setElegidas((s) => {
      if (s.includes(id)) return s.filter((x) => x !== id)
      if (modo === 'varios') {
        if (s.length >= MAX_INDIVIDUALES) {
          avisar(`Máximo ${MAX_INDIVIDUALES} videos a la vez`, 'error')
          return s
        }
        return [...s, id]
      }
      if (duracion([...s, id]) > MAX_SEGUNDOS) {
        avisar('Los estados duran hasta 60 segundos: quita alguna prenda o baja los segundos por foto', 'error')
        return s
      }
      return [...s, id]
    })
  }

  const datosDe = (p: Fila): DatosEstado[] =>
    fotosDe(p).map((foto) => ({
      nombre: p.nombre,
      marca: p.marca,
      genero: p.genero,
      precio: p.precio,
      precio_antes: p.precio_antes,
      foto,
      unica: p.disponible === 1,
      tienda: ajustes.nombre_tienda,
      whatsapp: ajustes.whatsapp,
      instagram: ajustes.instagram,
    }))

  const crearVarios = () => {
    const sel = elegidas.map((id) => todas.find((p) => p.id === id)!).filter(Boolean)
    encolarVideos(
      sel.map((p) => ({ nombre: p.nombre, foto: p.fotos[0] ?? null, fotos: datosDe(p), plantilla, pedido, segundos })),
    )
    setElegidas([])
    avisar(`${sel.length} video${sel.length === 1 ? '' : 's'} en fila. Puedes seguir trabajando en la app.`)
    setTimeout(() => document.querySelector('.fila-videos')?.scrollIntoView({ behavior: 'smooth' }), 100)
  }

  const crear = async () => {
    if (modo === 'varios') return crearVarios()
    const sel = elegidas.map((id) => todas.find((p) => p.id === id)!).filter(Boolean)
    setVideo(null)
    setAvance(0)
    try {
      const archivo = await crearVideoEstado(
        sel.map(datosDe),
        plantilla,
        pedido,
        segundos,
        setAvance,
      )
      setVideo(archivo)
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'No se pudo crear el video', 'error')
    } finally {
      setAvance(null)
    }
  }

  const bajar = (f: File) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(f)
    a.download = f.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const descargar = () => video && bajar(video)
  const listos = cola.filter((t): t is TrabajoVideo & { archivo: File } => t.estado === 'listo' && Boolean(t.archivo))
  const pendientes = cola.filter((t) => t.estado === 'espera' || t.estado === 'creando').length
  const compartirArchivos = async (fs: File[]) => {
    try {
      if (navigator.canShare?.({ files: fs })) await navigator.share({ files: fs })
      else {
        for (const [i, f] of fs.entries()) setTimeout(() => bajar(f), i * 400)
        avisar(fs.length === 1 ? 'Video descargado' : `${fs.length} videos descargados`)
      }
    } catch {
      /* canceló */
    }
  }
  const descargarTodos = () => listos.forEach((t, i) => setTimeout(() => bajar(t.archivo), i * 400))

  const compartir = async () => {
    if (!video) return
    try {
      if (navigator.canShare?.({ files: [video] })) await navigator.share({ files: [video] })
      else {
        descargar()
        avisar('Video descargado: súbelo a tu estado o historia')
      }
    } catch {
      /* canceló */
    }
  }

  const cambiarOpcion = (f: () => void) => {
    f()
    setVideo(null)
  }

  return (
    <div className="pagina formulario">
      <div className="titulo-pagina">
        <Link to="/productos" className="btn-icono" aria-label="Volver">
          <Icono nombre="atras" />
        </Link>
        <h1>Video para estados</h1>
      </div>
      <p className="sutil">
        Elige las prendas en el orden en que quieres que salgan. El video las va pasando con la misma plantilla y lo
        subes como un solo estado de WhatsApp o una historia de Instagram.
      </p>

      {!puedeGrabarVideo() && (
        <p className="alerta-linea">Este navegador no puede crear videos. Prueba con Chrome o Safari actualizados.</p>
      )}
      {carga.error && <CajaError mensaje={carga.error} reintentar={carga.recargar} />}
      {carga.cargando && !carga.data && <Cargando />}

      {carga.data && (
        <>
          <section className="tarjeta">
            <h2>Tipo de video</h2>
            <div className="chips">
              <button
                className={`chip ${modo === 'uno' ? 'chip-activo' : ''}`}
                onClick={() => cambiarOpcion(() => setModo('uno'))}
              >
                Un video con todas
              </button>
              <button
                className={`chip ${modo === 'varios' ? 'chip-activo' : ''}`}
                onClick={() => cambiarOpcion(() => setModo('varios'))}
              >
                Un video por prenda
              </button>
            </div>
            <p className="sutil">
              {modo === 'uno'
                ? 'Todas las prendas que elijas pasan en un solo estado (hasta 60 s).'
                : 'Se crea un video para cada prenda, uno tras otro, mientras sigues usando la app.'}
            </p>
          </section>

          {cola.length > 0 && (
            <section className="tarjeta fila-videos">
              <div className="tarjeta-cabeza">
                <h2>
                  {pendientes ? `Creando videos · ${listos.length} de ${cola.length} listos` : `${listos.length} videos listos`}
                </h2>
                {!pendientes && (
                  <button className="btn btn-sm" onClick={limpiarTerminados}>
                    Limpiar
                  </button>
                )}
              </div>
              {pendientes > 0 && (
                <p className="sutil">
                  Puedes ir a vender, apartar o cualquier otra pantalla: los videos se siguen creando. No cierres ni recargues
                  la app hasta descargarlos.
                </p>
              )}
              <ul className="lista-videos">
                {cola.map((t) => (
                  <li key={t.id}>
                    <Foto ruta={t.foto} alt={t.nombre} className="foto-sm" />
                    <span className="costo-info">
                      <span className="costo-nombre">{t.nombre}</span>
                      {t.estado === 'creando' ? (
                        <span className="barra-avance barra-avance-sm">
                          <span style={{ width: `${Math.round(t.avance * 100)}%` }} />
                        </span>
                      ) : (
                        <span className={`sutil ${t.estado === 'error' ? 'tono-mal' : ''}`}>
                          {t.estado === 'espera' ? 'En espera' : t.estado === 'listo' ? 'Listo' : t.error}
                        </span>
                      )}
                    </span>
                    {t.estado === 'listo' && t.archivo ? (
                      <span className="lista-videos-acciones">
                        <button className="btn-icono" aria-label="Compartir" onClick={() => void compartirArchivos([t.archivo!])}>
                          <Icono nombre="compartir" />
                        </button>
                        <button className="btn-icono" aria-label="Descargar" onClick={() => bajar(t.archivo!)}>
                          <Icono nombre="descargar" />
                        </button>
                      </span>
                    ) : (
                      t.estado !== 'creando' && (
                        <button className="btn-icono" aria-label="Quitar" onClick={() => quitarVideo(t.id)}>
                          <Icono nombre="cerrar" />
                        </button>
                      )
                    )}
                  </li>
                ))}
              </ul>
              {listos.length > 1 && (
                <div className="lista-videos-todos">
                  <button
                    className="btn btn-primario btn-bloque"
                    onClick={() => void compartirArchivos(listos.map((t) => t.archivo))}
                  >
                    <Icono nombre="compartir" /> Compartir los {listos.length}
                  </button>
                  <button className="btn btn-bloque" onClick={descargarTodos}>
                    <Icono nombre="descargar" /> Descargar los {listos.length}
                  </button>
                </div>
              )}
            </section>
          )}

          <section className="tarjeta">
            <h2>Diseño</h2>
            <div className="chips">
              {(Object.keys(PLANTILLAS) as Plantilla[]).map((k) => (
                <button
                  key={k}
                  className={`chip ${plantilla === k ? 'chip-activo' : ''}`}
                  onClick={() => cambiarOpcion(() => setPlantilla(k))}
                >
                  {PLANTILLAS[k]}
                </button>
              ))}
            </div>
            {ajustes.whatsapp && (
              <div className="chips">
                {(Object.keys(PEDIDOS) as Pedido[]).map((k) => (
                  <button
                    key={k}
                    className={`chip ${pedido === k ? 'chip-activo' : ''}`}
                    onClick={() => cambiarOpcion(() => setPedido(k))}
                  >
                    {PEDIDOS[k]}
                  </button>
                ))}
              </div>
            )}
            <label className="interruptor">
              <input
                type="checkbox"
                checked={todasLasFotos}
                onChange={(e) => cambiarOpcion(() => setTodasLasFotos(e.target.checked))}
              />
              <span>Todas las fotos de cada prenda (frente, espalda, detalle)</span>
            </label>
            <span className="etiqueta-campo">Segundos por foto</span>
            <div className="chips">
              {SEGUNDOS.map((s) => (
                <button
                  key={s}
                  className={`chip ${segundos === s ? 'chip-activo' : ''}`}
                  onClick={() =>
                    cambiarOpcion(() => {
                      setSegundos(s)
                      setElegidas([])
                    })
                  }
                >
                  {s} s
                </button>
              ))}
            </div>
          </section>

          {(avance !== null || vista) && (
            <section className="tarjeta">
              {avance !== null ? (
                <>
                  <h2>Creando video…</h2>
                  <div className="barra-avance" role="progressbar" aria-valuenow={Math.round(avance * 100)}>
                    <span style={{ width: `${Math.round(avance * 100)}%` }} />
                  </div>
                  <p className="sutil">No salgas de esta pantalla hasta que termine.</p>
                </>
              ) : (
                <div className="estado">
                  <div className="estado-vista">
                    <video src={vista!} autoPlay muted loop playsInline controls />
                  </div>
                  <button className="btn btn-primario btn-bloque" onClick={() => void compartir()}>
                    <Icono nombre="compartir" /> Compartir en estado o historia
                  </button>
                  <button className="btn btn-bloque" onClick={descargar}>
                    <Icono nombre="descargar" /> Descargar video
                  </button>
                </div>
              )}
            </section>
          )}

          <section className="tarjeta">
            <div className="tarjeta-cabeza">
              <h2>
                {modo === 'uno'
                  ? `Prendas (${elegidas.length}) · ${duracion(elegidas)} de 60 s`
                  : `Prendas (${elegidas.length}) · un video por cada una`}
              </h2>
              {elegidas.length > 0 && (
                <button className="btn btn-sm" onClick={() => cambiarOpcion(() => setElegidas([]))}>
                  Quitar todas
                </button>
              )}
            </div>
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
            {lista.length === 0 ? (
              <Vacio icono="prendas">No hay prendas disponibles con foto.</Vacio>
            ) : (
              <ul className="lista-promo">
                {lista.map((p) => {
                  const n = elegidas.indexOf(p.id)
                  return (
                    <li key={p.id} className={n >= 0 ? 'elegido' : ''}>
                      <button className="promo-fila video-fila" onClick={() => alternar(p.id)}>
                        <span className={`video-orden ${n >= 0 ? 'activo' : ''}`}>{n >= 0 ? n + 1 : ''}</span>
                        <Foto ruta={p.fotos[0]} alt={p.nombre} className="foto-sm" />
                        <span className="costo-info">
                          <span className="costo-nombre">{p.nombre}</span>
                          <span className="sutil">
                            {cop(p.precio)} · {p.fotos.length} foto{p.fotos.length === 1 ? '' : 's'}
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <div className="barra-guardar">
            <button
              className="btn btn-primario btn-bloque"
              disabled={
                elegidas.length === 0 ||
                avance !== null ||
                !puedeGrabarVideo() ||
                (modo === 'uno' && duracion(elegidas) > MAX_SEGUNDOS)
              }
              onClick={() => void crear()}
            >
              {elegidas.length === 0
                ? 'Elige las prendas'
                : modo === 'varios'
                  ? `Crear ${elegidas.length} video${elegidas.length === 1 ? '' : 's'} · uno por prenda`
                  : duracion(elegidas) > MAX_SEGUNDOS
                    ? 'Pasa de 60 s: quita prendas o fotos'
                    : `Crear video · ${elegidas.length} prenda${elegidas.length === 1 ? '' : 's'} · ${duracion(elegidas)} s`}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

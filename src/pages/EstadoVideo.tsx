import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, datos } from '../lib/supabase'
import { useCarga } from '../lib/hooks'
import { useAvisar } from '../lib/aviso'
import { useAjustes } from '../lib/sesion'
import { cop } from '../lib/format'
import { crearVideoEstado, PEDIDOS, PLANTILLAS, puedeGrabarVideo, type Pedido, type Plantilla } from '../lib/estado'
import type { Producto } from '../lib/types'
import { CajaError, Cargando, Foto, Vacio } from '../components/Comunes'
import { Icono } from '../components/Icono'

type Fila = Pick<Producto, 'id' | 'nombre' | 'marca' | 'genero' | 'precio' | 'precio_antes' | 'fotos'> & { disponible: number }

const SEGUNDOS = [2, 3, 4]
/** WhatsApp e Instagram cortan los estados/historias de más de 60 segundos. */
const MAX_SEGUNDOS = 60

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
      if (duracion([...s, id]) > MAX_SEGUNDOS) {
        avisar('Los estados duran hasta 60 segundos: quita alguna prenda o baja los segundos por foto', 'error')
        return s
      }
      return [...s, id]
    })
  }

  const crear = async () => {
    const sel = elegidas.map((id) => todas.find((p) => p.id === id)!).filter(Boolean)
    setVideo(null)
    setAvance(0)
    try {
      const archivo = await crearVideoEstado(
        sel.map((p) =>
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
          })),
        ),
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

  const descargar = () => {
    if (!video) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(video)
    a.download = video.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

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
                Prendas ({elegidas.length}) · {duracion(elegidas)} de 60 s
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
              disabled={elegidas.length === 0 || avance !== null || !puedeGrabarVideo() || duracion(elegidas) > MAX_SEGUNDOS}
              onClick={() => void crear()}
            >
              {elegidas.length === 0
                ? 'Elige las prendas'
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

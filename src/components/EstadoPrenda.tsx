import { useEffect, useState } from 'react'
import { crearEstado, crearVideoEstado, PEDIDOS, PLANTILLAS, puedeGrabarVideo, type DatosEstado, type Pedido, type Plantilla } from '../lib/estado'
import { useAvisar } from '../lib/aviso'
import { Hoja } from './Comunes'
import { Icono } from './Icono'

/** Hoja para compartir una prenda: imagen o video (con todas sus fotos) para estados/historias, y el enlace. */
export function EstadoPrenda({
  datos,
  fotos,
  url,
  pedidoInicial,
  abierta,
  onCerrar,
}: {
  datos: DatosEstado
  /** Todas las fotos de la prenda (frente, espalda, detalle) para el video. */
  fotos: string[]
  url: string
  /** En la app: "interno" (tus redes); en el catálogo: "whatsapp" (lo comparte un cliente). */
  pedidoInicial: Pedido
  abierta: boolean
  onCerrar: () => void
}) {
  const avisar = useAvisar()
  const [plantilla, setPlantilla] = useState<Plantilla>('portada')
  const [pedido, setPedido] = useState<Pedido>(pedidoInicial)
  const [archivo, setArchivo] = useState<File | null>(null)
  const [vista, setVista] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const conVideo = fotos.length > 1 && puedeGrabarVideo()
  const [modo, setModo] = useState<'imagen' | 'video'>('imagen')
  const [avance, setAvance] = useState(0)
  const texto = `${datos.nombre} — $ ${Math.round(datos.precio).toLocaleString('es-CO')}`
  const clave = JSON.stringify({ datos, fotos })

  useEffect(() => {
    if (!abierta) return
    let vivo = true
    let enlace: string | null = null
    setArchivo(null)
    setError(false)
    setAvance(0)
    const { datos: d, fotos: fs } = JSON.parse(clave) as { datos: DatosEstado; fotos: string[] }
    const nombre = d.nombre.normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase()
    const crear: Promise<File> =
      modo === 'video'
        ? crearVideoEstado([fs.slice(0, 6).map((foto) => ({ ...d, foto }))], plantilla, pedido, 3, (p) => vivo && setAvance(p))
        : crearEstado(d, plantilla, pedido).then((b) => new File([b], `${nombre}-estado.jpg`, { type: 'image/jpeg' }))
    crear
      .then((f) => {
        if (!vivo) return
        enlace = URL.createObjectURL(f)
        setVista(enlace)
        setArchivo(f)
      })
      .catch(() => vivo && setError(true))
    return () => {
      vivo = false
      if (enlace) URL.revokeObjectURL(enlace)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierta, plantilla, pedido, modo, clave])

  const descargar = () => {
    if (!archivo) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(archivo)
    a.download = archivo.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  const compartirImagen = async () => {
    if (!archivo) return
    try {
      if (navigator.canShare?.({ files: [archivo] })) {
        await navigator.share({ files: [archivo], text: `${texto}\nPídela aquí 👉 ${url}` })
      } else {
        descargar()
        avisar(`${modo === 'video' ? 'Video descargado' : 'Imagen descargada'}: súbelo a tu estado o historia`)
      }
    } catch {
      /* canceló */
    }
  }

  const compartirEnlace = async () => {
    try {
      if (navigator.share) await navigator.share({ title: datos.nombre, text: texto, url })
      else {
        await navigator.clipboard.writeText(`${texto}\n${url}`)
        avisar('Enlace copiado')
      }
    } catch {
      /* canceló */
    }
  }

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(url)
      avisar('Enlace copiado')
    } catch {
      avisar('No se pudo copiar', 'error')
    }
  }

  return (
    <Hoja titulo="Compartir" abierta={abierta} onCerrar={onCerrar}>
      <div className="estado">
        {conVideo && (
          <div className="chips">
            <button className={`chip ${modo === 'imagen' ? 'chip-activo' : ''}`} onClick={() => setModo('imagen')}>
              Imagen
            </button>
            <button className={`chip ${modo === 'video' ? 'chip-activo' : ''}`} onClick={() => setModo('video')}>
              Video · {Math.min(fotos.length, 6)} fotos
            </button>
          </div>
        )}
        <div className="chips">
          {(Object.keys(PLANTILLAS) as Plantilla[]).map((k) => (
            <button key={k} className={`chip ${plantilla === k ? 'chip-activo' : ''}`} onClick={() => setPlantilla(k)}>
              {PLANTILLAS[k]}
            </button>
          ))}
        </div>
        {datos.whatsapp && (
          <div className="chips">
            {(Object.keys(PEDIDOS) as Pedido[]).map((k) => (
              <button key={k} className={`chip ${pedido === k ? 'chip-activo' : ''}`} onClick={() => setPedido(k)}>
                {PEDIDOS[k]}
              </button>
            ))}
          </div>
        )}
        <div className="estado-vista">
          {error ? (
            <p className="sutil">No se pudo crear la imagen. Revisa tu conexión e intenta de nuevo.</p>
          ) : archivo && vista ? (
            archivo.type.startsWith('video/') ? (
              <video src={vista} autoPlay muted loop playsInline />
            ) : (
              <img src={vista} alt={`Estado de ${datos.nombre}`} />
            )
          ) : modo === 'video' ? (
            <span className="estado-cargando">Creando video… {Math.round(avance * 100)}%</span>
          ) : (
            <span className="estado-cargando">Creando imagen…</span>
          )}
        </div>
        <button className="btn btn-primario btn-bloque" disabled={!archivo} onClick={() => void compartirImagen()}>
          <Icono nombre="compartir" /> Compartir en estado o historia
        </button>
        <div className="dos-columnas">
          <button className="btn" disabled={!archivo} onClick={descargar}>
            <Icono nombre="descargar" /> Descargar
          </button>
          <button className="btn" onClick={() => void compartirEnlace()}>
            <Icono nombre="chat" /> Enviar enlace
          </button>
        </div>
        <p className="sutil estado-nota">
          En Instagram, agrega el sticker de <strong>Enlace</strong> en la historia y pega el enlace de la prenda.{' '}
          <button className="enlace" onClick={() => void copiar()}>
            Copiar enlace
          </button>
        </p>
      </div>
    </Hoja>
  )
}

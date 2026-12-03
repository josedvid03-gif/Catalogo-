import { useEffect, useState } from 'react'
import { crearEstado, PEDIDOS, PLANTILLAS, type DatosEstado, type Pedido, type Plantilla } from '../lib/estado'
import { useAvisar } from '../lib/aviso'
import { Hoja } from './Comunes'
import { Icono } from './Icono'

/** Hoja para compartir una prenda: imagen para estados/historias y el enlace. */
export function EstadoPrenda({
  datos,
  url,
  pedidoInicial,
  abierta,
  onCerrar,
}: {
  datos: DatosEstado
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
  const texto = `${datos.nombre} — $ ${Math.round(datos.precio).toLocaleString('es-CO')}`
  const clave = JSON.stringify(datos)

  useEffect(() => {
    if (!abierta) return
    let vivo = true
    let enlace: string | null = null
    setArchivo(null)
    setError(false)
    crearEstado(JSON.parse(clave) as DatosEstado, plantilla, pedido)
      .then((b) => {
        if (!vivo) return
        enlace = URL.createObjectURL(b)
        setVista(enlace)
        const nombre = datos.nombre.normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase()
        setArchivo(new File([b], `${nombre}-estado.jpg`, { type: 'image/jpeg' }))
      })
      .catch(() => vivo && setError(true))
    return () => {
      vivo = false
      if (enlace) URL.revokeObjectURL(enlace)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierta, plantilla, pedido, clave])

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
        avisar('Imagen descargada: súbela a tu estado o historia')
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
            <img src={vista} alt={`Estado de ${datos.nombre}`} />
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

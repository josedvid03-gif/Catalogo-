import { Component, Suspense, lazy, useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CajaError, Cargando } from './Comunes'
import { Icono } from './Icono'
import { prendaDe } from '../lib/maniqui/prenda'

// El editor pesa: solo se descarga cuando alguien lo abre.
const EditorFoto = lazy(() => import('./EditorFoto').then((m) => ({ default: m.EditorFoto })))

/** En el celular ofrece "Guardar imagen"; en el computador la descarga. */
async function guardarFoto(foto: Blob, nombre: string) {
  const archivo = new File([foto], nombre, { type: 'image/jpeg' })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [archivo] })) {
    try {
      await navigator.share({ files: [archivo] })
      return
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
    }
  }
  const url = URL.createObjectURL(archivo)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Si se cae el internet antes de bajar el editor, avisa sin tumbar la pantalla de atrás. */
class Red extends Component<{ children: ReactNode }, { falla: boolean }> {
  state = { falla: false }
  static getDerivedStateFromError = () => ({ falla: true })
  render() {
    if (!this.state.falla) return this.props.children
    return <CajaError mensaje="No se pudo abrir el editor. Revisa el internet, cierra esta ventana y vuelve a entrar." />
  }
}

/**
 * Ventana del editor de fotos. A propósito no se cierra al tocar por fuera: aquí
 * se arrastran puntos y barras, y sería fácil perder el trabajo.
 */
export function ArreglarFoto({
  abierta,
  onCerrar,
  onUsar,
  nota,
  categoria,
  nombre,
}: {
  abierta: boolean
  onCerrar: () => void
  onUsar: (archivo: File) => Promise<void>
  nota?: string
  /** Con esto el editor escoge solo el tipo de prenda. */
  categoria: string | null
  nombre: string
}) {
  useEffect(() => {
    if (!abierta) return
    document.body.classList.add('sin-scroll')
    return () => document.body.classList.remove('sin-scroll')
  }, [abierta])
  if (!abierta) return null
  return createPortal(
    <div className="hoja-fondo">
      <div className="hoja" role="dialog" aria-modal="true" aria-label="Foto de estudio">
        <div className="hoja-cabeza">
          <h2>Foto de estudio</h2>
          <button type="button" className="btn-icono" aria-label="Cerrar" onClick={onCerrar}>
            <Icono nombre="cerrar" />
          </button>
        </div>
        <div className="hoja-cuerpo">
          <Red>
            <Suspense fallback={<Cargando texto="Abriendo el editor…" />}>
              <EditorFoto onUsar={onUsar} onGuardar={guardarFoto} onTerminar={onCerrar} nota={nota} inicial={prendaDe(categoria, nombre)} />
            </Suspense>
          </Red>
        </div>
      </div>
    </div>,
    document.body,
  )
}

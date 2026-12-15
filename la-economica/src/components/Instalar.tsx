import { useEffect, useState } from 'react'

/** Evento de Chrome/Android para ofrecer "Instalar app" (no está en los tipos de TypeScript). */
interface EventoInstalar extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const instalado = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

/**
 * Tarjeta para instalar el panel en el celular: en Android/Chrome abre el
 * aviso de instalar; en iPhone explica los dos toques en Safari.
 * No sale si el panel ya se abrió como app.
 */
export function InstalarPanel() {
  const [evento, setEvento] = useState<EventoInstalar | null>(null)
  const [listo, setListo] = useState(instalado)
  const iphone = /iphone|ipad|ipod/i.test(navigator.userAgent)

  useEffect(() => {
    const guardar = (e: Event) => {
      e.preventDefault()
      setEvento(e as EventoInstalar)
    }
    const hecho = () => setListo(true)
    window.addEventListener('beforeinstallprompt', guardar)
    window.addEventListener('appinstalled', hecho)
    return () => {
      window.removeEventListener('beforeinstallprompt', guardar)
      window.removeEventListener('appinstalled', hecho)
    }
  }, [])

  if (listo) return null
  return (
    <div className="tarjeta instalar">
      <strong>📲 Ten el panel como app en el celular</strong>
      {evento ? (
        <>
          <span className="sutil">Queda con su ícono en la pantalla de inicio y abre directo en el panel.</span>
          <button
            className="btn btn-primario"
            onClick={async () => {
              await evento.prompt()
              const { outcome } = await evento.userChoice
              setEvento(null)
              if (outcome === 'accepted') setListo(true)
            }}
          >
            Instalar el panel
          </button>
        </>
      ) : iphone ? (
        <span className="sutil">
          En Safari toca <strong>Compartir</strong> (el cuadro con la flecha) y luego <strong>Agregar a inicio</strong>.
        </span>
      ) : (
        <span className="sutil">
          En Chrome toca el menú <strong>⋮</strong> y luego <strong>Instalar app</strong> o <strong>Agregar a la pantalla de inicio</strong>.
        </span>
      )}
    </div>
  )
}

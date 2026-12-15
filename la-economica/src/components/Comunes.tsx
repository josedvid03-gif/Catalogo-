import { INSTAGRAM, enlaceInstagram } from '../lib/redes'
import { useState, type ReactNode } from 'react'

async function copiarTexto(t: string) {
  try {
    await navigator.clipboard.writeText(t)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = t
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  }
}

/** Botón "Copiar" que muestra "¡Copiado!" un momento. */
export function Copiar({ texto, etiqueta = 'Copiar' }: { texto: string; etiqueta?: string }) {
  const [listo, setListo] = useState(false)
  return (
    <button
      type="button"
      className={`btn-copiar${listo ? ' listo' : ''}`}
      onClick={async () => {
        if (await copiarTexto(texto)) {
          setListo(true)
          setTimeout(() => setListo(false), 1800)
        }
      }}
    >
      {listo ? '✓ ¡Copiado!' : etiqueta}
    </button>
  )
}

export function Campo({
  etiqueta,
  error,
  ayuda,
  children,
}: {
  etiqueta: string
  error?: string | null
  ayuda?: string
  children: ReactNode
}) {
  return (
    <label className={`campo${error ? ' con-error' : ''}`}>
      <span className="campo-etiqueta">{etiqueta}</span>
      {children}
      {error ? <span className="campo-error">{error}</span> : ayuda ? <span className="campo-ayuda">{ayuda}</span> : null}
    </label>
  )
}

export function IconoWhatsapp() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3a.5.5 0 0 0 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.9 11.9 0 0 0 4.5 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 0 0 1.8-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  )
}

export function IconoInstagram({ tam = 22 }: { tam?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={tam} height={tam} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

/** Botón redondo de Instagram para la cabecera. */
export function BotonInstagram() {
  return (
    <a className="boton-instagram" href={enlaceInstagram} target="_blank" rel="noopener noreferrer" aria-label={`Instagram @${INSTAGRAM}`}>
      <IconoInstagram />
    </a>
  )
}

/** Pie de página con las redes del negocio. */
export function PieRedes() {
  return (
    <footer className="pie-redes">
      <a href={enlaceInstagram} target="_blank" rel="noopener noreferrer">
        <IconoInstagram tam={18} /> Síguenos en Instagram <strong>@{INSTAGRAM}</strong>
      </a>
    </footer>
  )
}

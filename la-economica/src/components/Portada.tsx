import { useEffect, useRef, useState } from 'react'
import { cop } from '../lib/reglas'

const FOTOS = [
  { src: '/fotos/piel.webp', alt: 'Lechona entera recién salida del horno' },
  { src: '/fotos/servida.webp', alt: 'Lechona abierta con arroz, arveja y carne de cerdo' },
  { src: '/fotos/crocante.webp', alt: 'Cuero crocante de la lechona' },
  { src: '/fotos/horno.webp', alt: 'Lechonas horneándose' },
]

/** Portada de la página: fotos reales y lo que hace distinta a la lechona. */
export function Portada({ abono, envio }: { abono: number; envio: number }) {
  const carril = useRef<HTMLDivElement>(null)
  const [actual, setActual] = useState(0)
  const tocado = useRef(false)

  // Pasa sola cada 4 segundos hasta que la persona la mueva con el dedo.
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = setInterval(() => {
      const c = carril.current
      if (!c || tocado.current) return
      const sig = (Math.round(c.scrollLeft / c.clientWidth) + 1) % FOTOS.length
      c.scrollTo({ left: sig * c.clientWidth, behavior: 'smooth' })
    }, 4000)
    return () => clearInterval(id)
  }, [])

  const alMover = () => {
    const c = carril.current
    if (c) setActual(Math.round(c.scrollLeft / c.clientWidth))
  }

  return (
    <section className="portada">
      <div className="portada-fotos">
        <div
          className="portada-carril"
          ref={carril}
          onScroll={alMover}
          onPointerDown={() => (tocado.current = true)}
          onTouchStart={() => (tocado.current = true)}
        >
          {FOTOS.map((f, i) => (
            <img
              key={f.src}
              src={f.src}
              alt={f.alt}
              width="960"
              height="720"
              loading={i === 0 ? 'eager' : 'lazy'}
              decoding="async"
              fetchPriority={i === 0 ? 'high' : 'auto'}
            />
          ))}
        </div>
        <div className="portada-puntos" aria-hidden="true">
          {FOTOS.map((f, i) => (
            <span key={f.src} className={i === actual ? 'activo' : ''} />
          ))}
        </div>
      </div>
      <div className="portada-texto">
        <h1>Lechona tolimense para tu celebración</h1>
        <p>Cuero crocante, arroz, arveja y carne de cerdo bien sazonada. Te la llevamos lista para servir.</p>
        <ul className="portada-ventajas">
          <li>🔥 Horneada despacio</li>
          <li>🚚 Domicilio en Bogotá · {cop(envio)}</li>
          <li>💵 Separas con {cop(abono)}</li>
        </ul>
      </div>
    </section>
  )
}

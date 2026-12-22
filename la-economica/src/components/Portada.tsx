import { useEffect, useRef } from 'react'
import { entre, irHasta, mover, suave } from '../lib/animar'
import { pesos } from '../lib/reglas'

/** Una marca por cada cuarto de hora de las 14 horas de horno. */
const MARCAS = 56
let yaSeVio = false

/** Espera a que las fotos estén listas, sin quedarse esperando si la señal es mala. */
function fotosListas(rutas: string[]): Promise<unknown> {
  const cargar = (src: string) => {
    const i = new Image()
    i.src = src
    return i.decode().catch(() => undefined)
  }
  return Promise.race([Promise.all(rutas.map(cargar)), new Promise((r) => setTimeout(r, 2500))])
}

/** Portada: las horas de horno terminan en el plato servido. */
export function Portada({ desde, horas }: { desde: number | null; horas: number }) {
  const svg = useRef<SVGSVGElement>(null)
  const texto = useRef<HTMLDivElement>(null)
  const total = useRef(horas)
  total.current = horas

  useEffect(() => {
    const s = svg.current
    if (!s) return
    const marcas = s.querySelectorAll('.marca-hora')
    const abre = s.querySelector('#portada-abre')
    const plato = s.querySelector('.foto-plato')
    const pintar = (p: number) => {
      const e = suave(p)
      const n = Math.round(e * MARCAS)
      marcas.forEach((m, i) => m.classList.toggle('ya', i < n))
      abre?.setAttribute('r', (60 + Math.min(1, e * 1.6) * 100).toFixed(1))
      plato?.setAttribute('opacity', String(entre((e - 0.42) / 0.3, 0, 1)))
      plato?.setAttribute('transform', `rotate(${((1 - e) * -70).toFixed(2)} 200 200)`)
      if (texto.current) texto.current.textContent = `${Math.round(e * total.current)} horas de horno`
      if (p === 1) yaSeVio = true
    }
    if (yaSeVio) {
      pintar(1)
      return
    }
    let parar = () => {}
    let vivo = true
    fotosListas(['/fotos/horno.webp', '/fotos/plato.webp']).then(() => {
      if (vivo) parar = mover(5200, pintar)
    })
    return () => {
      vivo = false
      parar()
    }
  }, [])

  // Si los precios y ajustes llegan después de la animación, se corrige el número.
  useEffect(() => {
    if (yaSeVio && texto.current) texto.current.textContent = `${horas} horas de horno`
  }, [horas])

  return (
    <section className="portada">
      <div className="dos">
        <div className="portada-texto">
          <h1>Lechona tolimense para tu celebración</h1>
          <p>Cuero crocante, arroz, arveja y carne de cerdo. Te la llevamos lista para servir en Bogotá.</p>
          <div className="portada-accion">
            <button type="button" className="btn btn-primario" onClick={() => irHasta('tamanos')}>
              Elegir tamaño
            </button>
            {desde != null && <span>Desde {pesos(desde)}</span>}
          </div>
        </div>
        <div className="reloj">
          <svg
            ref={svg}
            viewBox="0 0 400 400"
            role="img"
            aria-label={`Plato de lechona con arroz, arveja, cuero crocante y arepa, dentro de un reloj de ${horas} horas de horno`}
          >
            <defs>
              <clipPath id="portada-circulo">
                <circle id="portada-abre" cx="200" cy="200" r="0" />
              </clipPath>
            </defs>
            {Array.from({ length: MARCAS }, (_, i) => (
              <path
                key={i}
                className="marca-hora"
                d={`M200 ${i % 4 ? 14 : 6}V24`}
                transform={`rotate(${(i * 360) / MARCAS} 200 200)`}
              />
            ))}
            <g clipPath="url(#portada-circulo)">
              <image href="/fotos/horno.webp" x="38" y="38" width="324" height="324" />
              <image className="foto-plato" href="/fotos/plato.webp" x="38" y="38" width="324" height="324" opacity="0" />
            </g>
          </svg>
          <div className="horas" ref={texto} aria-hidden="true">
            0 horas de horno
          </div>
          <small>Imagen de referencia</small>
        </div>
      </div>
    </section>
  )
}

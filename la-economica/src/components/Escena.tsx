import { useEffect, useRef, useState } from 'react'
import { entre, mover, quieto, suave } from '../lib/animar'
import type { EstadoSeguimiento } from '../lib/seguimiento'

/**
 * El pedido contado con un solo círculo: es el pago, luego el horno, luego el
 * punto que recorre el camino y al final el plato servido.
 */
export type EstadoEscena = Exclude<EstadoSeguimiento, 'cancelado'>

const CLAVES = ['r', 'espera', 'ok', 'horno', 'plato', 'aro', 'arco', 'ruta', 'en', 'p'] as const
type Valores = Record<(typeof CLAVES)[number], number>
/** Valor final y tramo del tiempo (0 a 1) en que cambia cada propiedad. */
type Tramos = Record<(typeof CLAVES)[number], [valor: number, desde: number, hasta: number]>

const PAGO: Tramos = {
  r: [84, 0, 0.6], espera: [0, 0, 0.4], ok: [1, 0.5, 1], horno: [0, 0, 0.3], plato: [0, 0, 0.3],
  aro: [1, 0, 0.4], arco: [0, 0, 0.5], ruta: [0, 0, 0.2], en: [0, 0, 0.6], p: [0, 0.3, 0.6],
}
const ESCENAS: Record<EstadoEscena, Tramos> = {
  nuevo: { ...PAGO, espera: [1, 0.4, 0.8], ok: [0, 0, 0.1] },
  confirmado: PAGO,
  preparando: {
    r: [138, 0, 0.55], espera: [0, 0, 0.15], ok: [0, 0, 0.15], horno: [1, 0.15, 0.6], plato: [0, 0, 0.3],
    aro: [1, 0, 0.4], arco: [0.64, 0.3, 1], ruta: [0, 0, 0.2], en: [0, 0, 0.5], p: [0, 0.3, 0.6],
  },
  en_camino: {
    r: [9, 0, 0.42], espera: [0, 0, 0.1], ok: [0, 0, 0.1], horno: [0, 0.1, 0.36], plato: [0, 0, 0.2],
    aro: [0, 0, 0.25], arco: [0, 0.3, 0.4], ruta: [1, 0.2, 0.45], en: [1, 0.05, 0.45], p: [0.6, 0.4, 1],
  },
  entregado: {
    r: [138, 0.45, 1], espera: [0, 0, 0.1], ok: [0, 0, 0.1], horno: [0, 0, 0.1], plato: [1, 0.62, 1],
    aro: [0, 0, 0.1], arco: [0, 0, 0.1], ruta: [0, 0.4, 0.6], en: [0, 0.45, 0.95], p: [1, 0, 0.45],
  },
}

const CALLE = 'M30 320H100Q124 320 124 296V212Q124 188 148 188H222Q246 188 246 164V84Q246 60 270 60H322'

export function Escena({ estado, avance, texto }: { estado: EstadoEscena; avance?: number; texto: string }) {
  const svg = useRef<SVGSVGElement>(null)
  const ahora = useRef<Valores>(Object.fromEntries(CLAVES.map((k) => [k, 0])) as Valores)

  useEffect(() => {
    const s = svg.current
    if (!s) return
    const de = { ...ahora.current }
    const a: Tramos = { ...ESCENAS[estado] }
    if (avance != null && estado === 'preparando') a.arco = [avance, 0.3, 1]
    if (avance != null && estado === 'en_camino') a.p = [avance, 0.4, 1]
    const uno = (c: string) => s.querySelector(`.${c}`) as SVGElement
    const calle = uno('esc-calle') as unknown as SVGPathElement
    const largo = calle.getTotalLength()
    const pon = (c: string, atributo: string, v: string | number) => uno(c).setAttribute(atributo, String(v))
    return mover(estado === 'en_camino' || estado === 'entregado' ? 2600 : 1500, (t) => {
      const v = ahora.current
      for (const k of CLAVES) {
        const [fin, x, y] = a[k]
        v[k] = de[k] + (fin - de[k]) * suave(entre((t - x) / (y - x), 0, 1))
      }
      const q = calle.getPointAtLength(v.p * largo)
      pon('esc-disco', 'transform', `translate(${180 + (q.x - 180) * v.en} ${180 + (q.y - 180) * v.en}) scale(${v.r / 100})`)
      pon('esc-horno', 'opacity', v.horno)
      pon('esc-plato', 'opacity', v.plato)
      pon('esc-ref', 'opacity', v.plato)
      pon('esc-ruta', 'opacity', v.ruta)
      pon('esc-pista', 'opacity', v.aro)
      pon('esc-arco', 'opacity', v.arco > 0.002 ? v.aro : 0)
      pon('esc-arco', 'stroke-dasharray', `${v.arco} 1`)
      pon('esc-hecho', 'opacity', v.p > 0.002 ? 1 : 0)
      pon('esc-hecho', 'stroke-dasharray', `${v.p} 1`)
      pon('esc-espera', 'opacity', v.espera)
      pon('esc-visto', 'opacity', v.ok > 0.01 ? 1 : 0)
      pon('esc-visto', 'stroke-dasharray', `${v.ok} 1`)
    })
  }, [estado, avance])

  return (
    <svg ref={svg} className="escena" viewBox="0 0 360 360" role="img" aria-label={texto}>
      <defs>
        <clipPath id="esc-circulo">
          <circle r="100" />
        </clipPath>
      </defs>
      <circle className="esc-pista" cx="180" cy="180" r="158" opacity="0" />
      <circle className="esc-arco" cx="180" cy="180" r="158" pathLength={1} strokeDasharray="0 1" opacity="0" transform="rotate(-90 180 180)" />
      <g className="esc-ruta" opacity="0">
        <path className="esc-calle" d={CALLE} />
        <path className="esc-hecho" d={CALLE} pathLength={1} strokeDasharray="0 1" />
        <circle className="esc-casa" cx="322" cy="60" r="8" />
      </g>
      <g className="esc-disco" transform="translate(180 180) scale(0)">
        <circle className="esc-fondo" r="100" />
        <image className="esc-horno" href="/fotos/horno.webp" x="-100" y="-100" width="200" height="200" clipPath="url(#esc-circulo)" opacity="0" />
        <path className="esc-espera" d="M0 -42V4L28 20" opacity="0" />
        <path className="esc-visto" d="M-34 2L-10 26L36 -24" pathLength={1} strokeDasharray="0 1" opacity="0" />
        <image className="esc-plato" href="/fotos/plato.webp" x="-101" y="-101" width="202" height="202" clipPath="url(#esc-circulo)" opacity="0" />
      </g>
      <text className="esc-ref" x="180" y="350" textAnchor="middle" opacity="0">
        Imagen de referencia
      </text>
    </svg>
  )
}

const MUESTRA: { estado: EstadoEscena; nombre: string; titulo: string; detalle: string }[] = [
  { estado: 'confirmado', nombre: 'Pago', titulo: 'Pago confirmado', detalle: 'Revisamos tu comprobante y te avisamos por WhatsApp.' },
  { estado: 'preparando', nombre: 'Horno', titulo: 'En el horno', detalle: 'Te avisamos cuando salga para tu casa.' },
  { estado: 'en_camino', nombre: 'En camino', titulo: 'En camino', detalle: 'Ves a cuántos kilómetros viene el conductor.' },
  { estado: 'entregado', nombre: 'Entregada', titulo: 'Buen provecho', detalle: 'Tu lechona ya está en la mesa.' },
]

/** En la portada: cómo se sigue el pedido después de pagar. Avanza sola la primera vez que se ve. */
export function ComoSigue() {
  const [i, setI] = useState(0)
  const [visible, setVisible] = useState(false)
  const seccion = useRef<HTMLElement>(null)
  const reloj = useRef<ReturnType<typeof setInterval> | undefined>(undefined)

  useEffect(() => {
    if (!seccion.current) return
    const ojo = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        ojo.disconnect()
        setVisible(true)
        if (!quieto()) reloj.current = setInterval(() => setI((x) => Math.min(x + 1, MUESTRA.length - 1)), 3400)
      },
      { threshold: 0.4 },
    )
    ojo.observe(seccion.current)
    return () => {
      ojo.disconnect()
      clearInterval(reloj.current)
    }
  }, [])
  useEffect(() => {
    if (i === MUESTRA.length - 1) clearInterval(reloj.current)
  }, [i])

  const m = MUESTRA[i]
  return (
    <section className="bloque como-sigue" ref={seccion}>
      <div className="dos">
        <div className="bloque-texto">
          <span className="antetitulo">Después de pedir, lo sigues así</span>
          <h2>{m.titulo}</h2>
          <p>{m.detalle}</p>
          <div className="linea-pasos">
            {MUESTRA.map((x, j) => (
              <button
                key={x.estado}
                type="button"
                className={j <= i ? 'ya' : ''}
                aria-pressed={j === i}
                onClick={() => {
                  clearInterval(reloj.current)
                  setI(j)
                }}
              >
                {x.nombre}
              </button>
            ))}
          </div>
        </div>
        <div className="escena-caja">{visible && <Escena estado={m.estado} texto={`Ejemplo del seguimiento: ${m.titulo}`} />}</div>
      </div>
    </section>
  )
}

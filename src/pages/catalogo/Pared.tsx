import { useEffect, useRef, type RefObject } from 'react'
import './pared.css'

/** Mueve la sombra: `lugar` es en qué prenda va (con decimales) y `empuje`, el viento que hace al pasar, en píxeles. */
export type Viento = (lugar: number, empuje: number) => void

/** Cuánto se corre la sombra de la palmera entre una prenda y otra, en píxeles. */
const PALMA = 95

/**
 * La pared con la sombra de una palmera, la del perchero y la de "Arma tu pinta". Cada prenda deja la sombra en
 * otro punto, y el viento de pasar la ropa la mece hasta que se calma.
 */
export function Pared({ viento, luego }: { viento: RefObject<Viento | null>; luego?: boolean }) {
  const palma = useRef<HTMLElement>(null)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let [x, vel, meta, antes, pedido] = [0, 0, 0, 0, 0]
    const cuadro = (ms: number) => {
      const dt = Math.min(0.04, Math.max(0.001, (ms - antes) / 1000))
      antes = ms
      for (let i = 0; i < 2; i++) {
        vel += (-20 * (x - meta) - 2.8 * vel) * (dt / 2)
        x += vel * (dt / 2)
      }
      if (palma.current)
        palma.current.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0) rotate(${(x * -0.045).toFixed(2)}deg)`
      pedido = Math.abs(x - meta) > 0.4 || Math.abs(vel) > 2 ? requestAnimationFrame(cuadro) : 0
    }
    viento.current = (lugar, empuje) => {
      meta = PALMA * Math.sin(lugar * 2.5) - Math.max(-60, Math.min(60, empuje))
      if (pedido) return
      antes = performance.now()
      pedido = requestAnimationFrame(cuadro)
    }
    return () => {
      cancelAnimationFrame(pedido)
      viento.current = null
    }
  }, [viento])
  return (
    <div className="pared">
      <i ref={palma}>
        <img src="/perchero/sombra.webp" alt="" draggable={false} loading={luego ? 'lazy' : undefined} />
      </i>
    </div>
  )
}

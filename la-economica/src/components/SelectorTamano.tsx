import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { entre, frena, mover, quieto } from '../lib/animar'
import { pesos, type Tamano } from '../lib/reglas'

/** La cifra grande: entra por debajo si el tamaño sube y por arriba si baja. */
function NumeroGrande({ valor }: { valor: number }) {
  const caja = useRef<HTMLDivElement>(null)
  const antes = useRef(valor)
  useLayoutEffect(() => {
    const c = caja.current
    if (!c) return
    const viejo = c.lastElementChild
    if (viejo?.textContent === String(valor)) return
    for (const x of [...c.children]) if (x !== viejo) x.remove()
    const nuevo = document.createElement('span')
    nuevo.textContent = String(valor)
    c.append(nuevo)
    const s = valor >= antes.current ? 1 : -1
    antes.current = valor
    if (!viejo) return
    if (quieto()) {
      viejo.remove()
      return
    }
    const o: KeyframeAnimationOptions = { duration: 520, easing: 'cubic-bezier(.65,0,.15,1)', fill: 'both' }
    viejo.animate([{ transform: 'none' }, { transform: `translateY(${-100 * s}%)` }], o).onfinish = () => viejo.remove()
    nuevo.animate([{ transform: `translateY(${100 * s}%)` }, { transform: 'none' }], o)
  }, [valor])
  return <div className="numero" ref={caja} aria-hidden="true" />
}

/** Un precio que cuenta hasta el nuevo valor. */
function PrecioGrande({ valor }: { valor: number }) {
  const nodo = useRef<HTMLDivElement>(null)
  const visto = useRef(valor)
  useLayoutEffect(() => {
    const de = visto.current
    return mover(de === valor ? 1 : 600, (p) => {
      visto.current = de + (valor - de) * frena(p)
      if (nodo.current) nodo.current.textContent = pesos(visto.current)
    })
  }, [valor])
  return <div className="precio-grande" ref={nodo} />
}

/**
 * Elegir para cuántas personas: el número grande es el tamaño, y a los lados se
 * ven el anterior y el siguiente con su precio para compararlos.
 */
export function SelectorTamano({
  tamanos,
  elegido,
  elegir,
  masPedido,
  children,
}: {
  tamanos: Tamano[]
  elegido: Tamano
  elegir: (t: Tamano) => void
  masPedido: number | null | undefined
  /** Lo que va entre el precio y la lista completa (detalle y botón). */
  children: ReactNode
}) {
  const fila = useRef<HTMLDivElement>(null)
  const idx = Math.max(0, tamanos.findIndex((t) => t.personas === elegido.personas))
  const actual = useRef(idx)
  actual.current = idx

  const ancho = () => fila.current?.firstElementChild?.getBoundingClientRect().width || 1
  const centrar = (i: number, modo: ScrollBehavior = 'smooth') =>
    fila.current?.scrollTo({ left: i * ancho(), behavior: quieto() ? 'instant' : modo })

  useLayoutEffect(() => {
    centrar(actual.current, 'instant')
    const alCambiar = () => centrar(actual.current, 'instant')
    window.addEventListener('resize', alCambiar)
    return () => window.removeEventListener('resize', alCambiar)
  }, [tamanos.length])

  // La primera vez la fila se mueve sola un número y vuelve: así se entiende que se desliza.
  useEffect(() => {
    const f = fila.current
    if (!f || quieto() || tamanos.length < 2) return
    let toco = false
    const relojes: ReturnType<typeof setTimeout>[] = []
    const tocar = () => {
      toco = true
    }
    const eventos = ['pointerdown', 'keydown', 'wheel'] as const
    for (const e of eventos) f.addEventListener(e, tocar, { passive: true })
    const ojo = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        ojo.disconnect()
        const i = actual.current
        const vecino = i + 1 < tamanos.length ? i + 1 : i - 1
        relojes.push(setTimeout(() => !toco && centrar(vecino), 600))
        relojes.push(setTimeout(() => !toco && centrar(i), 1500))
      },
      { threshold: 0.9 },
    )
    ojo.observe(f)
    return () => {
      ojo.disconnect()
      relojes.forEach(clearTimeout)
      for (const e of eventos) f.removeEventListener(e, tocar)
    }
  }, [])

  return (
    <>
      <NumeroGrande valor={elegido.personas} />
      <div className="regla">
        <div
          className="regla-fila"
          ref={fila}
          role="group"
          aria-label="Tamaños y precios"
          onScroll={() => {
            const i = entre(Math.round((fila.current?.scrollLeft ?? 0) / ancho()), 0, tamanos.length - 1)
            if (i !== actual.current) elegir(tamanos[i])
          }}
          onKeyDown={(e) => {
            const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
            if (!d) return
            e.preventDefault()
            const i = entre(idx + d, 0, tamanos.length - 1)
            ;(fila.current?.children[i] as HTMLElement | undefined)?.focus({ preventScroll: true })
            centrar(i)
          }}
        >
          {tamanos.map((t, i) => (
            <button
              key={t.personas}
              type="button"
              aria-pressed={i === idx}
              aria-label={`${t.personas} personas, ${pesos(t.precio)}`}
              onClick={() => centrar(i)}
            >
              {t.personas}
              <small>{pesos(t.precio)}</small>
            </button>
          ))}
        </div>
      </div>
      <PrecioGrande valor={elegido.precio} />
      {children}
      <details className="todos">
        <summary>Ver todos los precios</summary>
        <div className="todos-lista">
          {tamanos.map((t, i) => (
            <button key={t.personas} type="button" aria-pressed={i === idx} onClick={() => centrar(i)}>
              <span>
                {t.personas} personas
                {i === idx ? <em>elegida</em> : masPedido === t.personas && <em>la más pedida</em>}
              </span>
              <span>{pesos(t.precio)}</span>
            </button>
          ))}
        </div>
      </details>
    </>
  )
}

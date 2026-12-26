import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Icono } from '../../components/Icono'
import { cop } from '../../lib/format'
import { urlFotoAncho } from '../../lib/supabase'
import { detallesDe } from '../../lib/pinta/detalles'
import type { PrendaCatalogo } from './datos'
import './detalle.css'

/** De dónde sale la foto: el centro del círculo, medido desde la esquina de la portada. */
export interface Origen {
  x: number
  y: number
}

const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const SUAVE = 'cubic-bezier(.25,.75,.15,1)'

/** La foto de cerca llena la portada: sale del punto que tocaron mientras la prenda se viene encima. */
export function Acercado({
  p,
  k,
  de,
  fondo,
  onCerrar,
}: {
  p: PrendaCatalogo
  k: number
  de: Origen
  fondo: RefObject<HTMLElement | null>
  onCerrar: () => void
}) {
  const { search } = useLocation()
  const caja = useRef<HTMLDivElement>(null)
  const tira = useRef<HTMLDivElement>(null)
  const cerrando = useRef(false)
  const [cual, setCual] = useState(k)
  const fotos = detallesDe(p)

  const mover = useCallback(
    (abrir: boolean) => {
      const c = caja.current!
      const { width: W, height: H } = c.getBoundingClientRect()
      const op: KeyframeAnimationOptions = {
        duration: quieto() ? 1 : abrir ? 720 : 460,
        easing: SUAVE,
        direction: abrir ? 'normal' : 'reverse',
        fill: 'both',
      }
      const { x, y } = de
      const lejos = Math.hypot(Math.max(x, W - x), Math.max(y, H - y))
      const a = c.animate(
        [{ clipPath: `circle(10px at ${x}px ${y}px)` }, { clipPath: `circle(${lejos}px at ${x}px ${y}px)` }],
        op,
      )
      tira.current?.animate([{ transform: 'scale(1.5)' }, { transform: 'none' }], { ...op, fill: 'none' })
      const f = fondo.current
      if (f) {
        const [r, z] = [f.getBoundingClientRect(), c.getBoundingClientRect()]
        f.style.transformOrigin = `${x + z.left - r.left}px ${y + z.top - r.top}px`
        f.animate([{ transform: 'none' }, { transform: 'scale(2.4)' }], { ...op, fill: 'none' })
      }
      return a.finished
    },
    [de, fondo],
  )

  useLayoutEffect(() => {
    const t = tira.current!
    t.scrollLeft = (t.children[k] as HTMLElement).offsetLeft - t.clientWidth / 2 + (t.children[k] as HTMLElement).offsetWidth / 2
    void mover(true)
    caja.current?.focus({ preventScroll: true })
  }, [mover, k])

  const cerrar = useCallback(() => {
    if (cerrando.current) return
    cerrando.current = true
    void mover(false).then(onCerrar, onCerrar)
  }, [mover, onCerrar])
  useEffect(() => {
    const t = (e: KeyboardEvent) => e.key === 'Escape' && cerrar()
    addEventListener('keydown', t)
    return () => removeEventListener('keydown', t)
  }, [cerrar])

  const alDeslizar = () => {
    const t = tira.current!
    const m = t.scrollLeft + t.clientWidth / 2
    const d = [...t.children].map((e) => Math.abs((e as HTMLElement).offsetLeft + (e as HTMLElement).offsetWidth / 2 - m))
    setCual(d.indexOf(Math.min(...d)))
  }

  return (
    <div className="cerca" ref={caja} role="dialog" aria-label={`${p.nombre}, de cerca`} tabIndex={-1}>
      <div className="cerca-tira" ref={tira} onScroll={alDeslizar} onClick={cerrar}>
        {fotos.map((f) => (
          <figure key={f.foto}>
            <img src={urlFotoAncho(f.foto, 1080)} alt="" draggable={false} />
          </figure>
        ))}
      </div>
      <button className="cerca-cerrar" aria-label="Cerrar el detalle" onClick={cerrar}>
        <Icono nombre="cerrar" tam={24} />
      </button>
      <div className="cerca-pie">
        <p>
          <strong>{p.nombre.split(/\s[–—]\s/)[0]}</strong>
          <small>
            {cop(p.precio)}
            {fotos.length > 1 && ` · Detalle ${cual + 1} de ${fotos.length}`}
          </small>
        </p>
        <Link to={`/catalogo/p/${p.id}`} state={{ lista: search }}>
          Ver prenda
        </Link>
      </div>
    </div>
  )
}

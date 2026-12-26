import { useEffect, useRef } from 'react'
import { ordenTalla } from '../../lib/format'
import type { PrendaCatalogo } from './datos'

/** De letra (M, XL), de número (8, 32) u otra ("Única"). */
const tipo = (t: string) => (ordenTalla(t) < 100 ? 'letra' : ordenTalla(t) < 1000 ? 'numero' : 'otra')

export const enTallas = (p: PrendaCatalogo, tallas: string[]) => p.variantes.some((v) => tallas.includes(v.talla))

/**
 * Tallas para la barra, según las prendas que hay a la vista. Una talla M escogida antes sigue marcada si aquí hay
 * tallas de letra; donde solo hay de número (pantalones) no se tiene en cuenta, para no dejar la lista vacía.
 */
export function tallasDe(prendas: PrendaCatalogo[], escogidas: string[]) {
  const hay = new Set(prendas.flatMap((p) => p.variantes.map((v) => v.talla)).filter(Boolean))
  const tipos = new Set([...hay].map(tipo))
  const marcadas = escogidas.filter((t) => tipos.has(tipo(t)))
  const enOrden = (t: Iterable<string>) => [...new Set(t)].sort((a, b) => ordenTalla(a) - ordenTalla(b))
  return { marcadas: enOrden(marcadas), opciones: enOrden([...hay, ...marcadas]) }
}

/** "talla M" o "tallas M y L". */
export const textoTallas = (t: string[]) =>
  t.length > 1 ? `tallas ${t.slice(0, -1).join(', ')} y ${t[t.length - 1]}` : `talla ${t[0]}`

/** Barra de tallas de la lista, en una sola fila como la del perchero: se tocan una o varias. */
export function BarraTallas({
  opciones,
  marcadas,
  onMarcar,
}: {
  opciones: string[]
  marcadas: string[]
  onMarcar: (talla?: string) => void
}) {
  const fila = useRef<HTMLDivElement>(null)
  // Quien llega con una talla ya escogida (un enlace en 34) la ve, aunque quede al final de la fila.
  const primera = marcadas[0]
  useEffect(() => {
    const f = fila.current
    const b = primera && f?.querySelector<HTMLElement>('.talla[aria-pressed=true]')
    if (!f || !b) return
    const [x, z] = [b.offsetLeft - f.offsetLeft, f.scrollLeft]
    if (x < z || x + b.offsetWidth > z + f.clientWidth) f.scrollLeft = x - f.clientWidth / 2
  }, [primera])
  return (
    <div className="barra-tallas" role="group" aria-label="Talla" ref={fila}>
      <button aria-pressed={!marcadas.length} onClick={() => onMarcar()}>
        <span>Todas</span>
      </button>
      {opciones.map((t) => (
        <button
          key={t}
          className="talla"
          aria-pressed={marcadas.includes(t)}
          aria-label={`Talla ${t}`}
          onClick={() => onMarcar(t)}
        >
          <span>{t}</span>
        </button>
      ))}
    </div>
  )
}

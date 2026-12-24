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

/** Barra de tallas de la lista: se tocan una o varias. Las de número van en su propia fila. */
export function BarraTallas({
  opciones,
  marcadas,
  onMarcar,
  onGuia,
}: {
  opciones: string[]
  marcadas: string[]
  onMarcar: (talla: string) => void
  onGuia?: () => void
}) {
  const filas = [opciones.filter((t) => tipo(t) !== 'numero'), opciones.filter((t) => tipo(t) === 'numero')].filter(
    (f) => f.length,
  )
  return (
    <div className="barra-tallas">
      {filas.map((fila, i) => (
        <div key={i} className="barra-tallas-fila" role="group" aria-label={i ? 'Número' : 'Talla'}>
          <div className="barra-tallas-nombre">
            {i ? 'Número' : 'Talla'}
            {!i && onGuia && <button onClick={onGuia}>Ver guía</button>}
          </div>
          <div className="barra-tallas-opciones">
            {fila.map((t) => (
              <button
                key={t}
                className={t.length > 3 ? 'larga' : undefined}
                aria-pressed={marcadas.includes(t)}
                aria-label={`Talla ${t}`}
                onClick={() => onMarcar(t)}
              >
                <span>{t}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

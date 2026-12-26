import { useState, type MouseEvent } from 'react'
import { urlFotoAncho } from '../lib/supabase'
import { detallesDe, type Detalle } from '../lib/pinta/detalles'
import { enPerchero } from '../lib/pinta/perchero'
import type { Pinta } from '../lib/pinta/pinta'

const limitar = (v: number) => Math.round(Math.min(0.96, Math.max(0.04, v)) * 100) / 100

/** En el producto: qué punto de la prenda abre cada foto de cerca en la portada. Se escoge la foto y se toca la prenda. */
export function DetallesPrenda({
  id,
  fotos,
  pinta,
  onGuardar,
}: {
  id: string
  fotos: string[]
  pinta: Pinta
  onGuardar: (pinta: Pinta, texto: string) => void
}) {
  const [foto, setFoto] = useState('')
  const [cara, setCara] = useState<Detalle['cara']>('f')
  const cuelga = enPerchero({ id, pinta })
  const deCerca = fotos.slice(1).filter((f) => f !== pinta.espalda?.foto)
  if (!cuelga || !deCerca.length) return null

  const puntos = detallesDe({ id, fotos, pinta })
  const puesto = puntos.find((d) => d.foto === foto)
  const lado = (cara === 'e' && cuelga.espalda) || cuelga.frente

  const escoger = (f: string) => {
    setFoto(f === foto ? '' : f)
    setCara(puntos.find((d) => d.foto === f)?.cara ?? 'f')
  }
  const poner = (e: MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    // Con el teclado no hay punto: queda en el pecho.
    const [x, y] = e.detail ? [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] : [0.5, 0.35]
    const nuevo: Detalle = { foto, cara, x: limitar(x), y: limitar(y) }
    onGuardar(
      { ...pinta, detalles: puesto ? puntos.map((d) => (d === puesto ? nuevo : d)) : [...puntos, nuevo] },
      'Listo: el círculo quedó en la portada',
    )
  }
  const quitar = () => onGuardar({ ...pinta, detalles: puntos.filter((d) => d !== puesto) }, 'Listo: ya no sale ese círculo')

  return (
    <div className="detalles-prenda">
      <strong>Detalles de cerca</strong>
      <small className="sutil" role="status">
        {foto
          ? 'Ahora toca en la prenda el punto que se ve en esa foto. Ahí sale el círculo “+”.'
          : 'Toca una foto de cerca para escoger en qué punto de la prenda se abre en la portada.'}
      </small>
      <div className="detalles-fotos" role="group" aria-label="Fotos de cerca">
        {deCerca.map((f, i) => {
          const tiene = puntos.some((d) => d.foto === f)
          return (
            <button
              key={f}
              type="button"
              aria-pressed={f === foto}
              aria-label={`Foto ${i + 1}${tiene ? ', ya tiene círculo' : ''}`}
              onClick={() => escoger(f)}
            >
              <img src={urlFotoAncho(f, 256)} alt="" />
              {tiene && <i className="detalles-punto" />}
            </button>
          )
        })}
      </div>
      {foto && (
        <>
          {cuelga.espalda && (
            <div className="chips" role="group" aria-label="Lado de la prenda">
              {(['f', 'e'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`chip ${cara === c ? 'chip-activo' : ''}`}
                  aria-pressed={cara === c}
                  onClick={() => setCara(c)}
                >
                  {c === 'f' ? 'Frente' : 'Espalda'}
                </button>
              ))}
            </div>
          )}
          <div className="detalles-lienzo">
            <button type="button" aria-label="Toca dónde va el círculo" onClick={poner}>
              <img src={lado.url} alt="" draggable={false} />
              {puntos
                .filter((d) => d.cara === cara)
                .map((d) => (
                  <i
                    key={d.foto}
                    className={`detalles-punto ${d === puesto ? '' : 'otro'}`}
                    style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%` }}
                  />
                ))}
            </button>
          </div>
          {puesto && (
            <button type="button" className="btn btn-sm" onClick={quitar}>
              Quitar este círculo
            </button>
          )}
        </>
      )}
    </div>
  )
}

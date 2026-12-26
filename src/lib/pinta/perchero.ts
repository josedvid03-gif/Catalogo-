/** Las prendas que cuelgan en la portada del catálogo: el mismo recorte de "Arma tu pinta", más grande, y su espalda. */
import { urlFoto, urlFotoAncho } from '../supabase'
import medidas from './perchero.json'
import type { Medida, Parte, Pinta } from './pinta'
import { A_MANO } from './pinta'

export interface Lado {
  url: string
  /** Ancho y alto del recorte, y a qué altura lo agarra el gancho. */
  medida: Medida
}
export interface Colgada {
  parte: Parte
  frente: Lado
  espalda?: Lado
}

/** Los primeros recortes vienen con la página: frente y, si la prenda tiene esa foto, espalda. */
const CON_LA_PAGINA = medidas as unknown as Record<string, Medida[]>

/** Los que un iPhone guarda en PNG pesan mucho más: esos los entrega livianos Vercel. */
const url = (ruta: string) => (ruta.endsWith('.png') ? urlFotoAncho(ruta, 1080) : urlFoto(ruta))

/** Cómo cuelga una prenda, o nada si no tiene recorte (o el equipo la quitó). */
export function enPerchero({ id, pinta }: { id: string; pinta?: Pinta | null }): Colgada | undefined {
  if (pinta && (pinta.estado !== 'lista' || !pinta.ruta || !pinta.parte)) return undefined
  if (pinta?.ruta && !pinta.ruta.startsWith('/')) {
    if (!pinta.medida) return undefined
    const { espalda: e } = pinta
    return {
      parte: pinta.parte!,
      frente: { url: url(pinta.ruta), medida: pinta.medida },
      espalda: e && { url: url(e.ruta), medida: e.medida },
    }
  }
  const [frente, espalda] = CON_LA_PAGINA[id] ?? []
  if (!frente) return undefined
  return {
    parte: pinta?.parte ?? A_MANO[id].k,
    frente: { url: `/perchero/${id}.webp`, medida: frente },
    espalda: espalda && { url: `/perchero/${id}-e.webp`, medida: espalda },
  }
}

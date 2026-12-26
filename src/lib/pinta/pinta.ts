import { urlFotoAncho } from '../supabase'
import type { Detalle } from './detalles'
import recortes from './recortes.json'

export type Parte = 'arriba' | 'abajo'
/**
 * Ancho y alto de un recorte y a qué altura se cuelga en el perchero (el cuello o la pretina, en el centro). En los
 * pantalones, también dónde empieza y termina la pretina (0 a 1), para las pinzas.
 */
export type Medida = [ancho: number, alto: number, cuelga: number, desde?: number, hasta?: number]

/** Lo que se guarda de cada prenda para "Arma tu pinta". Requiere la actualización 18. */
export interface Pinta {
  /** La foto de la que salió el recorte: si cambia la principal, se recorta otra vez. */
  foto: string
  /** `revisar`: falta que alguien apruebe el recorte. `no`: no se pudo recortar. `fuera`: el equipo la quitó. */
  estado: 'lista' | 'revisar' | 'no' | 'fuera'
  parte?: Parte
  ruta?: string
  color?: string
  medida?: Medida
  /** La misma prenda por detrás, para voltearla en el perchero de la portada. */
  espalda?: { foto: string; ruta: string; medida: Medida }
  /** Qué punto abre cada foto de cerca en la portada. Sin esto, los que traiga la página. */
  detalles?: Detalle[]
  /** Las demás fotos en las que ya se buscó la espalda: si cambian, se busca otra vez. */
  otras?: string[]
}

/** Los primeros recortes se hicieron a mano y vienen con la página. */
export const A_MANO = recortes as Record<string, { k: Parte; c: string }>
export const rutaAMano = (id: string) => `/pintas/${id}.webp`

/** Se guardan grandes, para el perchero; a la ruleta Vercel los entrega más livianos. */
export const urlRecorte = (ruta: string) => urlFotoAncho(ruta, 640)

/** Cómo va una prenda en la ruleta, o nada si no está. */
export function enRuleta(p: { id: string; pinta?: Pinta | null }): { parte: Parte; color: string; url: string } | undefined {
  const { pinta } = p
  if (pinta) {
    if (pinta.estado !== 'lista' || !pinta.ruta || !pinta.parte) return undefined
    return { parte: pinta.parte, color: pinta.color ?? '', url: urlRecorte(pinta.ruta) }
  }
  const m = A_MANO[p.id]
  return m && { parte: m.k, color: m.c, url: rutaAMano(p.id) }
}

const PALABRAS: [Parte | 'ninguna', RegExp][] = [
  [
    'arriba',
    /cami|buzo|chaquet|chalec|jersey|su[eé]ter|sweater|hoodie|polo|blus|esqueleto|cardigan|saco|abrigo|rompeviento|cortaviento|bomber|parka|capota/,
  ],
  ['abajo', /pantal|jean|jogger|short|bermuda|falda|leggin/],
  [
    'ninguna',
    /gorr|beanie|overol|enterizo|vestido|conjunto|zapat|tenis|bota|sandalia|bols|morral|maleta|canguro|media|calcet|cintur|correa|gafa|reloj|collar|cadena|anillo|manilla|guante|bufanda|boxer|interior|accesorio|perfume/,
  ],
]

/** Por la categoría y, si no dice nada, por el nombre. `undefined`: que lo decida la forma del recorte. */
export function parteDeCategoria(categoria: string | null, nombre: string): Parte | 'ninguna' | undefined {
  for (const texto of [categoria, nombre]) {
    const t = (texto ?? '').toLowerCase()
    const vistas = PALABRAS.map(([parte, re]) => ({ parte, en: t.search(re) })).filter((x) => x.en >= 0)
    if (vistas.length) return vistas.sort((a, b) => a.en - b.en)[0].parte
  }
  return undefined
}

export const esCamuflado = (texto: string) => /camu|\bcamo\b|realtree|mossy/i.test(texto)

import { esPara, type PrendaCatalogo } from './datos'

/** Sin tildes ni mayúsculas: "Pantalón", "pantalon " y "PANTALON" son la misma categoría. */
export const claveCategoria = (c: string) =>
  c
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

/** Plural para el menú: Camiseta → Camisetas, Pantalón → Pantalones, Overol → Overoles. */
export function plural(nombre: string): string {
  const n = nombre.trim()
  if (/s$/i.test(n)) return n
  if (/[aeiouy]$/i.test(n)) return `${n}s`
  // Pantalón → Pantalones, Cinturón → Cinturones (la tilde se pierde al agregar sílaba).
  if (/[áéíóú]n$/i.test(n)) return `${n.slice(0, -2)}${claveCategoria(n.slice(-2, -1))}nes`
  return `${n}es`
}

type Familia = 'arriba' | 'abajo' | 'accesorios' | 'otros'
export const FAMILIAS: Record<Familia, string> = {
  arriba: 'Parte de arriba',
  abajo: 'Parte de abajo',
  accesorios: 'Accesorios',
  otros: 'Más',
}
const PALABRAS: Record<Exclude<Familia, 'otros'>, string[]> = {
  arriba: [
    'camiseta', 'camisa', 'camibuzo', 'buzo', 'hoodie', 'saco', 'sueter', 'sweater', 'chaqueta', 'chaqueton', 'chompa',
    'chamarra', 'chaleco', 'esqueleto', 'jersey', 'polo', 'top', 'crop top', 'blusa', 'body', 'abrigo', 'rompevientos',
    'cortavientos', 'vestido',
  ],
  abajo: ['pantalon', 'jean', 'jogger', 'sudadera', 'short', 'bermuda', 'falda', 'licra', 'legging', 'leggin', 'overol', 'enterizo', 'cargo'],
  accesorios: [
    'gorra', 'gorro', 'bolso', 'morral', 'mochila', 'rinonera', 'canguro', 'cinturon', 'correa', 'media', 'gafa', 'billetera',
    'bufanda', 'guante', 'tenis', 'zapato', 'calzado', 'reloj', 'accesorio', 'pava', 'balaca', 'cadena', 'manos libres',
  ],
}
function familiaDe(clave: string): Familia {
  const sola = clave.replace(/es$/, '').replace(/s$/, '')
  for (const f of ['arriba', 'abajo', 'accesorios'] as const) {
    if (PALABRAS[f].some((w) => clave === w || sola === w || clave.startsWith(`${w} `))) return f
  }
  return 'otros'
}

/** Nombre a mostrar de cada categoría: la forma más usada (y con tilde si empatan). */
export function nombresCategorias(prendas: PrendaCatalogo[]): Map<string, string> {
  const usos = new Map<string, Map<string, number>>()
  for (const p of prendas) {
    const c = p.categoria?.trim()
    if (!c) continue
    const k = claveCategoria(c)
    const formas = usos.get(k) ?? new Map<string, number>()
    const bonita = c.charAt(0).toUpperCase() + c.slice(1)
    formas.set(bonita, (formas.get(bonita) ?? 0) + 1)
    usos.set(k, formas)
  }
  const nombres = new Map<string, string>()
  for (const [k, formas] of usos) {
    const [mejor] = [...formas].sort((a, b) => b[1] - a[1] || Number(b[0] !== claveCategoria(b[0])) - Number(a[0] !== claveCategoria(a[0])))
    nombres.set(k, mejor[0])
  }
  return nombres
}

export interface ItemMenu {
  nombre: string
  plural: string
  cantidad: number
}
export interface GrupoMenu {
  familia: Familia
  titulo: string
  items: ItemMenu[]
}

/** Categorías agrupadas (arriba, abajo, accesorios) con cuántas prendas hay, solo de un género si se indica. */
export function menuCategorias(prendas: PrendaCatalogo[], genero?: 'hombre' | 'mujer'): GrupoMenu[] {
  const nombres = nombresCategorias(prendas)
  const cuenta = new Map<string, number>()
  for (const p of prendas) {
    if (!p.categoria?.trim() || (genero && !esPara(p, genero))) continue
    const k = claveCategoria(p.categoria)
    cuenta.set(k, (cuenta.get(k) ?? 0) + 1)
  }
  const grupos = (Object.keys(FAMILIAS) as Familia[]).map<GrupoMenu>((familia) => ({ familia, titulo: FAMILIAS[familia], items: [] }))
  for (const [k, cantidad] of cuenta) {
    const nombre = nombres.get(k)!
    grupos.find((g) => g.familia === familiaDe(k))!.items.push({ nombre, plural: plural(nombre), cantidad })
  }
  for (const g of grupos) g.items.sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre, 'es'))
  return grupos.filter((g) => g.items.length > 0)
}

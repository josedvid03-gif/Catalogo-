import type { Prenda } from './moldes'

/**
 * Con qué molde empieza el editor, según la categoría y el nombre. Los moldes son de camiseta y de buzo con capota:
 * con cualquier otra prenda (o un buzo que no dice que tiene capota) solo se recorta, para no inventarle la forma.
 */
export function prendaDe(categoria: string | null, nombre: string): Prenda {
  const c = (categoria ?? '').toLowerCase()
  const todo = `${c} ${nombre.toLowerCase()}`
  if (/capota|capucha|hood/.test(todo) && !/chaquet|chalec/.test(todo)) return /cierre|cremallera|zip/.test(todo) ? 'cierre' : 'cerrado'
  return !c.trim() || /camiseta/.test(c) ? 'camiseta' : 'recorte'
}

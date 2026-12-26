/** Los detalles de cada prenda: qué foto de cerca se abre y en qué punto del recorte va su círculo "+". */
import primeros from './detalles.json'
import type { Pinta } from './pinta'

export interface Detalle {
  foto: string
  /** En qué lado va: frente o espalda. */
  cara: 'f' | 'e'
  /** De 0 a 1, desde la esquina de arriba a la izquierda del recorte. */
  x: number
  y: number
}

/** Los de las primeras prendas vienen con la página, y sirven mientras no les cambien la foto principal. */
const CON_LA_PAGINA = primeros as unknown as Record<string, { de: string; puntos: Detalle[] }>

export function detallesDe({ id, fotos, pinta }: { id: string; fotos: string[]; pinta?: Pinta | null }): Detalle[] {
  const deAntes = CON_LA_PAGINA[id]
  const puntos = pinta?.detalles ?? (deAntes && fotos[0]?.endsWith(deAntes.de) ? deAntes.puntos : [])
  // Si quitaron la foto de cerca, su círculo tampoco sale.
  return puntos.flatMap((d) => {
    const foto = fotos.find((f) => f.endsWith(d.foto))
    return foto ? [{ ...d, foto }] : []
  })
}

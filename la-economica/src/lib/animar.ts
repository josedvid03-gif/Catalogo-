/** Animaciones de las páginas del cliente. Con "reducir movimiento" todo salta al final. */

export const quieto = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export const suave = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2)
export const frena = (p: number) => 1 - (1 - p) ** 3
export const entre = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** Corre f(0..1) durante ms y devuelve cómo pararlo. */
export function mover(ms: number, f: (p: number) => void): () => void {
  if (quieto()) {
    f(1)
    return () => undefined
  }
  let id = 0
  const inicio = performance.now()
  const paso = (t: number) => {
    const p = entre((t - inicio) / ms, 0, 1)
    f(p)
    if (p < 1) id = requestAnimationFrame(paso)
  }
  f(0)
  id = requestAnimationFrame(paso)
  return () => cancelAnimationFrame(id)
}

/** Lleva la página hasta un elemento (suave, salvo que pidan menos movimiento). */
export function irHasta(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: quieto() ? 'auto' : 'smooth', block: 'start' })
}

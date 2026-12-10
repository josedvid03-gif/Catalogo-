/** Dirección propia de la tienda. */
const DOMINIO = 'almafuerte.co'
export const PUBLICO = `https://www.${DOMINIO}`

/** Si la app se abre desde el dominio propio (www. o app.), los enlaces que se comparten
 * con clientes usan siempre la dirección pública; en cualquier otra (vercel.app, local)
 * se usa la misma desde la que se abrió. */
export function origenPublico(): string {
  const h = window.location.hostname
  return h === DOMINIO || h.endsWith(`.${DOMINIO}`) ? PUBLICO : window.location.origin
}

/** Dirección oficial de la página para Google (evita que vea copias en www., app. y vercel.app). */
export function ponerCanonica(ruta: string) {
  let l = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!l) {
    l = document.createElement('link')
    l.rel = 'canonical'
    document.head.appendChild(l)
  }
  l.href = PUBLICO + ruta
}

/** Datos de la página para Google (precio, marca, fotos…). `null` los quita. */
export function ponerDatosGoogle(datos: object | null) {
  document.getElementById('datos-google')?.remove()
  if (!datos) return
  const s = document.createElement('script')
  s.id = 'datos-google'
  s.type = 'application/ld+json'
  s.textContent = JSON.stringify(datos)
  document.head.appendChild(s)
}

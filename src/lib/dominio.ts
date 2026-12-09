/** Dirección propia de la tienda. */
const DOMINIO = 'almafuerte.co'
const PUBLICO = `https://www.${DOMINIO}`

/** Si la app se abre desde el dominio propio (www. o app.), los enlaces que se comparten
 * con clientes usan siempre la dirección pública; en cualquier otra (vercel.app, local)
 * se usa la misma desde la que se abrió. */
export function origenPublico(): string {
  const h = window.location.hostname
  return h === DOMINIO || h.endsWith(`.${DOMINIO}`) ? PUBLICO : window.location.origin
}

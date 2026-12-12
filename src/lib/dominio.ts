/** Dirección propia de la tienda. */
const DOMINIO = 'almafuerte.co'
export const PUBLICO = `https://www.${DOMINIO}`

/** Enlace para dejar una reseña en el Perfil de Empresa de Google. */
export const RESENA_GOOGLE = 'https://g.page/r/CYimaoqr5uBjEBM/review'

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

/** Lo que cuesta el envío (igual que en Google Merchant Center). Fuera de Bogotá cambia según
 * la ciudad: se publica el máximo. */
export const ENVIO_BOGOTA = 12000
export const ENVIO_MAXIMO = 20000
/** Envío gratis en compras de más de este valor (también se marca en cada prenda que lo supera). */
export const ENVIO_GRATIS_DESDE = 200000
export const conEnvioGratis = (monto: number) => monto > ENVIO_GRATIS_DESDE
/** Días hábiles que tarda en llegar y días para cambiar la talla. */
export const DIAS_TRANSITO = [2, 5] as const
export const DIAS_CAMBIO = 5

/** Envío y cambios, como aparecen en Ajustes del catálogo (para Google): despacho
 * el mismo día o al siguiente, llega en 2 a 5 días hábiles; cambios de talla en 5 días con el
 * envío de vuelta por cuenta de la tienda. */
export const ENVIO_Y_CAMBIOS = {
  shippingDetails: [
    // Bogotá: precio fijo.
    {
      '@type': 'OfferShippingDetails',
      shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'CO', addressRegion: 'DC' },
      shippingRate: { '@type': 'MonetaryAmount', value: ENVIO_BOGOTA, currency: 'COP' },
      deliveryTime: {
        '@type': 'ShippingDeliveryTime',
        handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 1, unitCode: 'DAY' },
        transitTime: { '@type': 'QuantitativeValue', minValue: DIAS_TRANSITO[0], maxValue: DIAS_TRANSITO[1], unitCode: 'DAY' },
      },
    },
    // Resto de Colombia: cambia según la ciudad; se publica el máximo (igual que en Merchant Center).
    {
      '@type': 'OfferShippingDetails',
      shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'CO' },
      shippingRate: { '@type': 'MonetaryAmount', value: ENVIO_MAXIMO, currency: 'COP' },
      deliveryTime: {
        '@type': 'ShippingDeliveryTime',
        handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 1, unitCode: 'DAY' },
        transitTime: { '@type': 'QuantitativeValue', minValue: DIAS_TRANSITO[0], maxValue: DIAS_TRANSITO[1], unitCode: 'DAY' },
      },
    },
  ],
  hasMerchantReturnPolicy: {
    '@type': 'MerchantReturnPolicy',
    applicableCountry: 'CO',
    returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
    merchantReturnDays: DIAS_CAMBIO,
    returnMethod: 'https://schema.org/ReturnByMail',
    returnFees: 'https://schema.org/FreeReturn',
    refundType: 'https://schema.org/ExchangeRefund',
  },
}

/** Envío y cambios de una prenda para Google: si la prenda sola ya tiene envío gratis, el envío vale 0. */
export function envioYCambios(precio: number) {
  if (!conEnvioGratis(precio)) return ENVIO_Y_CAMBIOS
  return {
    ...ENVIO_Y_CAMBIOS,
    shippingDetails: ENVIO_Y_CAMBIOS.shippingDetails.map((d) => ({ ...d, shippingRate: { ...d.shippingRate, value: 0 } })),
  }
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

/** Opiniones de una prenda en el formato de Google (estrellas en los resultados de búsqueda).
 * Solo las de esa prenda, que son las que su página muestra. Igual que en api/prenda.js. */
export function opinionesGoogle(ops: { nombre: string; estrellas: number; texto: string | null; fecha: string }[]) {
  if (!ops.length) return {}
  const promedio = ops.reduce((s, o) => s + o.estrellas, 0) / ops.length
  return {
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: Number(promedio.toFixed(1)),
      reviewCount: ops.length,
      bestRating: 5,
      worstRating: 1,
    },
    review: ops.slice(0, 5).map((o) => ({
      '@type': 'Review',
      author: { '@type': 'Person', name: o.nombre },
      datePublished: o.fecha.slice(0, 10),
      ...(o.texto?.trim() ? { reviewBody: o.texto.trim() } : {}),
      reviewRating: { '@type': 'Rating', ratingValue: o.estrellas, bestRating: 5, worstRating: 1 },
    })),
  }
}

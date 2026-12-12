// Vista previa de una prenda al compartir su enlace (WhatsApp, Instagram, Facebook…) y
// para Google. vercel.json manda aquí solo a los "robots": devuelve la página normal con
// la foto, el nombre y el precio de la prenda en las etiquetas og:, su dirección oficial
// y sus datos de producto (para que Google pueda mostrar precio y disponibilidad).
export const config = { runtime: 'edge' }

const SUPABASE_URL = process.env.VITE_SUPABASE_URL
const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY
/** Dirección pública de la tienda (la que Google debe mostrar). */
const PUBLICO = 'https://www.almafuerte.co'

/** Envío y cambios, como aparecen en Ajustes del catálogo (para Google). Igual que en
 * src/lib/dominio.ts. */
/** Envío gratis en compras de más de este valor (igual que en src/lib/dominio.ts). */
const ENVIO_GRATIS_DESDE = 200000

const ENVIO_Y_CAMBIOS = {
  shippingDetails: [
    // Bogotá: precio fijo.
    {
      '@type': 'OfferShippingDetails',
      shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'CO', addressRegion: 'DC' },
      shippingRate: { '@type': 'MonetaryAmount', value: 12000, currency: 'COP' },
      deliveryTime: {
        '@type': 'ShippingDeliveryTime',
        handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 1, unitCode: 'DAY' },
        transitTime: { '@type': 'QuantitativeValue', minValue: 2, maxValue: 5, unitCode: 'DAY' },
      },
    },
    // Resto de Colombia: cambia según la ciudad; se publica el máximo (igual que en Merchant Center).
    {
      '@type': 'OfferShippingDetails',
      shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'CO' },
      shippingRate: { '@type': 'MonetaryAmount', value: 20000, currency: 'COP' },
      deliveryTime: {
        '@type': 'ShippingDeliveryTime',
        handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 1, unitCode: 'DAY' },
        transitTime: { '@type': 'QuantitativeValue', minValue: 2, maxValue: 5, unitCode: 'DAY' },
      },
    },
  ],
  hasMerchantReturnPolicy: {
    '@type': 'MerchantReturnPolicy',
    applicableCountry: 'CO',
    returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
    merchantReturnDays: 5,
    returnMethod: 'https://schema.org/ReturnByMail',
    returnFees: 'https://schema.org/FreeReturn',
    refundType: 'https://schema.org/ExchangeRefund',
  },
}

/** Si la prenda sola ya tiene envío gratis, el envío vale 0 para Google. */
function envioYCambios(precio) {
  if (!(precio > ENVIO_GRATIS_DESDE)) return ENVIO_Y_CAMBIOS
  return {
    ...ENVIO_Y_CAMBIOS,
    shippingDetails: ENVIO_Y_CAMBIOS.shippingDetails.map((d) => ({ ...d, shippingRate: { ...d.shippingRate, value: 0 } })),
  }
}

const escapar = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

const pesos = (n) => '$ ' + Math.round(n).toLocaleString('es-CO').replace(/,/g, '.')

/** Cambia (o agrega) <meta property|name="clave" content="…">. */
function poner(html, atributo, clave, valor) {
  const etiqueta = `<meta ${atributo}="${clave}" content="${escapar(valor)}" />`
  const re = new RegExp(`<meta\\s+${atributo}="${clave}"[^>]*>`, 'i')
  return re.test(html) ? html.replace(re, etiqueta) : html.replace('</head>', `    ${etiqueta}\n  </head>`)
}

async function buscarPrenda(id) {
  if (!SUPABASE_URL || !SUPABASE_KEY || !/^[0-9a-f-]{36}$/.test(id)) return null
  const pedir = (rpc) =>
    fetch(`${SUPABASE_URL}/rest/v1/rpc/${rpc}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
      body: '{}',
    })
  const [r, ro] = await Promise.all([pedir('catalogo_publico'), pedir('opiniones_publicas').catch(() => null)])
  if (!r.ok) return null
  const d = await r.json()
  const p = (d.productos ?? []).find((x) => x.id === id)
  if (!p) return null
  // Sin opiniones (o si fallan) la prenda sale igual, solo que sin estrellas.
  const opiniones = ro?.ok ? ((await ro.json().catch(() => [])) ?? []).filter((o) => o.producto_id === id) : []
  return { p, opiniones, tienda: (d.tienda?.nombre ?? '').replace(/_/g, ' ') }
}

/** Opiniones de la prenda en el formato de Google (estrellas en los resultados). Igual que
 * opinionesGoogle en src/lib/dominio.ts. */
function opinionesGoogle(ops) {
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
      datePublished: String(o.fecha).slice(0, 10),
      ...(o.texto?.trim() ? { reviewBody: o.texto.trim() } : {}),
      reviewRating: { '@type': 'Rating', ratingValue: o.estrellas, bestRating: 5, worstRating: 1 },
    })),
  }
}

export default async function handler(req) {
  const url = new URL(req.url)
  const id = url.searchParams.get('id') ?? ''
  const pagina = await fetch(`${url.origin}/index.html`)
  let html = await pagina.text()

  try {
    const r = await buscarPrenda(id)
    if (r) {
      const { p, opiniones, tienda } = r
      const enlace = `${PUBLICO}/catalogo/p/${p.id}`
      const rebaja = p.precio_antes && p.precio_antes > p.precio ? ` (antes ${pesos(p.precio_antes)})` : ''
      const tallas = [...new Set((p.variantes ?? []).map((v) => v.talla).filter(Boolean))]
      const titulo = `${p.nombre} — ${pesos(p.precio)}${rebaja}`
      const descripcion = [p.marca, tallas.length ? `Tallas ${tallas.join(', ')}` : null, 'Pide por WhatsApp']
        .filter(Boolean)
        .join(' · ')
      html = html.replace(/<title>[^<]*<\/title>/i, `<title>${escapar(`${p.nombre} · ${tienda}`)}</title>`)
      html = poner(html, 'name', 'description', descripcion)
      html = poner(html, 'property', 'og:type', 'product')
      html = poner(html, 'property', 'og:title', titulo)
      html = poner(html, 'property', 'og:description', descripcion)
      html = poner(html, 'property', 'og:url', enlace)
      const fotos = (p.fotos ?? []).map((f) => `${SUPABASE_URL}/storage/v1/object/public/productos/${f}`)
      if (fotos[0]) {
        html = poner(html, 'property', 'og:image', fotos[0])
        html = poner(html, 'name', 'twitter:card', 'summary_large_image')
      }
      html = html.replace(/<link rel="canonical"[^>]*>/i, `<link rel="canonical" href="${escapar(enlace)}" />`)
      const producto = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: p.nombre,
        description: p.descripcion || descripcion,
        image: fotos,
        url: enlace,
        sku: p.id,
        category: p.categoria || undefined,
        brand: p.marca ? { '@type': 'Brand', name: p.marca } : undefined,
        ...opinionesGoogle(opiniones),
        offers: {
          '@type': 'Offer',
          url: enlace,
          priceCurrency: 'COP',
          price: p.precio,
          availability: 'https://schema.org/InStock',
          itemCondition: 'https://schema.org/NewCondition',
          seller: { '@type': 'Organization', name: 'Alma Fuerte' },
          ...envioYCambios(p.precio),
        },
      }
      // "<" escapado para que el texto de la prenda no pueda cerrar la etiqueta. Con el mismo id
      // que usa la página: al cargar, la página lo reemplaza y Google no ve la prenda dos veces.
      const ld = JSON.stringify(producto).replace(/</g, '\\u003c')
      html = html.replace('</head>', `    <script id="datos-google" type="application/ld+json">${ld}</script>\n  </head>`)
    }
  } catch {
    // Si algo falla, se devuelve la página normal (con el logo).
  }

  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=0, s-maxage=600, stale-while-revalidate=86400',
    },
  })
}

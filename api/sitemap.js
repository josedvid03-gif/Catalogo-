// Mapa del sitio para Google: el catálogo y cada prenda publicada, con la dirección pública.
// vercel.json manda aquí /sitemap.xml.
export const config = { runtime: 'edge' }

const SUPABASE_URL = process.env.VITE_SUPABASE_URL
const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY
const PUBLICO = 'https://www.almafuerte.co'

const fecha = (s) => (s ? new Date(s).toISOString().slice(0, 10) : null)

export default async function handler() {
  let prendas = []
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/catalogo_publico`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
      body: '{}',
    })
    if (r.ok) prendas = (await r.json()).productos ?? []
  } catch {
    // Sin conexión a la base: al menos va el catálogo.
  }
  const ultima = prendas.map((p) => fecha(p.created_at)).filter(Boolean).sort().pop()
  const urls = [
    { loc: `${PUBLICO}/catalogo`, lastmod: ultima },
    { loc: `${PUBLICO}/catalogo/envios-y-cambios` },
    ...prendas.map((p) => ({ loc: `${PUBLICO}/catalogo/p/${p.id}`, lastmod: fecha(p.created_at) })),
  ]
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((u) => `  <url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n') +
    '\n</urlset>\n'
  return new Response(xml, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
    },
  })
}

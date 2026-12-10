// Lista de productos para Google Merchant Center (Google Shopping). vercel.json manda aquí
// /feed.xml. Solo salen las prendas que el catálogo muestra (publicadas y con unidades), así
// que cuando una se vende desaparece de Google en la siguiente lectura del archivo.
export const config = { runtime: 'edge' }

const SUPABASE_URL = process.env.VITE_SUPABASE_URL
const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY
const PUBLICO = 'https://www.almafuerte.co'

const xml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Caracteres de control que rompen el XML.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')

const limpio = (s) => String(s ?? '').trim().replace(/\.+$/, '').trim()
const precio = (n) => `${Math.round(n)} COP`
const GENERO = { hombre: 'male', mujer: 'female', unisex: 'unisex' }

function item(p) {
  const variantes = (p.variantes ?? []).filter((v) => v.disponible > 0)
  if (!variantes.length || !p.fotos?.length || !(p.precio > 0)) return null
  const fotos = p.fotos.map((f) => (/^https?:\/\//.test(f) ? f : `${SUPABASE_URL}/storage/v1/object/public/productos/${f}`))
  const nombre = limpio(p.nombre)
  const marca = limpio(p.marca)
  const tallas = [...new Set(variantes.map((v) => limpio(v.talla)).filter(Boolean))]
  const colores = [...new Set(variantes.map((v) => limpio(v.color)).filter(Boolean))]
  const descripcion =
    limpio(p.descripcion) ||
    [
      `${nombre}.`,
      `${[p.categoria, marca].filter(Boolean).join(' ') || 'Prenda'}, 100% original y sin estrenar.`,
      tallas.length ? `Talla${tallas.length > 1 ? 's' : ''}: ${tallas.join(', ')}.` : '',
      colores.length ? `Color: ${colores.join(', ')}.` : '',
    ]
      .filter(Boolean)
      .join(' ')
  const rebaja = p.precio_antes > p.precio
  const campos = [
    ['g:id', p.id],
    ['g:title', nombre.slice(0, 150)],
    ['g:description', descripcion.slice(0, 5000)],
    ['g:link', `${PUBLICO}/catalogo/p/${p.id}`],
    ['g:image_link', fotos[0]],
    ...fotos.slice(1, 11).map((f) => ['g:additional_image_link', f]),
    ['g:availability', 'in_stock'],
    ['g:price', precio(rebaja ? p.precio_antes : p.precio)],
    ...(rebaja ? [['g:sale_price', precio(p.precio)]] : []),
    ['g:condition', 'new'],
    ...(marca ? [['g:brand', marca]] : []),
    ['g:identifier_exists', 'no'],
    ...(p.categoria ? [['g:product_type', p.categoria]] : []),
    ['g:age_group', 'adult'],
    ...(GENERO[p.genero] ? [['g:gender', GENERO[p.genero]]] : []),
    ...(tallas.length === 1 && !/^[uú]nica$/i.test(tallas[0]) ? [['g:size', tallas[0]]] : []),
    ...(colores.length ? [['g:color', colores.join('/')]] : []),
  ]
  return `    <item>\n${campos.map(([k, v]) => `      <${k}>${xml(v)}</${k}>`).join('\n')}\n    </item>`
}

export default async function handler() {
  let prendas
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/catalogo_publico`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
      body: '{}',
    })
    if (!r.ok) throw new Error(String(r.status))
    prendas = (await r.json()).productos ?? []
  } catch {
    // Mejor un error que una lista vacía: con una lista vacía Google quitaría todas las prendas.
    return new Response('No se pudo leer el catálogo', { status: 503, headers: { 'retry-after': '600' } })
  }
  const items = prendas.map(item).filter(Boolean)
  const cuerpo =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n  <channel>\n' +
    '    <title>Alma Fuerte</title>\n' +
    `    <link>${PUBLICO}/catalogo</link>\n` +
    '    <description>Ropa 100% original en Bogotá. Envíos a toda Colombia.</description>\n' +
    items.join('\n') +
    '\n  </channel>\n</rss>\n'
  return new Response(cuerpo, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=0, s-maxage=900, stale-while-revalidate=3600',
    },
  })
}

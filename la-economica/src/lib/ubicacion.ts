/**
 * Ubicación de entrega: enlaces a Google Maps y Waze, y búsqueda de una
 * dirección de Bogotá en el mapa. Sin dependencias, para probarla sola.
 */

export interface Punto {
  lat: number
  lng: number
}

/** Bogotá urbana con margen (sur, oeste, norte, este). */
export const CAJA_BOGOTA = { sur: 4.45, oeste: -74.25, norte: 4.85, este: -73.98 }
export const CENTRO_BOGOTA: Punto = { lat: 4.65, lng: -74.09 }

export function enBogota(p: Punto): boolean {
  return p.lat >= CAJA_BOGOTA.sur && p.lat <= CAJA_BOGOTA.norte && p.lng >= CAJA_BOGOTA.oeste && p.lng <= CAJA_BOGOTA.este
}

const fijo = (n: number) => n.toFixed(6)

/** Enlace que abre el punto en Google Maps (app o web). */
export function enlaceMaps(p: Punto): string {
  return `https://www.google.com/maps/search/?api=1&query=${fijo(p.lat)},${fijo(p.lng)}`
}

/** Enlace que abre Waze con la ruta lista para arrancar. */
export function enlaceWaze(p: Punto): string {
  return `https://waze.com/ul?ll=${fijo(p.lat)},${fijo(p.lng)}&navigate=yes`
}

/** Para pedidos sin punto en el mapa: buscar por el texto de la dirección. */
export function enlaceMapsTexto(direccion: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccion)}`
}

export function enlaceWazeTexto(direccion: string): string {
  return `https://waze.com/ul?q=${encodeURIComponent(direccion)}&navigate=yes`
}

// ---------------------------------------------------------------------------
//  Direcciones de Bogotá: "Calle 80 # 20-15" queda en la Calle 80, cerca de la
//  esquina con la Carrera 20 (a unos 15 metros).
// ---------------------------------------------------------------------------

type TipoVia = 'Calle' | 'Carrera' | 'Diagonal' | 'Transversal'

export interface DireccionBogota {
  via: TipoVia
  /** "80", "80A", "80 Bis" */
  numero: string
  sur: boolean
  /** Número de la vía que cruza: en "Calle 80 # 20-15", la Carrera 20. */
  cruce: string
  cruceSur: boolean
  placa: string
}

const TIPOS: [RegExp, TipoVia][] = [
  [/^(avenida\s+calle|av\.?\s*calle|av\.?\s*cll?|ac|calle|cll?|clle)$/i, 'Calle'],
  [/^(avenida\s+carrera|av\.?\s*carrera|av\.?\s*(kra?|cra?)|ak|carrera|carr|kra?|cra?|k)$/i, 'Carrera'],
  [/^(diagonal|diag|dg)$/i, 'Diagonal'],
  [/^(transversal|transv|trans|tv|tr)$/i, 'Transversal'],
]

const NUMERO = String.raw`(\d{1,3}\s*(?:[a-h](?![a-z]))?(?:\s*bis)?(?:\s*[a-h](?![a-z]))?)`

function limpiarNumero(n: string): string {
  return n
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/(\d)\s+([A-H])\b/g, '$1$2')
    .replace(/\bBIS\b/, 'Bis')
    .trim()
}

/** Lee "Cra 20 # 80-15 sur", "Calle 80 No. 20 - 15", "Carrera 19 # 70 A 90"… o null si no se entiende. */
export function leerDireccion(texto: string): DireccionBogota | null {
  const t = texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const re = new RegExp(
    String.raw`^((?:avenida|av\.?)\s+(?:calle|carrera|cra?|kra?|cll?)|[a-z]+\.?)\s*` +
      NUMERO +
      String.raw`\s*(sur)?\s*(?:#|no\.?|n°|nº|num\.?|numero)?\s*` +
      NUMERO +
      // El guion y la placa son opcionales: "70 A 90", "70A-90" y "70A" valen.
      String.raw`(?:\s*[-–]?\s*(\d{1,3})[a-z]?)?\s*(sur)?`,
    'i',
  )
  const m = t.match(re)
  if (!m) return null
  const tipo = m[1].replace(/\.$/, '').replace(/\s+/g, ' ')
  const via = TIPOS.find(([r]) => r.test(tipo))?.[1]
  if (!via) return null
  return {
    via,
    numero: limpiarNumero(m[2]),
    sur: Boolean(m[3]),
    cruce: limpiarNumero(m[4]),
    // "Carrera 20 # 40-15 Sur" → la que cruza es la Calle 40 Sur.
    cruceSur: Boolean(m[6]),
    placa: m[5] ?? '',
  }
}

/** Expresión para buscar el nombre de una vía en OpenStreetMap ("Calle 80A", "Avenida Calle 80 A Sur"…). */
export function patronNombre(tipos: string[], numero: string, sur: boolean): string {
  const num = numero
    .replace(/^(\d+)([A-H])?(?: Bis)?(?: ?([A-H]))?$/, (_t, d: string, l?: string, l2?: string) =>
      d + (l ? ` ?${l}` : '') + (numero.includes('Bis') ? ' ?Bis' : '') + (l2 ? ` ?${l2}` : ''),
    )
  return `^(Avenida )?(${tipos.join('|')}) ${num}${sur ? ' Sur' : '( Sur)?'}$`
}

export type Precision = 'cruce' | 'calle' | 'barrio'

export interface Hallazgo extends Punto {
  precision: Precision
  /** Qué se encontró, para decírselo al cliente. */
  texto: string
}

async function conTiempo(url: string, init: RequestInit = {}, ms = 9000): Promise<Response> {
  const c = new AbortController()
  const id = setTimeout(() => c.abort(), ms)
  try {
    return await fetch(url, { ...init, signal: c.signal })
  } finally {
    clearTimeout(id)
  }
}

/** Esquina de dos vías, con el mapa libre de OpenStreetMap (Overpass). */
async function buscarEsquina(d: DireccionBogota): Promise<Hallazgo | null> {
  const esCalle = d.via === 'Calle' || d.via === 'Diagonal'
  const principal = patronNombre([d.via], d.numero, d.sur)
  const cruce = patronNombre(esCalle ? ['Carrera', 'Transversal'] : ['Calle', 'Diagonal'], d.cruce, d.cruceSur)
  const caja = `(${CAJA_BOGOTA.sur},${CAJA_BOGOTA.oeste},${CAJA_BOGOTA.norte},${CAJA_BOGOTA.este})`
  const q =
    `[out:json][timeout:8];` +
    `way["highway"]["name"~"${principal}",i]${caja}->.a;` +
    `way["highway"]["name"~"${cruce}",i]${caja}->.c;` +
    `node(w.a)(w.c);out 1;`
  const r = await conTiempo('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: new URLSearchParams({ data: q }),
  })
  if (!r.ok) return null
  const j = (await r.json()) as { elements?: { lat: number; lon: number }[] }
  const n = j.elements?.[0]
  if (!n) return null
  const nombreCruce = `${esCalle ? 'Carrera' : 'Calle'} ${d.cruce}${d.cruceSur ? ' Sur' : ''}`
  return {
    lat: n.lat,
    lng: n.lon,
    precision: 'cruce',
    texto: `la esquina de ${d.via} ${d.numero}${d.sur ? ' Sur' : ''} con ${nombreCruce}`,
  }
}

/** Búsqueda general (Nominatim de OpenStreetMap), limitada a Bogotá. */
async function buscarTexto(q: string, precision: Precision): Promise<Hallazgo | null> {
  const p = new URLSearchParams({
    q: `${q}, Bogotá, Colombia`,
    format: 'jsonv2',
    countrycodes: 'co',
    viewbox: `${CAJA_BOGOTA.oeste},${CAJA_BOGOTA.norte},${CAJA_BOGOTA.este},${CAJA_BOGOTA.sur}`,
    bounded: '1',
    limit: '1',
    'accept-language': 'es',
  })
  const r = await conTiempo(`https://nominatim.openstreetmap.org/search?${p}`)
  if (!r.ok) return null
  const j = (await r.json()) as { lat: string; lon: string; display_name: string }[]
  if (!j[0]) return null
  return { lat: Number(j[0].lat), lng: Number(j[0].lon), precision, texto: j[0].display_name.split(',')[0] }
}

/**
 * Pone la dirección en el mapa lo mejor posible: primero la esquina exacta,
 * luego la calle, luego el barrio. Siempre hay que revisar y mover el pin.
 */
export async function buscarDireccion(direccion: string, barrio: string): Promise<Hallazgo | null> {
  const d = leerDireccion(direccion)
  const intentos: (() => Promise<Hallazgo | null>)[] = []
  if (d) {
    intentos.push(() => buscarEsquina(d))
    intentos.push(() => buscarTexto(`${d.via} ${d.numero}${d.sur ? ' Sur' : ''}${barrio ? `, ${barrio}` : ''}`, 'calle'))
  }
  if (barrio.trim()) intentos.push(() => buscarTexto(barrio.trim(), 'barrio'))
  for (const intento of intentos) {
    try {
      const h = await intento()
      if (h && enBogota(h)) return h
    } catch {
      // Sin señal o servicio ocupado: se prueba lo siguiente.
    }
  }
  return null
}

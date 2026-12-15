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

/** Servidores públicos de Overpass: si uno está ocupado o tarda, se prueba el siguiente. */
const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]

async function overpass<T>(consulta: string): Promise<T | null> {
  for (const url of OVERPASS) {
    try {
      const r = await conTiempo(url, { method: 'POST', body: new URLSearchParams({ data: consulta }) }, 10_000)
      if (r.ok) return (await r.json()) as T
    } catch {
      // Sin respuesta a tiempo: el siguiente servidor.
    }
  }
  return null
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
  const j = await overpass<{ elements?: { lat: number; lon: number }[] }>(q)
  const n = j?.elements?.[0]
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

// ---------------------------------------------------------------------------
//  Del punto en el mapa a la dirección: "Calle 80 # 20-15" a partir de las
//  vías que hay alrededor (OpenStreetMap). Es aproximada: el cliente la revisa.
// ---------------------------------------------------------------------------

export interface ViaCercana {
  name: string
  geometry: { lat: number; lon: number }[]
}

interface NombreVia {
  via: TipoVia
  numero: string
  sur: boolean
}

/** "Avenida Carrera 68", "Calle 80A Bis", "Calle 40 Sur" → partes; null para "Avenida El Dorado". */
export function leerNombreVia(nombre: string): NombreVia | null {
  const t = nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
  const m = t.match(/^(?:avenida |av\.? )?(calle|carrera|diagonal|transversal) (\d{1,3} ?[a-h]?(?: ?bis)?(?: ?[a-h])?)( sur)?( este)?$/)
  if (!m) return null
  const via = (m[1].charAt(0).toUpperCase() + m[1].slice(1)) as TipoVia
  return { via, numero: limpiarNumero(m[2]), sur: Boolean(m[3]) }
}

/** Metros entre dos puntos (aproximación plana: sirve para distancias de una cuadra). */
function metros(a: Punto, b: Punto): number {
  const dx = (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180) * 111_320
  const dy = (b.lat - a.lat) * 110_540
  return Math.hypot(dx, dy)
}

/** El punto de una línea (varios tramos) más cercano a p. */
function proyectar(p: Punto, linea: Punto[]): { punto: Punto; distancia: number } {
  let mejor = { punto: linea[0], distancia: metros(p, linea[0]) }
  const k = Math.cos((p.lat * Math.PI) / 180)
  for (let i = 1; i < linea.length; i++) {
    const a = linea[i - 1]
    const b = linea[i]
    const ax = (a.lng - p.lng) * k
    const ay = a.lat - p.lat
    const bx = (b.lng - p.lng) * k
    const by = b.lat - p.lat
    const largo = (bx - ax) ** 2 + (by - ay) ** 2
    const t = largo === 0 ? 0 : Math.max(0, Math.min(1, -(ax * (bx - ax) + ay * (by - ay)) / largo))
    const q = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t }
    const d = metros(p, q)
    if (d < mejor.distancia) mejor = { punto: q, distancia: d }
  }
  return mejor
}

/** Punto donde se cortan dos líneas (varios tramos), o null si no se cortan. */
function cruceDeLineas(a: Punto[], b: Punto[]): Punto | null {
  for (let i = 1; i < a.length; i++)
    for (let j = 1; j < b.length; j++) {
      const p = a[i - 1], r = { lat: a[i].lat - p.lat, lng: a[i].lng - p.lng }
      const q = b[j - 1], s = { lat: b[j].lat - q.lat, lng: b[j].lng - q.lng }
      const den = r.lng * s.lat - r.lat * s.lng
      if (den === 0) continue
      const t = ((q.lng - p.lng) * s.lat - (q.lat - p.lat) * s.lng) / den
      const u = ((q.lng - p.lng) * r.lat - (q.lat - p.lat) * r.lng) / den
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return { lat: p.lat + t * r.lat, lng: p.lng + t * r.lng }
    }
  return null
}

/** Orden de los números de vía: 20 < 20A < 20 Bis < 21. */
function ordenNumero(n: string): number {
  const m = n.match(/^(\d+)([A-H])?( Bis)?(?: ?([A-H]))?$/)
  if (!m) return 0
  const letra = (l?: string) => (l ? l.charCodeAt(0) - 64 : 0)
  return Number(m[1]) * 1000 + letra(m[2]) * 30 + (m[3] ? 15 : 0) + letra(m[4])
}

/**
 * Arma "Calle 80 # 20-15" con las vías cercanas al punto: la vía más cercana es
 * la principal; la placa es el número de la vía que cruza antes (la de número
 * menor entre las dos esquinas más cercanas) y los metros hasta esa esquina.
 */
export function direccionAproximada(p: Punto, vias: ViaCercana[]): string | null {
  const grupos = new Map<string, NombreVia & { lineas: Punto[][] }>()
  for (const v of vias) {
    const n = leerNombreVia(v.name)
    if (!n || v.geometry.length < 2) continue
    const clave = `${n.via}|${n.numero}|${n.sur}`
    const g = grupos.get(clave) ?? { ...n, lineas: [] }
    g.lineas.push(v.geometry.map((x) => ({ lat: x.lat, lng: x.lon })))
    grupos.set(clave, g)
  }
  const cerca = (g: { lineas: Punto[][] }, q: Punto) =>
    g.lineas.map((l) => proyectar(q, l)).reduce((a, b) => (b.distancia < a.distancia ? b : a))
  let principal: (NombreVia & { lineas: Punto[][] }) | null = null
  let sobre: { punto: Punto; distancia: number } | null = null
  for (const g of grupos.values()) {
    const c = cerca(g, p)
    if (!sobre || c.distancia < sobre.distancia) {
      principal = g
      sobre = c
    }
  }
  if (!principal || !sobre || sobre.distancia > 60) return null
  const esCalle = principal.via === 'Calle' || principal.via === 'Diagonal'
  const esquinas: { via: NombreVia; distancia: number }[] = []
  for (const g of grupos.values()) {
    const cruza = g.via === 'Calle' || g.via === 'Diagonal' ? !esCalle : esCalle
    if (!cruza) continue
    // La esquina: donde se cruzan, o el punto de la principal más cerca de donde llega esta vía.
    let esquina: { punto: Punto; distancia: number } | null = null
    for (const l of g.lineas)
      for (const lp of principal.lineas) {
        const corte = cruceDeLineas(l, lp)
        if (corte) {
          esquina = { punto: corte, distancia: 0 }
          break
        }
        for (const x of l) {
          const c = proyectar(x, lp)
          if (!esquina || c.distancia < esquina.distancia) esquina = c
        }
      }
    if (esquina && esquina.distancia <= 20) esquinas.push({ via: g, distancia: metros(sobre.punto, esquina.punto) })
  }
  if (!esquinas.length) return null
  const dos = esquinas.sort((a, b) => a.distancia - b.distancia).slice(0, 2)
  const cruce = dos.reduce((a, b) => (ordenNumero(b.via.numero) < ordenNumero(a.via.numero) ? b : a))
  if (cruce.distancia > 150) return null
  const placa = String(Math.min(99, Math.max(1, Math.round(cruce.distancia)))).padStart(2, '0')
  const sur = principal.sur ? ' Sur' : cruce.via.sur ? ' Sur' : ''
  return `${principal.via} ${principal.numero}${principal.sur ? ' Sur' : ''} # ${cruce.via.numero}-${placa}${principal.sur ? '' : sur}`
}

export interface DireccionDelPunto {
  direccion: string | null
  barrio: string | null
  /** Cómo salió: placa registrada, estimada con las vías alrededor, o solo el nombre de la vía. */
  exacta: boolean
  soloVia?: boolean
}

/** Barrio útil de la respuesta de Nominatim (sin "UPZ …" ni la localidad). */
export function barrioDe(a: Record<string, string | undefined>): string | null {
  for (const k of ['neighbourhood', 'quarter', 'residential', 'suburb']) {
    const v = a[k]?.trim()
    if (v && !/^(upz|localidad|bogot)/i.test(v)) return v
  }
  return null
}

/** Dirección y barrio del punto marcado en el mapa. Nunca falla: si no hay datos, devuelve null. */
export async function direccionDelPunto(p: Punto): Promise<DireccionDelPunto> {
  const lat = p.lat.toFixed(6)
  const lng = p.lng.toFixed(6)
  const inverso = (async () => {
    try {
      const q = new URLSearchParams({ lat, lon: lng, format: 'jsonv2', zoom: '18', addressdetails: '1', 'accept-language': 'es' })
      const r = await conTiempo(`https://nominatim.openstreetmap.org/reverse?${q}`)
      if (!r.ok) return null
      return ((await r.json()) as { address?: Record<string, string> }).address ?? null
    } catch {
      return null
    }
  })()
  const vias = (async () => {
    try {
      const q =
        `[out:json][timeout:8];` +
        `way(around:180,${lat},${lng})["highway"]["name"~"^(Avenida )?(Calle|Carrera|Diagonal|Transversal) ",i];` +
        `out geom;`
      const j = await overpass<{ elements?: { tags?: { name?: string }; geometry?: { lat: number; lon: number }[] }[] }>(q)
      return (j?.elements ?? [])
        .filter((e) => e.tags?.name && e.geometry?.length)
        .map((e) => ({ name: e.tags!.name!, geometry: e.geometry! }))
    } catch {
      return []
    }
  })()
  const [a, v] = await Promise.all([inverso, vias])
  const barrio = a ? barrioDe(a) : null
  // Placa registrada en OpenStreetMap ("20-15" en la "Calle 80"): es la exacta.
  const placa = a?.house_number?.trim()
  if (a?.road && placa && /^\d{1,3}\s?[a-z]?\s?-\s?\d{1,3}/i.test(placa) && leerNombreVia(a.road)) {
    const n = leerNombreVia(a.road)!
    return { direccion: `${n.via} ${n.numero}${n.sur ? ' Sur' : ''} # ${placa.replace(/\s+/g, '').toUpperCase()}`, barrio, exacta: true }
  }
  const estimada = direccionAproximada(p, v)
  if (estimada) return { direccion: estimada, barrio, exacta: false }
  // Sin vías que se crucen cerca: al menos el nombre de la vía, para que el cliente complete el número.
  const n = a?.road ? leerNombreVia(a.road) : null
  if (n) return { direccion: `${n.via} ${n.numero}${n.sur ? ' Sur' : ''} # `, barrio, exacta: false, soloVia: true }
  return { direccion: null, barrio, exacta: false }
}

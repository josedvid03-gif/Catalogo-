/**
 * Pasa una foto de una prenda acostada a "maniquí invisible": toma la forma, la
 * luz y el fondo de un molde de la tienda, y encima pone el logo, el estampado
 * y la etiqueta de la foto real. Aquí no se inventa nada: lo que no está en la
 * foto, no sale.
 */
import {
  LINEAL,
  aByte,
  agrupar,
  ampliar,
  aplicar,
  desenfocar,
  encoger,
  engordar,
  inverso,
  labDeRgb,
  leer,
  limitar,
  linealDeLab,
  mayorGrupo,
  mediana,
  percentil,
  reducir,
  sinHuecos,
  suave,
  rellenar,
  type Giro,
  type Mapa,
} from './imagen'
import { ALTO, ANCHO, type Lado, type Molde, type Prenda, type Punto, type Puntos } from './moldes'

export interface Foto {
  w: number
  h: number
  /** RGBA, 0–255 */
  px: Uint8ClampedArray
}

export interface MoldeListo {
  molde: Molde
  px: Uint8ClampedArray
  silueta: Uint8ClampedArray
}

export interface Marca {
  id: number
  x0: number
  y0: number
  x1: number
  y1: number
  /** El editor cree que es estampado (y no una sombra). */
  activa: boolean
  /** La persona la quitó o la puso con el dedo. */
  aMano?: boolean
  /** Es la etiqueta de cartón que cuelga del cuello: va aparte, no es estampado. */
  colgante?: boolean
}

export interface Ajustes {
  /** 1 = tamaño calculado */
  tam: number
  /** Corrimiento en píxeles de la foto final. */
  dx: number
  dy: number
  color: 'auto' | 'blanco' | 'negro' | [number, number, number]
  /** Color de una hoja blanca que salga en la foto: con ella el color queda exacto. */
  hoja: [number, number, number] | null
  /** −1 a 1 */
  claridad: number
  tapete: boolean
  /** Recuadro de la etiqueta de la nuca, en píxeles de la foto; "auto" usa la que se encontró sola. */
  etiqueta: 'auto' | Recuadro | null
  /** Esquinas de la etiqueta de cartón, en píxeles de la foto; "auto" usa la que se encontró sola. */
  carton: 'auto' | Punto[] | null
  /** Cuartos de vuelta para el cartón que estaba en el piso, por si quedó de cabeza. */
  giro: number
  /** Cuánto se notan los pliegues de la prenda real: 0 es bien planchada. */
  pliegues: number
}

export type Recuadro = [number, number, number, number]

export const AJUSTES: Ajustes = {
  tam: 1,
  dx: 0,
  dy: 0,
  color: 'auto',
  hoja: null,
  claridad: 0,
  tapete: true,
  etiqueta: 'auto',
  carton: 'auto',
  giro: 0,
  pliegues: 0.3,
}

export type AvisoFoto = 'cerca' | 'manga'

/** Recorta la prenda: recibe la foto de 320 × 320 en RGB y devuelve qué tan seguro está de cada punto. */
export type Recortador = (rgb: Float32Array) => Promise<Float32Array>

const LADO = 320
const media = (a: Punto, b: Punto): Punto => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
const largo = (a: Punto, b: Punto) => Math.hypot(a[0] - b[0], a[1] - b[1])

/* ---------- 1. encontrar la prenda ---------- */

/** Qué tanto coincide una figura con su reflejo: una prenda entera se parece por los dos lados. */
function parejo(m: Uint8Array, w: number, h: number): number {
  const [x0, , W] = recuadroDe(m, w, h, 0)
  let igual = 0
  let todo = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < W; x++) {
      const [a, b] = [m[y * w + x0 + x], m[y * w + x0 + W - 1 - x]]
      igual += a && b ? 1 : 0
      todo += a || b ? 1 : 0
    }
  return igual / Math.max(todo, 1)
}

async function recortar(foto: Foto, recortador: Recortador) {
  const { w, h, px } = foto
  const n = LADO * LADO
  const rgb = new Float32Array(n * 3)
  // Promedio por bloques, para no perder detalle al achicar.
  for (let y = 0; y < LADO; y++) {
    const y0 = Math.floor((y * h) / LADO)
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / LADO))
    for (let x = 0; x < LADO; x++) {
      const x0 = Math.floor((x * w) / LADO)
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / LADO))
      let r = 0
      let g = 0
      let b = 0
      for (let j = y0; j < y1; j++)
        for (let i = x0; i < x1; i++) {
          const p = (j * w + i) * 4
          r += px[p]
          g += px[p + 1]
          b += px[p + 2]
        }
      const t = (y1 - y0) * (x1 - x0)
      const q = (y * LADO + x) * 3
      rgb[q] = r / t
      rgb[q + 1] = g / t
      rgb[q + 2] = b / t
    }
  }
  const mirar = async () => {
    const s = await recortador(rgb)
    let a = Infinity
    let b = -Infinity
    for (const v of s) {
      if (v < a) a = v
      if (v > b) b = v
    }
    const o = new Float32Array(n)
    for (let i = 0; i < n; i++) o[i] = (s[i] - a) / Math.max(b - a, 1e-6)
    return o
  }
  const area = (m: Uint8Array) => m.reduce((s, v) => s + v, 0) / n
  let seguro = await mirar()
  let m: Uint8Array = Uint8Array.from(seguro, (v) => (v > 0.5 ? 1 : 0))
  // Si solo vio el estampado o un pedazo, lo tapa con el color de alrededor y mira otra vez.
  const poca = (m: Uint8Array) => area(m) < 0.25 || (area(m) < 0.38 && parejo(m, LADO, LADO) < 0.82)
  for (let k = 0; k < 3 && poca(m); k++) {
    const g = engordar(m, LADO, LADO, 4)
    const anillo = engordar(g, LADO, LADO, 7)
    const c = [0, 1, 2].map((q) => {
      const v: number[] = []
      for (let i = 0; i < n; i++) if (anillo[i] && !g[i]) v.push(rgb[i * 3 + q])
      return percentil(v, 50)
    })
    for (let i = 0; i < n; i++) if (g[i]) for (let q = 0; q < 3; q++) rgb[i * 3 + q] = c[q]
    const otro = await mirar()
    for (let i = 0; i < n; i++) seguro[i] = Math.max(seguro[i], otro[i])
    m = sinHuecos(
      Uint8Array.from(seguro, (v) => (v > 0.5 ? 1 : 0)),
      LADO,
      LADO,
    )
  }
  seguro = Float32Array.from(seguro, (v, i) => (m[i] ? Math.max(v, 0.51) : Math.min(v, 0.5)))
  const grande = desenfocar(ampliar({ w: LADO, h: LADO, d: seguro }, w, h), w, h, 2.5)
  return sinHuecos(
    mayorGrupo(
      Uint8Array.from(grande, (v) => (v > 0.5 ? 1 : 0)),
      w,
      h,
    ),
    w,
    h,
  )
}

function bordes(m: Uint8Array, w: number, h: number) {
  const p: Punto[] = []
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (m[i] && (!x || !y || x === w - 1 || y === h - 1 || !m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w])) p.push([x, y])
    }
  return p
}

/** Mejor punto de una lista según una nota. */
function mejor<T>(lista: T[], nota: (v: T) => number): T | undefined {
  let r: T | undefined
  let n = -Infinity
  for (const v of lista) {
    const t = nota(v)
    if (t > n) {
      n = t
      r = v
    }
  }
  return r
}

export function buscarPuntos(m: Uint8Array, w: number, h: number, prenda: Prenda): Puntos {
  const c = bordes(m, w, h)
  let x0 = w
  let y0 = h
  let x1 = 0
  let y1 = 0
  for (const [x, y] of c) {
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  const an = Math.max(1, x1 - x0)
  const al = Math.max(1, y1 - y0)
  const cx = (x0 + x1) / 2
  const en = (u: number, v: number): Punto => [Math.round(x0 + u * an), Math.round(y0 + v * al)]
  const r: Puntos = {
    cuelloI: en(0.4, 0.02),
    cuelloD: en(0.6, 0.02),
    axilaI: en(0.2, 0.42),
    axilaD: en(0.8, 0.42),
    bajoI: en(0.18, 0.98),
    bajoD: en(0.82, 0.98),
  }
  if (c.length < 50) return r
  const lados = [
    ['I', -1],
    ['D', 1],
  ] as const
  for (const [l, s] of lados) {
    const L = c.filter(([x]) => (x - cx) * s > 0)
    const u = (p: Punto) => ((p[0] - cx) * s) / an
    const v = (p: Punto) => (p[1] - y0) / al
    r[`bajo${l}`] = mejor(L, (p) => v(p) + (v(p) > 0.7 ? 0.9 * u(p) : 0)) ?? r[`bajo${l}`]
    if (prenda !== 'camiseta') continue
    r[`cuello${l}`] = mejor(L.filter((p) => u(p) < 0.2 && v(p) < 0.2), (p) => -p[1]) ?? r[`cuello${l}`]
    // Axila: donde el costado se mete de golpe hacia el centro, debajo de la manga.
    const filas = new Map<number, Punto>()
    for (const p of L) {
      if (v(p) <= 0.22 || v(p) >= 0.62 || u(p) <= 0.12) continue
      const k = Math.round(v(p) * 100)
      const q = filas.get(k)
      if (!q || u(p) > u(q)) filas.set(k, p)
    }
    const ks = [...filas.keys()].sort((a, b) => a - b)
    const salto = mejor(ks.slice(1).map((k, i) => ({ k, d: u(filas.get(ks[i])!) - u(filas.get(k)!) })), (t) => t.d)
    if (!salto) continue
    const ax = filas.get(salto.k)!
    r[`axila${l}`] = ax
    const M = L.filter((p) => p[1] < ax[1] + al * 0.03 && (p[0] - ax[0]) * s > 0)
    if (!M.length) continue
    const lejos = M.reduce((t, p) => Math.max(t, u(p)), -Infinity)
    r[`puno${l}`] = mejor(M.filter((p) => u(p) > lejos - 0.012), (p) => -p[1])
  }
  if (prenda === 'camiseta') return r
  // Buzo: el cuello es donde la capucha se abre hacia los hombros.
  const ancho = (y: number) => {
    let a = -1
    let b = -1
    for (let x = 0; x < w; x++)
      if (m[y * w + x]) {
        if (a < 0) a = x
        b = x
      }
    return [a, b] as const
  }
  const paso = Math.round(al * 0.06)
  const filas: number[] = []
  for (let y = y0 + Math.round(al * 0.06); y < y0 + al * 0.4; y += 3) filas.push(y)
  const corte = mejor(filas, (y) => {
    const [a, b] = ancho(y)
    const [p, q] = ancho(Math.min(h - 1, y + paso))
    return q - p - (b - a)
  })
  if (corte !== undefined) {
    const [a, b] = ancho(corte)
    if (b - a > an * 0.12) {
      r.cuelloI = [a, corte]
      r.cuelloD = [b, corte]
    }
  }
  const n = media(r.cuelloI, r.cuelloD)
  const b = media(r.bajoI, r.bajoD)
  const mitad = (Math.abs(r.bajoD[0] - r.bajoI[0]) / 2) * 0.82
  const t = 0.37
  const eje: Punto = [n[0] + (b[0] - n[0]) * t, n[1] + (b[1] - n[1]) * t]
  r.axilaI = [Math.round(eje[0] - mitad), Math.round(eje[1])]
  r.axilaD = [Math.round(eje[0] + mitad), Math.round(eje[1])]
  return r
}

/* ---------- 2. separar estampado y tela ---------- */

/**
 * Qué tan distinto es un color del de la tela, sin contar la sombra: en una
 * arruga la tela sigue siendo la misma, pero con menos luz también tiene menos
 * color. En telas vivas (naranja, rojo, verde) esa diferencia es grande.
 */
function otroColor(L: number, a: number, b: number, tL: number, tA: number, tB: number) {
  const k = limitar((L + 16) / (tL + 16), 0.15, 1.5)
  return Math.hypot(a - tA * k, b - tB * k)
}

/** Color del tapete de siempre cuando el blanco sale blanco (rojo y azul frente al verde). */
const TAPETE = [1.151, 0.894]

type Punto3 = [number, number, number]

interface Tela {
  /** Color de la tela en luz lineal (mediana). */
  color: [number, number, number]
  L: number
  croma: number
  /** Corrección que sugiere el tapete, o null si el piso no se le parece. */
  piso: [number, number, number] | null
}

export class Trabajo {
  readonly foto: Foto
  prenda: Prenda = 'camiseta'
  lado: Lado = 'frente'
  puntos!: Puntos
  avisos: AvisoFoto[] = []
  tela!: Tela
  marcas: Marca[] = []
  /** La marca de adentro del cuello, si se ve en la foto. */
  etiqueta: Recuadro | null = null
  /** La etiqueta de cartón que se encontró sola. */
  carton: Punto[] | null = null
  /** El cartón que quedó sobre el piso, al lado de la prenda. */
  suelto: Punto[] | null = null
  /** Lo que tapa el cartón: ahí no hay tela ni estampado. */
  private tapado: Punto[] | null = null

  private silueta!: Uint8Array
  private L!: Float32Array
  private A!: Float32Array
  private B!: Float32Array
  private D!: Float32Array
  private grupos!: Int32Array
  /** Manchas pequeñas: 2 son letras seguras, 1 son letras solo si están al lado de otras. */
  private menores!: { mapa: Int32Array; sirve: Uint8Array }
  /** Estampado ya separado: opacidad, y color relativo a la tela o luz directa. */
  private capa: { a: Float32Array; c: Float32Array[]; relativo: boolean; tela: Uint8Array; cuadros: Cuadro[]; plancha: Float32Array } | null = null
  private arrugas: Mapa | null = null

  private constructor(foto: Foto) {
    this.foto = foto
  }

  static async abrir(foto: Foto, prenda: Prenda, lado: Lado, recortador: Recortador): Promise<Trabajo> {
    const t = new Trabajo(foto)
    const { w, h, px } = foto
    t.silueta = await recortar(foto, recortador)
    const n = w * h
    t.L = new Float32Array(n)
    t.A = new Float32Array(n)
    t.B = new Float32Array(n)
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const c = labDeRgb(px[p], px[p + 1], px[p + 2])
      t.L[i] = c[0]
      t.A[i] = c[1]
      t.B[i] = c[2]
    }
    t.medirTela()
    t.suelto = t.buscarSuelto()
    t.quitarColgante()
    t.preparar(prenda, lado)
    return t
  }

  preparar(prenda: Prenda, lado: Lado, puntos?: Puntos) {
    const { w, h } = this.foto
    this.prenda = prenda
    this.lado = lado
    this.puntos = puntos ?? buscarPuntos(this.silueta, w, h, prenda)
    this.revisar()
    this.arrugas = null
    if (prenda !== 'recorte') this.buscarMarcas()
    this.etiqueta = prenda === 'camiseta' && lado === 'frente' ? this.buscarEtiqueta() : null
    this.carton = this.suelto ?? (prenda === 'recorte' ? null : this.buscarCarton())
    this.tapado = this.carton
  }

  get telaOscura() {
    return this.tela.L < 24
  }

  private revisar() {
    const { w, h } = this.foto
    const m = this.silueta
    let area = 0
    let abajo = 0
    let arriba = 0
    let izq = 0
    let der = 0
    for (let i = 0; i < m.length; i++) area += m[i]
    for (let x = 0; x < w; x++) {
      arriba += m[2 * w + x]
      abajo += m[(h - 3) * w + x]
    }
    for (let y = 0; y < h; y++) {
      izq += m[y * w + 2]
      der += m[y * w + w - 3]
    }
    this.avisos = []
    const f = area / m.length
    const P = this.puntos
    const alto = largo(media(P.cuelloI, P.cuelloD), media(P.bajoI, P.bajoD))
    // Una camiseta entera se ve pareja; si un lado sale mucho más arriba, solo se vio una parte.
    const chueca =
      this.prenda === 'camiseta' &&
      (Math.abs(P.cuelloI[1] - P.cuelloD[1]) > 0.35 * largo(P.cuelloI, P.cuelloD) || Math.abs(P.axilaI[1] - P.axilaD[1]) > 0.13 * alto)
    if (f < 0.16 || abajo > w * 0.3 || arriba > w * 0.45 || chueca) this.avisos.push('cerca')
    else if (izq > h * 0.012 || der > h * 0.012) this.avisos.push('manga')
  }

  private medirTela() {
    const { w, h, px } = this.foto
    const s = encoger(this.silueta, w, h, 8)
    const L = mediana(this.L, s)
    const a = mediana(this.A, s)
    const b = mediana(this.B, s)
    const m = new Uint8Array(s.length)
    for (let i = 0; i < m.length; i++)
      m[i] = s[i] && Math.abs(this.L[i] - L) < 8 && otroColor(this.L[i], this.A[i], this.B[i], L, a, b) < 9 ? 1 : 0
    const canal = (q: number) => {
      const v: number[] = []
      for (let i = 0; i < m.length; i += 7) if (m[i]) v.push(px[i * 4 + q])
      return LINEAL[Math.round(percentil(v, 50))]
    }
    const color: [number, number, number] = [canal(0), canal(1), canal(2)]
    // Piso: el tapete de siempre dice hacia dónde se corrió el color de la cámara.
    const lejos = engordar(this.silueta, w, h, 25)
    const p = [0, 0, 0]
    let n = 0
    for (let i = 0; i < lejos.length; i += 5) {
      if (lejos[i]) continue
      n++
      for (let q = 0; q < 3; q++) p[q] += LINEAL[px[i * 4 + q]]
    }
    let piso: Tela['piso'] = null
    if (n > 2000) {
      const r = p[0] / p[1]
      const z = p[2] / p[1]
      const luz = p[1] / n
      if (r > 0.95 && r < 1.7 && z > 0.65 && z < 1.3 && luz > 0.015 && luz < 0.3)
        piso = [Math.pow(TAPETE[0] / r, 0.4), 1, Math.pow(TAPETE[1] / z, 0.4) * 1.05]
    }
    this.tela = { color, L, croma: Math.hypot(a, b), piso }
  }

  /**
   * La etiqueta de cartón que quedó en el piso, pegada a la prenda: una pieza
   * lisa y rectangular, de otro color que la tela y que el tapete. Sale de la
   * silueta para que no pase por manga ni por estampado.
   */
  private buscarSuelto(): Punto[] | null {
    const { w, h } = this.foto
    const n = w * h
    const m = this.silueta
    const { L, croma } = this.tela
    const color = this.tela.color.map(aByte)
    const [, tA, tB] = labDeRgb(color[0], color[1], color[2])
    const [, , ancho] = recuadroDe(m, w, h, 0)
    const lejos = engordar(m, w, h, 25)
    const piso: number[][] = [[], [], []]
    for (let i = 0; i < n; i += 23)
      if (!lejos[i]) {
        piso[0].push(this.L[i])
        piso[1].push(this.A[i])
        piso[2].push(this.B[i])
      }
    if (piso[0].length < 200) return null
    const [pA, pB] = [percentil(piso[1], 50), percentil(piso[2], 50)]
    const claro = percentil(piso[0], 99.5) + 4
    const vivo = Math.max(16, percentil(piso[1].map((a, k) => Math.hypot(a - pA, piso[2][k] - pB)), 97) * 1.5)
    const zona = engordar(m, w, h, Math.round(ancho * 0.1))
    const deColor = new Uint8Array(n)
    const noTela = new Uint8Array(n)
    for (let i = 0; i < n; i++) {
      if (!zona[i]) continue
      const [l, a, b] = [this.L[i], this.A[i], this.B[i]]
      if (otroColor(l, a, b, L, tA, tB) <= 22 + croma * 0.1 && Math.abs(l - L) <= 45) continue
      noTela[i] = 1
      if (l > claro || Math.hypot(a - pA, b - pB) > vivo) deColor[i] = 1
    }
    let q = this.piezaLisa(encoger(engordar(deColor, w, h, 3), w, h, 3), noTela, ancho, 0)
    if (!q) {
      // Una tarjeta blanca tiene la misma claridad que las manchas del tapete, pero no tiene textura.
      const m1 = desenfocar(this.L, w, h, 3)
      const m2 = desenfocar(
        this.L.map((l) => l * l),
        w,
        h,
        3,
      )
      q = this.piezaLisa(
        noTela.map((v, i) => (v && this.L[i] > 58 && m2[i] - m1[i] * m1[i] < 1.7 ? 1 : 0)),
        noTela,
        ancho,
        7,
      )
    }
    if (!q) return null
    const quita = engordar(dentroDe(q, w, h), w, h, 5)
    const cerca = engordar(quita, w, h, Math.round(ancho * 0.03))
    for (let i = 0; i < n; i++) if ((quita[i] && (noTela[i] || !m[i])) || (cerca[i] && noTela[i])) m[i] = 0
    this.silueta = mayorGrupo(engordar(encoger(m, w, h, 4), w, h, 4), w, h)
    return q.map(([x, y]) => [limitar(x, 0, w - 1), limitar(y, 0, h - 1)])
  }

  /** Busca en una máscara la pieza rectangular, de un solo color, que da al piso. `margen`: cuánto le falta a la máscara para llegar a la orilla. */
  private piezaLisa(pista: Uint8Array, noTela: Uint8Array, ancho: number, margen: number): Punto[] | null {
    const { w, h } = this.foto
    const m = this.silueta
    const { mapa, grupos } = agrupar(pista, w, h)
    const lejos = Math.round(ancho * 0.07)
    let mejor: { q: Punto[]; area: number } | null = null
    for (const G of grupos) {
      const lado = Math.max(G.x1 - G.x0, G.y1 - G.y0)
      if (G.area < (ancho * 0.03) ** 2 || lado > ancho * 0.3) continue
      // La pieza sola, con las letras y el hueco del cordón rellenos.
      const [bx, by, W, H] = [G.x0 - 1, G.y0 - 1, G.x1 - G.x0 + 3, G.y1 - G.y0 + 3]
      const pieza = new Uint8Array(W * H)
      for (let y = G.y0; y <= G.y1; y++) for (let x = G.x0; x <= G.x1; x++) if (mapa[y * w + x] === G.id) pieza[(y - by) * W + x - bx] = 1
      const entera = sinHuecos(pieza, W, H)
      const area = entera.reduce((t, v) => t + v, 0)
      if (area < (ancho * 0.04) ** 2 || area < (mejor?.area ?? 0)) continue
      const orilla: Punto[] = []
      const v: number[][] = [[], [], []]
      let tela = 0
      let vecinos = 0
      let fuera = 0
      for (let y = G.y0; y <= G.y1; y++)
        for (let x: number = G.x0; x <= G.x1; x++) {
          const i = y * w + x
          const e = (y - by) * W + x - bx
          if (!entera[e]) continue
          if ((x + y) % 3 === 0) [this.L, this.A, this.B].forEach((d, k) => v[k].push(d[i]))
          let filo = false
          for (const [dx, dy] of [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
          ]) {
            if (entera[e + dy * W + dx]) continue
            filo = true
            const [X, Y] = [x + dx * (9 + margen), y + dy * (9 + margen)]
            vecinos++
            if (X >= 0 && Y >= 0 && X < w && Y < h && m[Y * w + X] && !noTela[Y * w + X]) tela++
            const [U, V] = [x + dx * lejos, y + dy * lejos]
            if (U < 0 || V < 0 || U >= w || V >= h || !m[V * w + U]) fuera++
          }
          if (filo) orilla.push([x, y])
        }
      // Un estampado queda rodeado de tela; el cartón da casi todo al piso.
      if (tela > vecinos * 0.6 || fuera < vecinos * 0.2) continue
      const { lados, c, s } = rectangulo(orilla)
      const [an, al] = [lados[1] - lados[0] + 1 + margen * 2, lados[3] - lados[2] + 1 + margen * 2]
      if (Math.min(an, al) < ancho * 0.035 || Math.max(an, al) > ancho * 0.26 || Math.max(an, al) > Math.min(an, al) * 3) continue
      const md = v.map((z) => percentil(z, 50))
      const liso = v[0].filter((_, k) => Math.hypot((v[0][k] - md[0]) * 0.7, v[1][k] - md[1], v[2][k] - md[2]) < 16).length / v[0].length
      if (area < (an - margen * 2) * (al - margen * 2) * (margen ? 0.7 : 0.8) || liso < 0.6) continue
      const en = (p: number, q: number): Punto => [p * c - q * s, p * s + q * c]
      if (margen) {
        // La orilla de verdad: donde más cambia la luz a lo largo de todo el lado.
        const luz = (k: number, o: number) => {
          let t = 0
          for (let u = 0.1; u < 0.91; u += 0.05) {
            const [x, y] = k < 2 ? en(o, lados[2] + (lados[3] - lados[2]) * u) : en(lados[0] + (lados[1] - lados[0]) * u, o)
            t += leer(this.L, w, h, limitar(x, 0, w - 1.01), limitar(y, 0, h - 1.01))
          }
          return t / 17
        }
        const nuevos = lados.map((o, k) => {
          const s = k % 2 ? 1 : -1
          let r = { f: 0, o }
          for (let d = 0; d <= margen * 2; d += 0.5) {
            const f = Math.abs(luz(k, o + s * (d + 2)) - luz(k, o + s * (d - 2)))
            if (f > r.f) r = { f, o: o + s * d }
          }
          return r.o
        })
        nuevos.forEach((o, k) => (lados[k] = o))
      }
      mejor = { q: [en(lados[0], lados[2]), en(lados[1], lados[2]), en(lados[1], lados[3]), en(lados[0], lados[3])], area }
    }
    return mejor?.q ?? null
  }

  /** La etiqueta de cartón que asoma por el cuello no es parte de la prenda. */
  private quitarColgante() {
    const { w, h } = this.foto
    const m = this.silueta
    const { L, croma } = this.tela
    const color = [0, 1, 2].map((q) => aByte(this.tela.color[q]))
    const [, tA, tB] = labDeRgb(color[0], color[1], color[2])
    let y0 = h
    let y1 = 0
    let total = 0
    for (let i = 0; i < m.length; i++)
      if (m[i]) {
        const y = (i / w) | 0
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
        total++
      }
    const tope = y0 + (y1 - y0) * 0.22
    const otro = new Uint8Array(m.length)
    for (let i = 0; i < tope * w; i++)
      otro[i] = m[i] && (otroColor(this.L[i], this.A[i], this.B[i], L, tA, tB) > 22 + croma * 0.1 || Math.abs(this.L[i] - L) > 45) ? 1 : 0
    const junto = encoger(engordar(otro, w, h, 5), w, h, 5)
    const { mapa, grupos } = agrupar(junto, w, h)
    let quito = false
    for (const G of grupos) {
      if (G.area < 300 || G.area > total * 0.04 || G.y0 > y0 + (y1 - y0) * 0.1) continue
      // Cuánto del contorno da al piso: un estampado queda rodeado de tela, el cartón se sale.
      let borde = 0
      let piso = 0
      for (let y = G.y0; y <= G.y1; y++)
        for (let x = G.x0; x <= G.x1; x++) {
          const i = y * w + x
          if (mapa[i] !== G.id) continue
          for (const [j, dentro] of [
            [i - 1, x > 0],
            [i + 1, x < w - 1],
            [i - w, y > 0],
            [i + w, y < h - 1],
          ] as [number, boolean][])
            if (dentro && mapa[j] !== G.id) {
              borde++
              if (!m[j]) piso++
            }
        }
      if (piso < borde * 0.45) continue
      for (let y = G.y0; y <= G.y1; y++) for (let x = G.x0; x <= G.x1; x++) if (mapa[y * w + x] === G.id) m[y * w + x] = 0
      quito = true
    }
    if (quito) this.silueta = mayorGrupo(engordar(encoger(m, w, h, 3), w, h, 3), w, h)
  }

  /** La etiqueta de cartón completa. Casi siempre son dos tarjetas, y la blanca apenas se nota sobre tela blanca. */
  private buscarCarton(): Punto[] | null {
    // Primero la pieza más grande: las otras suelen ser lo que el cartón trae impreso.
    const tam = (m: Marca) => (m.x1 - m.x0) * (m.y1 - m.y0)
    const colgantes = this.marcas.filter((m) => m.colgante).sort((a, b) => tam(b) - tam(a))
    for (const m of colgantes) {
      const q = this.cartonDe(m)
      if (q) return q
    }
    return null
  }

  private cartonDe(marca: Marca): Punto[] | null {
    const { w, h } = this.foto
    const an = largo(this.puntos.cuelloI, this.puntos.cuelloD)
    const x0 = limitar(Math.round(marca.x0 - an * 0.6), 0, w - 1)
    const y0 = limitar(Math.round(marca.y0 - an * 0.8), 0, h - 1)
    const W = limitar(Math.round(marca.x1 + an * 0.6), 0, w) - x0
    const H = limitar(Math.round(marca.y1 + an * 0.3), 0, h) - y0
    const canal = (d: Float32Array) => {
      const v = new Float32Array(W * H)
      for (let y = 0; y < H; y++) v.set(d.subarray((y + y0) * w + x0, (y + y0) * w + x0 + W), y * W)
      return desenfocar(v, W, H, 0.8)
    }
    const v: number[] = []
    for (let y = marca.y0; y <= marca.y1; y++) for (let x = marca.x0; x <= marca.x1; x++) if (this.grupos[y * w + x] === marca.id) v.push(this.D[y * w + x])
    const corte = Math.max(24, percentil(v, 75) * 0.45)
    const m = new Uint8Array(W * H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) m[y * W + x] = this.D[(y + y0) * w + x + x0] > corte && this.silueta[(y + y0) * w + x + x0] ? 1 : 0
    const { mapa, grupos } = agrupar(encoger(engordar(m, W, H, 1), W, H, 1), W, H)
    let G: (typeof grupos)[number] | null = null
    let mejor = 0
    for (const g of grupos) {
      let n = 0
      for (let y = Math.max(g.y0, marca.y0 - y0); y <= Math.min(g.y1, marca.y1 - y0); y++)
        for (let x = Math.max(g.x0, marca.x0 - x0); x <= Math.min(g.x1, marca.x1 - x0); x++) if (mapa[y * W + x] === g.id) n++
      if (n > mejor) {
        mejor = n
        G = g
      }
    }
    if (!G) return null
    const orilla: Punto[] = []
    for (let y = G.y0; y <= G.y1; y++)
      for (let x: number = G.x0; x <= G.x1; x++) {
        const i = y * W + x
        if (mapa[i] === G.id && (mapa[i - 1] !== G.id || mapa[i + 1] !== G.id || mapa[i - W] !== G.id || mapa[i + W] !== G.id)) orilla.push([x, y])
      }
    const { lados, c, s } = rectangulo(orilla)
    const [L, A, B] = [canal(this.L), canal(this.A), canal(this.B)]
    const lee = (d: Float32Array, x: number, y: number) => leer(d, W, H, limitar(x, 0, W - 1.01), limitar(y, 0, H - 1.01))
    const anchoC = lados[1] - lados[0]
    const altoC = lados[3] - lados[2]
    if (Math.min(anchoC, altoC) < an * 0.12 || Math.max(anchoC, altoC) > an * 1.6) return null
    // Cada lado es una recta: por dónde pasa, hacia dónde va y hacia dónde queda afuera.
    interface Lado4 {
      p: Punto
      u: Punto
      /** No es el de la tarjeta oscura sino el de la que va encima. */
      otra?: boolean
    }
    const U: Punto = [c, s]
    const V: Punto = [-s, c]
    const en = (p: number, q: number): Punto => [p * c - q * s, p * s + q * c]
    const cruce = (a: Lado4, b: Lado4): Punto => {
      const d = a.u[0] * b.u[1] - a.u[1] * b.u[0]
      const t = ((b.p[0] - a.p[0]) * b.u[1] - (b.p[1] - a.p[1]) * b.u[0]) / d
      return [a.p[0] + a.u[0] * t, a.p[1] + a.u[1] * t]
    }
    const [pm, qm] = [(lados[0] + lados[1]) / 2, (lados[2] + lados[3]) / 2]
    const base: { p: Punto; u: Punto; v: Punto; l: number; d: number }[] = [
      { p: en(pm, lados[2]), u: U, v: [-V[0], -V[1]], l: anchoC, d: altoC },
      { p: en(lados[1], qm), u: V, v: U, l: altoC, d: anchoC },
      { p: en(pm, lados[3]), u: U, v: V, l: anchoC, d: altoC },
      { p: en(lados[0], qm), u: V, v: [-U[0], -U[1]], l: altoC, d: anchoC },
    ]
    const salto = (p: Punto, u: Punto, v: Punto, l: number, desde = -0.4, hasta = 0.4) => {
      const n = 60
      const d: Punto3[] = []
      const t: Punto3 = [0, 0, 0]
      for (let k = 0; k < n; k++) {
        const e = (desde + ((k + 0.5) / n) * (hasta - desde)) * l
        const x: number = p[0] + u[0] * e
        const y: number = p[1] + u[1] * e
        const q = [L, A, B].map((z, j) => (lee(z, x - v[0] * 2, y - v[1] * 2) - lee(z, x + v[0] * 2, y + v[1] * 2)) * (j ? 1.5 : 1)) as Punto3
        d.push(q)
        for (let j = 0; j < 3; j++) t[j] += q[j] / n
      }
      const fuerza = Math.hypot(...t)
      const igual = d.filter((q) => (q[0] * t[0] + q[1] * t[1] + q[2] * t[2]) / Math.max(fuerza, 1e-6) > fuerza * 0.3).length / n
      return { fuerza, igual }
    }
    // Por fuera de la prenda no hay cartón que buscar.
    const prenda = encoger(this.silueta, w, h, 4)
    const cabe = (p: Punto, u: Punto, l: number) =>
      [-0.4, -0.2, 0, 0.2, 0.4].every((t) => prenda[(Math.round(p[1] + u[1] * t * l) + y0) * w + Math.round(p[0] + u[0] * t * l) + x0])
    const rectas = base.map(({ p, u, v, l, d }): Lado4 => {
      const buscar = (o0: number, o1: number) => {
        let r = { f: 0, igual: 0, p, u, o: 0 }
        for (let o = o0; o <= o1; o++)
          for (let g = -9; g <= 9; g++) {
            const [cg, sg] = [Math.cos((g * Math.PI) / 180), Math.sin((g * Math.PI) / 180)]
            const u2: Punto = [u[0] * cg - u[1] * sg, u[0] * sg + u[1] * cg]
            const v2: Punto = [v[0] * cg - v[1] * sg, v[0] * sg + v[1] * cg]
            const p2: Punto = [p[0] + v[0] * o, p[1] + v[1] * o]
            if (!cabe(p2, u2, l)) continue
            const q = salto(p2, u2, v2, l)
            if (q.fuerza * q.igual > r.f) r = { f: q.fuerza * q.igual, igual: q.igual, p: p2, u: u2, o }
          }
        return r
      }
      const cerca = buscar(-4, 4)
      const lejos = cerca.f > 14 && cerca.igual > 0.8 ? cerca : buscar(0, Math.round(d * 0.4))
      return lejos.f > 1.6 && lejos.igual > 0.7 ? { p: lejos.p, u: lejos.u, otra: lejos !== cerca } : { p, u, otra: false }
    })
    // La tarjeta de adelante es más corta que la de atrás: se afina su recta sin contar la punta de abajo.
    rectas.forEach((a, k) => {
      const { v, l } = base[k]
      if (!a.otra || Math.abs(v[0]) < Math.abs(v[1])) return
      const abajo = Math.sign(a.u[1])
      const [desde, hasta] = abajo > 0 ? [-0.42, 0.18] : [-0.18, 0.42]
      const ini = { ...a }
      let f = 0
      for (let o = -4; o <= 4; o += 0.5)
        for (let g = -5; g <= 5; g += 0.5) {
          const [cg, sg] = [Math.cos((g * Math.PI) / 180), Math.sin((g * Math.PI) / 180)]
          const u2: Punto = [ini.u[0] * cg - ini.u[1] * sg, ini.u[0] * sg + ini.u[1] * cg]
          const v2: Punto = [v[0] * cg - v[1] * sg, v[0] * sg + v[1] * cg]
          const p2: Punto = [ini.p[0] + v[0] * o, ini.p[1] + v[1] * o]
          const z = salto(p2, u2, v2, l, desde, hasta)
          if (z.fuerza * z.igual > f) {
            f = z.fuerza * z.igual
            a.p = p2
            a.u = u2
          }
        }
    })
    const q: Punto[] = []
    rectas.forEach((a, k) => {
      const antes = (k + 3) % 4
      const b = rectas[antes]
      const e = cruce(b, a)
      if (a.otra === b.otra) return void q.push(e)
      // Dos tarjetas abiertas en abanico: la de adelante termina antes de esta esquina y se ve la de atrás.
      const [corta, { l, p: p0, u: u0 }] = a.otra ? [a, base[k]] : [b, base[antes]]
      // La de adelante termina donde empieza a verse la oscura, mirando desde el lado de esta esquina.
      const lado = a.otra ? antes : k
      const { p: pb, l: lb, v: vb } = base[lado]
      const ub = rectas[lado].u
      const pie: Punto[] = []
      for (let t = -0.4; t <= 0.4; t += 0.02) {
        const [x, y] = [pb[0] + ub[0] * t * lb, pb[1] + ub[1] * t * lb]
        let d = 2
        while (d < l * 0.5 && mapa[Math.round(y - vb[1] * d) * W + Math.round(x - vb[0] * d)] === G.id) d++
        if (d > 4 && d < l * 0.5) pie.push([x - vb[0] * d, y - vb[1] * d])
      }
      if (pie.length < 20) return void q.push(e)
      const n = Math.floor(pie.length / 3)
      const medio = (z: Punto[]): Punto => [percentil(z.map((c) => c[0]), 50), percentil(z.map((c) => c[1]), 50)]
      const [m1, m2] = [medio(pie.slice(0, n)), medio(pie.slice(-n))]
      const filo: Lado4 = { p: m1, u: [(m2[0] - m1[0]) / largo(m1, m2), (m2[1] - m1[1]) / largo(m1, m2)] }
      const p = cruce(corta, filo)
      const fin = cruce({ p: p0, u: u0 }, a.otra ? b : a)
      const rincon = cruce({ p: p0, u: u0 }, filo)
      if (largo(fin, e) < 14 || Math.max(largo(p, e), largo(rincon, e)) > l * 0.5) return void q.push(e)
      q.push(...(a.otra ? [fin, rincon, p] : [p, rincon, fin]))
    })
    // Sin esquinas repetidas, que estorban al arrastrarlas.
    return q.filter((p, k) => largo(p, q[(k + 1) % q.length]) > 6).map(([x, y]) => [limitar(x + x0, 0, w - 1), limitar(y + y0, 0, h - 1)])
  }

  private buscarMarcas() {
    const { w, h } = this.foto
    const n = w * h
    const clara = !this.telaOscura
    const P = this.puntos
    const s = encoger(this.silueta, w, h, 11)
    const g = mediana(this.L, s)
    const ga = mediana(this.A, s)
    const gb = mediana(this.B, s)
    // Lo que con seguridad es tela.
    let w0: Uint8Array = new Uint8Array(n)
    for (let i = 0; i < n; i++)
      w0[i] = s[i] && Math.abs(this.L[i] - g) < (clara ? 13 : 7) && otroColor(this.L[i], this.A[i], this.B[i], g, ga, gb) < 7 ? 1 : 0
    w0 = encoger(engordar(encoger(w0, w, h, 2), w, h, 2), w, h, 2)
    const [FL, FA, FB] = rellenar([this.L, this.A, this.B], w0, w, h)
    const D = new Float32Array(n)
    const DL = new Float32Array(n)
    const DC = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      DL[i] = Math.abs(this.L[i] - FL[i])
      DC[i] = otroColor(this.L[i], this.A[i], this.B[i], FL[i], FA[i], FB[i])
      D[i] = DL[i] + 1.3 * DC[i]
    }
    this.D = D
    // En una tela viva, si cambia la luz pero no el color, es una arruga: así no se pega al dibujo.
    const viva = clara ? limitar((this.tela.croma - 16) / 24, 0, 1) : 0
    const M = viva ? Float32Array.from(D, (d, i) => d - 0.8 * viva * DL[i] * (1 - suave(DC[i], 6, 13)) * (1 - suave(DL[i] / (FL[i] + 16), 0.32, 0.5))) : D
    // La nuca y la capucha no son estampado.
    const c = media(P.cuelloI, P.cuelloD)
    const bajo = media(P.bajoI, P.bajoD)
    const an = largo(P.cuelloI, P.cuelloD)
    const alto = largo(c, bajo)
    const frente = this.lado === 'frente'
    const buzo = this.prenda !== 'camiseta'
    const ry = buzo ? (frente ? an * 0.45 : 0) : frente ? an * 0.86 : an * 0.3
    const z = new Uint8Array(n)
    const nuca = (x: number, y: number) => ((x - c[0]) / (an * 0.62)) ** 2 + ((y - c[1]) / (ry || 1)) ** 2
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        if (!s[i]) continue
        const e = ry ? nuca(x, y) : 9
        if (e < 1 || (buzo && y < c[1] + alto * (frente ? 0 : 0.06))) continue
        z[i] = 1
      }
    const fuerte = clara ? 30 : 13
    const debil = clara ? 13 : 6
    // En las telas vivas la cámara corre un poco el tono de la sombra.
    const hondo = 36 * (1 + viva * Math.max(0, (this.tela.L + 16) / 63 - 1))
    const vivo = clara ? limitar(this.tela.croma - 16, 0, 60) * 0.1 : 0
    let deb: Uint8Array = new Uint8Array(n)
    for (let i = 0; i < n; i++) deb[i] = z[i] && M[i] > debil ? 1 : 0
    deb = encoger(engordar(deb, w, h, 2), w, h, 2)
    const { mapa, grupos } = agrupar(deb, w, h)
    const adentro = encoger(this.silueta, w, h, 34)
    const axI = P.axilaI[0]
    const axD = P.axilaD[0]
    this.marcas = []
    for (const G of grupos) {
      if (G.area < 40) continue
      const vl: number[] = []
      const vc: number[] = []
      let max = 0
      let mucho = 0
      let orilla = 0
      let sx = 0
      for (let y = G.y0; y <= G.y1; y++)
        for (let x = G.x0; x <= G.x1; x++) {
          const i = y * w + x
          if (mapa[i] !== G.id) continue
          if (M[i] > max) max = M[i]
          if (M[i] > fuerte) mucho++
          orilla += 1 - adentro[i]
          sx += x
          if (vl.length < 30000) {
            vl.push(DL[i])
            vc.push(DC[i])
          }
        }
      if (max < fuerte) continue
      const pl = percentil(vl, 90)
      const pc = percentil(vc, 85)
      const cxg = sx / G.area
      const costado = !buzo && (cxg < axI + 25 || cxg > axD - 25)
      // Una sombra es suave y del color de la tela; un estampado es muy oscuro o de otro color.
      let ok = clara
        ? orilla / G.area < 0.15 && !costado
          ? pl > hondo || pc > 9 + vivo
          : pc > 14 + vivo
        : pl > 16 || pc > 12
      ok = ok && max > fuerte * 1.25 && mucho > 0.12 * G.area
      // En el pliegue de la axila nunca hay estampado: es sombra, o el piso que se asoma.
      const cyg = (G.y0 + G.y1) / 2
      const cerquita = 0.12 * (axD - axI)
      if (!buzo && G.x1 - G.x0 < cerquita && [P.axilaI, P.axilaD].some((p) => Math.hypot(p[0] - cxg, p[1] - cyg) < cerquita * 1.35)) ok = false
      // Cierre y cordones: tiras largas y angostas en el centro.
      const gw = G.x1 - G.x0 + 1
      const gh = G.y1 - G.y0 + 1
      if (buzo && frente && gh > gw * 3 && Math.abs(cxg - (c[0] + bajo[0]) / 2) < an * 0.4) ok = false
      // Lo que baja del cuello hacia un lado es la etiqueta de cartón: un estampado no cruza la costura.
      let toca = 0
      if (!buzo && frente && gw < an && gh < an)
        for (let y = G.y0; y <= G.y1; y++)
          for (let x = G.x0; x <= G.x1; x++) if (mapa[y * w + x] === G.id && nuca(x, y) < 1.06) toca++
      const seNota = ok || (max > fuerte * 1.25 && percentil(vl, 50) > 32)
      const colgante = seNota && toca > an * 0.03 && Math.abs(cxg - c[0]) > an * 0.22
      this.marcas.push({ id: G.id, x0: G.x0, y0: G.y0, x1: G.x1, y1: G.y1, activa: ok && !colgante, ...(colgante ? { colgante } : null) })
    }
    this.grupos = mapa
    // Guiones, puntos y letras pequeñas: cuentan si quedan pegados a un estampado.
    const chico = new Uint8Array(n)
    for (let i = 0; i < n; i++) chico[i] = z[i] && M[i] > (clara ? 16 : 9) ? 1 : 0
    const m2 = agrupar(chico, w, h)
    const sirve = new Uint8Array(m2.grupos.length + 1)
    for (const G of m2.grupos) {
      if (G.area <= 6 || G.area >= 900) continue
      let max = 0
      for (let y = G.y0; y <= G.y1; y++)
        for (let x = G.x0; x <= G.x1; x++) if (m2.mapa[y * w + x] === G.id) max = Math.max(max, M[y * w + x])
      if (max > (clara ? 30 : 11)) sirve[G.id] = 2
      else if (clara && max > 20 && G.area > 12) sirve[G.id] = 1
    }
    this.menores = { mapa: m2.mapa, sirve }
    this.capa = null
  }

  /** Trazos finos y bien marcados dentro de un recuadro: letras y logos, no arrugas ni costuras. */
  private letras(x0: number, y0: number, W: number, H: number): Uint8Array {
    const { w } = this.foto
    const an = largo(this.puntos.cuelloI, this.puntos.cuelloD)
    const g = new Float32Array(W * H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = this.L[(y + y0) * w + x + x0]
    const clara = !this.telaOscura
    // En tela clara las arrugas hacen sombra: solo cuentan los trazos delgados.
    const f = desenfocar(cerrar(g, W, H, limitar(Math.round((an / 200) * (clara ? 3 : 6)), 2, 8), clara), W, H, 3)
    const m = Uint8Array.from(g, (v, i) => ((clara ? f[i] - v : v - f[i]) > (clara ? 17 : 20) ? 1 : 0))
    const { mapa, grupos } = agrupar(m, W, H)
    const quita = new Set(grupos.filter((G) => G.x0 < 2 || G.x1 > W - 3 || G.y0 < 2 || G.x1 - G.x0 > an * 0.45).map((G) => G.id))
    for (let i = 0; i < m.length; i++) if (m[i] && quita.has(mapa[i])) m[i] = 0
    return m
  }

  /** Hasta dónde llegan los renglones completos: el último puede estar medio tapado por el borde del cuello. */
  private renglonEntero(m: Uint8Array, W: number, x0: number, y0: number, piezas: { x0: number; y0: number; x1: number; y1: number }[]): number {
    const { w, h } = this.foto
    const filas = piezas.slice().sort((a, b) => a.y0 - b.y0)
    const renglones: { y0: number; y1: number; piezas: typeof piezas }[] = []
    for (const p of filas) {
      const u = renglones[renglones.length - 1]
      if (u && p.y0 <= u.y1) {
        u.y1 = Math.max(u.y1, p.y1)
        u.piezas.push(p)
      } else renglones.push({ y0: p.y0, y1: p.y1, piezas: [p] })
    }
    const ultimo = renglones[renglones.length - 1]
    if (!ultimo) return 0
    // Debajo de una letra tapada está el borde del cuello, que tiene otra luz que la tela de adentro.
    let n = 0
    let dif = 0
    for (const p of ultimo.piezas)
      for (let x = p.x0; x <= p.x1; x++) {
        let y = p.y1
        while (y >= p.y0 && !m[y * W + x]) y--
        if (y < p.y0) continue
        const L = (v: number) => this.L[limitar(v + y0, 0, h - 1) * w + x + x0]
        n++
        dif += (L(y + 4) + L(y + 5) + L(y + 6)) / 3 - (L(ultimo.y0 - 4) + L(ultimo.y0 - 5)) / 2
      }
    if (Math.abs(dif) < n * 3.5) return ultimo.y1 + 4
    return renglones.length > 1 ? Math.min(renglones[renglones.length - 2].y1 + 4, ultimo.y0 - 2) : 0
  }

  /** La marca y la talla: varias letras juntas en el centro de la nuca. */
  private buscarEtiqueta(): Recuadro | null {
    const { w, h } = this.foto
    const P = this.puntos
    const c = media(P.cuelloI, P.cuelloD)
    const an = largo(P.cuelloI, P.cuelloD)
    const x0 = limitar(Math.round(c[0] - an * 0.36), 0, w - 1)
    const y0 = limitar(Math.round(c[1] - an * 0.05), 0, h - 1)
    const W = limitar(Math.round(an * 0.72), 0, w - x0)
    const H = limitar(Math.round(an * 0.72), 0, h - y0)
    if (W < 60 || H < 60) return null
    const m = this.letras(x0, y0, W, H)
    const piezas = agrupar(m, W, H).grupos.filter((G) => G.area >= 4)
    const { grupos } = agrupar(engordar(m, W, H, 6), W, H)
    let mejor: Recuadro | null = null
    let puntos = 0
    for (const G of grupos) {
      const dentro = piezas.filter((q) => q.x0 >= G.x0 && q.x1 <= G.x1 && q.y0 >= G.y0 && q.y1 <= G.y1)
      const n = dentro.reduce((t, q) => t + q.area, 0)
      const gw = G.x1 - G.x0 - 11
      const gh = G.y1 - G.y0 - 11
      if (n < an * 0.5 || n < gw * gh * 0.1) continue
      if (dentro.length < 3 || gw < an * 0.12 || gw > an * 0.55 || gh > an * 0.45 || n <= puntos) continue
      if (Math.abs((G.x0 + G.x1) / 2 + x0 - c[0]) > an * 0.16) continue
      const abajo = this.renglonEntero(m, W, x0, y0, dentro)
      if (abajo < G.y0 + 10) continue
      puntos = n
      mejor = [G.x0 + 2 + x0, G.y0 + 2 + y0, G.x1 - 2 + x0, Math.min(G.y1 - 2, abajo) + y0]
    }
    return mejor
  }

  /** Qué parte se tocó en la foto original (para quitarla o recuperarla). */
  tocar(x: number, y: number): boolean {
    let r: Marca | undefined
    let d = 40
    for (const m of this.marcas) {
      // Primero lo más pequeño que esté debajo del dedo.
      const fx = Math.max(m.x0 - x, 0, x - m.x1)
      const fy = Math.max(m.y0 - y, 0, y - m.y1)
      const t = Math.hypot(fx, fy) + Math.sqrt((m.x1 - m.x0) * (m.y1 - m.y0)) * 0.02
      if (t < d) {
        d = t
        r = m
      }
    }
    if (!r) return false
    r.activa = !r.activa
    r.aMano = true
    this.capa = null
    this.arrugas = null
    return true
  }

  private separar() {
    if (this.capa) return this.capa
    const { w, h, px } = this.foto
    const n = w * h
    const clara = !this.telaOscura
    const activa = new Uint8Array(this.marcas.reduce((t, m) => Math.max(t, m.id), 0) + 1)
    for (const m of this.marcas) if (m.activa) activa[m.id] = 1
    const marca = new Uint8Array(n)
    for (let i = 0; i < n; i++) marca[i] = activa[this.grupos[i]] ?? 0
    const cerca = engordar(marca, w, h, 28)
    const toca = new Uint8Array(this.menores.sirve.length)
    for (let i = 0; i < n; i++) if (cerca[i] && this.menores.mapa[i]) toca[this.menores.mapa[i]] = 1
    // Lo que se quitó a mano no vuelve a entrar por ser pequeño.
    const fuera = new Uint8Array(this.marcas.reduce((t, m) => Math.max(t, m.id), 0) + 1)
    for (const m of this.marcas) if ((m.aMano || m.colgante) && !m.activa) fuera[m.id] = 1
    for (let i = 0; i < n; i++) if (fuera[this.grupos[i]]) toca[this.menores.mapa[i]] = 0
    for (let i = 0; i < n; i++) {
      const k = this.menores.mapa[i]
      if (k && toca[k] && this.menores.sirve[k] === 2) marca[i] = 1
    }
    if (clara) {
      // Un bloque de texto va completo: si unas letras están, los renglones pegados también.
      const { sirve, mapa: chicas } = this.menores
      const letra = Uint8Array.from(chicas, (k, i) => (sirve[k] && !fuera[this.grupos[i]] ? 1 : 0))
      const bloques = agrupar(engordar(letra, w, h, 7), w, h)
      const va = new Uint8Array(bloques.grupos.length + 1)
      for (let i = 0; i < n; i++) if (letra[i] && marca[i] && sirve[chicas[i]] === 2) va[bloques.mapa[i]] = 1
      for (let i = 0; i < n; i++) if (letra[i] && va[bloques.mapa[i]]) marca[i] = 1
    }
    if (clara && this.tela.croma > 16) {
      // Lo que queda encerrado por el dibujo y no es tela lisa también es dibujo (una ventana, una sombra pintada).
      const [x0, y0, W, H] = recuadroDe(marca, w, h, 8)
      const parte = new Uint8Array(W * H)
      for (let y = 0; y < H; y++) parte.set(marca.subarray((y + y0) * w + x0, (y + y0) * w + x0 + W), y * W)
      const lleno = sinHuecos(encoger(engordar(parte, W, H, 4), W, H, 4), W, H)
      for (let k = 0; k < lleno.length; k++) {
        const i = (((k / W) | 0) + y0) * w + (k % W) + x0
        if (lleno[k] && this.D[i] > 13 && !fuera[this.grupos[i]]) marca[i] = 1
      }
    }
    // Debajo del cartón (y en su sombra) no hay estampado.
    const carton = this.tapado ? engordar(dentroDe(this.tapado, w, h), w, h, 14) : null
    if (carton) for (let i = 0; i < n; i++) if (carton[i]) marca[i] = 0
    const orilla = encoger(this.silueta, w, h, 5)
    const m3 = engordar(marca, w, h, 3)
    for (let i = 0; i < n; i++) m3[i] = m3[i] && orilla[i] ? 1 : 0

    const borde = desenfocar(Float32Array.from(m3), w, h, 1.3)
    const D = desenfocar(this.D, w, h, 0.7)
    const a = new Float32Array(n)
    const [d0, d1] = clara ? [7, 18] : [4, 11]
    // En la manga clara el logo queda pegado al doblez: ahí la sombra no cuenta como estampado.
    const mangas = clara && this.prenda === 'camiseta'
    const [mI, mD] = [this.puntos.axilaI[0], this.puntos.axilaD[0]]
    for (let i = 0; i < n; i++) {
      if (borde[i] <= 0.002) continue
      const x = i % w
      a[i] = borde[i] * (mangas && (x < mI || x > mD) ? suave(D[i], 24, 38) : suave(D[i], d0, d1))
    }
    if (clara) this.fotosEstampadas(m3, a)

    const ancha = engordar(m3, w, h, 4)
    const s = encoger(this.silueta, w, h, 11)
    const tela = new Uint8Array(n)
    const quitado = Uint8Array.from(this.grupos, (g, i) => (fuera[g] || carton?.[i] ? 1 : 0))
    const lejos = carton || fuera.some((v) => v) ? engordar(quitado, w, h, 12) : quitado
    for (let i = 0; i < n; i++) tela[i] = s[i] && !ancha[i] && !lejos[i] ? 1 : 0
    const lin = [0, 1, 2].map((q) => {
      const v = new Float32Array(n)
      for (let i = 0; i < n; i++) v[i] = LINEAL[px[i * 4 + q]]
      return v
    })
    const relativo = this.tela.L > 68 && this.tela.croma < 16
    if (relativo) {
      // Color frente a la tela de al lado: así desaparecen la sombra y el tinte de la foto.
      const F = rellenar(lin, tela, w, h)
      lin.forEach((v, q) => {
        for (let i = 0; i < n; i++) v[i] = a[i] > 0 ? limitar(v[i] / Math.max(F[q][i], 1e-3), 0, 1.25) : 1
      })
    }
    this.capa = { a, c: lin, relativo, tela, cuadros: this.buscarCuadros(m3), plancha: this.planchar(a, lin) }
    return this.capa
  }

  /**
   * Las arrugas del piso también quedan sobre el estampado. Son cambios de luz
   * suaves: se alisan sin tocar los bordes de las letras ni del dibujo.
   */
  private planchar(a: Float32Array, c: Float32Array[]): Float32Array {
    const { w, h } = this.foto
    const n = w * h
    const y = new Float32Array(n)
    const yy = new Float32Array(n)
    const p = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      if (a[i] < 0.3) continue
      const v = Math.sqrt(Math.max((c[0][i] + c[1][i] + c[2][i]) / 3, 0))
      p[i] = a[i]
      y[i] = v * a[i]
      yy[i] = v * v * a[i]
    }
    // Los promedios se sacan a mitad de tamaño: se ve igual y tarda mucho menos.
    const chico = (d: Float32Array) => {
      const m = reducir(d, w, h, 2)
      return desenfocar(m.d, m.w, m.h, 2.5)
    }
    const W = Math.floor(w / 2)
    const H = Math.floor(h / 2)
    const [P, Y, YY] = [chico(p), chico(y), chico(yy)]
    const A = new Float32Array(P.length)
    const B = new Float32Array(P.length)
    for (let i = 0; i < P.length; i++) {
      if (P[i] < 1e-3) continue
      const m = Y[i] / P[i]
      const s = Math.max(YY[i] / P[i] - m * m, 0)
      A[i] = (s / (s + 0.0018)) * P[i]
      B[i] = m * P[i] - A[i] * m
    }
    const [A2, B2, P2] = [A, B, P].map((d) => ampliar({ w: W, h: H, d: desenfocar(d, W, H, 2.5) }, w, h))
    const k = new Float32Array(n).fill(1)
    for (let i = 0; i < n; i++) {
      if (!p[i] || P2[i] < 1e-3) continue
      const v = y[i] / p[i]
      const l = (A2[i] * v + B2[i]) / P2[i]
      k[i] = limitar((l * l + 0.004) / (v * v + 0.004), 0.6, 1.6)
    }
    return k
  }

  /** Estampados que son un rectángulo: si la prenda quedó torcida en el piso, aquí se enderezan. */
  private buscarCuadros(m: Uint8Array): Cuadro[] {
    const { w, h } = this.foto
    const { grupos, mapa } = agrupar(encoger(engordar(m, w, h, 12), w, h, 12), w, h)
    const salida: Cuadro[] = []
    const tela = this.tela.color.map(aByte)
    const [tL, tA, tB] = labDeRgb(tela[0], tela[1], tela[2])
    const viva = this.tela.croma > 16
    for (const G of grupos) {
      if (G.area < 15000) continue
      const e: { p: Punto; v: number }[] = [0, 1, 2, 3].map(() => ({ p: [0, 0], v: -Infinity }))
      let area = 0
      for (let y = G.y0; y <= G.y1; y++) {
        let a = -1
        let b = -1
        for (let x = G.x0; x <= G.x1; x++)
          if (mapa[y * w + x] === G.id) {
            if (a < 0) a = x
            b = x
          }
        if (a < 0) continue
        area += b - a + 1
        for (const x of [a, b])
          [-x - y, x - y, x + y, y - x].forEach((v, k) => {
            if (v > e[k].v) e[k] = { p: [x, y], v }
          })
      }
      const [A, B, C, D] = e.map((q) => q.p)
      const real = Math.abs((A[0] - C[0]) * (B[1] - D[1]) - (B[0] - D[0]) * (A[1] - C[1])) / 2
      const giro = Math.max(Math.abs(B[1] - A[1]) / largo(A, B), Math.abs(C[1] - D[1]) / largo(C, D), Math.abs(D[0] - A[0]) / largo(A, D), Math.abs(C[0] - B[0]) / largo(B, C))
      const t = area / Math.max(real, 1)
      // Una foto tiene tinta a lo largo de sus cuatro lados; un dibujo suelto deja ver la tela y no se toca.
      let flojo = 1
      let lleno = 0
      for (let k = 0; k < 4; k++) {
        const [p, q, c] = [e[k].p, e[(k + 1) % 4].p, [(A[0] + C[0]) / 2, (A[1] + C[1]) / 2]]
        let n = 0
        let con = 0
        for (let j = 0.03; j < 0.97; j += 0.01) {
          const x = Math.round((p[0] + (q[0] - p[0]) * j) * 0.96 + c[0] * 0.04)
          const y = Math.round((p[1] + (q[1] - p[1]) * j) * 0.96 + c[1] * 0.04)
          const i = y * w + x
          n++
          // En una tela viva, una sombra se aleja mucho del color sin ser tinta.
          const dif = Math.max(...tela.map((v, z) => Math.abs(this.foto.px[i * 4 + z] - v)))
          if (viva ? otroColor(this.L[i], this.A[i], this.B[i], tL, tA, tB) > 9 || Math.abs(this.L[i] - tL) > 36 : dif > 28) con++
        }
        flojo = Math.min(flojo, con / n)
        lleno += con / n / 4
      }
      if (t > 0.93 && t < 1.09 && giro < 0.12 && lleno > 0.72 && flojo > 0.54) salida.push({ esquinas: [A, B, C, D] })
    }
    return salida
  }

  /**
   * Pliegues de la prenda real: cuánto más clara u oscura es la tela que la de
   * alrededor. A mitad de tamaño, y en cero donde no se puede medir.
   */
  private medirPliegues(): Mapa {
    if (this.arrugas) return this.arrugas
    const { w, h, px } = this.foto
    const { tela } = this.separar()
    const n = w * h
    const v = new Float32Array(n)
    for (let i = 0; i < n; i++) if (tela[i]) v[i] = (LINEAL[px[i * 4]] + LINEAL[px[i * 4 + 1]] + LINEAL[px[i * 4 + 2]]) / 3
    const y = reducir(v, w, h, 2)
    const p = reducir(Float32Array.from(tela), w, h, 2)
    const [W, H] = [p.w, p.h]
    const oscura = this.telaOscura
    const fino = oscura ? 2.2 : 1.1
    const [y1, p1] = [desenfocar(y.d, W, H, fino), desenfocar(p.d, W, H, fino)]
    const ancho = (d: Float32Array) => {
      const m = reducir(d, W, H, 4)
      return ampliar({ w: m.w, h: m.h, d: desenfocar(m.d, m.w, m.h, 5.5) }, W, H)
    }
    const [y2, p2] = [ancho(y.d), ancho(p.d)]
    const centro = reducir(Float32Array.from(encoger(this.silueta, w, h, 40)), w, h, 2)
    const q4 = reducir(centro.d, W, H, 4)
    const dentro = ampliar({ w: q4.w, h: q4.h, d: desenfocar(q4.d, q4.w, q4.h, 1.75) }, W, H)
    const P = this.puntos
    const c = media(P.cuelloI, P.cuelloD)
    const an = largo(P.cuelloI, P.cuelloD)
    const ry = an * (this.lado === 'frente' ? 1.05 : 0.45)
    const base = this.tela.color.reduce((t, q) => t + q, 0) / 3
    const tope = oscura ? 0.55 : 0.2
    const d = new Float32Array(W * H)
    for (let i = 0; i < d.length; i++) {
      const s = dentro[i] * suave(p1[i], 0.25, 0.8)
      if (s < 0.01) continue
      const e = Math.log((y1[i] / p1[i] + base * 0.3) / (y2[i] / Math.max(p2[i], 1e-3) + base * 0.3))
      const X = (i % W) * 2
      const Y = ((i / W) | 0) * 2
      const cuello = Math.hypot((X - c[0]) / (an * 0.78), (Y - c[1]) / ry)
      d[i] = tope * Math.tanh(e / tope) * s * suave(cuello, 0.95, 1.3)
    }
    this.arrugas = { w: W, h: H, d }
    return this.arrugas
  }

  /** Dentro de una foto estampada todo es estampado, también lo claro. */
  private fotosEstampadas(m: Uint8Array, a: Float32Array) {
    const { w, h } = this.foto
    const { mapa, grupos } = agrupar(m, w, h)
    const p = 20
    for (const G of grupos) {
      const gw = G.x1 - G.x0 + 1
      const gh = G.y1 - G.y0 + 1
      if (G.area < 15000 || G.area / (gw * gh) < 0.85) continue
      const W = gw + 2 * p
      const H = gh + 2 * p
      let t: Uint8Array = new Uint8Array(W * H)
      for (let y = 0; y < gh; y++)
        for (let x = 0; x < gw; x++) if (mapa[(y + G.y0) * w + x + G.x0] === G.id) t[(y + p) * W + x + p] = 1
      t = sinHuecos(encoger(engordar(t, W, H, 12), W, H, 12), W, H)
      const b = desenfocar(Float32Array.from(encoger(t, W, H, 4)), W, H, 1)
      for (let y = 0; y < gh; y++)
        for (let x = 0; x < gw; x++) {
          const i = (y + G.y0) * w + x + G.x0
          a[i] = Math.max(a[i], b[(y + p) * W + x + p])
        }
    }
  }

  /* ---------- 3. armar la foto ---------- */

  /** Color final de la tela en luz lineal, o null para dejar el negro del molde. */
  colorTela(aj: Ajustes): [number, number, number] | null {
    const luz = Math.pow(2, aj.claridad * 0.9)
    const por = (c: [number, number, number]) => c.map((v) => limitar(v * luz, 0.0008, 0.86)) as [number, number, number]
    const negro = () => (aj.claridad ? por([0.0045, 0.0045, 0.0045]) : null)
    if (aj.color === 'blanco') return por([0.7, 0.7, 0.7])
    if (aj.color === 'negro') return negro()
    if (Array.isArray(aj.color)) return por(aj.color.map((v) => LINEAL[limitar(Math.round(v), 0, 255)]) as [number, number, number])
    if (aj.hoja) {
      const h = aj.hoja
      const c = this.tela.color.map((v, i) => (v / Math.max(LINEAL[Math.round(h[i])], 0.02)) * 0.8) as [number, number, number]
      const max = Math.max(...c)
      if (max > 0.5 && Math.min(...c) / max > 0.93) return por([0.7, 0.7, 0.7])
      return max < 0.012 ? negro() : por(c)
    }
    const g = aj.tapete && this.tela.piso ? this.tela.piso : [1, 1, 1]
    const c = this.tela.color.map((v, i) => v * g[i]) as [number, number, number]
    const max = Math.max(...c)
    const min = Math.min(...c)
    const color = (max - min) / Math.max(max, 1e-4)
    if (this.tela.L > 64 && color < 0.075) return por([0.7, 0.7, 0.7])
    if (this.tela.L > 64) return por(c.map((v) => (v / max) * 0.735) as [number, number, number])
    if (this.tela.L < 16 && this.tela.croma < 6) return negro()
    // Una tela viva no necesita más luz: se vería fluorescente.
    return por(c.map((v) => v * (1.1 - 0.14 * suave(this.tela.croma, 20, 50))) as [number, number, number])
  }

  /** `color`: el de `colorTela`, propio o el de la otra cara de la misma prenda. */
  armar(mo: MoldeListo, aj: Ajustes, color = this.colorTela(aj)): Uint8ClampedArray {
    const W = ANCHO
    const H = ALTO
    const N = W * H
    const M = mo.molde
    const P1 = this.puntos
    const carton = aj.carton === 'auto' ? this.carton : aj.carton
    const tapa = carton ?? this.carton
    if (String(tapa) !== String(this.tapado)) {
      this.tapado = tapa
      this.capa = null
      this.arrugas = null
    }
    const { px, sil, P2 } = this.acomodarMolde(mo)
    /** Cuánto se aleja la tela del blanco del molde. */
    let oscuro = 0
    const R = [new Float32Array(N), new Float32Array(N), new Float32Array(N)]

    /** Luz del molde en cada punto: 1 es la tela plana. */
    const luz = new Float32Array(N).fill(1)

    // La tela: color de la prenda con la luz y las sombras del molde.
    if (M.clara) {
      const c = color ?? [0.0045, 0.0045, 0.0045]
      const y = new Float32Array(N)
      for (let i = 0; i < N; i++) y[i] = (LINEAL[px[i * 4]] + LINEAL[px[i * 4 + 1]] + LINEAL[px[i * 4 + 2]]) / 3
      const m = mediana(y, Uint8Array.from(sil, (v) => (v > 250 ? 1 : 0)))
      oscuro = limitar((78 - labDeRgb(aByte(c[0]), aByte(c[1]), aByte(c[2]))[0]) / 28, 0, 1)
      // La tela blanca se alumbra a sí misma; una de color tiene sombras más hondas y se apaga hacia el borde.
      if (oscuro) bordeLimpio(sil, W, H)
      const orilla = oscuro ? difuso(Float32Array.from(sil, (v) => v / 255), W, H, 9) : null
      const pelusa = (0.008 * oscuro * (c[0] + c[1] + c[2])) / 3
      for (let i = 0; i < N; i++) {
        if (!sil[i]) continue
        let s = Math.pow(y[i] / m, 1.12)
        if (s > 1) s = 1 + 0.85 * (s - 1)
        luz[i] = s
        if (oscuro) s = Math.pow(s, 1 + 0.45 * oscuro) * (1 - 0.5 * oscuro * (1 - limitar(orilla![i], 0.5, 1)))
        for (let q = 0; q < 3; q++) R[q][i] = s * c[q] + pelusa * s * s
      }
    } else if (!color) {
      for (let i = 0; i < N; i++) if (sil[i]) for (let q = 0; q < 3; q++) R[q][i] = LINEAL[px[i * 4 + q]]
    } else {
      const [L, a, b] = labDeRgb(aByte(color[0]), aByte(color[1]), aByte(color[2]))
      const k = 1 + 0.9 * limitar((L - 7) / 40, 0, 1)
      const l = new Float32Array(N)
      for (let i = 0; i < N; i++) l[i] = labDeRgb(px[i * 4], px[i * 4 + 1], px[i * 4 + 2])[0]
      const lisa = L > 14 ? desenfocar(l, W, H, 0.8) : l
      for (let i = 0; i < N; i++) {
        if (!sil[i]) continue
        const v = linealDeLab(Math.max(0, L + (lisa[i] - M.L) * k), a, b)
        for (let q = 0; q < 3; q++) R[q][i] = v[q]
      }
    }

    if (!M.clara) {
      // Sobre tela negra el estampado también recibe un poco de esa luz.
      const y = new Float32Array(N)
      for (let i = 0; i < N; i++) y[i] = sil[i] ? R[0][i] + R[1][i] + R[2][i] : 0
      const m = Math.max(mediana(y, Uint8Array.from(sil, (v) => (v > 250 ? 1 : 0))), 1e-4)
      const b = desenfocar(y, W, H, 5)
      for (let i = 0; i < N; i++) luz[i] = limitar(Math.pow(Math.max(b[i] / m, 0.05), 0.22), 0.8, 1.12)
    }

    // El estampado: se gira y se agranda parejo, nunca se estira.
    const n1 = media(P1.cuelloI, P1.cuelloD)
    const n2 = media(P2.cuelloI, P2.cuelloD)
    const h1 = media(P1.bajoI, P1.bajoD)
    const h2 = media(P2.bajoI, P2.bajoD)
    const esc = Math.sqrt((largo(h2, n2) / largo(h1, n1)) * (largo(P2.axilaI, P2.axilaD) / largo(P1.axilaI, P1.axilaD)))
    const cuerpo = giro(n1, h1, n2, h2, esc)
    const conMangas = this.prenda === 'camiseta'
    const giros = (['I', 'D'] as const).map((l) => {
      const p1 = P1[`puno${l}`]
      const p2 = P2[`puno${l}`]
      return p1 && p2 && largo(P1[`axila${l}`], p1) > 20 ? giro(P1[`axila${l}`], p1, P2[`axila${l}`], p2) : null
    })
    // Los pliegues de verdad, en el mismo lugar que en la prenda. Por delante, un buzo tiene bolsillo y cierre: ahí manda el molde.
    if (aj.pliegues > 0 && (conMangas || this.lado === 'espalda')) this.plegar(R, sil, cuerpo, conMangas ? giros : [null, null], P2, aj.pliegues)
    const colgado = { ...cuerpo }
    const cx = this.centroMarcas()
    if (cx && (aj.tam !== 1 || aj.dx || aj.dy)) {
      const [ux, uy] = aplicar(cuerpo, cx[0], cx[1])
      cuerpo.a *= aj.tam
      cuerpo.b *= aj.tam
      const [vx, vy] = aplicar(cuerpo, cx[0], cx[1])
      cuerpo.c += ux - vx + aj.dx
      cuerpo.d += uy - vy + aj.dy
    }
    const manga = (l: 'I' | 'D', s: number) => {
      const ax = P1[`axila${l}`]
      return (x: number, y: number) => (x - ax[0]) * s > 0 && y < ax[1] + 60
    }
    const mI = manga('I', -1)
    const mD = manga('D', 1)
    const tinta = this.tinta(aj)
    const plancho = limitar(1.2 - aj.pliegues, 0, 1)
    this.pegar(R, luz, tinta, cuerpo, conMangas ? (x, y) => !mI(x, y) && !mD(x, y) : () => true, true, plancho)
    if (conMangas) giros.forEach((g, k) => g && this.pegar(R, luz, tinta, g, k ? mD : mI, false, plancho))
    const etiqueta = aj.etiqueta === 'auto' ? this.etiqueta : aj.etiqueta
    if (etiqueta && M.bordeCuello && this.lado === 'frente') this.pegarEtiqueta(R, etiqueta, n2, P2.borde!, largo(P2.cuelloI, P2.cuelloD) / largo(P1.cuelloI, P1.cuelloD))
    const alLado = carton && this.enPiso(carton) ? this.colgar(carton, sil, P2, Math.hypot(colgado.a, colgado.b), color, aj.giro) : null
    if (carton && !alLado) this.pegarCarton(R, carton, colgado, color)

    // Alrededor de una prenda de color no puede quedar el hilo blanco del molde.
    const fondo = oscuro ? this.fondoLimpio(px, sil) : null
    const s = new Uint8ClampedArray(N * 4)
    for (let i = 0; i < N; i++) {
      const al = sil[i] / 255
      let z = -1
      if (alLado && al < 1) {
        const [x, y] = [(i % W) - alLado.x0, ((i / W) | 0) - alLado.y0]
        if (x >= 0 && y >= 0 && x < alLado.an && y < alLado.al && alLado.forma[y * alLado.an + x]) z = y * alLado.an + x
      }
      for (let q = 0; q < 3; q++) {
        let v = R[q][i]
        if (v > 0.8) v = 0.8 + 0.2 * Math.tanh((v - 0.8) / 0.2)
        let f = fondo?.cerca[i] ? fondo.color[q][i] : LINEAL[px[i * 4 + q]]
        if (z >= 0) f = f * (1 - alLado!.forma[z]) + alLado!.c[q][z] * alLado!.forma[z]
        s[i * 4 + q] = al >= 1 ? aByte(v) : al <= 0 && z < 0 && !fondo?.cerca[i] ? px[i * 4 + q] : aByte(v * al + f * (1 - al))
      }
      s[i * 4 + 3] = 255
    }
    return s
  }

  /** El fondo del molde sin la prenda, en la franja pegada a la silueta. */
  private fondoLimpio(px: Uint8ClampedArray, sil: Uint8Array) {
    const W = ANCHO
    const H = ALTO
    // La silueta desenfocada dice a qué distancia del borde está cada punto: 0,5 es el borde.
    const b = difuso(
      Float32Array.from(sil, (v) => v / 255),
      W,
      H,
      5,
    )
    const cerca = Uint8Array.from(sil, (v, i) => (b[i] > 0.2 && (v < 255 || b[i] < 0.65) ? 1 : 0))
    const banda = Uint8Array.from(sil, (v, i) => (!v && b[i] > 0.002 && b[i] <= 0.2 ? 1 : 0))
    const ancho = (d: Float32Array) => difuso(d, W, H, 4)
    const peso = ancho(Float32Array.from(banda))
    const color = [0, 1, 2].map((q) => {
      const v = ancho(Float32Array.from(banda, (b, i) => (b ? LINEAL[px[i * 4 + q]] : 0)))
      for (let i = 0; i < v.length; i++) v[i] = peso[i] > 1e-4 ? v[i] / peso[i] : LINEAL[px[i * 4 + q]]
      return v
    })
    return { cerca, color }
  }

  private centroMarcas(): Punto | null {
    const v = this.marcas.filter((m) => m.activa)
    if (!v.length) return null
    const x0 = Math.min(...v.map((m) => m.x0))
    const x1 = Math.max(...v.map((m) => m.x1))
    const y0 = Math.min(...v.map((m) => m.y0))
    const y1 = Math.max(...v.map((m) => m.y1))
    return [(x0 + x1) / 2, (y0 + y1) / 2]
  }

  /** Le da al molde el ancho de la prenda real y llena el cuadro igual en todas las fotos. */
  private acomodarMolde(mo: MoldeListo) {
    const W = ANCHO
    const H = ALTO
    const P = mo.molde.puntos
    const prop = (p: Puntos) => (largo(p.axilaI, p.bajoI) + largo(p.axilaD, p.bajoD)) / 2 / largo(p.axilaI, p.axilaD)
    const k = this.prenda === 'camiseta' ? limitar(prop(P) / (prop(this.puntos) * 1.06), 0.88, 1.13) : 1
    let e = 1
    if (this.prenda === 'camiseta' && P.punoI && P.punoD) {
      const alto = (P.bajoI[1] + P.bajoD[1] - P.cuelloI[1] - P.cuelloD[1]) / 2
      e = Math.min((W * 0.908) / (k * largo(P.punoI, P.punoD)), (H * 0.78) / alto, 1.12)
    }
    const sil1 = new Uint8Array(W * H)
    if (Math.abs(k * e - 1) < 0.01 && Math.abs(e - 1) < 0.01) {
      for (let i = 0; i < sil1.length; i++) sil1[i] = mo.silueta[i * 4]
      return { px: mo.px, sil: sil1, P2: { ...P, borde: mo.molde.bordeCuello } }
    }
    const cx = media(P.bajoI, P.bajoD)[0]
    const X = (x: number) => W / 2 + k * e * (x - cx)
    const Y = (y: number) => H / 2 + e * (y - H / 2)
    const px = new Uint8ClampedArray(W * H * 4)
    const espejo = (v: number, n: number) => (v < 0 ? -v : v > n - 1 ? 2 * (n - 1) - v : v)
    for (let y = 0; y < H; y++) {
      const v = (y - H / 2) / e + H / 2
      const fuera = v < 0 || v > H - 1
      const vv = limitar(espejo(v, H), 0, H - 1.001)
      const y0 = vv | 0
      const ty = vv - y0
      for (let x = 0; x < W; x++) {
        const u = (x - W / 2) / (k * e) + cx
        const uu = limitar(espejo(u, W), 0, W - 1.001)
        const x0 = uu | 0
        const tx = uu - x0
        const a = (y0 * W + x0) * 4
        const b = a + W * 4
        const o = (y * W + x) * 4
        const p00 = (1 - tx) * (1 - ty)
        const p10 = tx * (1 - ty)
        const p01 = (1 - tx) * ty
        const p11 = tx * ty
        for (let q = 0; q < 3; q++) px[o + q] = mo.px[a + q] * p00 + mo.px[a + 4 + q] * p10 + mo.px[b + q] * p01 + mo.px[b + 4 + q] * p11
        if (!fuera && u >= 0 && u <= W - 1)
          sil1[y * W + x] = mo.silueta[a] * p00 + mo.silueta[a + 4] * p10 + mo.silueta[b] * p01 + mo.silueta[b + 4] * p11 + 0.5
      }
    }
    const t = (p?: Punto) => (p ? ([X(p[0]), Y(p[1])] as Punto) : undefined)
    const P2 = {
      cuelloI: t(P.cuelloI)!,
      cuelloD: t(P.cuelloD)!,
      axilaI: t(P.axilaI)!,
      axilaD: t(P.axilaD)!,
      bajoI: t(P.bajoI)!,
      bajoD: t(P.bajoD)!,
      punoI: t(P.punoI),
      punoD: t(P.punoD),
      borde: mo.molde.bordeCuello ? Math.round(Y(mo.molde.bordeCuello)) : undefined,
    }
    return { px, sil: sil1, P2 }
  }

  /** Lleva los pliegues de la foto a la tela del molde. */
  private plegar(R: Float32Array[], sil: Uint8Array, cuerpo: Giro, mangas: (Giro | null)[], P2: Puntos, fuerza: number) {
    const m = this.medirPliegues()
    const v = inverso(cuerpo)
    const lados = mangas.map((g) => g && inverso(g))
    const lee = (g: Giro, x: number, y: number) => {
      const [u, t] = aplicar(g, x, y)
      return leer(m.d, m.w, m.h, u / 2, t / 2)
    }
    for (let y = 0; y < ALTO; y++)
      for (let x = 0; x < ANCHO; x++) {
        const i = y * ANCHO + x
        if (!sil[i]) continue
        const izq = lados[0] && y < P2.axilaI[1] + 40 ? suave(P2.axilaI[0] - x, -15, 25) : 0
        const der = lados[1] && y < P2.axilaD[1] + 40 ? suave(x - P2.axilaD[0], -15, 25) : 0
        let d = izq + der < 1 ? lee(v, x, y) * (1 - izq - der) : 0
        if (izq) d += lee(lados[0]!, x, y) * izq
        if (der) d += lee(lados[1]!, x, y) * der
        if (!d) continue
        const k = Math.exp(d * fuerza * 1.3)
        for (let q = 0; q < 3; q++) R[q][i] *= k
      }
  }

  /** Limpia el color del estampado sobre tela oscura o de color: luz, tono de la cámara y el velo gris del negro. */
  private tinta(aj: Ajustes) {
    const { c, a, relativo } = this.separar()
    if (relativo) return null
    const piso = this.tela.piso
    const h = aj.hoja?.map((v) => 1 / Math.max(LINEAL[Math.round(v)], 0.02))
    const g = h ? h.map((v) => v / h[1]) : aj.tapete && piso ? piso.map((v) => Math.pow(v, 1.6)) : [1, 1, 1]
    const velo = this.telaOscura ? this.tela.color.map((v, q) => v * g[q] * 0.9) : [0, 0, 0]
    const luz: number[] = []
    for (let i = 0; i < a.length; i += 3) if (a[i] > 0.5) luz.push((c[0][i] * g[0] + c[1][i] * g[1] + c[2][i] * g[2] - velo[0] - velo[1] - velo[2]) / 3)
    const k = luz.length ? limitar(0.74 / Math.max(percentil(luz, 97), 0.05), 1, 2) : 1
    return (p: number[]) => {
      for (let q = 0; q < 3; q++) p[q] = Math.max(p[q] * g[q] - velo[q], 0) * k
      const m = (p[0] + p[1] + p[2]) / 3
      for (let q = 0; q < 3; q++) p[q] = Math.max(m + (p[q] - m) * 1.14, 0)
    }
  }

  private pegar(
    R: Float32Array[],
    luz: Float32Array,
    tinta: ((p: number[]) => void) | null,
    g: Giro,
    zona: (x: number, y: number) => boolean,
    enderezar: boolean,
    plancho: number,
  ) {
    const { w, h } = this.foto
    const { a, c, cuadros, plancha } = this.separar()
    const oscura = this.telaOscura
    const poner = (i: number, u: number, t: number) => {
      const al = limitar(leer(a, w, h, u, t), 0, 1)
      if (al < 0.004) return
      const p = [leer(c[0], w, h, u, t), leer(c[1], w, h, u, t), leer(c[2], w, h, u, t)]
      const liso = 1 + (leer(plancha, w, h, u, t) - 1) * plancho
      for (let q = 0; q < 3; q++) p[q] *= liso
      if (tinta) tinta(p)
      for (let q = 0; q < 3; q++) {
        const r = R[q][i]
        const v = tinta ? p[q] * luz[i] + (oscura ? r : 0) : r * limitar(p[q], 0, 1.25)
        R[q][i] = r * (1 - al) + v * al
      }
    }
    const rectos = (enderezar ? cuadros : []).map((q) => new Recto(q, g))
    let x0 = w
    let y0 = h
    let x1 = -1
    let y1 = -1
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (a[y * w + x] > 0.01 && zona(x, y)) {
          x0 = Math.min(x0, x)
          x1 = Math.max(x1, x)
          y0 = Math.min(y0, y)
          y1 = Math.max(y1, y)
        }
    if (x1 < 0) return
    const e = [aplicar(g, x0 - 2, y0 - 2), aplicar(g, x1 + 2, y0 - 2), aplicar(g, x0 - 2, y1 + 2), aplicar(g, x1 + 2, y1 + 2)]
    const m = rectos.length ? 40 : 0
    const X0 = Math.max(0, Math.floor(Math.min(...e.map((p) => p[0]))) - m)
    const X1 = Math.min(ANCHO - 1, Math.ceil(Math.max(...e.map((p) => p[0]))) + m)
    const Y0 = Math.max(0, Math.floor(Math.min(...e.map((p) => p[1]))) - m)
    const Y1 = Math.min(ALTO - 1, Math.ceil(Math.max(...e.map((p) => p[1]))) + m)
    const v = inverso(g)
    for (let y = Y0; y <= Y1; y++)
      for (let x = X0; x <= X1; x++) {
        const i = y * ANCHO + x
        const recto = rectos.find((q) => q.cubre(x, y))
        if (recto) {
          const [u, t] = recto.foto(x, y)
          poner(i, u, t)
          continue
        }
        const [u, t] = aplicar(v, x, y)
        if (zona(u, t) && !rectos.some((q) => q.tapa(u, t))) poner(i, u, t)
      }
  }

  /** La etiqueta de cartón ya girada y con su luz, en un recuadro de la foto final. */
  private leerCarton(q: Punto[], g: Giro, color: [number, number, number] | null, filo: number, px = this.foto.px) {
    const { w, h } = this.foto
    const m = 24
    const x0 = Math.max(0, Math.floor(Math.min(...q.map((p) => p[0])) - m))
    const y0 = Math.max(0, Math.floor(Math.min(...q.map((p) => p[1])) - m))
    const an = Math.min(ANCHO, Math.ceil(Math.max(...q.map((p) => p[0])) + m)) - x0
    const al = Math.min(ALTO, Math.ceil(Math.max(...q.map((p) => p[1])) + m)) - y0
    if (an < 2 || al < 2) return null
    const forma = new Float32Array(an * al)
    for (let y = 0; y < al; y++) for (let x = 0; x < an; x++) forma[y * an + x] = limitar(adentroDe(q, x + x0, y + y0) - filo, 0, 1)
    // La luz de la prenda, y una tarjeta blanca se ve blanca aunque la foto haya salido opaca.
    const piso = this.tela.piso ?? [1, 1, 1]
    const relativo = color && this.tela.L > 68 && this.tela.croma < 16
    const luz = [0, 1, 2].map((k) => (relativo ? color[k] / Math.max(this.tela.color[k], 0.02) : piso[k] * 1.08))
    const inv = inverso(g)
    const c = [0, 1, 2].map(() => new Float32Array(an * al))
    const claros: number[][] = [[], [], []]
    for (let y = 0; y < al; y++)
      for (let x = 0; x < an; x++) {
        const i = y * an + x
        if (!forma[i]) continue
        const [u, v] = aplicar(inv, x + x0, y + y0)
        const a = limitar(Math.floor(u), 0, w - 2)
        const b = limitar(Math.floor(v), 0, h - 2)
        const [fu, fv] = [limitar(u - a, 0, 1), limitar(v - b, 0, 1)]
        for (let k = 0; k < 3; k++) {
          const t = (X: number, Y: number) => LINEAL[px[(Y * w + X) * 4 + k]]
          c[k][i] = (t(a, b) * (1 - fu) + t(a + 1, b) * fu) * (1 - fv) + (t(a, b + 1) * (1 - fu) + t(a + 1, b + 1) * fu) * fv
          c[k][i] *= luz[k]
        }
        if (forma[i] === 1 && (c[0][i] + c[1][i] + c[2][i]) / 3 > 0.35) for (let k = 0; k < 3; k++) claros[k].push(c[k][i])
      }
    if (claros[0].length > an * al * 0.12) {
      const b = claros.map((v) => percentil(v, 50))
      const max = Math.max(...b)
      if (Math.min(...b) / max > 0.72) for (let k = 0; k < 3; k++) for (let i = 0; i < an * al; i++) c[k][i] *= 0.8 / b[k]
    }
    return { x0, y0, an, al, forma, c }
  }

  /** La etiqueta de cartón que estaba sobre la prenda va encima de todo, donde estaba, con su sombra sobre la tela. */
  private pegarCarton(R: Float32Array[], esquinas: Punto[], g: Giro, color: [number, number, number] | null) {
    const t = this.leerCarton(
      esquinas.map((p) => aplicar(g, p[0], p[1])),
      g,
      color,
      0.4,
    )
    if (!t) return
    const { x0, y0, an, al, forma, c } = t
    const sombra = new Float32Array(an * al)
    for (let y = 5; y < al; y++) for (let x = 0; x < an - 2; x++) sombra[y * an + x] = forma[(y - 5) * an + x + 2]
    const s1 = desenfocar(sombra, an, al, 5)
    const s2 = desenfocar(forma, an, al, 1.6)
    for (let y = 0; y < al; y++)
      for (let x = 0; x < an; x++) {
        const i = y * an + x
        const j = (y + y0) * ANCHO + x + x0
        const s = (1 - 0.34 * s1[i]) * (1 - 0.22 * s2[i])
        for (let k = 0; k < 3; k++) R[k][j] = R[k][j] * s * (1 - forma[i]) + Math.min(c[k][i], 0.9) * forma[i]
      }
  }

  /** La foto con el cartón entero: donde lo tapaba la prenda, o se asoma el piso por la orilla, sigue su propio color. */
  private cartonLimpio(q: Punto[]): Foto['px'] {
    const { w, h } = this.foto
    const x0 = Math.max(0, Math.floor(Math.min(...q.map((p) => p[0])) - 3))
    const y0 = Math.max(0, Math.floor(Math.min(...q.map((p) => p[1])) - 3))
    const an = Math.min(w, Math.ceil(Math.max(...q.map((p) => p[0])) + 4)) - x0
    const al = Math.min(h, Math.ceil(Math.max(...q.map((p) => p[1])) + 4)) - y0
    const px = this.foto.px.slice()
    const d = new Float32Array(an * al)
    const v: number[][] = [[], [], []]
    for (let y = 0; y < al; y++)
      for (let x = 0; x < an; x++) {
        const i = (y + y0) * w + x + x0
        d[y * an + x] = adentroDe(q, x + x0, y + y0)
        if (d[y * an + x] < 6) continue
        ;[this.L, this.A, this.B].forEach((t, k) => v[k].push(t[i]))
      }
    if (v[0].length < 200) return px
    const [mL, mA, mB] = v.map((t) => percentil(t, 50))
    const lejos = (l: number, a: number, b: number) => Math.hypot((l - mL) * 0.8, a - mA, b - mB)
    // Un cartón de varios colores se deja tal cual.
    if (v[0].filter((l, k) => lejos(l, v[1][k], v[2][k]) < 18).length < v[0].length * 0.5) return px
    const color = this.tela.color.map(aByte)
    const [tL, tA, tB] = labDeRgb(color[0], color[1], color[2])
    const viva = this.tela.croma > 16
    const ajeno = Uint8Array.from(d, (e, k) => {
      const i = (((k / an) | 0) + y0) * w + (k % an) + x0
      const [l, a, b] = [this.L[i], this.A[i], this.B[i]]
      if (lejos(l, a, b) < 14) return 0
      return e < 5 || (otroColor(l, a, b, tL, tA, tB) < 14 && (viva || Math.abs(l - tL) < 22)) ? 1 : 0
    })
    // Solo lo que entra desde la orilla: las letras del cartón no se tocan.
    const { mapa, grupos } = agrupar(ajeno, an, al)
    const entra = new Uint8Array(grupos.length + 1)
    for (let k = 0; k < d.length; k++) if (mapa[k] && d[k] < 1.5) entra[mapa[k]] = 1
    const tela = Uint8Array.from(mapa, (g) => entra[g])
    // La prenda le hace una línea de sombra al cartón, justo al lado.
    const junto = engordar(tela, an, al, 7)
    for (let k = 0; k < d.length; k++) {
      const i = (((k / an) | 0) + y0) * w + (k % an) + x0
      if (junto[k] && this.L[i] < mL - 5) tela[k] = 1
    }
    const tapa = engordar(tela, an, al, 2)
    // Se completa con el color del cartón que hay al lado, sin contar las letras.
    const donde = (k: number) => ((((k / an) | 0) + y0) * w + (k % an) + x0) * 4
    const sirve = Uint8Array.from(d, (t, k) => (t > 1 && !tapa[k] && lejos(this.L[donde(k) / 4], this.A[donde(k) / 4], this.B[donde(k) / 4]) < 14 ? 1 : 0))
    const lleno = rellenar(
      [0, 1, 2].map((c) => Float32Array.from(d, (_, k) => px[donde(k) + c])),
      sirve,
      an,
      al,
    )
    for (let k = 0; k < d.length; k++) if (tapa[k]) for (let c = 0; c < 3; c++) px[donde(k) + c] = lleno[c][k]
    return px
  }

  /** ¿El cartón está sobre el piso y no sobre la tela? Se mira qué tiene alrededor. */
  private enPiso(q: Punto[]): boolean {
    const { w, h } = this.foto
    const c: Punto = [q.reduce((t, p) => t + p[0], 0) / q.length, q.reduce((t, p) => t + p[1], 0) / q.length]
    let tela = 0
    let n = 0
    q.forEach((a, k) => {
      const b = q[(k + 1) % q.length]
      for (let t = 0; t < 1; t += 0.04) {
        const p: Punto = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
        const d = Math.max(largo(p, c), 1)
        const x = Math.round(p[0] + ((p[0] - c[0]) / d) * 14)
        const y = Math.round(p[1] + ((p[1] - c[1]) / d) * 14)
        n += largo(a, b)
        if (x >= 0 && y >= 0 && x < w && y < h && this.silueta[y * w + x]) tela += largo(a, b)
      }
    })
    return tela < n * 0.6
  }

  /**
   * El cartón que quedó en el piso se cuelga derecho por detrás de la manga,
   * como si saliera de la axila; en un buzo, del puño. Así no tapa la prenda.
   */
  private colgar(q: Punto[], sil: Uint8Array, P2: Puntos, escala: number, color: [number, number, number] | null, cuartos: number) {
    const P1 = this.puntos
    const W = ANCHO
    const borde: Punto[] = []
    q.forEach((a, k) => {
      const b = q[(k + 1) % q.length]
      const n = Math.ceil(largo(a, b))
      for (let i = 0; i < n; i++) borde.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])
    })
    const { lados, c, s } = rectangulo(borde)
    const en = (p: number, t: number): Punto => [p * c - t * s, p * s + t * c]
    const [pm, tm] = [(lados[0] + lados[1]) / 2, (lados[2] + lados[3]) / 2]
    const [an, al] = [lados[1] - lados[0], lados[3] - lados[2]]
    const centro = en(pm, tm)
    // De qué lado: el de la manga más cercana. Si asomaba por el cuello, el que no cambia entre frente y espalda.
    const cuello = media(P1.cuelloI, P1.cuelloD)
    const eje = media(P1.axilaI, P1.axilaD)
    const arriba = centro[1] < cuello[1] + (eje[1] - cuello[1]) * 0.3 && Math.abs(centro[0] - cuello[0]) < largo(P1.cuelloI, P1.cuelloD)
    const I = arriba ? this.lado === 'frente' : centro[0] < eje[0]
    const sg = I ? -1 : 1
    // El hueco del cordón va en un lado corto, el que queda junto a la prenda.
    const ancla = arriba ? cuello : I ? P1.axilaI : P1.axilaD
    const cortos: Punto[] = [en(pm, lados[2]), en(pm, lados[3])]
    const largos: Punto[] = [en(lados[0], tm), en(lados[1], tm)]
    const puntas = al > an * 1.12 ? cortos : an > al * 1.12 ? largos : [...cortos, ...largos]
    const cerca = puntas.reduce((a, b) => (largo(b, ancla) < largo(a, ancla) ? b : a))
    // Por si quedó de cabeza o de lado: cuartos de vuelta a mano.
    const vuelta = (cuartos * Math.PI) / 2
    const [vx, vy] = [cerca[0] - centro[0], cerca[1] - centro[1]]
    const punta = [cortos, largos].flat().reduce((a, b) => {
      const n = (p: Punto) => ((p[0] - centro[0]) * (vx * Math.cos(vuelta) - vy * Math.sin(vuelta)) + (p[1] - centro[1]) * (vx * Math.sin(vuelta) + vy * Math.cos(vuelta))) / largo(p, centro)
      return n(b) > n(a) ? b : a
    })
    const alto = 2 * largo(punta, centro) * escala
    const ancho = (an * al * escala * escala) / alto
    const abajo = (x: number, y0: number, y1: number) => {
      for (let y = Math.round(Math.min(y1, ALTO - 1)); y > y0; y--) if (sil[y * W + Math.round(x)] > 127) return y
      return y0
    }
    let x: number
    let y: number
    if (this.prenda === 'camiseta') {
      const ax = I ? P2.axilaI : P2.axilaD
      const cx = (P2.bajoI[0] + P2.bajoD[0]) / 2
      // El costado, justo debajo de la manga.
      let lado = ax[0]
      for (let t = 0.3; t < 1; t += 0.1) {
        const fila = Math.round(ax[1] + 20 + alto * t) * W
        let u = Math.round(cx)
        while (u > 1 && u < W - 2 && sil[fila + u] > 127) u += sg
        lado = I ? Math.min(lado, u) : Math.max(lado, u)
      }
      x = lado + sg * ancho * 0.6
      y = abajo(x, ax[1] - 160, ax[1] + 30) - alto * 0.05
    } else {
      // La punta de la manga larga.
      const bajo = I ? P2.bajoI : P2.bajoD
      let a = 0
      let b = 0
      for (let u = Math.round(bajo[0] + sg * 30); u > 0 && u < W; u += sg) {
        if (abajo(u, bajo[1] - 40, ALTO) <= bajo[1] - 40) continue
        a ||= u
        b = u
      }
      if (!a) return null
      x = (a + b) / 2
      y = abajo(x, bajo[1] - 40, ALTO) - alto * 0.06
    }
    const giro = ((I ? 1 : -1) * 9 * Math.PI) / 180 + Math.PI / 2 - Math.atan2(centro[1] - punta[1], centro[0] - punta[0])
    const g: Giro = { a: escala * Math.cos(giro), b: escala * Math.sin(giro), c: 0, d: 0 }
    const [ux, uy] = aplicar(g, punta[0], punta[1])
    g.c = x - ux
    g.d = y - uy
    const t = this.leerCarton(
      q.map((p) => aplicar(g, p[0], p[1])),
      g,
      color,
      1.4,
      this.cartonLimpio(q),
    )
    if (!t) return null
    t.forma = desenfocar(t.forma, t.an, t.al, 1.6).map((v) => suave(v, 0.3, 0.7))
    // La manga le hace sombra arriba.
    const tapa = new Float32Array(t.an * t.al)
    for (let v = 0; v < t.al; v++) for (let u = 0; u < t.an; u++) tapa[v * t.an + u] = sil[(v + t.y0) * W + u + t.x0] / 255
    const sombra = desenfocar(tapa, t.an, t.al, 6)
    for (let i = 0; i < sombra.length; i++) for (let k = 0; k < 3; k++) t.c[k][i] = Math.min(t.c[k][i], 0.9) * (1 - 0.55 * sombra[i])
    return t
  }

  /** La etiqueta real de la nuca, apoyada en el borde del cuello. */
  private pegarEtiqueta(R: Float32Array[], r: [number, number, number, number], n2: Punto, borde: number, escala: number) {
    const { w, h, px } = this.foto
    const m = 20
    const x0 = limitar(Math.round(Math.min(r[0], r[2])) - m, 0, w - 1)
    const y0 = limitar(Math.round(Math.min(r[1], r[3])) - m, 0, h - 1)
    const W = limitar(Math.round(Math.max(r[0], r[2])) + m, 0, w) - x0
    const H = limitar(Math.round(Math.max(r[1], r[3])) + m, 0, h) - y0
    if (W < 50 || H < 48) return
    const g = new Float32Array(W * H)
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const p = ((y + y0) * w + x + x0) * 4
        g[y * W + x] = Math.log(Math.max((LINEAL[px[p]] + LINEAL[px[p + 1]] + LINEAL[px[p + 2]]) / 3, 1e-3))
      }
    const clara = !this.telaOscura
    // Fondo sin las letras: el valor más claro (o más oscuro) de los alrededores.
    const f = desenfocar(cerrar(g, W, H, 6, clara), W, H, 5)
    const t = new Float32Array(W * H)
    const zona = desenfocar(
      Float32Array.from({ length: W * H }, (_, i) => {
        const x = i % W
        const y = (i / W) | 0
        return x >= m && x < W - m && y >= m && y < H - m ? 1 : 0
      }),
      W,
      H,
      1,
    )
    // Solo pasan las letras y su borde; si no se distinguen, pasa todo el recuadro.
    const letra = this.letras(x0, y0, W, H)
    // Las letras van juntas; lo suelto que quedó en el recuadro son costuras o arrugas.
    const juntas = agrupar(engordar(letra, W, H, 6), W, H)
    const tinta = new Float32Array(juntas.grupos.length + 1)
    for (let i = 0; i < letra.length; i++) if (letra[i] && zona[i] > 0.5) tinta[juntas.mapa[i]]++
    const minimo = Math.max(...tinta) * 0.35
    for (let i = 0; i < letra.length; i++) if (letra[i] && tinta[juntas.mapa[i]] < minimo) letra[i] = 0
    if (letra.reduce((a, v, i) => a + (zona[i] > 0.5 ? v : 0), 0) > 25) {
      // Las letras gruesas se completan con lo que está pegado y es igual de oscuro (o de claro).
      const d = Float32Array.from(g, (v, i) => (clara ? f[i] - v : v - f[i]))
      const v: number[] = []
      for (let i = 0; i < d.length; i++) if (letra[i] && zona[i] > 0.5) v.push(d[i])
      const fuerte = percentil(v, 50) * 0.75
      const cerca = engordar(letra, W, H, 4)
      const llena = sinHuecos(
        Uint8Array.from(letra, (q, i) => (q || (cerca[i] && d[i] > fuerte) ? 1 : 0)),
        W,
        H,
      )
      const borde = desenfocar(Float32Array.from(engordar(llena, W, H, 1)), W, H, 0.7)
      for (let i = 0; i < zona.length; i++) zona[i] *= limitar(borde[i] * 1.3, 0, 1)
    }
    for (let i = 0; i < t.length; i++) {
      const d = g[i] - f[i]
      t[i] = clara ? limitar(Math.min(d + 0.17, 0) * 1.35 * zona[i], -1.1, 0) : Math.max(Math.exp(g[i]) - Math.exp(f[i]) * 1.6, 0) * 1.25 * zona[i]
    }
    const e = Math.min(1, escala)
    const ox = n2[0] - (e * W) / 2
    const oy = borde - 3 - e * (H - m)
    for (let y = Math.max(0, Math.floor(oy)); y < Math.min(borde + 1, oy + e * H); y++)
      for (let x = Math.max(0, Math.floor(ox)); x < Math.min(ANCHO, ox + e * W); x++) {
        const v = leer(t, W, H, (x - ox) / e, (y - oy) / e)
        const i = y * ANCHO + x
        for (let q = 0; q < 3; q++) R[q][i] = clara ? R[q][i] * Math.exp(Math.min(v, 0)) : R[q][i] + Math.max(v, 0)
      }
  }

  /* ---------- otras prendas: solo recorte y fondo ---------- */

  armarRecorte(aj: Ajustes): Uint8ClampedArray {
    const { w, h, px } = this.foto
    const W = ANCHO
    const H = ALTO
    const borde = this.bordeFino()
    // El cartón que estaba al lado de la prenda se queda en su lugar.
    const carton = aj.carton === 'auto' ? this.carton : aj.carton
    if (carton) for (let i = 0; i < borde.length; i++) borde[i] = Math.max(borde[i], limitar(adentroDe(carton, i % w, (i / w) | 0) - 0.6, 0, 1))
    let x0 = w
    let y0 = h
    let x1 = 0
    let y1 = 0
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (borde[y * w + x] > 0.5) {
          x0 = Math.min(x0, x)
          x1 = Math.max(x1, x)
          y0 = Math.min(y0, y)
          y1 = Math.max(y1, y)
        }
    const e = Math.min((W * 0.86) / Math.max(1, x1 - x0), (H * 0.8) / Math.max(1, y1 - y0)) * aj.tam
    const g: Giro = { a: e, b: 0, c: W / 2 - (e * (x0 + x1)) / 2 + aj.dx, d: H * 0.485 - (e * (y0 + y1)) / 2 + aj.dy }
    const v = inverso(g)
    const al = new Float32Array(W * H)
    const canal = [0, 1, 2].map((q) => Float32Array.from({ length: w * h }, (_, i) => LINEAL[px[i * 4 + q]]))
    const color = [new Float32Array(W * H), new Float32Array(W * H), new Float32Array(W * H)]
    const piso = aj.tapete && this.tela.piso ? this.tela.piso : [1, 1, 1]
    const luz = Math.pow(2, aj.claridad * 0.9) * (this.tela.L > 64 ? limitar(0.68 / Math.max(...this.tela.color), 1, 1.6) : 1)
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const [u, t] = aplicar(v, x, y)
        if (u < 0 || t < 0 || u > w - 1 || t > h - 1) continue
        const a = limitar(leer(borde, w, h, u, t), 0, 1)
        if (a < 0.004) continue
        const i = y * W + x
        al[i] = a
        for (let q = 0; q < 3; q++) color[q][i] = Math.max(0, leer(canal[q], w, h, u, t)) * luz * piso[q]
      }
    // Sombra suave en el piso y alrededor.
    const base = e * y1 + g.d
    const medio = W / 2 + aj.dx
    const an = (e * (x1 - x0)) / 2
    const halo = desenfocar(al, W, H, 16)
    const s = new Uint8ClampedArray(W * H * 4)
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x
        const r = Math.hypot((x - medio) / W, (y - H * 0.42) / H)
        let f = 0.7 - 0.16 * suave(r, 0.2, 0.75)
        const sx = (x - medio) / (an * 0.95)
        const sy = (y - base - 14) / 26
        f *= 1 - 0.42 * Math.exp(-(sx ** 4) * 1.4 - sy * sy)
        const hy = Math.max(0, y - 10)
        f *= 1 - 0.16 * halo[hy * W + x]
        for (let q = 0; q < 3; q++) {
          let c = color[q][i]
          if (c > 0.8) c = 0.8 + 0.2 * Math.tanh((c - 0.8) / 0.2)
          s[i * 4 + q] = aByte(c * al[i] + f * (q === 2 ? 1.035 : q === 1 ? 0.985 : 1) * (1 - al[i]))
        }
        s[i * 4 + 3] = 255
      }
    return s
  }

  /** Acomoda el borde del recorte al borde real de la prenda, usando la foto como guía. */
  private bordeFino(): Float32Array {
    const { w, h } = this.foto
    const n = w * h
    const p = Float32Array.from(this.silueta)
    const I = Float32Array.from(this.L, (v) => v / 100)
    const s = 5
    const mI = desenfocar(I, w, h, s)
    const mp = desenfocar(p, w, h, s)
    const Ip = new Float32Array(n)
    const II = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      Ip[i] = I[i] * p[i]
      II[i] = I[i] * I[i]
    }
    const cIp = desenfocar(Ip, w, h, s)
    const cII = desenfocar(II, w, h, s)
    const a = new Float32Array(n)
    const b = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      a[i] = (cIp[i] - mI[i] * mp[i]) / (cII[i] - mI[i] * mI[i] + 0.0006)
      b[i] = mp[i] - a[i] * mI[i]
    }
    const ma = desenfocar(a, w, h, s)
    const mb = desenfocar(b, w, h, s)
    const o = new Float32Array(n)
    for (let i = 0; i < n; i++) o[i] = suave(ma[i] * I[i] + mb[i], 0.38, 0.72)
    // Sin pelusas ni la línea oscura del piso pegada al borde.
    return desenfocar(o, w, h, 1.8).map((v) => suave(v, 0.45, 0.85))
  }

  /** Para pintar encima de la foto original qué se tomó como estampado. */
  vistaMarcas(): { w: number; h: number; d: Uint8Array } {
    const { w, h } = this.foto
    const q = 4
    const W = Math.floor(w / q)
    const H = Math.floor(h / q)
    const est = new Uint8Array(this.marcas.reduce((t, m) => Math.max(t, m.id), 0) + 1)
    for (const m of this.marcas) est[m.id] = m.activa ? 2 : 1
    const d = new Uint8Array(W * H)
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let v = 0
        for (let j = 0; j < q; j += 2) for (let i = 0; i < q; i += 2) v = Math.max(v, est[this.grupos[(y * q + j) * w + x * q + i]] ?? 0)
        d[y * W + x] = v
      }
    return { w: W, h: H, d }
  }
}

interface Cuadro {
  /** Arriba izquierda, arriba derecha, abajo derecha, abajo izquierda. */
  esquinas: [Punto, Punto, Punto, Punto]
}

/** Pone derecho un estampado rectangular que en la foto salió torcido o en perspectiva. */
class Recto {
  private x: number
  private y: number
  private an: number
  private al: number
  private h: number[]
  private q: Punto[]

  constructor({ esquinas }: Cuadro, g: Giro) {
    const [A, B, C, D] = esquinas
    this.q = esquinas
    const e = Math.hypot(g.a, g.b)
    this.an = ((largo(A, B) + largo(D, C)) / 2) * e
    this.al = ((largo(A, D) + largo(B, C)) / 2) * e
    const [cx, cy] = aplicar(g, (A[0] + B[0] + C[0] + D[0]) / 4, (A[1] + B[1] + C[1] + D[1]) / 4)
    this.x = cx - this.an / 2
    this.y = cy - this.al / 2
    // Del cuadrado unitario a las cuatro esquinas, con perspectiva.
    const dx1 = B[0] - C[0]
    const dy1 = B[1] - C[1]
    const dx2 = D[0] - C[0]
    const dy2 = D[1] - C[1]
    const sx = A[0] - B[0] + C[0] - D[0]
    const sy = A[1] - B[1] + C[1] - D[1]
    const n = dx1 * dy2 - dx2 * dy1
    const p = (sx * dy2 - dx2 * sy) / n
    const q = (dx1 * sy - sx * dy1) / n
    this.h = [B[0] - A[0] + p * B[0], D[0] - A[0] + q * D[0], A[0], B[1] - A[1] + p * B[1], D[1] - A[1] + q * D[1], A[1], p, q]
  }

  /** Con un borde de más, por si el estampado sale curvo. */
  cubre = (x: number, y: number) => x > this.x - 13 && x < this.x + this.an + 13 && y > this.y - 13 && y < this.y + this.al + 13

  foto(x: number, y: number): Punto {
    const u = (x - this.x) / this.an
    const v = (y - this.y) / this.al
    const h = this.h
    const z = h[6] * u + h[7] * v + 1
    return [(h[0] * u + h[1] * v + h[2]) / z, (h[3] * u + h[4] * v + h[5]) / z]
  }

  /** Ese punto de la foto ya salió dentro del rectángulo. */
  tapa(u: number, v: number) {
    return this.q.every((a, i) => {
      const b = this.q[(i + 1) % 4]
      return ((b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0])) / largo(a, b) > -15
    })
  }
}

/** Un rectángulo girado: el ángulo en que más orilla queda sobre sus lados. */
function rectangulo(orilla: Punto[]): { lados: number[]; c: number; s: number } {
  let r = { lados: [0, 0, 0, 0], c: 1, s: 0 }
  let apoyo = 0
  for (let a = -44; a <= 45; a++) {
    const [c, s] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)]
    const p = orilla.map(([x, y]) => x * c + y * s)
    const q = orilla.map(([x, y]) => y * c - x * s)
    const l = [Math.min(...p), Math.max(...p), Math.min(...q), Math.max(...q)]
    let n = 0
    for (let i = 0; i < p.length; i++) if (p[i] - l[0] < 1.6 || l[1] - p[i] < 1.6 || q[i] - l[2] < 1.6 || l[3] - q[i] < 1.6) n++
    if (n > apoyo) {
      apoyo = n
      r = { lados: l, c, s }
    }
  }
  return r
}

/** Qué tan adentro de una figura de lados rectos está un punto, en píxeles; negativo es afuera. */
function adentroDe(q: Punto[], x: number, y: number): number {
  let d = Infinity
  let dentro = false
  for (let k = 0, j = q.length - 1; k < q.length; j = k++) {
    const [ax, ay] = q[j]
    const [bx, by] = q[k]
    const t = limitar(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / Math.max((bx - ax) ** 2 + (by - ay) ** 2, 1e-6), 0, 1)
    d = Math.min(d, Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y))
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) dentro = !dentro
  }
  return dentro ? d : -d
}

function dentroDe(q: Punto[], w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h)
  const [x0, x1] = [Math.min(...q.map((p) => p[0])), Math.max(...q.map((p) => p[0]))]
  const [y0, y1] = [Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[1]))]
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(h - 1, y1); y++)
    for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(w - 1, x1); x++) if (adentroDe(q, x, y) >= 0) m[y * w + x] = 1
  return m
}

/** Dónde empieza y cuánto mide lo marcado, con un margen: [x, y, ancho, alto]. */
function recuadroDe(m: Uint8Array, w: number, h: number, margen: number): [number, number, number, number] {
  let [x0, y0, x1, y1] = [w, h, -1, -1]
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++)
      if (m[i]) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        y1 = y
      }
  if (x1 < 0) return [0, 0, 1, 1]
  x0 = Math.max(0, x0 - margen)
  y0 = Math.max(0, y0 - margen)
  return [x0, y0, Math.min(w, x1 + margen + 1) - x0, Math.min(h, y1 + margen + 1) - y0]
}

/** Desenfoque ancho, calculado en pequeño para no demorar. */
function difuso(d: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const m = reducir(d, w, h, 2)
  return ampliar({ w: m.w, h: m.h, d: desenfocar(m.d, m.w, m.h, sigma / 2) }, w, h)
}

/** Quita los escaloncitos de la silueta: se notan apenas la tela contrasta con el fondo. */
function bordeLimpio(sil: Uint8Array, w: number, h: number) {
  const b = desenfocar(
    Float32Array.from(sil, (v) => v / 255),
    w,
    h,
    3,
  )
  for (let i = 0; i < sil.length; i++) sil[i] = Math.round(255 * limitar((b[i] - 0.52) * 5 + 0.5, 0, 1))
}

function giro(a1: Punto, b1: Punto, a2: Punto, b2: Punto, esc?: number): Giro {
  const ux = b1[0] - a1[0]
  const uy = b1[1] - a1[1]
  const vx = b2[0] - a2[0]
  const vy = b2[1] - a2[1]
  const n = ux * ux + uy * uy
  let a = (vx * ux + vy * uy) / n
  let b = (vy * ux - vx * uy) / n
  if (esc !== undefined) {
    const t = esc / Math.hypot(a, b)
    a *= t
    b *= t
  }
  return { a, b, c: a2[0] - (a * a1[0] - b * a1[1]), d: a2[1] - (b * a1[0] + a * a1[1]) }
}

/** Quita trazos delgados: letras oscuras sobre claro, o claras sobre oscuro. */
function cerrar(d: Float32Array, w: number, h: number, r: number, oscuras: boolean): Float32Array {
  const paso = (o: Float32Array, max: boolean) => {
    const lado = (e: Float32Array, dx: number, dy: number) => {
      const s = new Float32Array(e.length)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          let v = max ? -Infinity : Infinity
          for (let k = -r; k <= r; k++) {
            const t = e[limitar(y + k * dy, 0, h - 1) * w + limitar(x + k * dx, 0, w - 1)]
            v = max ? Math.max(v, t) : Math.min(v, t)
          }
          s[y * w + x] = v
        }
      return s
    }
    return lado(lado(o, 1, 0), 0, 1)
  }
  return paso(paso(d, oscuras), !oscuras)
}

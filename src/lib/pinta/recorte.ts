/**
 * Recorta sola la foto de una prenda para "Arma tu pinta": la separa del fondo de estudio, limpia la orilla y la deja
 * del tamaño de la ruleta. Trabaja con arreglos planos y corre dentro de un worker, sin servidor.
 */
import type { Medida, Parte } from './pinta'

export interface Foto {
  w: number
  h: number
  px: Uint8ClampedArray
}

/** Mira 320 × 320 puntos en RGB (0–255) y dice qué tan seguro está de que cada uno sea la prenda. */
export type Mirar = (rgb: Float32Array) => Promise<Float32Array>

export interface Recortada extends Foto {
  /** Por la forma: un pantalón es mucho más alto que ancho. */
  parte: Parte
  color: string
  medida: Medida
  /** La foto no parece de estudio (un detalle, una pared, un tapete): alguien tiene que mirar el recorte antes de usarlo. */
  revisar: boolean
}
/** `null`: no se ve la prenda completa. */
export type Resultado = Recortada | null

interface Caja {
  x0: number
  y0: number
  x1: number
  y1: number
}

const LADO = 320
/** Alto de los recortes: el que necesita el perchero de la portada para verse nítido en un celular. */
const ALTO: Record<Parte, number> = { arriba: 860, abajo: 960 }
const limitar = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

/** La zona, achicada promediando por bloques para no perder detalle. */
function muestra({ w, px }: Foto, { x0, y0, x1, y1 }: Caja): Float32Array {
  const s = new Float32Array(LADO * LADO * 3)
  const [an, al] = [x1 - x0, y1 - y0]
  for (let y = 0; y < LADO; y++) {
    const a = y0 + Math.floor((y * al) / LADO)
    const b = Math.max(a + 1, y0 + Math.floor(((y + 1) * al) / LADO))
    for (let x = 0; x < LADO; x++) {
      const c = x0 + Math.floor((x * an) / LADO)
      const d = Math.max(c + 1, x0 + Math.floor(((x + 1) * an) / LADO))
      const q = (y * LADO + x) * 3
      for (let j = a; j < b; j++) for (let i = c; i < d; i++) for (let k = 0; k < 3; k++) s[q + k] += px[(j * w + i) * 4 + k]
      for (let k = 0; k < 3; k++) s[q + k] /= (b - a) * (d - c)
    }
  }
  return s
}

/** Lo que vio el recortador en esa zona, ampliado al tamaño de la foto. Fuera de la zona no hay prenda. */
async function mirarZona(foto: Foto, z: Caja, mirar: Mirar): Promise<Float32Array> {
  const s = await mirar(muestra(foto, z))
  let min = Infinity
  let max = -Infinity
  for (const v of s) {
    if (v < min) min = v
    if (v > max) max = v
  }
  const o = new Float32Array(foto.w * foto.h)
  const r = 1 / Math.max(max - min, 1e-6)
  for (let y = z.y0; y < z.y1; y++) {
    const v = limitar(((y - z.y0 + 0.5) * LADO) / (z.y1 - z.y0) - 0.5, 0, LADO - 1.001)
    const j = Math.floor(v)
    for (let x = z.x0; x < z.x1; x++) {
      const u = limitar(((x - z.x0 + 0.5) * LADO) / (z.x1 - z.x0) - 0.5, 0, LADO - 1.001)
      const i = Math.floor(u)
      const p = j * LADO + i
      const arriba = s[p] + (s[p + 1] - s[p]) * (u - i)
      const abajo = s[p + LADO] + (s[p + LADO + 1] - s[p + LADO]) * (u - i)
      o[y * foto.w + x] = (arriba + (abajo - arriba) * (v - j) - min) * r
    }
  }
  return o
}

/** La pieza más grande y el recuadro que ocupa. */
function pieza(a: Float32Array, w: number, h: number): { m: Uint8Array; caja: Caja; area: number } {
  const visto = new Uint8Array(w * h)
  const pila = new Int32Array(w * h)
  let mejor = { inicio: -1, area: 0 }
  const recorrer = (inicio: number, marca: number, de: number, caja?: Caja) => {
    let n = 1
    let area = 0
    pila[0] = inicio
    visto[inicio] = marca
    while (n) {
      const i = pila[--n]
      area++
      const x = i % w
      const y = (i / w) | 0
      if (caja) {
        caja.x0 = Math.min(caja.x0, x)
        caja.x1 = Math.max(caja.x1, x + 1)
        caja.y0 = Math.min(caja.y0, y)
        caja.y1 = Math.max(caja.y1, y + 1)
      }
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (j >= 0 && j < visto.length && visto[j] === de && a[j] > 0.5) {
          visto[j] = marca
          pila[n++] = j
        }
    }
    return area
  }
  for (let i = 0; i < a.length; i++)
    if (!visto[i] && a[i] > 0.5) {
      const area = recorrer(i, 1, 0)
      if (area > mejor.area) mejor = { inicio: i, area }
    }
  const caja = { x0: w, y0: h, x1: 0, y1: 0 }
  if (mejor.inicio >= 0) recorrer(mejor.inicio, 2, 1, caja)
  return { m: visto.map((v) => (v === 2 ? 1 : 0)), caja, area: mejor.area }
}

const LINEAL = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 3295 : Math.pow((i / 255 + 0.055) / 1.055, 2.4)))
const lab = (r: number, g: number, b: number): [number, number, number] => {
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const c = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116)
  const fy = c(y)
  return [
    116 * fy - 16,
    500 * (c((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505) - fy),
    200 * (fy - c((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089)),
  ]
}

/** Una foto de estudio tiene las cuatro orillas lisas, claras y sin color. En una de detalle, ahí se ve la tela. */
function esEstudio({ w, h, px }: Foto): boolean {
  const b = Math.max(4, Math.round(0.02 * h))
  const textura: number[] = []
  const color: number[] = []
  const luz: number[] = []
  const mirar = (x0: number, y0: number) => {
    let [s, s2, A, B] = [0, 0, 0, 0]
    for (let y = y0; y < y0 + b; y++)
      for (let x = x0; x < x0 + b; x++) {
        const i = (y * w + x) * 4
        const [L, a, c] = lab(LINEAL[px[i]], LINEAL[px[i + 1]], LINEAL[px[i + 2]])
        s += L
        s2 += L * L
        A += a
        B += c
      }
    const n = b * b
    textura.push(Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)))
    color.push(Math.hypot(A / n, B / n))
    luz.push(s / n)
  }
  for (let y = 0; y + b <= h; y += b) for (const x of [0, w - b]) mirar(x, y)
  for (let x = b; x + 2 * b <= w; x += b) for (const y of [0, h - b]) mirar(x, y)
  const parte = (v: number[], p: number) => v.sort((x, y) => x - y)[Math.floor(p * (v.length - 1))]
  return parte(textura, 0.75) < 1.6 && parte(color, 0.75) < 12 && parte(luz, 0.15) > 25
}

/** El fondo de estudio, también por detrás de la prenda: el promedio por cuadritos y, donde está tapado, el de sus vecinos. */
function fondoLiso({ w, h, px }: Foto, a: Float32Array): ((x: number, y: number) => number[]) | null {
  const t = Math.max(8, Math.round(Math.max(w, h) / 80))
  const [W, H] = [Math.ceil(w / t), Math.ceil(h / t)]
  const c = new Float32Array(W * H * 3)
  const hay = new Uint8Array(W * H)
  const ruido: number[] = []
  for (let v = 0; v < H; v++)
    for (let u = 0; u < W; u++) {
      const s = [0, 0, 0]
      let [n, cuadrados, total] = [0, 0, 0]
      for (let y = v * t; y < Math.min(h, (v + 1) * t); y += 2)
        for (let x = u * t; x < Math.min(w, (u + 1) * t); x += 2) {
          const i = y * w + x
          if (a[i] >= 0.02) continue
          n++
          for (let q = 0; q < 3; q++) s[q] += LINEAL[px[i * 4 + q]]
          total += px[i * 4 + 1]
          cuadrados += px[i * 4 + 1] ** 2
        }
      if (n < (t * t) / 8) continue
      hay[v * W + u] = 1
      for (let q = 0; q < 3; q++) c[(v * W + u) * 3 + q] = s[q] / n
      ruido.push(Math.sqrt(Math.max(0, cuadrados / n - (total / n) ** 2)))
    }
  // Un tapete con dibujos o una pared con cosas no es un estudio: ahí no se puede confiar en el color.
  if (ruido.length < W * H * 0.1 || ruido.sort((x, y) => x - y)[ruido.length >> 1] > 9) return null
  for (;;) {
    const nuevos: [number, number[]][] = []
    for (let k = 0; k < W * H; k++) {
      if (hay[k]) continue
      const [u, v] = [k % W, (k / W) | 0]
      const s = [0, 0, 0]
      let n = 0
      for (let dv = -1; dv <= 1; dv++)
        for (let du = -1; du <= 1; du++) {
          const [p, r] = [u + du, v + dv]
          if (p < 0 || r < 0 || p >= W || r >= H || !hay[r * W + p]) continue
          n++
          for (let q = 0; q < 3; q++) s[q] += c[(r * W + p) * 3 + q]
        }
      if (n) nuevos.push([k, s.map((x) => x / n)])
    }
    if (!nuevos.length) break
    for (const [k, s] of nuevos) {
      hay[k] = 1
      c.set(s, k * 3)
    }
  }
  return (x, y) => {
    const [p, r] = [limitar(x / t - 0.5, 0, W - 1), limitar(y / t - 0.5, 0, H - 1)]
    const [u, v] = [Math.min(W - 2, p | 0), Math.min(H - 2, r | 0)]
    const [du, dv] = [p - u, r - v]
    const k = (v * W + u) * 3
    return [0, 1, 2].map((q) =>
      Math.max(
        0.004,
        (c[k + q] * (1 - du) + c[k + 3 + q] * du) * (1 - dv) + (c[k + W * 3 + q] * (1 - du) + c[k + W * 3 + 3 + q] * du) * dv,
      ),
    )
  }
}

/**
 * Donde el recortador dudó, decide el color: gris del estudio (con o sin sombra) es fondo; un color distinto o más claro
 * es tela. Así se abren los huecos entre manga y cuerpo y no se pierden franjas ni etiquetas.
 */
function resolverDudas(foto: Foto, a: Float32Array, z: Caja) {
  const { w, h, px } = foto
  const antes = a.slice()
  const fondo = fondoLiso(foto, a)
  if (fondo) {
    /** Cuánto más clara u oscura que el fondo, y cuánto cambia de color. */
    const comparar = (x: number, y: number) => {
      const i = (y * w + x) * 4
      const [r, g, b] = [LINEAL[px[i]], LINEAL[px[i + 1]], LINEAL[px[i + 2]]]
      const f = fondo(x, y)
      const luz = (0.2126 * r + 0.7152 * g + 0.0722 * b) / (0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2])
      const m = Math.max(luz, 0.02)
      const [, a1, b1] = lab(r, g, b)
      const [, a2, b2] = lab(f[0] * m, f[1] * m, f[2] * m)
      const tinte = Math.hypot(a1 - a2, b1 - b2)
      const neutro = limitar((4.5 - tinte) / 2, 0, 1)
      return { luz, tinte, neutro }
    }
    // Qué grises tiene la tela misma: en una camiseta blanca o una chaqueta de cuero, esos no cuentan como fondo.
    const grises = new Float32Array(16)
    const escalon = (luz: number) => limitar(Math.log2(Math.max(luz, 0.001)) * 2 + 12, 0, 14)
    let n = 0
    for (let y = z.y0; y < z.y1; y += 5)
      for (let x = z.x0; x < z.x1; x += 5)
        if (a[y * w + x] > 0.99) {
          const { luz, neutro } = comparar(x, y)
          n++
          grises[Math.round(escalon(luz))] += neutro
        }
    /** Qué tan seguro es que ese punto sea el estudio, con o sin sombra. */
    const estudio = ({ luz, neutro }: { luz: number; neutro: number }, tope: number) => {
      const e = escalon(luz)
      const k = e | 0
      const tiene = (grises[k] + (grises[k + 1] - grises[k]) * (e - k)) / Math.max(n, 1)
      return (
        neutro * limitar((luz - 0.05) / 0.04, 0, 1) * limitar((1.1 - luz) / 0.05, 0, 1) * limitar((tope - tiene) / tope, 0, 1)
      )
    }
    for (let y = z.y0; y < z.y1; y++)
      for (let x = z.x0; x < z.x1; x++) {
        const i = y * w + x
        if (a[i] < 0.04 || a[i] > 0.985) continue
        const c = comparar(x, y)
        const tela = Math.max(
          limitar((c.tinte - 5) / 5, 0, 1),
          limitar((c.luz - 1.12) / 0.12, 0, 1) * limitar((a[i] - 0.25) / 0.15, 0, 1),
        )
        a[i] = (a[i] + (1 - a[i]) * tela) * (1 - estudio(c, 0.04) * (1 - tela))
      }
    // Si la tela no tiene ese gris, el fondo sigue por los huecos aunque el recortador no los haya visto.
    const vecinos = (i: number) => [i - 1, i + 1, i - w, i + w].filter((j) => j >= 0 && j < a.length && a[j] > 0.5)
    let borde: number[] = []
    for (let i = 0; i < a.length; i++) if (a[i] <= 0.5) borde.push(...vecinos(i))
    while (borde.length) {
      const otros: number[] = []
      for (const i of borde) {
        if (a[i] <= 0.5 || estudio(comparar(i % w, (i / w) | 0), 0.02) < 0.6) continue
        a[i] = 0
        otros.push(...vecinos(i))
      }
      borde = otros
    }
  }
  // Un hueco chico donde el recortador dudó, rodeado de tela, es una franja o un dibujo del color del fondo.
  const afuera = new Uint8Array(w * h)
  const pila = new Int32Array(w * h)
  const llenar = (inicio: number): number[] => {
    const lista: number[] = []
    let n = 1
    pila[0] = inicio
    afuera[inicio] = 1
    while (n) {
      const i = pila[--n]
      lista.push(i)
      const x = i % w
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (j >= 0 && j < afuera.length && !afuera[j] && a[j] <= 0.5) {
          afuera[j] = 1
          pila[n++] = j
        }
    }
    return lista
  }
  for (let x = 0; x < w; x++) for (const i of [x, (h - 1) * w + x]) if (!afuera[i] && a[i] <= 0.5) llenar(i)
  for (let y = 0; y < h; y++) for (const i of [y * w, y * w + w - 1]) if (!afuera[i] && a[i] <= 0.5) llenar(i)
  let tela = 0
  for (const v of a) if (v > 0.5) tela++
  for (let y = z.y0; y < z.y1; y++)
    for (let x = z.x0; x < z.x1; x++) {
      const i = y * w + x
      if (afuera[i] || a[i] > 0.5) continue
      const hueco = llenar(i)
      if (hueco.length < tela * 0.004 && hueco.reduce((s, j) => s + antes[j], 0) > hueco.length * 0.3)
        for (const j of hueco) a[j] = 1
    }
}

/** Promedio en un cuadro de lado 2r + 1; en las orillas, solo con lo que hay. */
function promedio(d: Float32Array, w: number, h: number, r: number): Float32Array {
  const t = new Float32Array(d.length)
  const o = new Float32Array(d.length)
  for (let y = 0; y < h; y++) {
    let s = 0
    let n = 0
    for (let x = -r; x < w; x++) {
      if (x + r < w) {
        s += d[y * w + x + r]
        n++
      }
      if (x - r - 1 >= 0) {
        s -= d[y * w + x - r - 1]
        n--
      }
      if (x >= 0) t[y * w + x] = s / n
    }
  }
  const s = new Float64Array(w)
  let n = 0
  for (let y = -r; y < h; y++) {
    if (y + r < h) {
      for (let x = 0; x < w; x++) s[x] += t[(y + r) * w + x]
      n++
    }
    if (y - r - 1 >= 0) {
      for (let x = 0; x < w; x++) s[x] -= t[(y - r - 1) * w + x]
      n--
    }
    if (y >= 0) for (let x = 0; x < w; x++) o[y * w + x] = s[x] / n
  }
  return o
}

/** Acomoda la orilla del recorte a la orilla real de la tela, con la foto de guía. */
function orilla(gris: Float32Array, a: Float32Array, w: number, h: number): Float32Array {
  const r = 4
  const por = (x: Float32Array, y: Float32Array) => x.map((v, i) => v * y[i])
  const mg = promedio(gris, w, h, r)
  const ma = promedio(a, w, h, r)
  const ga = promedio(por(gris, a), w, h, r)
  const gg = promedio(por(gris, gris), w, h, r)
  const k = mg.map((v, i) => (ga[i] - v * ma[i]) / (gg[i] - v * v + 1e-4))
  const b = promedio(
    ma.map((v, i) => v - k[i] * mg[i]),
    w,
    h,
    r,
  )
  return promedio(k, w, h, r).map((v, i) => limitar((limitar(v * gris[i] + b[i], 0, 1) - 0.35) / 0.55, 0, 1))
}

/** Quita el gris del estudio que se cuela en la orilla: ahí manda el color de la tela más cercana. */
function telaEnLaOrilla(rgb: Float32Array[], a: Float32Array, w: number, h: number) {
  const firme = new Float32Array(a.length)
  const r = 2
  for (let y = r; y < h - r; y++)
    for (let x = r; x < w - r; x++) {
      let si = 1
      for (let j = -r; j <= r && si; j++) for (let i = -r; i <= r; i++) if (a[(y + j) * w + x + i] <= 0.97) si = 0
      firme[y * w + x] = si
    }
  // La tela crece hacia afuera, un punto por vuelta, promediando sus vecinos.
  const c = rgb.map((d) => d.map((v, i) => (firme[i] ? v : 0)))
  const lleno = Uint8Array.from(firme)
  let frente: number[] = []
  for (let i = 0; i < lleno.length; i++) if (!lleno[i] && a[i] > 0) frente.push(i)
  for (let k = 0; k < 14 && frente.length; k++) {
    const nuevos: number[] = []
    const quedan: number[] = []
    for (const i of frente) {
      const x = i % w
      let n = 0
      const s = [0, 0, 0]
      for (const j of [i - w - 1, i - w, i - w + 1, i - 1, i + 1, i + w - 1, i + w, i + w + 1]) {
        if (j < 0 || j >= lleno.length || !lleno[j] || Math.abs((j % w) - x) > 1) continue
        n++
        for (let q = 0; q < 3; q++) s[q] += c[q][j]
      }
      if (!n) {
        quedan.push(i)
        continue
      }
      for (let q = 0; q < 3; q++) c[q][i] = s[q] / n
      nuevos.push(i)
    }
    for (const i of nuevos) lleno[i] = 1
    frente = quedan
  }
  const cerca = promedio(firme, w, h, 2)
  for (let i = 0; i < a.length; i++) {
    if (!a[i] || !lleno[i]) continue
    const p = limitar((1 - cerca[i]) * 1.3, 0, 1) * 0.85
    for (let q = 0; q < 3; q++) rgb[q][i] += (c[q][i] - rgb[q][i]) * p
  }
}

/** Achica sin bordes oscuros: cada color pesa según lo que tape. */
function achicar(rgb: Float32Array[], a: Float32Array, w: number, h: number, alto: number): Foto {
  const e = Math.min(1, alto / h)
  const [W, H] = [Math.max(1, Math.round(w * e)), Math.max(1, Math.round(h * e))]
  const px = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) {
    const [a0, a1] = [(y * h) / H, ((y + 1) * h) / H]
    for (let x = 0; x < W; x++) {
      const [b0, b1] = [(x * w) / W, ((x + 1) * w) / W]
      let [t, s, r, g, b] = [0, 0, 0, 0, 0]
      for (let j = Math.floor(a0); j < Math.min(h, Math.ceil(a1)); j++) {
        const pj = Math.min(a1, j + 1) - Math.max(a0, j)
        for (let i = Math.floor(b0); i < Math.min(w, Math.ceil(b1)); i++) {
          const p = pj * (Math.min(b1, i + 1) - Math.max(b0, i))
          const k = j * w + i
          const pa = p * a[k]
          t += p
          s += pa
          r += pa * rgb[0][k]
          g += pa * rgb[1][k]
          b += pa * rgb[2][k]
        }
      }
      const q = (y * W + x) * 4
      if (!s) continue
      px[q] = r / s
      px[q + 1] = g / s
      px[q + 2] = b / s
      px[q + 3] = (255 * s) / t
    }
  }
  return { w: W, h: H, px }
}

export async function recortar(foto: Foto, mirar: Mirar): Promise<Resultado> {
  const { w, h, px } = foto
  // Dos miradas: la primera ubica la prenda; la segunda, más de cerca, dibuja la orilla con más detalle.
  const lejos = pieza(await mirarZona(foto, { x0: 0, y0: 0, x1: w, y1: h }, mirar), w, h)
  if (!lejos.area) return null
  const g = Math.round(0.06 * Math.max(w, h))
  const { caja: l } = lejos
  const zona = { x0: Math.max(0, l.x0 - g), y0: Math.max(0, l.y0 - g), x1: Math.min(w, l.x1 + g), y1: Math.min(h, l.y1 + g) }
  const vista = await mirarZona(foto, zona, mirar)
  resolverDudas(foto, vista, zona)
  const { m, caja, area } = pieza(vista, w, h)
  let [ambas, alguna, toca] = [0, 0, 0]
  for (let i = 0; i < m.length; i++) {
    ambas += m[i] & lejos.m[i]
    alguna += m[i] | lejos.m[i]
  }
  for (let x = 0; x < w; x++) toca += m[x] + m[(h - 1) * w + x]
  for (let y = 0; y < h; y++) toca += m[y * w] + m[y * w + w - 1]
  // Toca las orillas de la foto, ocupa muy poco o las dos miradas vieron cosas distintas: no está completa.
  if (toca / (2 * (w + h)) > 0.03 || area < 0.06 * w * h || ambas < 0.85 * alguna) return null

  // De aquí en adelante, solo el pedazo de la foto donde está la prenda.
  const M = 14
  const c = {
    x0: Math.max(0, caja.x0 - M),
    y0: Math.max(0, caja.y0 - M),
    x1: Math.min(w, caja.x1 + M),
    y1: Math.min(h, caja.y1 + M),
  }
  const [cw, ch] = [c.x1 - c.x0, c.y1 - c.y0]
  const rgb = [0, 1, 2].map((q) =>
    Float32Array.from({ length: cw * ch }, (_, i) => px[((c.y0 + ((i / cw) | 0)) * w + c.x0 + (i % cw)) * 4 + q]),
  )
  const sola = Float32Array.from({ length: cw * ch }, (_, i) => m[(c.y0 + ((i / cw) | 0)) * w + c.x0 + (i % cw)])
  const cercaDe = promedio(sola, cw, ch, 4)
  let a = sola.map((_, i) => (cercaDe[i] > 0 ? vista[(c.y0 + ((i / cw) | 0)) * w + c.x0 + (i % cw)] : 0))
  const gris = rgb[0].map((v, i) => (0.299 * v + 0.587 * rgb[1][i] + 0.114 * rgb[2][i]) / 255)
  a = orilla(gris, a, cw, ch).map((v, i) => (cercaDe[i] > 0 ? v : 0))
  telaEnLaOrilla(rgb, a, cw, ch)

  const f = { x0: cw, y0: ch, x1: 0, y1: 0 }
  for (let i = 0; i < a.length; i++)
    if (a[i] > 0.3) {
      const x = i % cw
      const y = (i / cw) | 0
      f.x0 = Math.min(f.x0, x)
      f.x1 = Math.max(f.x1, x + 1)
      f.y0 = Math.min(f.y0, y)
      f.y1 = Math.max(f.y1, y + 1)
    }
  const [fw, fh] = [f.x1 - f.x0, f.y1 - f.y0]
  if (fw < 40 || fh < 40) return null
  const justo = (d: Float32Array) =>
    Float32Array.from({ length: fw * fh }, (_, i) => d[(f.y0 + ((i / fw) | 0)) * cw + f.x0 + (i % fw)])
  const parte: Parte = fh / fw > 1.75 ? 'abajo' : 'arriba'
  const chica = achicar(rgb.map(justo), justo(a), fw, fh, ALTO[parte])
  const medida: Medida = [chica.w, chica.h, dondeCuelga(chica)]
  if (parte === 'abajo') medida.push(...pretina(chica))
  return { ...chica, parte, color: colorDe(chica), medida, revisar: !esEstudio(foto) }
}

/** Por dónde la agarra el gancho: lo primero de la prenda que aparece bajando por el centro. */
function dondeCuelga({ w, h, px }: Foto): number {
  const c = w >> 1
  for (let y = 0; y < h; y++)
    for (let x = Math.max(0, c - 6); x < Math.min(w, c + 6); x++) if (px[(y * w + x) * 4 + 3] > 140) return y
  return 0
}

/** Dónde empieza y termina la pretina: lo típico de las primeras filas, para que una etiqueta que se asome no la corra. */
function pretina({ w, h, px }: Foto): [number, number] {
  const [izq, der]: number[][] = [[], []]
  for (let y = Math.round(h * 0.02); y < h * 0.07; y++) {
    const hay = (x: number) => px[(y * w + x) * 4 + 3] > 140
    let [a, b] = [0, w - 1]
    while (a < w && !hay(a)) a++
    while (b > a && !hay(b)) b--
    if (a < w) {
      izq.push(a)
      der.push(b + 1)
    }
  }
  const medio = (v: number[], sino: number) => (v.length ? Math.round((v.sort((a, b) => a - b)[v.length >> 1] / w) * 1000) / 1000 : sino)
  return [medio(izq, 0.1), medio(der, 0.9)]
}

/**
 * La segunda foto es la misma prenda por el otro lado: de estudio, completa y con la misma silueta (volteada o no).
 * Una etiqueta, un bolsillo o un estampado de cerca no pasan.
 */
export function esElOtroLado(frente: Recortada, otra: Recortada): boolean {
  const proporcion = otra.w / otra.h / (frente.w / frente.h)
  if (otra.revisar || proporcion < 0.8 || proporcion > 1.25) return false
  const N = 96
  const silueta = ({ w, h, px }: Foto) =>
    Array.from({ length: N * N }, (_, i) => {
      const x = Math.floor((((i % N) + 0.5) * w) / N)
      const y = Math.floor(((((i / N) | 0) + 0.5) * h) / N)
      return px[(y * w + x) * 4 + 3] > 127
    })
  const [a, b] = [silueta(frente), silueta(otra)]
  const parecido = (en: (i: number) => number) => {
    let [ambas, alguna] = [0, 0]
    for (let i = 0; i < a.length; i++) {
      const [p, q] = [a[i], b[en(i)]]
      if (p && q) ambas++
      if (p || q) alguna++
    }
    return ambas / alguna
  }
  return Math.max(parecido((i) => i), parecido((i) => i - (i % N) + N - 1 - (i % N))) > 0.84
}

/** Solo distingue los colores vivos, que son los que chocan con un camuflado al girar. */
function colorDe({ px }: Foto): string {
  let [n, r, g, b, vivos] = [0, 0, 0, 0, 0]
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 200) continue
    n++
    const max = Math.max(px[i], px[i + 1], px[i + 2])
    const c = max - Math.min(px[i], px[i + 1], px[i + 2])
    if (c < 60 || c < max * 0.5) continue
    vivos++
    r += px[i]
    g += px[i + 1]
    b += px[i + 2]
  }
  if (vivos < n * 0.45) return ''
  const max = Math.max(r, g, b)
  const c = max - Math.min(r, g, b)
  const tono = ((max === r ? (g - b) / c + 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60) % 360
  if (tono < 14 || tono >= 335) return 'Rojo'
  if (tono < 40 && max / vivos > 165) return 'Naranja'
  if (tono >= 195 && tono < 250) return 'Azul'
  if (tono >= 250) return 'Morado'
  return ''
}

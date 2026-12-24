/**
 * Operaciones de imagen del editor de fotos. Todo trabaja con arreglos planos
 * (ancho × alto) y corre dentro de un worker, sin librerías ni servidor.
 */

export interface Mapa {
  w: number
  h: number
  d: Float32Array
}

export interface Mascara {
  w: number
  h: number
  d: Uint8Array
}

const GAMA = 2.2
/** 0–255 → luz lineal. */
export const LINEAL = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, GAMA))
export const aByte = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(Math.pow(v, 1 / GAMA) * 255))

export const limitar = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
export const suave = (v: number, a: number, b: number) => {
  const t = limitar((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/* ---------- color ---------- */

const SRGB = Float32Array.from({ length: 256 }, (_, i) => {
  const v = i / 255
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
})
// Raíz cúbica en tabla: se usa millones de veces.
const RAIZ = Float32Array.from({ length: 4097 }, (_, i) => {
  const t = i / 4096
  return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116
})
const f = (t: number) => RAIZ[t >= 1 ? 4096 : (t * 4096 + 0.5) | 0]

export function labDeRgb(r: number, g: number, b: number): [number, number, number] {
  const R = SRGB[r]
  const G = SRGB[g]
  const B = SRGB[b]
  const x = f((0.412453 * R + 0.35758 * G + 0.180423 * B) / 0.950456)
  const yy = 0.212671 * R + 0.71516 * G + 0.072169 * B
  const y = f(yy)
  const z = f((0.019334 * R + 0.119193 * G + 0.950227 * B) / 1.088754)
  return [yy > 0.008856 ? 116 * y - 16 : 903.3 * yy, 500 * (x - y), 200 * (y - z)]
}

/** Lab → luz lineal (gama 2.2, la misma de LINEAL). */
export function linealDeLab(L: number, a: number, b: number): [number, number, number] {
  const fy = (L + 16) / 116
  const fx = fy + a / 500
  const fz = fy - b / 200
  const inv = (t: number) => (t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787)
  const x = inv(fx) * 0.950456
  const y = inv(fy)
  const z = inv(fz) * 1.088754
  const c = (v: number) => {
    const s = v <= 0.0031308 ? 12.92 * Math.max(v, 0) : 1.055 * Math.pow(v, 1 / 2.4) - 0.055
    return Math.pow(limitar(s, 0, 1), GAMA)
  }
  return [
    c(3.240479 * x - 1.53715 * y - 0.498535 * z),
    c(-0.969256 * x + 1.875991 * y + 0.041556 * z),
    c(0.055648 * x - 0.204043 * y + 1.057311 * z),
  ]
}

/* ---------- desenfoque ---------- */

function pasada(o: Float32Array, s: Float32Array, n: number, m: number, paso: number, salto: number, k: Float32Array) {
  const r = (k.length - 1) / 2
  const linea = new Float32Array(n + 2 * r)
  for (let j = 0; j < m; j++) {
    const base = j * salto
    for (let i = 0; i < n; i++) linea[i + r] = o[base + i * paso]
    for (let i = 0; i < r; i++) {
      // Borde en espejo.
      linea[r - 1 - i] = linea[r + Math.min(i + 1, n - 1)]
      linea[n + r + i] = linea[n + r - 1 - Math.min(i + 1, n - 1)]
    }
    for (let i = 0; i < n; i++) {
      let v = 0
      for (let q = 0; q < k.length; q++) v += linea[i + q] * k[q]
      s[base + i * paso] = v
    }
  }
}

export function desenfocar(d: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.max(1, Math.ceil(sigma * 3))
  const k = new Float32Array(2 * r + 1)
  let t = 0
  for (let i = -r; i <= r; i++) t += k[i + r] = Math.exp((-i * i) / (2 * sigma * sigma))
  for (let i = 0; i < k.length; i++) k[i] /= t
  const a = new Float32Array(d.length)
  const b = new Float32Array(d.length)
  pasada(d, a, w, h, 1, w, k)
  pasada(a, b, h, w, w, 1, k)
  return b
}

/* ---------- tamaño ---------- */

/** Reduce promediando bloques de q × q. */
export function reducir(d: Float32Array, w: number, h: number, q: number): Mapa {
  const W = Math.floor(w / q)
  const H = Math.floor(h / q)
  const s = new Float32Array(W * H)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = 0
      for (let j = 0; j < q; j++) {
        const f0 = (y * q + j) * w + x * q
        for (let i = 0; i < q; i++) v += d[f0 + i]
      }
      s[y * W + x] = v / (q * q)
    }
  return { w: W, h: H, d: s }
}

export function ampliar(m: Mapa, w: number, h: number): Float32Array {
  const s = new Float32Array(w * h)
  const ex = m.w / w
  const ey = m.h / h
  const X0 = new Int32Array(w)
  const TX = new Float32Array(w)
  for (let x = 0; x < w; x++) {
    const u = limitar((x + 0.5) * ex - 0.5, 0, m.w - 1)
    X0[x] = Math.min(m.w - 2, u | 0)
    TX[x] = u - X0[x]
  }
  for (let y = 0; y < h; y++) {
    const v = limitar((y + 0.5) * ey - 0.5, 0, m.h - 1)
    const y0 = Math.min(m.h - 2, v | 0)
    const ty = v - y0
    const a = y0 * m.w
    const b = a + m.w
    for (let x = 0; x < w; x++) {
      const i = X0[x]
      const t = TX[x]
      const p = m.d[a + i] * (1 - t) + m.d[a + i + 1] * t
      const q = m.d[b + i] * (1 - t) + m.d[b + i + 1] * t
      s[y * w + x] = p * (1 - ty) + q * ty
    }
  }
  return s
}

/**
 * Completa los huecos con el color de la tela vecina: cerca del borde usa un
 * promedio angosto y, donde no hay tela alrededor, uno cada vez más ancho.
 */
export function rellenar(canales: Float32Array[], peso: Uint8Array, w: number, h: number): Float32Array[] {
  const q = 4
  const p = reducir(Float32Array.from(peso), w, h, q)
  const sigmas = [40, 17, 7.5, 3]
  const pesos = sigmas.map((s) => desenfocar(p.d, p.w, p.h, s))
  return canales.map((c) => {
    const v = new Float32Array(c.length)
    for (let i = 0; i < c.length; i++) if (peso[i]) v[i] = c[i]
    const r = reducir(v, w, h, q)
    let salida: Float32Array | null = null
    sigmas.forEach((s, n) => {
      const num = desenfocar(r.d, r.w, r.h, s)
      const den = pesos[n]
      const capa = new Float32Array(num.length)
      for (let i = 0; i < num.length; i++) {
        const e = num[i] / Math.max(den[i], 1e-5)
        const a = salida ? limitar(den[i] / 0.35, 0, 1) : 1
        capa[i] = salida ? salida[i] * (1 - a) + e * a : e
      }
      salida = capa
    })
    return ampliar({ w: r.w, h: r.h, d: salida! }, w, h)
  })
}

/* ---------- máscaras ---------- */

/** Distancia (en pasos horizontales y verticales) hasta el punto más cercano que vale `valor`. */
function distancia(m: Uint8Array, w: number, h: number, valor: number, bordeCuenta: boolean): Int32Array {
  const INF = 1 << 20
  const d = new Int32Array(w * h)
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      if (m[i] === valor) continue
      let v = bordeCuenta && (x === 0 || y === 0) ? 1 : INF
      if (x && d[i - 1] + 1 < v) v = d[i - 1] + 1
      if (y && d[i - w] + 1 < v) v = d[i - w] + 1
      d[i] = v
    }
  for (let y = h - 1, i = w * h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--, i--) {
      let v = d[i]
      if (bordeCuenta && (x === w - 1 || y === h - 1) && v > 1) v = 1
      if (x < w - 1 && d[i + 1] + 1 < v) v = d[i + 1] + 1
      if (y < h - 1 && d[i + w] + 1 < v) v = d[i + w] + 1
      d[i] = v
    }
  return d
}

export function encoger(m: Uint8Array, w: number, h: number, n: number): Uint8Array {
  const d = distancia(m, w, h, 0, true)
  return Uint8Array.from(d, (v) => (v > n ? 1 : 0))
}

export function engordar(m: Uint8Array, w: number, h: number, n: number): Uint8Array {
  const d = distancia(m, w, h, 1, false)
  return Uint8Array.from(d, (v) => (v <= n ? 1 : 0))
}

export interface Grupo {
  id: number
  area: number
  x0: number
  y0: number
  x1: number
  y1: number
}

/** Separa la máscara en grupos de píxeles vecinos. */
export function agrupar(m: Uint8Array, w: number, h: number): { mapa: Int32Array; grupos: Grupo[] } {
  const mapa = new Int32Array(w * h)
  const pila = new Int32Array(w * h)
  const grupos: Grupo[] = []
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || mapa[i]) continue
    const g: Grupo = { id: grupos.length + 1, area: 0, x0: w, y0: h, x1: 0, y1: 0 }
    let n = 0
    pila[n++] = i
    mapa[i] = g.id
    while (n) {
      const p = pila[--n]
      const y = (p / w) | 0
      const x = p - y * w
      g.area++
      if (x < g.x0) g.x0 = x
      if (x > g.x1) g.x1 = x
      if (y < g.y0) g.y0 = y
      if (y > g.y1) g.y1 = y
      if (x > 0 && m[p - 1] && !mapa[p - 1]) (mapa[p - 1] = g.id), (pila[n++] = p - 1)
      if (x < w - 1 && m[p + 1] && !mapa[p + 1]) (mapa[p + 1] = g.id), (pila[n++] = p + 1)
      if (y > 0 && m[p - w] && !mapa[p - w]) (mapa[p - w] = g.id), (pila[n++] = p - w)
      if (y < h - 1 && m[p + w] && !mapa[p + w]) (mapa[p + w] = g.id), (pila[n++] = p + w)
    }
    grupos.push(g)
  }
  return { mapa, grupos }
}

export function mayorGrupo(m: Uint8Array, w: number, h: number): Uint8Array {
  const { mapa, grupos } = agrupar(m, w, h)
  if (!grupos.length) return m
  const id = grupos.reduce((a, b) => (b.area > a.area ? b : a)).id
  return Uint8Array.from(mapa, (v) => (v === id ? 1 : 0))
}

/** Rellena los huecos que no llegan al borde de la imagen. */
export function sinHuecos(m: Uint8Array, w: number, h: number): Uint8Array {
  const fuera = Uint8Array.from(m, (v) => (v ? 0 : 1))
  const { mapa, grupos } = agrupar(fuera, w, h)
  const abierto = new Uint8Array(grupos.length + 1)
  for (const g of grupos) if (g.x0 === 0 || g.y0 === 0 || g.x1 === w - 1 || g.y1 === h - 1) abierto[g.id] = 1
  return Uint8Array.from(mapa, (v) => (v && abierto[v] ? 0 : 1))
}

/* ---------- medidas ---------- */

export function percentil(v: ArrayLike<number>, p: number): number {
  if (!v.length) return 0
  const o = Float32Array.from(v).sort()
  const i = limitar((p / 100) * (o.length - 1), 0, o.length - 1)
  const a = Math.floor(i)
  return o[a] + (o[Math.min(a + 1, o.length - 1)] - o[a]) * (i - a)
}

/** Mediana de los puntos marcados (toma una muestra si son demasiados). */
export function mediana(d: Float32Array, m: Uint8Array): number {
  let n = 0
  for (let i = 0; i < m.length; i++) n += m[i]
  const cada = Math.max(1, Math.floor(n / 40000))
  const v: number[] = []
  for (let i = 0, k = 0; i < m.length; i++) if (m[i] && k++ % cada === 0) v.push(d[i])
  return percentil(v, 50)
}

/* ---------- mover ---------- */

/** x' = a·x − b·y + c,  y' = b·x + a·y + d */
export interface Giro {
  a: number
  b: number
  c: number
  d: number
}

export const aplicar = (g: Giro, x: number, y: number): [number, number] => [g.a * x - g.b * y + g.c, g.b * x + g.a * y + g.d]

export function inverso(g: Giro): Giro {
  const n = g.a * g.a + g.b * g.b
  const a = g.a / n
  const b = -g.b / n
  return { a, b, c: -(a * g.c - b * g.d), d: -(b * g.c + a * g.d) }
}

/** Lee un punto entre píxeles con una curva suave (nítida, sin escalones). */
export function leer(d: Float32Array, w: number, h: number, x: number, y: number): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  if (x0 < -1 || y0 < -1 || x0 > w || y0 > h) return 0
  const tx = x - x0
  const ty = y - y0
  const kx = curva(tx)
  const X = [limitar(x0 - 1, 0, w - 1), limitar(x0, 0, w - 1), limitar(x0 + 1, 0, w - 1), limitar(x0 + 2, 0, w - 1)]
  const ky = curva(ty)
  let v = 0
  for (let j = 0; j < 4; j++) {
    const f0 = limitar(y0 - 1 + j, 0, h - 1) * w
    v += ky[j] * (kx[0] * d[f0 + X[0]] + kx[1] * d[f0 + X[1]] + kx[2] * d[f0 + X[2]] + kx[3] * d[f0 + X[3]])
  }
  return v
}

function curva(t: number): [number, number, number, number] {
  const t2 = t * t
  const t3 = t2 * t
  return [-0.5 * t + t2 - 0.5 * t3, 1 - 2.5 * t2 + 1.5 * t3, 0.5 * t + 2 * t2 - 1.5 * t3, -0.5 * t2 + 0.5 * t3]
}

/** Las dos ruedas de "Arma tu pinta": arriba camisetas, buzos y chaquetas; abajo pantalones. Todo se dibuja en un lienzo
 * transparente: la pared va detrás. */
import type { Parte } from './pinta'

interface Recorte {
  c: HTMLCanvasElement
  w: number
  h: number
}
interface Rueda {
  k: Parte
  ids: string[]
  /** En qué puesto va; con decimales mientras gira. */
  pos: number
  fija: boolean
  anim: { de: number; a: number; ms: number; t0: number } | null
  /** 1 quieta, 0 girando: con pocas prendas la rueda las repite al girar, pero quieta cada una sale una sola vez. */
  calma: number
  R: number
}

const PASO = Math.PI / 6 // 12 puestos por rueda
const SOMBRA = 26
const mod = (a: number, n: number) => ((a % n) + n) % n
const suave = (t: number) => (t >= 1 ? 1 : 1 - (1 - t) ** 5)

/** Los recortes se guardan entre pantallas: al volver al inicio no se bajan otra vez. */
const recortes = new Map<string, Promise<Recorte | null>>()
function cargarRecorte(url: string): Promise<Recorte | null> {
  const ya = recortes.get(url)
  if (ya) return ya
  const nuevo = new Promise<Recorte | null>((ok) => {
    const im = new Image()
    im.onerror = () => ok(null)
    im.onload = () => {
      // La sombra se dibuja una sola vez, aquí, para que girar sea liviano.
      const c = document.createElement('canvas')
      c.width = im.width + 2 * SOMBRA
      c.height = im.height + 2 * SOMBRA
      const q = c.getContext('2d')!
      q.shadowColor = 'rgba(0,0,0,.45)'
      q.shadowBlur = 18
      q.shadowOffsetX = 9
      q.shadowOffsetY = 11
      q.drawImage(im, SOMBRA, SOMBRA)
      ok({ c, w: im.width, h: im.height })
    }
    im.src = url
  })
  recortes.set(url, nuevo)
  return nuevo
}

export class Ruedas {
  private cx: CanvasRenderingContext2D
  private r: Record<Parte, Rueda>
  private fotos = new Map<string, Recorte>()
  private g: { w: number; h: number; e: number; u: number; y0: number; orillas: [CanvasGradient, number, number, number, number][] } | null = null
  private pedido = 0
  private anterior = 0
  private lugar = 0
  private toque: { r: Rueda; x: number; de: number; v: number; ux: number; ut: number } | null = null
  private quieto = matchMedia('(prefers-reduced-motion: reduce)')
  private ro: ResizeObserver
  private viva = true

  constructor(
    private lienzo: HTMLCanvasElement,
    private alCambiar: () => void,
    /** De dónde se baja el recorte de una prenda. */
    private urlDe: (id: string) => string | undefined,
    /** En qué puesto van las dos ruedas y qué tan rápido pasan, en puestos por segundo. */
    private alMover: (lugar: number, vel: number) => void,
  ) {
    this.cx = lienzo.getContext('2d')!
    const nueva = (k: Parte): Rueda => ({ k, ids: [], pos: 0, fija: false, anim: null, calma: 1, R: 0 })
    this.r = { arriba: nueva('arriba'), abajo: nueva('abajo') }
    this.ro = new ResizeObserver(() => this.medir())
    this.ro.observe(lienzo)
    lienzo.addEventListener('pointerdown', this.bajar)
    lienzo.addEventListener('pointermove', this.arrastrar)
    lienzo.addEventListener('pointerup', this.soltar)
    lienzo.addEventListener('pointercancel', this.soltar)
  }

  cerrar() {
    this.viva = false
    this.ro.disconnect()
    cancelAnimationFrame(this.pedido)
    this.lienzo.removeEventListener('pointerdown', this.bajar)
    this.lienzo.removeEventListener('pointermove', this.arrastrar)
    this.lienzo.removeEventListener('pointerup', this.soltar)
    this.lienzo.removeEventListener('pointercancel', this.soltar)
  }

  /** Baja los recortes que se ven de entrada y, después, los demás que se pidan. */
  async cargar(ids: string[] = []) {
    const vistos = (['arriba', 'abajo'] as const).flatMap((k) => [0, 1, -1].map((d) => this.idEn(this.r[k], Math.round(this.r[k].pos) + d)))
    const orden = [...new Set([...vistos.filter((x): x is string => !!x), ...ids])]
    await Promise.all(
      orden.map(async (id) => {
        const url = this.urlDe(id)
        const f = url ? await cargarRecorte(url) : null
        if (f && this.viva) {
          this.fotos.set(id, f)
          this.pintar()
        }
      }),
    )
  }

  private idEn(r: Rueda, k: number): string | undefined {
    return r.ids.length ? r.ids[mod(k, r.ids.length)] : undefined
  }
  elegida(k: Parte): string | undefined {
    return this.idEn(this.r[k], Math.round(this.r[k].pos))
  }
  girando() {
    return !!(this.r.arriba.anim || this.r.abajo.anim)
  }
  giraAhora(k: Parte) {
    return !!this.r[k].anim
  }
  fijar(k: Parte, si: boolean) {
    this.r[k].fija = si
  }

  /** Cambia las prendas de una rueda. Si la que estaba ya no sirve, la rueda corre hasta una que sí. */
  poner(k: Parte, ids: string[], elegir?: string) {
    const r = this.r[k]
    const era = elegir ?? this.elegida(k)
    const primera = !r.ids.length
    r.ids = ids
    r.anim = null
    const i = era ? ids.indexOf(era) : -1
    if (i >= 0 || primera) r.pos = Math.max(0, i)
    else {
      r.pos = -3
      this.mover(r, 0, 900)
    }
    this.pintar()
    this.alCambiar()
  }

  /** Lleva cada rueda libre a la prenda pedida, dando vueltas. */
  girarHasta(meta: Record<Parte, string>) {
    const { arriba, abajo } = this.r
    this.ir(arriba, meta.arriba, 7, 1900)
    this.ir(abajo, meta.abajo, arriba.fija ? 7 : 10, arriba.fija ? 1900 : 2500)
  }
  private ir(r: Rueda, id: string, vueltas: number, ms: number) {
    const n = r.ids.length
    if (r.fija || !n) return
    const ya = Math.round(r.pos)
    let d = mod(r.ids.indexOf(id) - ya, n)
    while (d < vueltas) d += n
    this.mover(r, ya + d, ms)
  }
  /** Vuelve a una pinta anterior por el camino corto. */
  volverA(meta: Record<Parte, string>) {
    for (const r of [this.r.arriba, this.r.abajo]) {
      const n = r.ids.length
      const i = r.ids.indexOf(meta[r.k])
      if (i < 0) continue
      const ya = Math.round(r.pos)
      let d = mod(i - ya, n)
      if (d > n / 2) d -= n
      this.mover(r, ya + d, 700)
    }
  }
  private mover(r: Rueda, a: number, ms: number) {
    if (this.quieto.matches || Math.abs(a - r.pos) < 0.001) {
      r.pos = a
      r.anim = null
    } else r.anim = { de: r.pos, a, ms, t0: performance.now() }
    this.alCambiar()
    this.pintar()
  }

  /* ---------- dibujo ---------- */
  private medir() {
    const { width: w, height: h } = this.lienzo.getBoundingClientRect()
    if (!w || !h) return
    const { cx } = this
    const e = Math.min(devicePixelRatio || 1, 2.5)
    this.lienzo.width = Math.round(w * e)
    this.lienzo.height = Math.round(h * e)
    const aire = Math.min(70, h * 0.04)
    const u = Math.min((h - 2 * aire) / 2.3, w * 0.56) // alto de una camiseta
    const y0 = (h - u * 2.3) / 2 + u * 0.97 // la cintura, donde se tocan los círculos
    this.r.arriba.R = u * 2.3
    this.r.abajo.R = u * 2.42
    // En las orillas la ropa se desvanece en lugar de cortarse.
    const orilla = (x0: number, a0: number, x1: number, a1: number) => {
      const g = cx.createLinearGradient(x0, a0, x1, a1)
      g.addColorStop(0, '#000')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      return g
    }
    const f = u * 0.3
    const l = Math.min(u * 0.5, w * 0.12)
    this.g = {
      w, h, e, u, y0,
      orillas: [
        [orilla(0, 0, 0, f), -1, -1, w + 2, f + 1],
        [orilla(0, h, 0, h - f), -1, h - f, w + 2, f + 2],
        [orilla(0, 0, l, 0), -1, -1, l + 1, h + 2],
        [orilla(w, 0, w - l, 0), w - l, -1, l + 2, h + 2],
      ],
    }
    this.cuadro(performance.now()) // de una vez: al cambiar de tamaño el lienzo queda en blanco
  }
  private repetida(r: Rueda, k: number) {
    const d = k - Math.round(r.pos)
    const n = r.ids.length
    return 2 * d > n || 2 * d <= -n
  }
  private centro(r: Rueda) {
    return r.k === 'arriba' ? this.g!.y0 - r.R : this.g!.y0 + r.R
  }
  /** Una línea fina con marcas, como la carátula de un reloj: diez por puesto y una más larga entre prenda y prenda. */
  private disco(r: Rueda) {
    const { cx } = this
    const { w, u } = this.g!
    const top = r.k === 'arriba'
    const base = top ? Math.PI / 2 : -Math.PI / 2
    const s = top ? -1 : 1
    const medio = Math.round(r.pos)
    const giro = r.pos * PASO * s
    cx.save()
    cx.translate(w / 2, this.centro(r))
    cx.strokeStyle = `rgba(222,210,186,${u > 200 ? 0.5 : 0.42})`
    cx.lineWidth = u > 200 ? 1 : 0.8
    cx.beginPath()
    cx.arc(0, 0, r.R, 0, 7)
    cx.stroke()
    cx.beginPath()
    for (let i = (medio - 4) * 10; i <= (medio + 4) * 10; i++) {
      const m = base + s * (i / 10) * PASO - giro
      const l = u * (mod(i, 10) === 5 ? 0.05 : 0.02)
      cx.moveTo(Math.cos(m) * r.R, Math.sin(m) * r.R)
      cx.lineTo(Math.cos(m) * (r.R - l), Math.sin(m) * (r.R - l))
    }
    cx.stroke()
    cx.restore()
  }
  private ropa(r: Rueda, lados: boolean) {
    const { cx } = this
    const { w: ancho, u } = this.g!
    const top = r.k === 'arriba'
    const s = top ? -1 : 1
    /** Alto de una camiseta o de un pantalón largo; lo muy ancho, como una pantaloneta, sale más bajo. */
    const alto = (f: Recorte) => Math.min(top ? u : u * 1.42, ((top ? 1.15 : 0.8) * u * f.h) / f.w)
    const medio = Math.round(r.pos)
    for (const d0 of lados ? [-3, 3, -2, 2, -1, 1] : [0]) {
      const k = medio + d0
      const f = this.fotos.get(this.idEn(r, k) ?? '')
      // Quieta se ve una a cada lado; las demás solo entran mientras gira.
      const pasa = this.repetida(r, k) || Math.abs(d0) > 1 ? 1 - r.calma : 1
      if (!f || !pasa) continue
      const d = Math.abs(k - r.pos)
      const z = Math.max(0, 1 - d)
      const H = alto(f)
      const h = H * (0.7 + 0.3 * z)
      const w = (h * f.w) / f.h
      const o = (SOMBRA * h) / f.h
      const dentro = r.R - 24 - h / 2
      const c = dentro + (r.R - H / 2 + u * (top ? 0.06 : 0.09) - dentro) * z
      cx.save()
      cx.globalAlpha = Math.min(1, d > 1 ? 0.42 - 0.1 * (d - 1) : 0.42 + 0.58 * Math.min(1, z * 1.5)) * pasa
      cx.translate(ancho / 2, this.centro(r))
      cx.rotate(s * (k - r.pos) * PASO)
      cx.translate(0, (top ? 1 : -1) * c)
      cx.drawImage(f.c, -w / 2 - o, -h / 2 - o, w + 2 * o, h + 2 * o)
      cx.restore()
    }
  }
  private cuadro = (ahora: number) => {
    this.pedido = 0
    let sigue = false
    const dt = Math.min(60, Math.max(1, ahora - this.anterior))
    this.anterior = ahora
    const ruedas = [this.r.abajo, this.r.arriba]
    const lugar = () => this.r.abajo.pos + this.r.arriba.pos
    const antes = this.lugar
    for (const r of ruedas) {
      if (r.anim) {
        const m = r.anim
        const t = Math.min(1, Math.max(0, (ahora - m.t0) / m.ms))
        r.pos = m.de + (m.a - m.de) * suave(t)
        if (t >= 1) {
          r.pos = m.a
          r.anim = null
          this.alCambiar()
        }
        sigue = true
      }
      const quiero = r.anim || this.toque?.r === r ? 0 : 1
      if (r.calma !== quiero) {
        r.calma = quiero ? Math.min(1, r.calma + 0.004 * dt) : Math.max(0, r.calma - 0.012 * dt)
        sigue = true
      }
    }
    if (this.g) {
      const { cx, g } = this
      cx.setTransform(g.e, 0, 0, g.e, 0, 0)
      cx.imageSmoothingQuality = 'high'
      cx.clearRect(-1, -1, g.w + 2, g.h + 2)
      for (const r of ruedas) this.disco(r)
      for (const r of ruedas) this.ropa(r, true)
      cx.globalCompositeOperation = 'destination-out'
      for (const [f, x, y, w, h] of g.orillas) {
        cx.fillStyle = f
        cx.fillRect(x, y, w, h)
      }
      cx.globalCompositeOperation = 'source-over'
      for (const r of ruedas) this.ropa(r, false)
    }
    this.lugar = lugar()
    this.alMover(this.lugar, ((this.lugar - antes) / dt) * 1000)
    if (sigue) this.pintar()
  }
  private pintar() {
    if (this.viva) this.pedido ||= requestAnimationFrame(this.cuadro)
  }

  /* ---------- dedo y ratón ---------- */
  private bajar = (e: PointerEvent) => {
    if (this.girando() || !this.g) return
    const r = e.clientY - this.lienzo.getBoundingClientRect().top < this.g.y0 ? this.r.arriba : this.r.abajo
    if (r.fija || r.ids.length < 2) return
    this.toque = { r, x: e.clientX, de: r.pos, v: 0, ux: e.clientX, ut: e.timeStamp }
    try {
      this.lienzo.setPointerCapture(e.pointerId)
    } catch {
      /* el dedo ya se levantó */
    }
  }
  private arrastrar = (e: PointerEvent) => {
    const t = this.toque
    if (!t || !this.g) return
    const antes = Math.round(t.r.pos)
    t.r.pos = t.de - (e.clientX - t.x) / (this.g.u * 0.92)
    const dt = e.timeStamp - t.ut
    if (dt > 0) t.v = 0.6 * t.v + (0.4 * (e.clientX - t.ux)) / dt
    t.ux = e.clientX
    t.ut = e.timeStamp
    if (Math.round(t.r.pos) !== antes) this.alCambiar()
    this.pintar()
  }
  private soltar = (e: PointerEvent) => {
    const t = this.toque
    if (!t || !this.g) return
    this.toque = null
    const { r } = t
    if (e.type === 'pointerup' && Math.abs(e.clientX - t.x) < 6) {
      const lado = e.clientX - this.lienzo.getBoundingClientRect().left - this.g.w / 2
      const k = Math.round(t.de) + (Math.abs(lado) > this.g.u * 0.48 ? Math.sign(lado) : 0)
      r.pos = Math.round(t.de)
      if (this.repetida(r, k)) this.pintar()
      else this.mover(r, k, 450)
      return
    }
    const empuje = Math.abs(t.v) > 0.25 ? -t.v * 3.2 : 0
    this.mover(r, Math.round(r.pos + empuje), 420 + Math.abs(empuje) * 160)
  }
}

import { urlFoto } from './supabase'
import { GENEROS, type Genero } from './types'

/** Lo que necesita la imagen para el estado (sale igual desde la app y desde el catálogo). */
export interface DatosEstado {
  nombre: string
  marca: string | null
  genero?: Genero | null
  precio: number
  precio_antes: number | null
  foto: string | null
  unica: boolean
  tienda: string
  whatsapp: string | null
  instagram: string | null
}

export type Plantilla = 'portada' | 'estudio'
export const PLANTILLAS: Record<Plantilla, string> = { portada: 'Foto completa', estudio: 'Estudio' }

/** Qué dice abajo: "Compra por interno" (en tus redes) o el WhatsApp (cuando la comparte un cliente). */
export type Pedido = 'interno' | 'whatsapp'
export const PEDIDOS: Record<Pedido, string> = { interno: 'Compra por interno', whatsapp: 'WhatsApp' }

const W = 1080
const H = 1920
const NEGRO = '#0d0c0a'
const CREMA = '#efe4cb'
const ROJO = '#e0241b'
const TITULOS = 'Oswald, "Arial Narrow", sans-serif'
const TEXTO = 'Inter, system-ui, sans-serif'

const pesos = (n: number) => '$ ' + Math.round(n).toLocaleString('es-CO')

function cargar(src: string): Promise<HTMLImageElement | null> {
  return new Promise((ok) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => ok(img)
    img.onerror = () => ok(null)
    img.src = src
  })
}

/** Dibuja la imagen llenando el recuadro (recorta lo que sobra, centrada). */
function cubrir(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const e = Math.max(w / img.width, h / img.height)
  const iw = img.width * e
  const ih = img.height * e
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih)
  ctx.restore()
}

/** Texto con espacio entre letras (no todos los celulares soportan letterSpacing en canvas). */
function espaciado(ctx: CanvasRenderingContext2D, texto: string, x: number, y: number, esp: number, alin: 'izq' | 'centro' | 'der' = 'izq') {
  const letras = [...texto]
  const ancho = letras.reduce((s, l) => s + ctx.measureText(l).width, 0) + esp * (letras.length - 1)
  let cx = alin === 'centro' ? x - ancho / 2 : alin === 'der' ? x - ancho : x
  ctx.textAlign = 'left'
  for (const l of letras) {
    ctx.fillText(l, cx, y)
    cx += ctx.measureText(l).width + esp
  }
  return ancho
}

/** Parte el nombre en máximo 2 líneas; si no cabe, termina en "…". */
function lineas(ctx: CanvasRenderingContext2D, texto: string, ancho: number): string[] {
  const palabras = texto.split(/\s+/)
  const res: string[] = []
  let actual = ''
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p
    if (ctx.measureText(prueba).width <= ancho || !actual) actual = prueba
    else {
      res.push(actual)
      actual = p
    }
  }
  if (actual) res.push(actual)
  if (res.length <= 2) return res
  let ultima = res.slice(1).join(' ')
  while (ctx.measureText(ultima + '…').width > ancho && ultima.length > 1) ultima = ultima.slice(0, -1)
  return [res[0], ultima.trimEnd() + '…']
}

/** Etiquetas sobre la foto: "PIEZA ÚNICA" (negra con línea roja) y "-23%" (roja). */
function insignias(ctx: CanvasRenderingContext2D, d: DatosEstado, x: number, y: number) {
  ctx.font = `500 30px ${TITULOS}`
  ctx.textBaseline = 'middle'
  let cy = y
  if (d.precio_antes && d.precio_antes > d.precio) {
    const t = `-${Math.floor((1 - d.precio / d.precio_antes) * 100)}%`
    const w = ctx.measureText(t).width + 4 * (t.length - 1) + 36
    ctx.fillStyle = '#b3261e'
    ctx.fillRect(x, cy, w, 56)
    ctx.fillStyle = '#fff'
    espaciado(ctx, t, x + 18, cy + 29, 4)
    cy += 70
  }
  if (d.unica) {
    const t = 'PIEZA ÚNICA'
    const w = ctx.measureText(t).width + 6 * (t.length - 1) + 40
    ctx.fillStyle = NEGRO
    ctx.fillRect(x, cy, w, 56)
    ctx.fillStyle = ROJO
    ctx.fillRect(x, cy, 6, 56)
    ctx.fillStyle = '#fff'
    espaciado(ctx, t, x + 22, cy + 29, 6)
  }
  ctx.textBaseline = 'alphabetic'
}

/** Marca, nombre y precio desde `y` hacia abajo; devuelve dónde terminó. */
function textos(ctx: CanvasRenderingContext2D, d: DatosEstado, x: number, y: number, tam: number) {
  const linea = [d.marca, d.genero && GENEROS[d.genero]].filter(Boolean).join(' · ').toUpperCase()
  if (linea) {
    ctx.font = `600 26px ${TEXTO}`
    ctx.fillStyle = 'rgba(255,255,255,0.6)'
    espaciado(ctx, linea, x, y, 7)
    y += 30
  }
  ctx.font = `500 ${tam}px ${TITULOS}`
  ctx.fillStyle = '#fff'
  for (const l of lineas(ctx, d.nombre.toUpperCase(), W - 2 * x)) {
    y += tam * 1.08
    espaciado(ctx, l, x, y, 2)
  }
  y += tam * 1.38
  ctx.font = `500 ${Math.round(tam * 1.05)}px ${TITULOS}`
  const w = espaciado(ctx, pesos(d.precio), x, y, 1)
  if (d.precio_antes && d.precio_antes > d.precio) {
    ctx.font = `400 38px ${TEXTO}`
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    const antes = pesos(d.precio_antes)
    const ax = x + w + 28
    ctx.fillText(antes, ax, y - 4)
    ctx.fillRect(ax, y - 17, ctx.measureText(antes).width, 3)
  }
  return y
}

/** Pie: cómo pedirla (WhatsApp) e Instagram. */
function pie(ctx: CanvasRenderingContext2D, d: DatosEstado, y: number, pedido: Pedido) {
  ctx.fillStyle = 'rgba(255,255,255,0.14)'
  ctx.fillRect(80, y - 70, W - 160, 2)
  ctx.fillStyle = ROJO
  ctx.fillRect(80, y - 34, 6, 74)
  const tel = (d.whatsapp ?? '').replace(/\D/g, '').replace(/^57(?=\d{10}$)/, '')
  const [arriba, grande] =
    pedido === 'interno' || tel.length !== 10
      ? ['ESCRÍBENOS', 'COMPRA POR INTERNO']
      : ['PÍDELA POR WHATSAPP', `${tel.slice(0, 3)} ${tel.slice(3, 6)} ${tel.slice(6)}`]
  ctx.font = `500 26px ${TITULOS}`
  ctx.fillStyle = 'rgba(255,255,255,0.65)'
  espaciado(ctx, arriba, 108, y - 6, 6)
  ctx.font = `500 44px ${TITULOS}`
  ctx.fillStyle = '#fff'
  espaciado(ctx, grande, 108, y + 40, 3)
  if (d.instagram) {
    ctx.font = `500 30px ${TEXTO}`
    ctx.fillStyle = CREMA
    const t = `@${d.instagram.replace(/^@/, '')}`
    ctx.textAlign = 'right'
    ctx.fillText(t, W - 80, y + 36)
    ctx.textAlign = 'left'
  }
}

async function logo(ctx: CanvasRenderingContext2D, x: number, y: number, tam: number) {
  const img = await cargar('/logo.png')
  if (!img) return
  ctx.save()
  ctx.beginPath()
  ctx.arc(x + tam / 2, y + tam / 2, tam / 2, 0, Math.PI * 2)
  ctx.clip()
  ctx.drawImage(img, x, y, tam, tam)
  ctx.restore()
}

/** Imagen vertical 1080×1920 para estados de WhatsApp e historias de Instagram. */
export async function crearEstado(d: DatosEstado, plantilla: Plantilla, pedido: Pedido): Promise<Blob> {
  await Promise.all(
    [`500 72px Oswald`, `600 26px Inter`, `400 38px Inter`, `500 30px Inter`].map((f) => document.fonts.load(f).catch(() => undefined)),
  )
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const foto = d.foto ? await cargar(urlFoto(d.foto)) : null

  ctx.fillStyle = NEGRO
  ctx.fillRect(0, 0, W, H)

  if (plantilla === 'estudio') {
    const luz = ctx.createRadialGradient(W / 2, 760, 50, W / 2, 760, 900)
    luz.addColorStop(0, 'rgba(255,255,255,0.07)')
    luz.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = luz
    ctx.fillRect(0, 0, W, H)

    await logo(ctx, W / 2 - 56, 70, 112)
    ctx.font = `500 30px ${TITULOS}`
    ctx.fillStyle = CREMA
    espaciado(ctx, d.tienda.toUpperCase(), W / 2, 246, 10, 'centro')

    const fx = 80
    const fy = 300
    const fw = W - 160
    const fh = Math.round(fw * 1.15)
    ctx.fillStyle = '#1c1b18'
    ctx.fillRect(fx, fy, fw, fh)
    if (foto) cubrir(ctx, foto, fx, fy, fw, fh)
    insignias(ctx, d, fx + 28, fy + 28)

    textos(ctx, d, 80, fy + fh + 76, 64)
    pie(ctx, d, H - 92, pedido)
  } else {
    if (foto) cubrir(ctx, foto, 0, 0, W, H)
    const arriba = ctx.createLinearGradient(0, 0, 0, 360)
    arriba.addColorStop(0, 'rgba(13,12,10,0.7)')
    arriba.addColorStop(1, 'rgba(13,12,10,0)')
    ctx.fillStyle = arriba
    ctx.fillRect(0, 0, W, 360)
    const abajo = ctx.createLinearGradient(0, 1060, 0, H)
    abajo.addColorStop(0, 'rgba(13,12,10,0)')
    abajo.addColorStop(0.45, 'rgba(13,12,10,0.85)')
    abajo.addColorStop(1, 'rgba(13,12,10,0.98)')
    ctx.fillStyle = abajo
    ctx.fillRect(0, 1060, W, H - 1060)

    await logo(ctx, 72, 72, 96)
    ctx.font = `500 32px ${TITULOS}`
    ctx.fillStyle = '#fff'
    espaciado(ctx, d.tienda.toUpperCase(), 190, 132, 8)
    insignias(ctx, d, 72, 210)

    textos(ctx, d, 80, 1350, 84)
    pie(ctx, d, H - 92, pedido)
  }

  return new Promise((ok, mal) => canvas.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo crear la imagen'))), 'image/jpeg', 0.92))
}

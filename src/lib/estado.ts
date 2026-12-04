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
  const canvas = await dibujarEstado(d, plantilla, pedido)
  return new Promise((ok, mal) => canvas.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo crear la imagen'))), 'image/jpeg', 0.92))
}

/** Dibuja el estado en un canvas nuevo (también lo usa el video con varias prendas). */
export async function dibujarEstado(d: DatosEstado, plantilla: Plantilla, pedido: Pedido): Promise<HTMLCanvasElement> {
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

  return canvas
}

/** Formato de video que el celular sabe grabar en vivo (respaldo si no se puede armar cuadro por cuadro). */
function formatoVideo(): string | null {
  if (typeof MediaRecorder === 'undefined') return null
  const opciones = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
  return opciones.find((t) => MediaRecorder.isTypeSupported(t)) ?? null
}
export const puedeGrabarVideo = () =>
  typeof VideoEncoder !== 'undefined' || (formatoVideo() !== null && 'captureStream' in HTMLCanvasElement.prototype)

/**
 * Nombre del archivo con las prendas: "Nautica Blanca - estado.mp4" o, con varias,
 * "Nautica Blanca + Nike Club Varsity + 2 mas - estado.mp4". Sin tildes ni signos que
 * algunos celulares o computadores no aceptan en nombres de archivo.
 */
export function nombreArchivo(nombres: string[], ext: string): string {
  const limpio = (n: string) => {
    const t = n
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[’‘`]/g, "'")
      .replace(/[^\w\s.'-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    // Nombres largos: se cortan en una palabra completa.
    return t.length <= 40 ? t : t.slice(0, 41).replace(/\s+\S*$/, '').replace(/[\s.,'-]+$/, '')
  }
  const unicos = [...new Set(nombres.map(limpio).filter(Boolean))]
  const vistos = unicos.slice(0, 2)
  const resto = unicos.length - vistos.length
  const base = vistos.length ? `${vistos.join(' + ')}${resto > 0 ? ` + ${resto} mas` : ''}` : 'Prenda'
  return `${base} - estado.${ext}`
}

/**
 * Cede el turno un instante para que la pantalla se actualice. Usa un mensaje (no un
 * temporizador) porque el navegador frena los temporizadores cuando la pestaña no está
 * a la vista, y así el video se sigue armando mientras trabajas en otra cosa.
 */
function ceder(): Promise<void> {
  return new Promise((ok) => {
    const canal = new MessageChannel()
    canal.port1.onmessage = () => {
      canal.port1.close()
      ok()
    }
    canal.port2.postMessage(null)
  })
}

const FPS = 30
const FUNDIDO = 0.3 // segundos que tarda en oscurecer (y en aclarar) entre una prenda y otra
const CRUCE = 0.6 // segundos en que una foto de la misma prenda se funde con la siguiente
/** Arranca y termina suave (sin cambios bruscos de velocidad). */
const suave = (x: number) => {
  const v = Math.min(1, Math.max(0, x))
  return v * v * (3 - 2 * v)
}

/**
 * Video vertical con la misma plantilla (un solo estado / historia). Cada grupo es una
 * prenda con sus fotos (frente, espalda, detalle): entre fotos de la misma prenda solo
 * cambia la foto; entre una prenda y otra hay un fundido breve a negro.
 */
export async function crearVideoEstado(
  grupos: DatosEstado[][],
  plantilla: Plantilla,
  pedido: Pedido,
  segundos: number,
  alAvanzar: (fraccion: number) => void,
): Promise<File> {
  if (!puedeGrabarVideo()) throw new Error('Este celular no puede crear videos. Prueba con Chrome o Safari actualizados.')
  const cuadros: { lienzo: HTMLCanvasElement; grupo: number; inicioGrupo: number; finGrupo: number }[] = []
  for (const [g, fotos] of grupos.entries()) {
    const inicio = cuadros.length * segundos
    const fin = inicio + fotos.length * segundos
    for (const d of fotos) cuadros.push({ lienzo: await dibujarEstado(d, plantilla, pedido), grupo: g, inicioGrupo: inicio, finGrupo: fin })
  }
  if (!cuadros.length) throw new Error('Elige al menos una prenda')

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  const total = cuadros.length * segundos

  // El acercamiento corre por prenda (no por foto) para que los textos no se muevan al cambiar de foto.
  const dibujar = (k: number, t: number, alfa: number) => {
    const c = cuadros[k]
    const z = 1 + 0.03 * Math.min(1, Math.max(0, (t - c.inicioGrupo) / (c.finGrupo - c.inicioGrupo)))
    ctx.globalAlpha = alfa
    ctx.drawImage(c.lienzo, (W - W * z) / 2, (H - H * z) / 2, W * z, H * z)
  }
  const pintar = (t: number) => {
    const i = Math.min(cuadros.length - 1, Math.floor(t / segundos))
    const local = t - i * segundos
    const falta = segundos - local
    const sig = cuadros[i + 1]
    ctx.globalAlpha = 1
    ctx.fillStyle = NEGRO
    ctx.fillRect(0, 0, W, H)
    dibujar(i, t, 1)
    if (sig && sig.grupo === cuadros[i].grupo && falta < CRUCE) dibujar(i + 1, t, suave(1 - falta / CRUCE))
    const entra = i > 0 && cuadros[i - 1].grupo !== cuadros[i].grupo && local < FUNDIDO ? suave(1 - local / FUNDIDO) : 0
    const sale = sig && sig.grupo !== cuadros[i].grupo && falta < FUNDIDO ? suave(1 - falta / FUNDIDO) : 0
    const oscuro = Math.max(entra, sale)
    ctx.globalAlpha = oscuro
    if (oscuro > 0) ctx.fillRect(0, 0, W, H)
    ctx.globalAlpha = 1
  }

  // Preferido: armar el video cuadro por cuadro. Cada cuadro queda en su tiempo exacto,
  // así las transiciones salen fluidas aunque el celular sea lento.
  const mb = await import('mediabunny')
  if (typeof VideoEncoder !== 'undefined' && (await mb.canEncodeVideo('avc', { width: W, height: H }))) {
    const salida = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new mb.BufferTarget() })
    const fuente = new mb.CanvasSource(canvas, { codec: 'avc', bitrate: mb.QUALITY_HIGH, keyFrameInterval: 2 })
    salida.addVideoTrack(fuente, { frameRate: FPS })
    await salida.start()
    const n = Math.round(total * FPS)
    for (let k = 0; k < n; k++) {
      pintar(k / FPS)
      await fuente.add(k / FPS, 1 / FPS)
      if (k % 10 === 0) {
        alAvanzar(k / n)
        await ceder() // deja que la pantalla muestre el avance
      }
    }
    await salida.finalize()
    alAvanzar(1)
    return new File([salida.target.buffer!], nombreArchivo(grupos.map((g) => g[0]?.nombre ?? ''), 'mp4'), { type: 'video/mp4' })
  }

  // Respaldo (celulares sin WebCodecs): se graba en vivo, un cuadro por cada pintada.
  const tipo = formatoVideo()!
  pintar(0)
  const flujo = canvas.captureStream(0)
  const pista = flujo.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack
  const grabadora = new MediaRecorder(flujo, { mimeType: tipo, videoBitsPerSecond: 8_000_000 })
  const partes: Blob[] = []
  grabadora.ondataavailable = (e) => e.data.size && partes.push(e.data)
  const listo = new Promise<void>((ok) => (grabadora.onstop = () => ok()))
  grabadora.start(250)
  pista.requestFrame()

  await new Promise<void>((ok) => {
    const inicio = performance.now()
    // setInterval y no requestAnimationFrame: sigue grabando aunque la pantalla se apague un momento.
    const reloj = setInterval(() => {
      const t = (performance.now() - inicio) / 1000
      if (t >= total) {
        clearInterval(reloj)
        pintar(total - 0.001)
        pista.requestFrame()
        ok()
        return
      }
      pintar(t)
      pista.requestFrame()
      alAvanzar(t / total)
    }, 1000 / FPS)
  })
  // Un instante con el último cuadro para que el video no se corte en seco.
  await new Promise((r) => setTimeout(r, 300))
  grabadora.stop()
  flujo.getTracks().forEach((t) => t.stop())
  await listo
  alAvanzar(1)
  const ext = tipo.startsWith('video/mp4') ? 'mp4' : 'webm'
  return new File(partes, nombreArchivo(grupos.map((g) => g[0]?.nombre ?? ''), ext), { type: tipo.split(';')[0] })
}

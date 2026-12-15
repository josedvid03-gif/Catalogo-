import { INSTAGRAM } from './redes'
import { cop, fechaCorta, fechaHoraLarga, type Ajustes, type Linea } from './reglas'

export interface DatosPdf {
  ajustes: Ajustes
  numero?: number | null
  emitida: number
  vigenteHasta: number
  lineas: Linea[]
  total: number
  cliente?: { nombre: string; celular: string; direccion: string; barrio?: string; indicaciones?: string }
  entrega?: number | null
  metodo?: 'nequi' | 'transferencia' | null
  /** Abono que separa el pedido (si es menor que el total, el resto se paga al recibir). */
  abono?: number
  /** true en el PDF del pedido ya hecho: el abono ya se pagó. */
  pagado?: boolean
}

// jsPDF trae letras con tildes y ñ (WinAnsi); se cambian espacios raros por normales.
const limpio = (s: string) => s.replace(/[  ]/g, ' ').replace(/[“”]/g, '"')

/** El logo como imagen para el PDF (si no carga, el PDF sale sin logo). */
async function cargarLogo(): Promise<string | null> {
  try {
    const r = await fetch('/logo.png')
    if (!r.ok) return null
    const b = await r.blob()
    return await new Promise<string>((ok, mal) => {
      const lector = new FileReader()
      lector.onload = () => ok(lector.result as string)
      lector.onerror = mal
      lector.readAsDataURL(b)
    })
  } catch {
    return null
  }
}

/** Genera la cotización (o el pedido) en PDF y la descarga o la comparte. */
export async function descargarPdf(d: DatosPdf) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  // Colores del logo
  const marron: [number, number, number] = [74, 40, 24]
  const dorado: [number, number, number] = [131, 99, 31]
  const crema: [number, number, number] = [245, 239, 227]
  const gris: [number, number, number] = [110, 100, 90]
  const tinta: [number, number, number] = [46, 29, 20]
  const logo = await cargarLogo()
  const W = 210
  const M = 18
  let y = 0

  const texto = (s: string, x: number, yy: number, opc?: { align?: 'left' | 'right' | 'center' }) =>
    doc.text(limpio(s), x, yy, opc)

  // Encabezado
  doc.setFillColor(...marron)
  doc.rect(0, 0, W, 34, 'F')
  doc.setFillColor(...dorado)
  doc.rect(0, 34, W, 1.2, 'F')
  const X = logo ? M + 30 : M
  if (logo) doc.addImage(logo, 'PNG', M, 3, 28, 28)
  doc.setTextColor(...crema)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(22)
  texto(d.ajustes.nombre_negocio, X, 16)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10.5)
  texto('Lechonería tolimense · Bogotá', X, 23)
  if (d.ajustes.whatsapp) texto(`WhatsApp ${d.ajustes.whatsapp}`, X, 28.5)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  texto(d.numero ? `PEDIDO N.° ${d.numero}` : 'COTIZACIÓN', W - M, 16, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  texto(`Fecha: ${fechaCorta(d.emitida)}`, W - M, 23, { align: 'right' })
  texto(`Instagram @${INSTAGRAM}`, W - M, 28.5, { align: 'right' })

  // Vigencia
  y = 44
  doc.setFillColor(...crema)
  doc.roundedRect(M, y - 6, W - 2 * M, 11, 2, 2, 'F')
  doc.setTextColor(...marron)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  texto(
    `Cotización vigente por ${d.ajustes.vigencia_dias} días: hasta el ${fechaCorta(d.vigenteHasta)}`,
    W / 2,
    y + 1,
    { align: 'center' },
  )

  // Cliente y entrega
  y = 60
  doc.setTextColor(...tinta)
  if (d.cliente || d.entrega) {
    doc.setFontSize(10)
    const filas: [string, string][] = []
    if (d.cliente) {
      filas.push(['Cliente', d.cliente.nombre], ['Celular', d.cliente.celular])
      filas.push(['Dirección', [d.cliente.direccion, d.cliente.barrio].filter(Boolean).join(', ')])
      if (d.cliente.indicaciones) filas.push(['Indicaciones', d.cliente.indicaciones])
    }
    if (d.entrega) filas.push(['Entrega', fechaHoraLarga(d.entrega)])
    if (d.metodo) filas.push(['Pago', d.metodo === 'nequi' ? 'Nequi' : 'Transferencia bancaria'])
    for (const [k, v] of filas) {
      doc.setFont('helvetica', 'bold')
      texto(k, M, y)
      doc.setFont('helvetica', 'normal')
      const partes = doc.splitTextToSize(limpio(v), W - 2 * M - 32) as string[]
      doc.text(partes, M + 32, y)
      y += 6 * partes.length
    }
    y += 4
  }

  // Tabla
  doc.setDrawColor(230, 220, 203)
  doc.setFillColor(...marron)
  doc.rect(M, y, W - 2 * M, 9, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  texto('Concepto', M + 4, y + 6)
  texto('Valor', W - M - 4, y + 6, { align: 'right' })
  y += 9
  doc.setTextColor(...tinta)
  for (const l of d.lineas) {
    const alto = l.nota ? 14 : 10
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    texto(l.concepto, M + 4, y + 6.5)
    texto(cop(l.valor), W - M - 4, y + 6.5, { align: 'right' })
    if (l.nota) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9)
      doc.setTextColor(...gris)
      texto(l.nota, M + 4, y + 11.5)
      doc.setTextColor(...tinta)
    }
    y += alto
    doc.line(M, y, W - M, y)
  }
  y += 3
  doc.setFillColor(...crema)
  doc.rect(M, y, W - 2 * M, 12, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.setTextColor(...marron)
  texto('TOTAL', M + 4, y + 8.2)
  texto(cop(d.total), W - M - 4, y + 8.2, { align: 'right' })
  y += 12
  if (d.abono != null && d.abono < d.total) {
    doc.setFontSize(11)
    doc.setTextColor(...tinta)
    for (const [c, v] of [
      [d.pagado ? 'Abono pagado' : 'Abono para separar el pedido', d.abono],
      ['Saldo: se paga al recibir', d.total - d.abono],
    ] as const) {
      y += 7
      doc.setFont('helvetica', c.startsWith('Saldo') ? 'bold' : 'normal')
      texto(c, M + 4, y)
      texto(cop(v), W - M - 4, y, { align: 'right' })
    }
    y += 3
  }
  y += 10

  // Cómo pagar
  const a = d.ajustes
  doc.setTextColor(...tinta)
  doc.setFontSize(11)
  doc.setFont('helvetica', 'bold')
  texto('Cómo pagar', M, y)
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  if (a.nequi_numero) {
    texto(`Nequi: ${a.nequi_numero}${a.nequi_titular ? ` · ${a.nequi_titular}` : ''}`, M, y)
    y += 5.5
  }
  if (a.banco_numero) {
    texto(
      `${a.banco_nombre || 'Banco'} · ${a.banco_tipo || 'Cuenta'} ${a.banco_numero}` +
        (a.banco_titular ? ` · ${a.banco_titular}` : '') +
        (a.banco_documento ? ` · ${a.banco_documento}` : ''),
      M,
      y,
    )
    y += 5.5
  }
  if (!a.nequi_numero && !a.banco_numero) {
    texto('Nequi o transferencia bancaria. Pide los datos por WhatsApp.', M, y)
    y += 5.5
  }
  y += 4
  doc.setTextColor(...gris)
  doc.setFontSize(9)
  const notas = [
    ...(d.abono != null && d.abono < d.total
      ? [`El pedido se separa con un abono de ${cop(d.abono)}. El saldo se paga al recibir, en efectivo o por Nequi.`]
      : []),
    `Se pide con ${a.anticipacion_horas} horas de anticipación: compramos todo fresco y la cocinamos despacio.`,
    `Envío a cualquier barrio de Bogotá: ${cop(a.envio)}.`,
    `Precios en pesos colombianos. Cotización válida hasta el ${fechaCorta(d.vigenteHasta)}.`,
  ]
  for (const n of notas) {
    texto(`• ${n}`, M, y)
    y += 5
  }

  const nombre = d.numero ? `pedido-${d.numero}-la-economica.pdf` : 'cotizacion-la-economica.pdf'
  const blob = doc.output('blob')
  const archivo = new File([blob], nombre, { type: 'application/pdf' })
  // En el celular se abre el menú para compartir (WhatsApp, guardar…); si no se puede, se descarga.
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (matchMedia('(pointer: coarse)').matches && nav.canShare?.({ files: [archivo] })) {
    try {
      await nav.share({ files: [archivo], title: nombre })
      return
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  const url = URL.createObjectURL(blob)
  const a2 = document.createElement('a')
  a2.href = url
  a2.download = nombre
  document.body.appendChild(a2)
  a2.click()
  a2.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

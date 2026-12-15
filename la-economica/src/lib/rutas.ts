/**
 * Rutas de entrega: orden sugerido de las paradas, distancias y enlaces de
 * Google Maps y WhatsApp. Sin dependencias, para probarlo solo (npm test).
 */
import { cop, horaTexto, saldoPendiente } from './reglas.ts'
import { enlaceMaps, enlaceMapsTexto, enlaceWaze, enlaceWazeTexto, type Punto } from './ubicacion.ts'

export interface Parada {
  id: string
  numero: number
  entrega: string
  personas: number
  lata_nombre: string | null
  lata_precio: number
  cliente_nombre: string
  cliente_celular: string
  direccion: string
  barrio: string | null
  indicaciones: string | null
  lat: number | null
  lng: number | null
  estado: string
  orden_ruta: number | null
  /** Para saber cuánto cobrar al entregar (sin el dato: nada). */
  total?: number
  abono?: number | null
  saldo_metodo?: string | null
  saldo_pagado_at?: string | null
}

/** Lo que el conductor cobra en esta parada (0 si ya está pagado). */
export function porCobrar(p: Pick<Parada, 'total' | 'abono' | 'saldo_pagado_at'>): number {
  return p.total == null ? 0 : saldoPendiente({ total: p.total, abono: p.abono, saldo_pagado_at: p.saldo_pagado_at })
}

export function punto(p: Pick<Parada, 'lat' | 'lng'>): Punto | null {
  return p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null
}

export function direccionCompleta(p: Pick<Parada, 'direccion' | 'barrio'>): string {
  return [p.direccion, p.barrio, 'Bogotá'].filter(Boolean).join(', ')
}

/** Distancia en línea recta, en km. */
export function distanciaKm(a: Punto, b: Punto): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

/** "1,8 km" / "350 m" */
export function textoDistancia(km: number): string {
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`
  return `${km.toFixed(1).replace('.', ',')} km`
}

/** Orden guardado: primero las que tienen número de parada, luego por hora. */
export function ordenarRuta<T extends Pick<Parada, 'orden_ruta' | 'entrega' | 'numero'>>(ps: T[]): T[] {
  return [...ps].sort(
    (a, b) =>
      (a.orden_ruta ?? Infinity) - (b.orden_ruta ?? Infinity) ||
      Date.parse(a.entrega) - Date.parse(b.entrega) ||
      a.numero - b.numero,
  )
}

/**
 * Orden sugerido: manda la hora de entrega (nadie debe llegar tarde) y, entre
 * las que van a la misma hora, la más cercana a la parada anterior.
 */
export function ordenSugerido<T extends Parada>(ps: T[]): T[] {
  const porHora = [...ps].sort((a, b) => Date.parse(a.entrega) - Date.parse(b.entrega) || a.numero - b.numero)
  const ruta: T[] = []
  let anterior: Punto | null = null
  let i = 0
  while (i < porHora.length) {
    const hora = Date.parse(porHora[i].entrega)
    const grupo: T[] = []
    while (i < porHora.length && Date.parse(porHora[i].entrega) === hora) grupo.push(porHora[i++])
    while (grupo.length) {
      let mejor = 0
      if (anterior) {
        let menor = Infinity
        grupo.forEach((p, j) => {
          const q = punto(p)
          const d = q ? distanciaKm(anterior!, q) : Infinity
          if (d < menor) {
            menor = d
            mejor = j
          }
        })
      }
      const [elegida] = grupo.splice(mejor, 1)
      ruta.push(elegida)
      anterior = punto(elegida) ?? anterior
    }
  }
  return ruta
}

function lugar(p: Parada): string {
  const q = punto(p)
  return q ? `${q.lat.toFixed(6)},${q.lng.toFixed(6)}` : direccionCompleta(p)
}

/**
 * Ruta completa en Google Maps desde donde esté el conductor. Google acepta
 * pocas paradas intermedias en el celular: con más de 9 se abre hasta la 10.
 */
export function enlaceRutaMaps(ps: Parada[]): string | null {
  if (ps.length === 0) return null
  const tramo = ps.slice(0, 10)
  const destino = tramo[tramo.length - 1]
  const params = new URLSearchParams({ api: '1', destination: lugar(destino), travelmode: 'driving' })
  if (tramo.length > 1) params.set('waypoints', tramo.slice(0, -1).map(lugar).join('|'))
  return `https://www.google.com/maps/dir/?${params.toString().replace(/%2C/g, ',').replace(/%7C/g, '|')}`
}

export function enlacesParada(p: Parada): { maps: string; waze: string } {
  const q = punto(p)
  return q
    ? { maps: enlaceMaps(q), waze: enlaceWaze(q) }
    : { maps: enlaceMapsTexto(direccionCompleta(p)), waze: enlaceWazeTexto(direccionCompleta(p)) }
}

/** Mensaje de WhatsApp con la ruta del día para el conductor. */
export function textoRuta(conductor: string, fecha: string, paradas: Parada[], enlace: string, negocio = 'La Mejor Lechonería'): string {
  const lineas = [
    `Hola ${conductor.split(' ')[0]} 👋 Tu ruta de ${negocio} para ${fecha}:`,
    '',
    ...paradas.map((p, i) => {
      const lata = p.lata_precio > 0 ? ` + ${p.lata_nombre ?? 'Finca lata'}` : ''
      const cobro = porCobrar(p) > 0 ? ` · 💵 Cobrar ${cop(porCobrar(p))}` : ''
      return `${i + 1}. ${horaTexto(Date.parse(p.entrega))} · Lechona ${p.personas} personas${lata} · ${[p.direccion, p.barrio].filter(Boolean).join(', ')} · ${p.cliente_nombre.split(' ')[0]} (N.° ${p.numero})${cobro}`
    }),
    ...(paradas.some((p) => porCobrar(p) > 0)
      ? ['', `💵 Total a cobrar: ${cop(paradas.reduce((s, p) => s + porCobrar(p), 0))} (efectivo o Nequi). Anota cada cobro en tu enlace.`]
      : []),
    '',
    `Abre tus entregas aquí (Maps, Waze, llamar al cliente y marcar entregado):`,
    enlace,
  ]
  return lineas.join('\n')
}

/** Resumen corto para la parada: "Lechona 70 personas + Finca lata". */
export function queLleva(p: Pick<Parada, 'personas' | 'lata_nombre' | 'lata_precio'>): string {
  return `Lechona ${p.personas} personas${p.lata_precio > 0 ? ` + ${p.lata_nombre ?? 'Finca lata'}` : ''}`
}

/** Token nuevo para el enlace del conductor (64 caracteres al azar). */
export function tokenNuevo(): string {
  const b = new Uint8Array(32)
  crypto.getRandomValues(b)
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
}


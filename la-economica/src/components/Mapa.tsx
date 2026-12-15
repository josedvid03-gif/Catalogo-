import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { buscarDireccion, CENTRO_BOGOTA, direccionDelPunto, enBogota, leerDireccion, type Punto } from '../lib/ubicacion'

const PIN = L.divIcon({
  className: 'pin-mapa',
  html:
    '<svg viewBox="0 0 32 44" width="34" height="46" aria-hidden="true"><path d="M16 1C7.7 1 1 7.6 1 15.8 1 27 16 43 16 43s15-16 15-27.2C31 7.6 24.3 1 16 1Z" fill="#4a2818" stroke="#f5efe3" stroke-width="2"/><circle cx="16" cy="15.5" r="6" fill="#e4aeae"/></svg>',
  iconSize: [34, 46],
  iconAnchor: [17, 45],
})

/**
 * Mapa para marcar el punto exacto de entrega. El cliente puede usar su
 * ubicación, buscar la dirección escrita, tocar el mapa o arrastrar el pin.
 */
export default function Mapa({
  punto,
  cambiar,
  direccion,
  barrio,
  completar,
}: {
  punto: Punto | null
  cambiar: (p: Punto) => void
  direccion: string
  barrio: string
  /** Llena la dirección y el barrio con lo que dice el mapa en el punto marcado. */
  completar?: (d: { direccion?: string; barrio?: string }) => void
}) {
  const caja = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const pin = useRef<L.Marker | null>(null)
  const cambiarRef = useRef(cambiar)
  cambiarRef.current = cambiar
  const completarRef = useRef(completar)
  completarRef.current = completar
  // Lo escrito por el cliente no se toca: solo se reemplaza si está vacío o si lo puso el mapa.
  const escrito = useRef({ direccion, barrio })
  escrito.current = { direccion, barrio }
  const puesto = useRef({ direccion: '', barrio: '' })
  const turno = useRef(0)
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'info' | 'error'; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState<'gps' | 'buscar' | null>(null)

  const poner = (p: Punto, zoom?: number, mover = true) => {
    const m = mapa.current
    if (!m) return
    if (!pin.current) {
      pin.current = L.marker([p.lat, p.lng], { icon: PIN, draggable: true, autoPan: true }).addTo(m)
      pin.current.on('dragend', () => {
        const ll = pin.current!.getLatLng()
        soltar({ lat: ll.lat, lng: ll.lng })
      })
    } else {
      pin.current.setLatLng([p.lat, p.lng])
    }
    if (mover) m.setView([p.lat, p.lng], zoom ?? Math.max(m.getZoom(), 17))
  }

  const soltar = (p: Punto) => {
    if (!enBogota(p)) {
      setAviso({ tipo: 'error', texto: 'Ese punto queda fuera de Bogotá. Si es correcto, escríbenos por WhatsApp.' })
      return
    }
    cambiarRef.current(p)
    setAviso({ tipo: 'ok', texto: '✓ Ubicación marcada. Si no es la puerta exacta, arrastra el pin.' })
    if (completarRef.current) llenarDireccion(p)
  }

  const llenarDireccion = async (p: Punto) => {
    const mio = ++turno.current
    const libre = (k: 'direccion' | 'barrio') => !escrito.current[k].trim() || escrito.current[k] === puesto.current[k]
    if (!libre('direccion') && !libre('barrio')) return
    const conDireccion = libre('direccion')
    setAviso({ tipo: 'ok', texto: '✓ Ubicación marcada. Buscando la dirección de este punto…' })
    const d = await direccionDelPunto(p)
    if (mio !== turno.current) return // ya movieron el pin otra vez
    const cambio: { direccion?: string; barrio?: string } = {}
    if (d.direccion && libre('direccion')) cambio.direccion = puesto.current.direccion = d.direccion
    if (d.barrio && libre('barrio')) cambio.barrio = puesto.current.barrio = d.barrio
    if (cambio.direccion || cambio.barrio) completarRef.current?.(cambio)
    setAviso(
      cambio.direccion
        ? {
            tipo: d.soloVia ? 'info' : 'ok',
            texto: d.exacta
              ? `✓ Ubicación marcada y escribimos la dirección (${cambio.direccion}). Revísala por si acaso.`
              : d.soloVia
                ? `✓ Ubicación marcada. Escribimos la vía (${cambio.direccion.replace(/ # $/, '')}): completa arriba el número de la casa.`
                : `✓ Ubicación marcada. Escribimos la dirección aproximada (${cambio.direccion}): revisa el número de la casa.`,
          }
        : conDireccion
          ? {
              tipo: 'info',
              texto: `✓ Ubicación marcada${cambio.barrio ? ` y escribimos el barrio (${cambio.barrio})` : ''}. No pudimos leer la dirección de este punto: escríbela arriba (ej. Calle 71 # 19-05).`,
            }
          : { tipo: 'ok', texto: '✓ Ubicación marcada. Si no es la puerta exacta, arrastra el pin.' },
    )
  }

  // Crear el mapa una sola vez.
  useEffect(() => {
    if (!caja.current || mapa.current) return
    const m = L.map(caja.current, {
      center: punto ? [punto.lat, punto.lng] : [CENTRO_BOGOTA.lat, CENTRO_BOGOTA.lng],
      zoom: punto ? 17 : 11,
      scrollWheelZoom: false,
      attributionControl: true,
    })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => {
      const p = { lat: e.latlng.lat, lng: e.latlng.lng }
      poner(p, undefined, false)
      soltar(p)
    })
    mapa.current = m
    if (punto) poner(punto, 17)
    return () => {
      m.remove()
      mapa.current = null
      pin.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const usarGps = () => {
    if (!navigator.geolocation) {
      setAviso({ tipo: 'error', texto: 'Tu celular no permite compartir la ubicación. Busca la dirección o toca el mapa.' })
      return
    }
    setOcupado('gps')
    setAviso(null)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOcupado(null)
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        poner(p, 18)
        soltar(p)
      },
      (e) => {
        setOcupado(null)
        setAviso({
          tipo: 'error',
          texto:
            e.code === e.PERMISSION_DENIED
              ? 'No diste permiso para ver tu ubicación. Busca la dirección o toca el mapa.'
              : 'No pudimos ver tu ubicación. Busca la dirección o toca el mapa.',
        })
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    )
  }

  const buscar = async () => {
    if (direccion.trim().length < 5 && !barrio.trim()) {
      setAviso({ tipo: 'info', texto: 'Escribe primero la dirección (y el barrio) y vuelve a tocar Buscar.' })
      return
    }
    setOcupado('buscar')
    setAviso(null)
    const h = await buscarDireccion(direccion, barrio)
    setOcupado(null)
    if (!h) {
      setAviso({ tipo: 'info', texto: 'No encontramos esa dirección. Acerca el mapa y toca el lugar de entrega.' })
      return
    }
    poner(h, h.precision === 'cruce' ? 18 : h.precision === 'calle' ? 16 : 15)
    cambiarRef.current(h)
    setAviso({
      tipo: h.precision === 'cruce' ? 'ok' : 'info',
      texto:
        h.precision === 'cruce'
          ? `Te pusimos en ${h.texto}. Arrastra el pin hasta la puerta exacta.`
          : h.precision === 'barrio' && !leerDireccion(direccion)
            ? `No entendimos la dirección, solo el barrio (${h.texto}). Escríbela como "Carrera 19 # 70A-90", o acerca el mapa y toca la puerta.`
            : `Encontramos ${h.precision === 'calle' ? 'la calle' : 'el barrio'} (${h.texto}), no la casa: acerca el mapa y mueve el pin a la puerta.`,
    })
  }

  return (
    <div className="mapa-bloque">
      <div className="mapa-botones">
        <button type="button" className="btn btn-secundario" onClick={usarGps} disabled={ocupado !== null}>
          {ocupado === 'gps' ? 'Buscando…' : '📍 Estoy en el lugar'}
        </button>
        <button type="button" className="btn btn-secundario" onClick={buscar} disabled={ocupado !== null}>
          {ocupado === 'buscar' ? 'Buscando…' : '🔎 Buscar mi dirección'}
        </button>
      </div>
      <div ref={caja} className="mapa" role="application" aria-label="Mapa para marcar el lugar de entrega" />
      {aviso ? (
        <p className={`mapa-aviso ${aviso.tipo}`}>{aviso.texto}</p>
      ) : (
        !punto && <p className="campo-ayuda">Toca el mapa en el lugar de entrega, o usa uno de los botones.</p>
      )}
    </div>
  )
}

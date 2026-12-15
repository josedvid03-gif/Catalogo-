import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { supabase } from '../lib/supabase'
import { distanciaKm, punto, textoDistancia, type Parada } from '../lib/rutas'
import { EN_VIVO_MS, textoHace } from '../lib/rastreo'
import { CENTRO_BOGOTA } from '../lib/ubicacion'
import { horaTexto } from '../lib/reglas'

interface UbicacionConductor {
  conductor_id: string
  lat: number
  lng: number
  precision_m: number | null
  at: string
}

export interface RutaHoy {
  id: string
  nombre: string
  /** Paradas que le faltan, en orden. */
  pendientes: Parada[]
}

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const iconoConductor = (nombre: string, vivo: boolean) =>
  L.divIcon({
    className: 'pin-conductor',
    html: `<div class="pin-conductor-caja${vivo ? '' : ' viejo'}"><span>🚚</span><b>${esc(nombre.split(' ')[0])}</b></div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })

const iconoParada = (n: number) =>
  L.divIcon({ className: 'pin-parada', html: `<span>${n}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] })

/**
 * Mapa de Rutas con dónde va cada conductor (lo manda su página mientras la
 * tiene abierta) y las entregas que le faltan hoy. Se actualiza cada 15 s.
 */
export default function MapaConductores({ rutas }: { rutas: RutaHoy[] }) {
  const caja = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const capa = useRef<L.LayerGroup | null>(null)
  /** Ya se encuadró el mapa: 'sin' (solo entregas) o 'con' conductores. */
  const encuadrado = useRef<'no' | 'sin' | 'con'>('no')
  const [ubicaciones, setUbicaciones] = useState<UbicacionConductor[]>([])
  const [reloj, setReloj] = useState(() => Date.now())

  useEffect(() => {
    let vivo = true
    const cargar = async () => {
      const { data } = await supabase.from('conductores_ubicacion').select('conductor_id, lat, lng, precision_m, at')
      if (vivo && data) setUbicaciones(data as UbicacionConductor[])
      if (vivo) setReloj(Date.now())
    }
    cargar()
    const id = setInterval(cargar, 15_000)
    return () => {
      vivo = false
      clearInterval(id)
    }
  }, [])

  useEffect(() => {
    if (!caja.current || mapa.current) return
    const m = L.map(caja.current, { center: [CENTRO_BOGOTA.lat, CENTRO_BOGOTA.lng], zoom: 11, scrollWheelZoom: false })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m)
    capa.current = L.layerGroup().addTo(m)
    mapa.current = m
    return () => {
      m.remove()
      mapa.current = null
    }
  }, [])

  const deHoy = ubicaciones.filter((u) => rutas.some((r) => r.id === u.conductor_id))

  useEffect(() => {
    const m = mapa.current
    const g = capa.current
    if (!m || !g) return
    g.clearLayers()
    const puntos: L.LatLngExpression[] = []
    for (const r of rutas) {
      r.pendientes.forEach((p, i) => {
        const q = punto(p)
        if (!q) return
        puntos.push([q.lat, q.lng])
        L.marker([q.lat, q.lng], { icon: iconoParada(i + 1), title: `${r.nombre}: N.° ${p.numero}` }).addTo(g)
      })
    }
    for (const u of deHoy) {
      const r = rutas.find((x) => x.id === u.conductor_id)!
      const vivo = reloj - Date.parse(u.at) < EN_VIVO_MS
      puntos.push([u.lat, u.lng])
      L.marker([u.lat, u.lng], { icon: iconoConductor(r.nombre, vivo), zIndexOffset: 1000 }).addTo(g)
    }
    // Encuadra todo la primera vez, y otra vez cuando llega la primera ubicación de un conductor.
    // Después respeta el zoom que deje la persona.
    const con = deHoy.length > 0
    if (puntos.length && (encuadrado.current === 'no' || (con && encuadrado.current === 'sin'))) {
      m.fitBounds(L.latLngBounds(puntos), { padding: [40, 40], maxZoom: 15, animate: false })
      encuadrado.current = con ? 'con' : 'sin'
    }
  }, [rutas, deHoy, reloj])

  return (
    <div className="tarjeta mapa-conductores">
      <h3>📍 Dónde van los conductores</h3>
      <div className="mapa" ref={caja} />
      <ul className="lista-conductores-vivo">
        {rutas.map((r) => {
          const u = deHoy.find((x) => x.conductor_id === r.id)
          const siguiente = r.pendientes[0]
          const q = siguiente ? punto(siguiente) : null
          const vivo = u && reloj - Date.parse(u.at) < EN_VIVO_MS
          return (
            <li key={r.id}>
              <strong>🚚 {r.nombre.split(' ')[0]}</strong>{' '}
              {!u ? (
                <span className="sutil">· sin ubicación (no ha abierto su enlace o no la compartió)</span>
              ) : vivo ? (
                <span>
                  · <span className="en-vivo">● en vivo</span>, {textoHace(reloj - Date.parse(u.at))}
                </span>
              ) : (
                <span className="sutil">· sin señal desde las {horaTexto(Date.parse(u.at))} (cerró la página)</span>
              )}
              {siguiente && (
                <span className="sutil">
                  {' '}
                  · próxima: N.° {siguiente.numero}
                  {u && q ? ` a ${textoDistancia(distanciaKm(u, q))}` : ''}
                </span>
              )}
            </li>
          )
        })}
      </ul>
      <p className="campo-ayuda">
        Los números son las entregas que faltan, en el orden de cada ruta. La ubicación llega mientras el conductor tiene su enlace abierto.
      </p>
    </div>
  )
}

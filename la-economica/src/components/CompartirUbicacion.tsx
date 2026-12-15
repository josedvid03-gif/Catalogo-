import { useCallback, useEffect, useRef, useState } from 'react'
import { mensajeError, supabase } from '../lib/supabase'
import { debeEnviar, LATIDO_MS, type Fix } from '../lib/rastreo'
import type { Punto } from '../lib/ubicacion'

type Estado = 'apagado' | 'buscando' | 'activo' | 'denegado' | 'no-soportado'

const CLAVE = 'le-conductor-ubicacion'

const recordar = (si: boolean) => {
  try {
    if (si) localStorage.setItem(CLAVE, 'si')
    else localStorage.removeItem(CLAVE)
  } catch {
    // nada
  }
}
const recordado = () => {
  try {
    return localStorage.getItem(CLAVE) === 'si'
  } catch {
    return false
  }
}

/**
 * En la página del conductor: manda su ubicación a la lechonería mientras la
 * página está abierta y le quedan entregas hoy. El cliente solo ve a cuántos
 * km va. Si ya la activó antes en este celular, arranca sola.
 */
export function CompartirUbicacion({ token, pendientes }: { token: string; pendientes: boolean }) {
  const soportado = typeof navigator !== 'undefined' && 'geolocation' in navigator
  const [estado, setEstado] = useState<Estado>(soportado ? 'apagado' : 'no-soportado')
  const [error, setError] = useState<string | null>(null)
  const vigilancia = useRef<number | null>(null)
  const ultimoEnviado = useRef<Fix | null>(null)
  const ultimaPosicion = useRef<(Punto & { precision: number }) | null>(null)

  const enviar = useCallback(
    async (p: Punto & { precision: number }, forzar = false) => {
      const ahora = Date.now()
      if (!forzar && !debeEnviar(ultimoEnviado.current, p, ahora)) return
      ultimoEnviado.current = { lat: p.lat, lng: p.lng, t: ahora }
      const { data, error } = await supabase.rpc('conductor_ubicacion', {
        p_token: token,
        p_lat: p.lat,
        p_lng: p.lng,
        p_precision: Math.round(p.precision),
      })
      if (error) setError(mensajeError(error))
      else {
        setError(null)
        if ((data as { compartiendo?: boolean } | null)?.compartiendo === false) parar(false)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token],
  )

  const parar = useCallback((olvidar: boolean) => {
    if (vigilancia.current != null) navigator.geolocation.clearWatch(vigilancia.current)
    vigilancia.current = null
    if (olvidar) recordar(false)
    setEstado((e) => (e === 'denegado' || e === 'no-soportado' ? e : 'apagado'))
  }, [])

  const empezar = useCallback(() => {
    if (!soportado || vigilancia.current != null) return
    setEstado('buscando')
    setError(null)
    vigilancia.current = navigator.geolocation.watchPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, precision: pos.coords.accuracy }
        ultimaPosicion.current = p
        recordar(true)
        setEstado('activo')
        void enviar(p)
      },
      (e) => {
        if (e.code === e.PERMISSION_DENIED) {
          if (vigilancia.current != null) navigator.geolocation.clearWatch(vigilancia.current)
          vigilancia.current = null
          recordar(false)
          setEstado('denegado')
        } else {
          setError('No encontramos tu ubicación todavía. Revisa que el GPS esté prendido.')
        }
      },
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 30_000 },
    )
  }, [soportado, enviar])

  // Arranca sola si ya la había activado; se apaga cuando no quedan entregas.
  useEffect(() => {
    if (pendientes && recordado()) empezar()
    if (!pendientes) parar(false)
  }, [pendientes, empezar, parar])

  // Quieto también cuenta: cada 25 s manda la última posición; al volver a la página, enseguida.
  useEffect(() => {
    if (estado !== 'activo') return
    const id = setInterval(() => {
      if (ultimaPosicion.current && document.visibilityState === 'visible') void enviar(ultimaPosicion.current)
    }, LATIDO_MS)
    const alVolver = () => {
      if (document.visibilityState === 'visible' && ultimaPosicion.current) void enviar(ultimaPosicion.current, true)
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [estado, enviar])

  useEffect(() => () => {
    if (vigilancia.current != null) navigator.geolocation.clearWatch(vigilancia.current)
  }, [])

  if (!pendientes || estado === 'no-soportado') return null

  return (
    <div className={`tarjeta compartir-ubicacion ${estado}`}>
      {estado === 'activo' ? (
        <>
          <p>
            <strong>🟢 Compartiendo tu ubicación</strong>
          </p>
          <p className="sutil">
            La lechonería ve dónde vas y el cliente sabe a cuántos km estás. Funciona mientras esta página esté abierta: si manejas con
            Waze o Maps, vuelve aquí al llegar a cada entrega.
          </p>
          <button className="btn-enlace" onClick={() => parar(true)}>
            Dejar de compartir
          </button>
        </>
      ) : estado === 'denegado' ? (
        <>
          <p>
            <strong>📍 La ubicación está bloqueada para esta página</strong>
          </p>
          <p className="sutil">
            iPhone: Configuración → Privacidad → Localización → Safari → «Mientras se usa la app». Android: toca el candado junto a la
            dirección de la página → Permisos → Ubicación → Permitir. Luego recarga esta página.
          </p>
          <button className="btn btn-secundario" onClick={empezar}>
            Intentar de nuevo
          </button>
        </>
      ) : (
        <>
          <p>
            <strong>📍 Comparte tu ubicación mientras repartes</strong>
          </p>
          <p className="sutil">
            La lechonería ve dónde vas y el cliente sabe a cuántos km estás (no ve tu ubicación exacta). Se apaga sola al entregar la última.
          </p>
          <button className="btn btn-primario btn-bloque" onClick={empezar} disabled={estado === 'buscando'}>
            {estado === 'buscando' ? 'Buscando tu ubicación…' : 'Compartir mi ubicación'}
          </button>
        </>
      )}
      {error && <p className="campo-ayuda">{error}</p>}
    </div>
  )
}

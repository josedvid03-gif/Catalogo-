import { useEffect, useState } from 'react'
import { activarPush, desactivarPush, estadoPush, probarPush, type EstadoPush } from '../lib/push'
import { mensajeError } from '../lib/supabase'

/**
 * Activar los avisos de pedidos nuevos en este celular.
 * "compacto": la franja de la pestaña Pedidos, que solo sale si falta activarlos.
 */
export function AvisosPush({ compacto }: { compacto?: boolean }) {
  const [estado, setEstado] = useState<EstadoPush>('cargando')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    estadoPush().then((e) => vivo && setEstado(e))
    return () => {
      vivo = false
    }
  }, [])

  const hacer = async (f: () => Promise<EstadoPush | void>) => {
    setOcupado(true)
    setError(null)
    try {
      const e = await f()
      if (e) setEstado(e)
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setOcupado(false)
    }
  }

  if (estado === 'cargando' || estado === 'no-soportado') return null
  if (compacto && estado !== 'apagado') return null

  const activar = (
    <button className="btn btn-primario" disabled={ocupado} onClick={() => hacer(activarPush)}>
      {ocupado ? 'Activando…' : '🔔 Activar avisos'}
    </button>
  )

  if (compacto) {
    return (
      <div className="tarjeta avisos-push compacto">
        <span>
          <strong>Recibe los pedidos nuevos</strong> aunque el celular esté bloqueado.
        </span>
        {activar}
        {error && <p className="caja-error">{error}</p>}
      </div>
    )
  }

  return (
    <div className="tarjeta avisos-push">
      <strong>🔔 Avisos de pedidos nuevos en este celular</strong>
      {estado === 'instalar' && (
        <span className="sutil">
          En iPhone primero instala el panel: en Safari toca <strong>Compartir</strong> → <strong>Agregar a inicio</strong>, y ábrelo
          desde ese ícono. Ahí aparece el botón para activar los avisos.
        </span>
      )}
      {estado === 'bloqueado' && (
        <span className="sutil">
          Los avisos están bloqueados para el panel. Actívalos en <strong>Configuración → Notificaciones → Panel lechona</strong> (en
          Android: mantén el ícono → Información de la app → Notificaciones) y vuelve a abrir el panel.
        </span>
      )}
      {estado === 'apagado' && (
        <>
          <span className="sutil">Te llega una notificación con sonido cada vez que entra un pedido, aunque el panel esté cerrado.</span>
          {activar}
        </>
      )}
      {estado === 'activo' && (
        <>
          <span className="ok">✓ Activos en este celular.</span>
          <div className="pedido-acciones">
            <button className="btn btn-secundario" disabled={ocupado} onClick={() => hacer(probarPush)}>
              Probar aviso
            </button>
            <button className="btn-enlace" disabled={ocupado} onClick={() => hacer(desactivarPush)}>
              Desactivar
            </button>
          </div>
        </>
      )}
      {error && <p className="caja-error">{error}</p>}
    </div>
  )
}

import { useEffect, useState } from 'react'
import { activarPush, desactivarPush, estadoPush, generarLlaves, llavePublica, prepararPush, probarPush, type EstadoPush } from '../lib/push'
import { mensajeError } from '../lib/supabase'
import { Copiar } from './Comunes'

/**
 * Avisos de pedidos nuevos en este celular.
 * "compacto": la franja de la pestaña Pedidos, que solo sale si falta activarlos.
 */
export function AvisosPush({ compacto }: { compacto?: boolean }) {
  const [estado, setEstado] = useState<EstadoPush>('cargando')
  const [publica, setPublica] = useState<string | null | undefined>(undefined)
  const configurado = publica === undefined ? null : Boolean(publica)
  const [privada, setPrivada] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    prepararPush()
    llavePublica().then((p) => vivo && setPublica(p))
    estadoPush().then((e) => vivo && setEstado(e))
    return () => {
      vivo = false
    }
  }, [])

  const hacer = async (f: () => Promise<unknown>) => {
    setOcupado(true)
    setError(null)
    setOk(null)
    try {
      await f()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setOcupado(false)
    }
  }

  const activar = (
    <button className="btn btn-primario" disabled={ocupado} onClick={() =>
        hacer(async () => {
          const e = await activarPush(publica ?? null)
          setEstado(e)
          if (e === 'apagado')
            throw new Error(
              'El celular no mostró la pregunta de permiso. Cierra el panel por completo (desliza hacia arriba desde abajo), ábrelo otra vez desde el ícono y toca «Activar avisos» de nuevo.',
            )
        })
      }
    >
      {ocupado ? 'Activando…' : '🔔 Activar avisos'}
    </button>
  )

  if (compacto) {
    if (!configurado || estado !== 'apagado') return null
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

  if (configurado === null || estado === 'cargando') return null

  const crearLlaves = () => {
    if (configurado && !confirm('¿Crear llaves nuevas? Los avisos dejan de llegar hasta que pegues la nueva llave en Vercel y los actives otra vez en cada celular.'))
      return
    return hacer(async () => {
      const nueva = await generarLlaves()
      setPrivada(nueva.privada)
      setPublica(nueva.publica)
      setEstado((e) => (e === 'activo' ? 'apagado' : e))
    })
  }

  return (
    <div className="tarjeta avisos-push">
      <strong>🔔 Avisos de pedidos nuevos</strong>

      {!configurado && !privada && (
        <>
          <span className="sutil">
            Para que te lleguen los pedidos aunque el celular esté bloqueado, primero se crean las llaves de los avisos (una sola vez,
            mejor desde el computador).
          </span>
          <button className="btn btn-primario" disabled={ocupado} onClick={crearLlaves}>
            {ocupado ? 'Creando…' : 'Crear llaves de los avisos'}
          </button>
        </>
      )}

      {privada && (
        <div className="llave-privada">
          <span>
            <strong>Copia esta llave privada y pégala en Vercel.</strong> Solo se muestra esta vez; no la compartas con nadie.
          </span>
          <code>{privada}</code>
          <Copiar texto={privada} etiqueta="Copiar llave privada" />
          <ol>
            <li>
              Vercel → proyecto <strong>la-economica</strong> → <strong>Settings → Environment Variables</strong>.
            </li>
            <li>
              Key: <strong>VAPID_PRIVATE_KEY</strong> · Value: la llave · <strong>Save</strong>.
            </li>
            <li>
              <strong>Deployments</strong> → el último → <strong>⋯ → Redeploy</strong>.
            </li>
            <li>En cada celular del equipo: abre el panel desde su ícono y toca «Activar avisos».</li>
          </ol>
          <button className="btn-enlace" onClick={() => setPrivada(null)}>
            Ya la pegué en Vercel
          </button>
        </div>
      )}

      {configurado && (
        <>
          {estado === 'instalar' && (
            <span className="sutil">
              En iPhone primero instala el panel: en Safari toca <strong>Compartir</strong> → <strong>Agregar a inicio</strong>, y ábrelo
              desde ese ícono. Ahí aparece el botón para activar los avisos.
            </span>
          )}
          {estado === 'no-soportado' && (
            <span className="sutil">
              {/iphone|ipad/i.test(navigator.userAgent)
                ? 'Este iPhone no recibe avisos: necesita iOS 16.4 o más nuevo (Configuración → General → Actualización de software).'
                : 'Este navegador no recibe avisos. Usa Chrome, Safari o el panel instalado.'}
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
              <span className="sutil">Te llega una notificación cada vez que entra un pedido, aunque el panel esté cerrado.</span>
              {activar}
            </>
          )}
          {estado === 'activo' && (
            <>
              <span className="ok">✓ Activos en este celular.</span>
              <span className="sutil">Al tocar «Probar aviso», bloquea el celular: el aviso llega en unos segundos.</span>
              <div className="pedido-acciones">
                <button className="btn btn-secundario" disabled={ocupado} onClick={() => hacer(async () => setOk(await probarPush()))}>
                  {ocupado ? 'Enviando…' : 'Probar aviso'}
                </button>
                <button className="btn-enlace" disabled={ocupado} onClick={() => hacer(async () => setEstado(await desactivarPush()))}>
                  Desactivar
                </button>
              </div>
            </>
          )}
          {!privada && (
            <details className="pedido-mas">
              <summary>Crear llaves nuevas</summary>
              <span className="sutil">
                Solo si se perdió la llave privada o la quieres cambiar. Después hay que pegarla otra vez en Vercel y volver a activar los
                avisos en cada celular.
              </span>
              <button className="btn btn-secundario" disabled={ocupado} onClick={crearLlaves}>
                Crear llaves nuevas
              </button>
            </details>
          )}
        </>
      )}
      {ok && <p className="ok">{ok}</p>}
      {error && <p className="caja-error">{error}</p>}
    </div>
  )
}

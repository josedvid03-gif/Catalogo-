import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { cop } from '../../lib/format'
import { DIAS_CAMBIO, DIAS_TRANSITO, ENVIO_BOGOTA, ENVIO_GRATIS_DESDE, ENVIO_MAXIMO, ponerCanonica } from '../../lib/dominio'
import { Cargando } from '../../components/Comunes'
import { useCatalogo } from './datos'

/** Envíos, cambios y devoluciones en una página propia (Google Merchant Center pide su dirección). */
export function PoliticasPagina() {
  const { tienda, cargando } = useCatalogo()
  const nombre = tienda?.nombre?.replace(/_/g, ' ') || 'Alma Fuerte'
  const pagos = [tienda?.pago?.nequi && 'Nequi', tienda?.pago?.otros].filter(Boolean).join(' · ')

  useEffect(() => {
    window.scrollTo(0, 0)
    ponerCanonica('/catalogo/envios-y-cambios')
    return () => ponerCanonica('/catalogo')
  }, [])
  useEffect(() => {
    document.title = `Envíos y cambios · ${nombre}`
  }, [nombre])

  if (cargando && !tienda) return <Cargando />

  return (
    <main className="cat-cuerpo cat-politicas">
      <h1 className="cat-opinar-titulo">Envíos y cambios</h1>

      <section className="cat-politicas-resumen" aria-label="Resumen">
        <div>
          <h2>Costo del envío</h2>
          <ul>
            <li>
              <strong>Gratis en compras de más de {cop(ENVIO_GRATIS_DESDE)}</strong>.
            </li>
            <li>
              Bogotá: <strong>{cop(ENVIO_BOGOTA)}</strong>
            </li>
            <li>
              Resto de Colombia: <strong>hasta {cop(ENVIO_MAXIMO)}</strong>, según la ciudad. Te confirmamos el valor exacto
              por WhatsApp antes de pagar.
            </li>
          </ul>
        </div>
        <div>
          <h2>Tiempo de entrega</h2>
          <p>
            Despachamos el mismo día si pagas antes de las 3:00 p. m. (hora de Colombia), de lunes a sábado. El pedido llega
            en {DIAS_TRANSITO[0]} a {DIAS_TRANSITO[1]} días hábiles según tu ciudad.
          </p>
        </div>
        <div>
          <h2>Cambios y devoluciones</h2>
          <p>
            Puedes cambiar la talla hasta {DIAS_CAMBIO} días hábiles después de recibir tu pedido, sin costo de envío de
            vuelta. La prenda debe estar sin usar, sin lavar y con sus etiquetas. Escríbenos por WhatsApp para coordinar el
            cambio.
          </p>
        </div>
        {pagos && (
          <div>
            <h2>Pagos</h2>
            <p>{pagos}</p>
          </div>
        )}
      </section>

      <Link to="/catalogo" className="cat-btn cat-btn-contorno-oscuro cat-btn-bloque cat-politicas-volver">
        Ver el catálogo
      </Link>
    </main>
  )
}

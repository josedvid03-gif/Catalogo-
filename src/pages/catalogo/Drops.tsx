import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { urlFoto } from '../../lib/supabase'
import { cop } from '../../lib/format'
import { Icono } from '../../components/Icono'
import { descuento, esNueva, lineaMarca, useCatalogo, type PrendaCatalogo } from './datos'

const DIA = 86_400_000

/** "Llegó hoy", "Llegó ayer", "Hace 3 días" (contando días de calendario en Colombia). */
function llegada(fecha: string): string {
  const dia = (d: Date) => Math.floor((d.getTime() - 5 * 3_600_000) / DIA)
  const dias = dia(new Date()) - dia(new Date(fecha))
  if (dias <= 0) return 'Llegó hoy'
  if (dias === 1) return 'Llegó ayer'
  return `Hace ${dias} días`
}

const fechaDrop = (iso: string) =>
  new Date(iso)
    .toLocaleString('es-CO', {
      timeZone: 'America/Bogota',
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    })
    .replace(',', ' ·')

/** Adelanto del próximo drop: fecha, cuenta regresiva y fotos borrosas. */
export function ProximoDrop() {
  const { proximoDrop: drop, tienda, recargar } = useCatalogo()
  const [ahora, setAhora] = useState(() => Date.now())
  const falta = drop ? new Date(drop.fecha).getTime() - ahora : 0

  useEffect(() => {
    if (!drop) return
    const t = setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(t)
  }, [drop])

  // Al llegar la hora, las prendas aparecen solas en Novedades sin recargar la página.
  const llego = Boolean(drop) && falta <= 0
  useEffect(() => {
    if (llego) void recargar()
  }, [llego, recargar])

  if (!drop || falta <= 0) return null
  const partes = [
    { n: Math.floor(falta / DIA), t: 'Días' },
    { n: Math.floor((falta % DIA) / 3_600_000), t: 'Horas' },
    { n: Math.floor((falta % 3_600_000) / 60_000), t: 'Min' },
    { n: Math.floor((falta % 60_000) / 1000), t: 'Seg' },
  ]

  return (
    <section className="cat-drop" aria-label="Próximo drop">
      <div className="cat-drop-texto">
        <span className="cat-drop-etiqueta">
          <span className="cat-drop-punto" /> Próximo drop
        </span>
        <h2>{fechaDrop(drop.fecha)}</h2>
        <div className="cat-drop-cuenta" role="timer" aria-live="off">
          {partes.map((p) => (
            <span key={p.t}>
              <strong>{String(p.n).padStart(2, '0')}</strong>
              <small>{p.t}</small>
            </span>
          ))}
        </div>
        <p>
          {drop.cantidad} prenda{drop.cantidad === 1 ? '' : 's'} nueva{drop.cantidad === 1 ? '' : 's'}. Piezas únicas: el que
          llega primero se la lleva.
        </p>
        {tienda?.instagram && (
          <a
            href={`https://instagram.com/${tienda.instagram}`}
            target="_blank"
            rel="noreferrer"
            className="cat-btn cat-btn-contorno"
          >
            <Icono nombre="instagram" tam={18} /> Síguenos para no perdértelo
          </a>
        )}
      </div>
      {drop.fotos.length > 0 && (
        <div className="cat-drop-fotos" aria-hidden="true">
          {drop.fotos.map((f) => (
            <span key={f}>
              <img src={urlFoto(f)} alt="" loading="lazy" />
            </span>
          ))}
        </div>
      )}
    </section>
  )
}

/** Novedades: prendas que llegaron en los últimos 14 días, en tarjetas grandes que se deslizan. */
export function RecienLlegado({ prendas }: { prendas: PrendaCatalogo[] }) {
  const nuevas = prendas.filter(esNueva).slice(0, 12)
  if (!nuevas.length) return null
  return (
    <section className="cat-nuevos" aria-label="Novedades">
      <div className="cat-nuevos-cabeza">
        <h2>Novedades</h2>
        {nuevas.length > 1 && <span>Desliza →</span>}
      </div>
      <div className="cat-nuevos-fila">
        {nuevas.map((p) => {
          const d = descuento(p)
          return (
            <Link key={p.id} to={`/catalogo/p/${p.id}`} className="cat-nuevo">
              <span className="cat-nuevo-foto">
                {p.fotos[0] ? (
                  <img src={urlFoto(p.fotos[0])} alt={p.nombre} loading="lazy" />
                ) : (
                  <img src="/logo-128.png" alt="" className="cat-nuevo-logo" />
                )}
                <span className="cat-nuevo-cuando">{llegada(p.created_at)}</span>
              </span>
              <span className="cat-nuevo-info">
                {lineaMarca(p) && <span className="cat-nuevo-marca">{lineaMarca(p)}</span>}
                <span className="cat-nuevo-nombre">{p.nombre}</span>
                <span className="cat-nuevo-precio">
                  {cop(p.precio)}
                  {d > 0 && <s>{cop(p.precio_antes!)}</s>}
                </span>
              </span>
            </Link>
          )
        })}
      </div>
    </section>
  )
}

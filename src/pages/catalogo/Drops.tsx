import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { fotoResponsive } from '../../lib/supabase'

/** Cuánto ocupa la foto en las filas que se deslizan (Novedades, Ya se fue). */
const TAM_FILA = '(min-width: 760px) 280px, 68vw'
import { cop, enlaceWhatsapp } from '../../lib/format'
import { Icono } from '../../components/Icono'
import { descuento, esNueva, lineaMarca, useCatalogo, type PrendaCatalogo, type PrendaVendida } from './datos'

const DIA = 86_400_000

/** Velocidad del carrusel continuo, en píxeles por segundo. */
const VELOCIDAD_CARRUSEL = 38
/** Después de que la persona toca o desliza la fila, cuánto espera para seguir sola. */
const PAUSA_CARRUSEL = 8000

/** Fila que se desliza de lado: en computador (donde con el mouse no se puede deslizar)
 * muestra flechas en la cabecera, solo cuando hay más tarjetas a ese lado.
 * Con `carrusel`, se desliza sola, despacio y sin parar, como una cinta: las tarjetas se
 * repiten (`doble`) para que al final siga con la primera sin saltos. Se detiene mientras
 * el mouse está encima, un rato después de tocarla, si no está en pantalla o si el equipo
 * pide reducir el movimiento. */
function useFila(cantidad: number, carrusel = false) {
  const ref = useRef<HTMLDivElement>(null)
  const quieta = useRef(0)
  const [lados, setLados] = useState({ izq: false, der: false })
  const [doble, setDoble] = useState(false)
  const medir = useCallback(() => {
    const f = ref.current
    if (!f) return
    const izq = f.scrollLeft > 4
    const der = f.scrollLeft + f.clientWidth < f.scrollWidth - 4
    setLados((l) => (l.izq === izq && l.der === der ? l : { izq, der }))
  }, [])
  useEffect(() => {
    const f = ref.current
    if (!f) return
    medir()
    f.addEventListener('scroll', medir, { passive: true })
    const obs = new ResizeObserver(medir)
    obs.observe(f)
    return () => {
      f.removeEventListener('scroll', medir)
      obs.disconnect()
    }
  }, [medir, cantidad])
  // Solo se repiten las tarjetas si no caben todas: si caben, no hay nada que mover.
  useEffect(() => {
    const f = ref.current
    if (!carrusel || !f || doble || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (f.scrollWidth > f.clientWidth + 4) setDoble(true)
  }, [carrusel, cantidad, doble])
  useEffect(() => {
    const f = ref.current
    if (!doble || !f) return
    let visible = false
    let encima = false
    let pos = f.scrollLeft
    let antes = 0
    let cuadro = 0
    const vista = new IntersectionObserver(([e]) => (visible = e.isIntersecting), { threshold: 0.3 })
    vista.observe(f)
    const tocar = () => (quieta.current = Date.now() + PAUSA_CARRUSEL)
    const entrar = (e: PointerEvent) => (encima = e.pointerType === 'mouse')
    const salir = () => (encima = false)
    f.addEventListener('pointerenter', entrar)
    f.addEventListener('pointerleave', salir)
    f.addEventListener('touchstart', tocar, { passive: true })
    f.addEventListener('wheel', tocar, { passive: true })
    f.addEventListener('focusin', tocar)
    const paso = (t: number) => {
      const dt = Math.min(t - (antes || t), 50)
      antes = t
      if (!visible || encima || document.hidden || Date.now() < quieta.current) {
        pos = f.scrollLeft // si la persona la movió, sigue desde donde la dejó
      } else {
        // Ancho de una vuelta: dónde empieza la copia de la primera tarjeta.
        const primera = f.children[0] as HTMLElement | undefined
        const copia = f.children[cantidad] as HTMLElement | undefined
        const vuelta = primera && copia ? copia.offsetLeft - primera.offsetLeft : 0
        pos += (VELOCIDAD_CARRUSEL * dt) / 1000
        if (vuelta > 0 && pos >= vuelta) pos -= vuelta
        f.scrollLeft = pos
      }
      cuadro = requestAnimationFrame(paso)
    }
    cuadro = requestAnimationFrame(paso)
    return () => {
      cancelAnimationFrame(cuadro)
      vista.disconnect()
      f.removeEventListener('pointerenter', entrar)
      f.removeEventListener('pointerleave', salir)
      f.removeEventListener('touchstart', tocar)
      f.removeEventListener('wheel', tocar)
      f.removeEventListener('focusin', tocar)
    }
  }, [doble, cantidad])
  const mover = (dir: 1 | -1) => {
    const f = ref.current
    if (!f) return
    quieta.current = Date.now() + PAUSA_CARRUSEL
    f.scrollBy({ left: dir * f.clientWidth * 0.8, behavior: 'smooth' })
  }
  const flechas =
    lados.izq || lados.der ? (
      <span className="cat-fila-flechas">
        <button type="button" onClick={() => mover(-1)} disabled={!lados.izq} aria-label="Ver anteriores">
          <Icono nombre="atras" tam={18} />
        </button>
        <button type="button" onClick={() => mover(1)} disabled={!lados.der} aria-label="Ver más">
          <Icono nombre="adelante" tam={18} />
        </button>
      </span>
    ) : null
  return { ref, flechas, doble }
}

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
              <img {...fotoResponsive(f, '(min-width: 760px) 200px, 30vw', [256, 384, 640])} alt="" loading="lazy" />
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
  const fila = useFila(nuevas.length)
  if (!nuevas.length) return null
  return (
    <section className="cat-nuevos" aria-label="Novedades">
      <div className="cat-nuevos-cabeza">
        <h2>Novedades</h2>
        {nuevas.length > 1 && <span>Desliza →</span>}
        {fila.flechas}
      </div>
      <div className="cat-nuevos-fila" ref={fila.ref}>
        {nuevas.map((p) => {
          const d = descuento(p)
          return (
            <Link key={p.id} to={`/catalogo/p/${p.id}`} className="cat-nuevo">
              <span className="cat-nuevo-foto">
                {p.fotos[0] ? (
                  <img {...fotoResponsive(p.fotos[0], TAM_FILA)} alt={p.nombre} loading="lazy" />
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

/** "Se fue hoy", "Se fue ayer", "Hace 3 días". */
function salida(fecha: string): string {
  const dia = (d: Date) => Math.floor((d.getTime() - 5 * 3_600_000) / DIA)
  const dias = dia(new Date()) - dia(new Date(fecha))
  if (dias <= 0) return 'Se fue hoy'
  if (dias === 1) return 'Se fue ayer'
  return `Hace ${dias} días`
}

/** "Se vendió en 3 días" (días de Colombia entre que salió al catálogo y se vendió).
 * Solo si fue en menos de un mes (más que eso no ayuda a vender); si no, se muestra otro texto. */
function duracion(p: PrendaVendida): string | null {
  if (!p.publicada) return null
  const dia = (d: Date) => Math.floor((d.getTime() - 5 * 3_600_000) / DIA)
  const dias = Math.max(0, dia(new Date(p.fecha)) - dia(new Date(p.publicada)))
  if (dias > 30) return null
  if (dias === 0) return 'Se vendió el mismo día'
  return `Se vendió en ${dias} día${dias === 1 ? '' : 's'}`
}

/** Mensaje de WhatsApp para pedir algo parecido a una pieza vendida (o avisar si la separada se libera). */
export function mensajeParecida(tienda: string, p: PrendaVendida): string {
  const precio = p.precio != null ? ` (${cop(p.precio)})` : ''
  return p.estado === 'separada'
    ? `Hola ${tienda} 👋 Vi que ${p.nombre}${precio} está separada. ¿Me avisan si se libera?`
    : `Hola ${tienda} 👋 Vi que ya se fue ${p.nombre}. ¿Tienen algo parecido?`
}

/** Botón "Quiero algo parecido" / "Avísame si se libera" que abre WhatsApp. */
export function BotonParecida({ prenda: p, className = '' }: { prenda: PrendaVendida; className?: string }) {
  const { tienda, registrar } = useCatalogo()
  if (!tienda?.whatsapp) return null
  const mensaje = mensajeParecida(tienda.nombre, p)
  return (
    <a
      className={`cat-vendida-btn ${className}`}
      href={enlaceWhatsapp(tienda.whatsapp, mensaje)}
      target="_blank"
      rel="noreferrer"
      onClick={() => registrar({ tipo: 'pregunta', mensaje, producto_id: p.id, producto_nombre: p.nombre })}
    >
      <Icono nombre="chat" tam={16} /> {p.estado === 'separada' ? 'Avísame si se libera' : 'Quiero algo parecido'}
    </a>
  )
}

/** ["L", "XL", "XXL"] → "L, XL y XXL". */
const lista = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}` : (xs[0] ?? ''))
/** Sello de una prenda que sigue a la venta en otra talla: "Se fue la L". */
const seFue = (tallas: string[]) =>
  !tallas.length ? 'Se fue una talla' : tallas.length === 1 ? `Se fue la ${tallas[0]}` : `Se fueron ${lista(tallas)}`

/** "Ya se fue": piezas únicas que se vendieron esta semana (o están separadas), en gris. */
export function YaSeFue() {
  const { vendidas } = useCatalogo()
  const fila = useFila(vendidas.length, true)
  if (!vendidas.length) return null
  const n = vendidas.filter((p) => p.estado === 'vendida').length
  return (
    <section className="cat-nuevos cat-vendidas" aria-label="Ya se fue">
      <div className="cat-nuevos-cabeza">
        <h2>Ya se fue</h2>
        {vendidas.length > 1 && <span>Desliza →</span>}
        {fila.flechas}
      </div>
      <p className="cat-vendidas-sub">
        {n > 0 ? `${n} pieza${n === 1 ? '' : 's'} vendida${n === 1 ? '' : 's'} en el último mes. ` : ''}Son únicas: cuando se van, no
        vuelven.
      </p>
      <div className={`cat-nuevos-fila${fila.doble ? ' cat-fila-cinta' : ''}`} ref={fila.ref}>
        {(fila.doble ? [...vendidas, ...vendidas] : vendidas).map((p, i) => (
          // La segunda vuelta es solo para que la cinta no tenga saltos: no se lee ni se enfoca.
          <div
            key={`${p.id}-${i < vendidas.length ? 1 : 2}`}
            className={`cat-nuevo cat-vendida ${p.estado}`}
            inert={i >= vendidas.length}
            aria-hidden={i >= vendidas.length || undefined}
          >
            <span className="cat-nuevo-foto">
              {p.fotos[0] ? (
                <img {...fotoResponsive(p.fotos[0], TAM_FILA)} alt={p.nombre} loading="lazy" />
              ) : (
                <img src="/logo-128.png" alt="" className="cat-nuevo-logo" />
              )}
              <span className={`cat-vendida-sello${p.quedan?.length ? ' cat-vendida-sello-talla' : ''}`}>
                {p.quedan?.length ? seFue(p.tallas_vendidas ?? []) : p.estado === 'vendida' ? 'Vendida' : 'Separada'}
              </span>
              <span className="cat-nuevo-cuando">{p.estado === 'vendida' ? salida(p.fecha) : 'Puede liberarse'}</span>
            </span>
            <span className="cat-nuevo-info">
              {p.marca && <span className="cat-nuevo-marca">{p.marca}</span>}
              <span className="cat-nuevo-nombre">{p.nombre}</span>
              {p.estado === 'separada' && p.precio != null ? (
                <span className="cat-nuevo-precio">{cop(p.precio)}</span>
              ) : (
                // De lo vendido no se muestra el precio (ni llega al catálogo), sino qué tan rápido se fue.
                <span className="cat-vendida-dias">
                  <i aria-hidden="true" /> {duracion(p) ?? 'Pieza única vendida'}
                </span>
              )}
            </span>
            {p.quedan?.length ? (
              // Sigue a la venta en otra talla: se lleva a la prenda en vez de pedir algo parecido.
              <Link to={`/catalogo/p/${p.id}`} className="cat-vendida-btn">
                {p.quedan.length === 1 ? `Queda talla ${p.quedan[0]}` : `Quedan tallas ${lista(p.quedan)}`} →
              </Link>
            ) : (
              <BotonParecida prenda={p} />
            )}
          </div>
        ))}
      </div>
    </section>
  )
}

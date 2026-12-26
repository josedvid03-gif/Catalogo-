import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { cop, ordenTalla } from '../../lib/format'
import { Icono } from '../../components/Icono'
import { enPerchero, type Colgada, type Lado } from '../../lib/pinta/perchero'
import { claveCategoria } from './categorias'
import { descuento, useCatalogo, type PrendaCatalogo } from './datos'
import { enTallas, textoTallas } from './Tallas'
import { detallesDe } from '../../lib/pinta/detalles'
import { Acercado, type Origen } from './Detalle'
import { Pared, type Viento } from './Pared'
import './perchero.css'

/** Cuántas cuelgan de entrada (las más nuevas que se pueden voltear). Con una talla, todas las de esa talla. */
const DE_ENTRADA = 16
/** Con menos, la portada sigue siendo la del video. */
const MINIMO = 6
const FIN = 'fin'

interface EnRiel {
  p: PrendaCatalogo
  c: Colgada
}

const colgables = (prendas: PrendaCatalogo[]): EnRiel[] =>
  prendas.flatMap((p) => {
    const c = p.variantes.length ? enPerchero(p) : undefined
    return c ? [{ p, c }] : []
  })
export const hayPerchero = (prendas: PrendaCatalogo[]) => colgables(prendas).length >= MINIMO

/** Primero las que se voltean, de la más nueva a la más vieja, sin poner seguidas dos de la misma categoría si se puede. */
function acomodar(todas: EnRiel[]): EnRiel[] {
  const clase = (x: EnRiel) => claveCategoria(x.p.categoria ?? x.c.parte)
  const variar = (quedan: EnRiel[]) => {
    const lista: EnRiel[] = []
    while (quedan.length) {
      const [antes, ultima] = lista.slice(-2).map(clase)
      let i = lista.length
        ? quedan.findIndex((x) => ![antes, ultima].includes(clase(x)))
        : quedan.findIndex((x) => x.c.parte === 'arriba')
      if (i < 0) i = quedan.findIndex((x) => clase(x) !== (ultima ?? antes))
      lista.push(...quedan.splice(Math.max(0, i), 1))
    }
    return lista
  }
  const conEspalda = todas.filter((x) => x.c.espalda)
  const deEntrada = conEspalda.slice(0, DE_ENTRADA)
  const faltan = [...conEspalda.slice(DE_ENTRADA), ...todas.filter((x) => !x.c.espalda)]
  const completar = faltan.splice(0, DE_ENTRADA - deEntrada.length)
  return [...variar(deEntrada), ...variar(completar), ...faltan]
}

/** Cómo se mueve cada prenda: el péndulo (grados) y la vuelta sobre su gancho. */
interface Peso {
  el: HTMLElement
  cuelga: HTMLElement
  gira: HTMLElement | null
  ang: number
  va: number
  y: number
  vy: number
  k: number
}

/** Se recuerda mientras no se cierre la página: al volver de una prenda, el perchero sigue donde iba. */
const recuerdo = { prenda: '', saludo: false }

const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Portada: la ropa cuelga de un tubo, se mece al deslizar y se voltea al tocarla. Las tallas son las mismas de la lista
 * de abajo (van en la dirección), así que al bajar ya está filtrada.
 */
export function Perchero({
  escogidas,
  onTalla,
  onVerLista,
}: {
  escogidas: string[]
  onTalla: (talla?: string) => void
  onVerLista: () => void
}) {
  const { prendas, tienda } = useCatalogo()
  const { search } = useLocation()
  const todas = useMemo(() => acomodar(colgables(prendas)), [prendas])
  const tallas = useMemo(
    () =>
      [...new Set(todas.flatMap((x) => x.p.variantes.map((v) => v.talla)).filter(Boolean))].sort(
        (a, b) => ordenTalla(a) - ordenTalla(b),
      ),
    [todas],
  )
  const marcadas = escogidas.filter((t) => tallas.includes(t))
  const clave = marcadas.join('|')
  const cuelgan = useMemo(
    () => (clave ? todas.filter((x) => enTallas(x.p, clave.split('|'))) : todas.slice(0, DE_ENTRADA)),
    [todas, clave],
  )
  /** Las prendas y, al final, la etiqueta que lleva a la lista completa. */
  const orden = useMemo(() => (cuelgan.length ? [...cuelgan.map((x) => x.p.id), FIN] : []), [cuelgan])

  const [actual, setActual] = useState('')
  const [vueltas, setVueltas] = useState<Record<string, number>>({})
  const [listas, setListas] = useState<Record<string, boolean>>({})
  const [bajadas, setBajadas] = useState<Record<string, boolean>>({})
  /** El detalle abierto: qué foto y desde qué punto de la portada se acercó. */
  const [cerca, setCerca] = useState<{ p: PrendaCatalogo; k: number; de: Origen } | null>(null)
  const abrir = (p: PrendaCatalogo, k: number, el: HTMLElement) => {
    const z = zona.current!.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    setCerca({ p, k, de: { x: r.left + r.width / 2 - z.left, y: r.top + r.height / 2 - z.top } })
  }

  const zona = useRef<HTMLElement>(null)
  const riel = useRef<HTMLDivElement>(null)
  const viento = useRef<Viento>(null)
  const pesos = useRef(new Map<string, Peso>())
  // Lo que lee el movimiento, cuadro por cuadro, sin volver a pintar la página.
  const vivo = useRef({
    orden,
    vueltas,
    actual: '',
    cuadro: 0,
    antes: 0,
    x: 0,
    vel: 0,
    visto: true,
    meta: '',
    hasta: 0,
  })
  vivo.current.orden = orden
  vivo.current.vueltas = vueltas

  const centroDe = (id: string) => {
    const el = pesos.current.get(id)?.el
    return el && riel.current ? el.offsetLeft + el.offsetWidth / 2 - riel.current.clientWidth / 2 : 0
  }

  const cuadro = useCallback((ms: number) => {
    const v = vivo.current
    const r = riel.current
    v.cuadro = 0
    if (!r) return
    const dt = Math.min((ms - (v.antes || ms - 16)) / 1000, 0.04) || 0.016
    v.antes = ms
    // Mientras las demás se recogen al escoger una talla, la primera se queda en el centro.
    if (v.meta) {
      if (ms > v.hasta) v.meta = ''
      else r.scrollLeft = centroDe(v.meta)
    }
    const x = r.scrollLeft
    if (v.meta) v.vel = 0
    else v.vel += ((x - v.x) / dt - v.vel) * 0.35
    v.x = x
    const medio = x + r.clientWidth / 2
    const parado = quieto()
    let sigue = !!v.meta || Math.abs(v.vel) > 4
    let [cerca, cual] = [Infinity, '']
    for (const id of v.orden) {
      const t = pesos.current.get(id)
      if (!t) continue
      const an = t.el.offsetWidth || 1
      const lejos = Math.abs(t.el.offsetLeft + an / 2 - medio) / an
      if (lejos < cerca) [cerca, cual] = [lejos, id]
      if (lejos > 3.2) {
        t.ang = t.va = 0
        continue
      }
      // Péndulo: la prenda se queda atrás del riel y se devuelve sola.
      const detras = Math.max(-17, Math.min(17, -v.vel * 0.011))
      const cara = (v.vueltas[id] ?? 0) * 180
      if (parado) {
        t.ang = 0
        t.y = cara
      } else
        for (let i = 0; i < 2; i++) {
          const h = dt / 2
          t.va += (-t.k * (t.ang - detras) - 2.1 * t.va) * h
          t.ang += t.va * h
          t.vy += (-46 * (t.y - cara) - 7.4 * t.vy) * h
          t.y += t.vy * h
        }
      if (!parado && (Math.abs(t.ang) > 0.04 || Math.abs(t.va) > 0.2 || Math.abs(t.y - cara) > 0.1 || Math.abs(t.vy) > 1))
        sigue = true
      t.cuelga.style.transform = `rotate(${t.ang.toFixed(3)}deg) scale(${(1 - 0.2 * Math.min(lejos, 1.4)).toFixed(3)})`
      if (t.gira) t.gira.style.transform = `perspective(1100px) rotateY(${t.y.toFixed(2)}deg)`
    }
    viento.current?.(x / (pesos.current.get(cual)?.el.offsetWidth || 1), v.vel * 0.05)
    if (cual && cual !== v.actual) {
      v.actual = cual
      if (cual !== FIN) recuerdo.prenda = cual
      setActual(cual)
    }
    if (sigue && v.visto) v.cuadro = requestAnimationFrame(cuadro)
  }, [])
  const andar = useCallback(() => {
    const v = vivo.current
    if (v.cuadro) return
    v.antes = 0
    v.cuadro = requestAnimationFrame(cuadro)
  }, [cuadro])
  useEffect(() => () => cancelAnimationFrame(vivo.current.cuadro), [])

  const poner = (id: string) => (el: HTMLElement | null) => {
    if (!el) return void pesos.current.delete(id)
    const n = pesos.current.size
    pesos.current.set(id, {
      el,
      cuelga: el.querySelector<HTMLElement>('.perchero-cuelga')!,
      gira: el.querySelector<HTMLElement>('.perchero-gira'),
      ang: 0,
      va: 0,
      y: (vivo.current.vueltas[id] ?? 0) * 180,
      vy: 0,
      // Cada una pesa distinto: no se mecen todas a la vez.
      k: 34 + ((n * 7) % 11),
    })
  }

  // Al entrar y al cambiar de talla: quién queda en el centro. En pantallas anchas se empieza con ropa a los dos lados.
  const primera = useRef(true)
  useLayoutEffect(() => {
    if (!orden.length) return
    const v = vivo.current
    const n = orden.length - 1
    const ancha = (riel.current?.clientWidth ?? 0) >= 900
    const volver = primera.current && orden.includes(recuerdo.prenda)
    v.meta = volver ? recuerdo.prenda : orden[ancha ? Math.min(2, (n - 1) >> 1) : 0]
    v.hasta = performance.now() + (primera.current ? 80 : 700)
    v.actual = ''
    if (!primera.current && !quieto())
      orden.forEach((id, i) => pesos.current.get(id) && (pesos.current.get(id)!.va += i % 2 ? 34 : -34))
    primera.current = false
    if (riel.current) riel.current.scrollLeft = centroDe(v.meta)
    cancelAnimationFrame(v.cuadro)
    v.cuadro = 0
    andar()
  }, [orden, andar])

  // Al voltear, sigue el movimiento.
  useEffect(andar, [vueltas, andar])
  const voltear = useCallback((id: string) => setVueltas((x) => ({ ...x, [id]: (x[id] ?? 0) + 1 })), [])

  // Solo bajan las que se van a ver: la del centro, una atrás y dos adelante. Las espaldas, cuando ya están los frentes.
  const i = orden.indexOf(actual)
  useEffect(() => {
    if (i < 0) return
    const cerca = orden.slice(Math.max(0, i - (innerWidth >= 900 ? 3 : 1)), i + (innerWidth >= 900 ? 4 : 3))
    setBajadas((b) => (cerca.every((id) => b[id]) ? b : { ...b, ...Object.fromEntries(cerca.map((id) => [id, true])) }))
  }, [i, orden])
  const conEspaldas = !!listas[actual]

  useEffect(() => {
    const z = zona.current
    const r = riel.current
    if (!z || !r) return
    const tam = new ResizeObserver(() => {
      const v = vivo.current
      if (v.actual && !v.meta) r.scrollLeft = centroDe(v.actual)
      andar()
    })
    tam.observe(r)
    const vista = new IntersectionObserver(([e]) => {
      vivo.current.visto = e.isIntersecting
      if (e.isIntersecting) andar()
    })
    vista.observe(z)
    return () => {
      tam.disconnect()
      vista.disconnect()
    }
  }, [andar])

  // La primera vez, la prenda del centro muestra la espalda y vuelve: así se entiende que se puede voltear.
  const saluda = !!actual && !!listas[actual] && !!bajadas[actual]
  useEffect(() => {
    const id = vivo.current.actual
    const x = cuelgan.find((y) => y.p.id === id)
    if (!saluda || recuerdo.saludo || quieto() || !x?.c.espalda) return
    const sola = () => vivo.current.actual === id && vivo.current.visto
    let b = 0
    const a = window.setTimeout(() => {
      recuerdo.saludo = true
      if (!sola() || vivo.current.vueltas[id]) return
      voltear(id)
      b = window.setTimeout(() => vivo.current.vueltas[id] === 1 && voltear(id), 2300)
    }, 1500)
    return () => {
      clearTimeout(a)
      clearTimeout(b)
    }
    // Solo depende de que la primera prenda ya se vea.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saluda])

  const irA = (id: string | undefined) => {
    if (!id) return
    vivo.current.meta = ''
    riel.current?.scrollTo({ left: centroDe(id), behavior: quieto() ? 'auto' : 'smooth' })
  }
  const alTeclear = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    irA(orden[i + (e.key === 'ArrowLeft' ? -1 : 1)])
  }

  const viendo = cuelgan.find((x) => x.p.id === actual)
  const deEspalda = (vueltas[actual] ?? 0) % 2 === 1
  const cara = deEspalda ? 'e' : 'f'
  const total = clave ? prendas.filter((p) => enTallas(p, clave.split('|'))).length : prendas.length
  const cuantas = `${total} prenda${total === 1 ? '' : 's'}${clave ? ` en ${textoTallas(clave.split('|'))}` : ''}`

  const imagen = (lado: Lado, id: string, atras?: boolean) => {
    return (
      <img
        src={lado.url}
        alt=""
        draggable={false}
        fetchPriority={id === actual && !atras ? 'high' : 'low'}
        className={atras ? 'atras' : undefined}
        style={medidas(lado)}
        onLoad={atras ? undefined : () => setListas((x) => (x[id] ? x : { ...x, [id]: true }))}
      />
    )
  }

  return (
    <section className="perchero" ref={zona} aria-label="Portada">
      <Pared viento={viento} />
      <h1 className="perchero-titulo">
        {[tienda?.nombre?.replace(/_/g, ' '), tienda?.eslogan].filter(Boolean).join(' · ') || 'Catálogo'}
      </h1>
      <div className="perchero-tallas" role="group" aria-label="Talla">
        {tallas.length > 1 && (
          <>
            <button aria-pressed={!clave} onClick={() => onTalla()}>
              <span>Todas</span>
            </button>
            {tallas.map((t) => (
              <button key={t} aria-pressed={marcadas.includes(t)} aria-label={`Talla ${t}`} onClick={() => onTalla(t)}>
                <span>{t}</span>
              </button>
            ))}
          </>
        )}
      </div>
      <div className="perchero-zona">
        <div className="perchero-barra" />
        <button className="perchero-flecha izq" aria-label="Prenda anterior" disabled={i <= 0} onClick={() => irA(orden[i - 1])}>
          <Icono nombre="atras" tam={28} />
        </button>
        <button
          className="perchero-flecha der"
          aria-label="Prenda siguiente"
          disabled={i < 0 || i >= orden.length - 1}
          onClick={() => irA(orden[i + 1])}
        >
          <Icono nombre="adelante" tam={28} />
        </button>
        <div
          className="perchero-riel"
          ref={riel}
          tabIndex={0}
          role="group"
          aria-label="Perchero: desliza para ver más prendas"
          onScroll={andar}
          onPointerDown={() => (vivo.current.meta = '')}
          onKeyDown={alTeclear}
        >
          {todas.map((x) => {
            const { id } = x.p
            const esta = orden.includes(id)
            return (
              <div
                key={id}
                ref={poner(id)}
                className={`perchero-p ${x.c.parte} ${esta ? '' : 'fuera'} ${listas[id] ? 'lista' : ''}`}
                inert={!esta}
                data-actual={id === actual || undefined}
                data-cara={(vueltas[id] ?? 0) % 2 ? 'e' : 'f'}
              >
                <div className="perchero-cuelga">
                  <div className="perchero-sube">
                    <Gancho />
                    <div className="perchero-gira">
                      {bajadas[id] && imagen(x.c.frente, id)}
                      {bajadas[id] && x.c.espalda && (conEspaldas || !!vueltas[id]) && imagen(x.c.espalda, id, true)}
                      {bajadas[id] &&
                        x.c.parte === 'abajo' &&
                        [x.c.frente, x.c.espalda].map((l, n) => l && <Pinzas key={n} lado={l} atras={!!n} />)}
                    </div>
                    {id === actual && (
                      <div className="perchero-puntos" key={cara} style={medidas((deEspalda && x.c.espalda) || x.c.frente)}>
                        {detallesDe(x.p).map(
                          (d, k) =>
                            d.cara === cara && (
                              <button
                                key={k}
                                style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%` }}
                                aria-label={`Ver de cerca ${x.p.nombre}`}
                                onClick={(e) => abrir(x.p, k, e.currentTarget)}
                              >
                                <i />
                              </button>
                            ),
                        )}
                      </div>
                    )}
                  </div>
                </div>
                {id === actual && !x.c.espalda ? (
                  <Link
                    to={`/catalogo/p/${id}`}
                    state={{ lista: search }}
                    className="perchero-toca"
                    tabIndex={-1}
                    aria-label={`Ver ${x.p.nombre}`}
                  />
                ) : (
                  <button
                    className="perchero-toca"
                    tabIndex={-1}
                    aria-label={id === actual ? `Voltear ${x.p.nombre}` : `Acercar ${x.p.nombre}`}
                    onClick={() => (id === actual ? voltear(id) : irA(id))}
                  />
                )}
              </div>
            )
          })}
          {orden.length > 0 && (
            <div key={FIN} ref={poner(FIN)} className="perchero-p perchero-fin lista">
              <div className="perchero-cuelga">
                <Gancho />
                <span className="perchero-etiqueta">
                  <i />
                  Ver todas
                  <small>{cuantas}</small>
                </span>
              </div>
              <button
                className="perchero-toca"
                tabIndex={-1}
                aria-label={`Ver todas: ${cuantas}`}
                onClick={() => (actual === FIN ? onVerLista() : irA(FIN))}
              />
            </div>
          )}
        </div>
      </div>
      <div className="perchero-ficha">
        {viendo ? (
          <>
            <div className="perchero-datos" aria-live="polite">
              <strong title={viendo.p.nombre}>{viendo.p.nombre.split(/\s[–—]\s/)[0]}</strong>
              <span>
                {descuento(viendo.p) > 0 && <s>{cop(viendo.p.precio_antes!)}</s>}
                {cop(viendo.p.precio)}
              </span>
              <small>{detalle(viendo.p)}</small>
              <small>
                {i + 1} de {cuelgan.length}
              </small>
            </div>
            <div className="perchero-acciones">
              {viendo.c.espalda && (
                <button onClick={() => voltear(actual)}>{deEspalda ? 'Ver el frente' : 'Ver la espalda'}</button>
              )}
              <Link to={`/catalogo/p/${actual}`} state={{ lista: search }}>
                Ver prenda
              </Link>
            </div>
          </>
        ) : (
          actual === FIN && (
            <>
              <div className="perchero-datos">
                <strong>{clave ? `Todo en ${textoTallas(clave.split('|'))}` : 'Todo el catálogo'}</strong>
                <span />
                <small>
                  {total} prenda{total === 1 ? '' : 's'}
                </small>
              </div>
              <div className="perchero-acciones">
                <button className="llena" onClick={onVerLista}>
                  Ver todas
                </button>
              </div>
            </>
          )
        )}
      </div>
      {cerca && <Acercado {...cerca} fondo={riel} onCerrar={() => setCerca(null)} />}
    </section>
  )
}

/** El gancho abraza el tubo; la prenda gira debajo. */
const Gancho = () => (
  <>
    <svg className="perchero-gancho" viewBox="-12 -12 24 30" aria-hidden="true">
      <path d="M-7.4 1.2A7.5 7.5 0 1 1 3.6 6.6Q0 8.6 0 13V17" />
    </svg>
    <i className="perchero-vara" />
  </>
)
/** Las dos pinzas de un pantalón, en las puntas de la pretina. */
function Pinzas({ lado, atras }: { lado: Lado; atras: boolean }) {
  const [, , , a = 0.1, b = 0.9] = lado.medida
  const m = (b - a) * 0.1
  return (
    <span
      className={`perchero-pinzas ${atras ? 'atras' : ''}`}
      style={{ ...medidas(lado), '--de': `${(a + m) * 100}%`, '--a': `${(b - m) * 100}%` } as CSSProperties}
    >
      <i />
    </span>
  )
}

const medidas = ({ medida: [w, h, y] }: Lado) => ({ '--w': w, '--h': h, '--y': y }) as CSSProperties

/** "Columbia · Talla M y L". */
function detalle(p: PrendaCatalogo) {
  const t = [...new Set(p.variantes.map((v) => v.talla).filter(Boolean))].sort((a, b) => ordenTalla(a) - ordenTalla(b))
  const tallas = t.length > 1 ? `Tallas ${t.slice(0, -1).join(', ')} y ${t[t.length - 1]}` : t[0] && `Talla ${t[0]}`
  return [p.marca, tallas].filter(Boolean).join(' · ')
}

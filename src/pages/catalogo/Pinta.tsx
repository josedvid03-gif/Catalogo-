import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { cop, ordenTalla } from '../../lib/format'
import { conEnvioGratis } from '../../lib/dominio'
import { Cargando } from '../../components/Comunes'
import { GENEROS, type Genero } from '../../lib/types'
import { enRuleta, type Parte } from '../../lib/pinta/pinta'
import { Ruedas } from '../../lib/pinta/ruedas'
import { descuento, esPara, useCatalogo, type PrendaCatalogo } from './datos'
import { Pared, type Viento } from './Pared'
import './pinta.css'

const PARTES = ['arriba', 'abajo'] as const
const NOMBRE: Record<Parte, string> = { arriba: 'Arriba', abajo: 'Pantalón' }
const VIVOS = ['Rojo', 'Azul', 'Morado', 'Naranja']

/** Arriba o abajo, si ya tiene recorte y alguna talla que se pueda comprar. */
const parteDe = (p: PrendaCatalogo) => (p.variantes.length ? enRuleta(p)?.parte : undefined)
const deParte = (prendas: PrendaCatalogo[], k: Parte) => prendas.filter((p) => parteDe(p) === k)
const tallasDe = (p: PrendaCatalogo) => p.variantes.map((v) => v.talla).filter(Boolean)
/** Hay con qué armar pintas: al menos dos prendas recortadas de arriba y dos de abajo. */
export const hayPintas = (prendas: PrendaCatalogo[]) => PARTES.every((k) => deParte(prendas, k).length > 1)

/** Camuflado con camuflado, o con un color muy vivo, no sale al girar (con el dedo sí se puede). */
function chocan(a: PrendaCatalogo, b: PrendaCatalogo) {
  const [x, y] = [enRuleta(a)?.color ?? '', enRuleta(b)?.color]
  return y === 'Camuflado' && (x === 'Camuflado' || VIVOS.includes(x))
}

function Candado({ cerrado }: { cerrado: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5.5" y="11" width="13" height="9" fill={cerrado ? 'currentColor' : 'none'} />
      <path d={cerrado ? 'M8.5 11V8a3.5 3.5 0 0 1 7 0v3' : 'M8.5 11V7a3.5 3.5 0 0 1 6.8-1.2'} />
    </svg>
  )
}

/** Las tallas de letra son de arriba; las de número, de pantalón. Las que esa parte no tenga no cuentan. */
const repartir = (tallas: string[]): Record<Parte, string[]> => ({
  arriba: tallas,
  abajo: tallas.filter((t) => /^\d/.test(t)),
})

/**
 * Ruleta de pintas. En el inicio va como una franja, con las tallas que ya escogieron arriba (`deTalla`); en una prenda
 * (`con`) esa queda fija y gira con qué combinarla.
 */
export function ArmaTuPinta({ con, pagina, deTalla }: { con?: PrendaCatalogo; pagina?: boolean; deTalla?: string[] }) {
  const { prendas, pedido, agregar, medir, setPedidoAbierto } = useCatalogo()
  const fijaK = con && parteDe(con)
  const sirve = hayPintas(prendas) && (!con || !!fijaK)

  const [genero, setGenero] = useState<Genero | ''>('')
  const [tallas, setTallas] = useState(() => repartir(deTalla ?? []))
  const deAfuera = (deTalla ?? []).join('|')
  useEffect(() => setTallas(repartir(deAfuera ? deAfuera.split('|') : [])), [deAfuera])
  const [fijas, setFijas] = useState<Record<Parte, boolean>>({ arriba: fijaK === 'arriba', abajo: fijaK === 'abajo' })
  const [historia, setHistoria] = useState<Record<Parte, string>[]>([])
  const [listo, setListo] = useState(false)
  const [, repintar] = useState(0)

  const lienzo = useRef<HTMLCanvasElement>(null)
  const viento = useRef<Viento>(null)
  const panel = useRef<HTMLDivElement>(null)
  const ruedas = useRef<Ruedas | null>(null)
  const urls = useRef(new Map<string, string>())
  urls.current = useMemo(() => new Map(prendas.flatMap((p) => (parteDe(p) ? [[p.id, enRuleta(p)!.url] as const] : []))), [prendas])

  // En una prenda de hombre o de mujer, solo sale lo que le sirve a esa persona.
  const deUno = con?.genero === 'hombre' || con?.genero === 'mujer'
  const para = deUno ? con.genero! : genero
  const base = useMemo(() => {
    const b = { arriba: [], abajo: [] } as Record<Parte, PrendaCatalogo[]>
    for (const k of PARTES) b[k] = k === fijaK ? [con!] : deParte(prendas, k).filter((p) => !para || esPara(p, para))
    return b
  }, [prendas, para, con, fijaK])
  const opciones = useMemo(() => {
    const t = {} as Record<Parte, string[]>
    for (const k of PARTES) t[k] = [...new Set(base[k].flatMap(tallasDe))].sort((a, b) => ordenTalla(a) - ordenTalla(b))
    return t
  }, [base])
  const listas = useMemo(() => {
    const l = {} as Record<Parte, PrendaCatalogo[]>
    for (const k of PARTES) {
      const marcadas = tallas[k].filter((t) => opciones[k].includes(t))
      l[k] = marcadas.length ? base[k].filter((p) => tallasDe(p).some((t) => marcadas.includes(t))) : base[k]
    }
    return l
  }, [base, opciones, tallas])

  // Al acercarse a la pantalla bajan solo las prendas que se ven; las demás, cuando la ruleta ya está a la vista.
  useEffect(() => {
    const c = lienzo.current
    if (!sirve || !c) return
    const r = new Ruedas(
      c,
      () => repintar((x) => x + 1),
      (id) => urls.current.get(id),
      (lugar, vel) => viento.current?.(lugar, vel * 14),
    )
    ruedas.current = r
    const alVer = (que: Element, opciones: IntersectionObserverInit, hacer: () => void) => {
      const io = new IntersectionObserver((es) => {
        if (!es.some((e) => e.isIntersecting)) return
        io.disconnect()
        hacer()
      }, opciones)
      io.observe(que)
      return io
    }
    const cerca = alVer(c, { rootMargin: '250px' }, () => void r.cargar())
    const todas = () => void r.cargar(prendas.filter(parteDe).map((p) => p.id)).then(() => setListo(true))
    const encima = alVer(c, { threshold: 0.6 }, todas)
    const botones = alVer(panel.current!, {}, todas)
    return () => {
      cerca.disconnect()
      encima.disconnect()
      botones.disconnect()
      r.cerrar()
      ruedas.current = null
    }
    // Las prendas nuevas llegan por `listas`; el lienzo se crea una sola vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sirve])

  // Los botones que flotan abajo se apartan mientras se ven los precios y "Me la llevo".
  useEffect(() => {
    const p = panel.current
    if (!sirve || !p) return
    const io = new IntersectionObserver((es) => document.body.classList.toggle('con-pinta', es[es.length - 1].isIntersecting))
    io.observe(p)
    return () => {
      io.disconnect()
      document.body.classList.remove('con-pinta')
    }
  }, [sirve])

  useEffect(() => {
    const r = ruedas.current
    if (!r) return
    for (const k of PARTES) {
      const ids = listas[k].map((p) => p.id)
      const antes = r.elegida(k)
      if (antes && !ids.includes(antes) && k !== fijaK) setFijas((f) => ({ ...f, [k]: false }))
      r.poner(k, ids)
    }
    setHistoria([])
  }, [listas, fijaK, sirve])
  useEffect(() => {
    for (const k of PARTES) ruedas.current?.fijar(k, fijas[k])
  }, [fijas, sirve])

  if (!sirve) return null

  const r = ruedas.current
  const elegida = (k: Parte) => listas[k].find((p) => p.id === r?.elegida(k)) ?? listas[k][0]
  const pinta = { arriba: elegida('arriba'), abajo: elegida('abajo') }
  const total = pinta.arriba.precio + pinta.abajo.precio
  const girando = !!r?.girando()

  const girar = () => {
    if (!r || girando) return
    const antes = { arriba: pinta.arriba.id, abajo: pinta.abajo.id }
    let meta = pinta
    for (let i = 0; i < 40; i++) {
      const al = (k: Parte) => (fijas[k] ? pinta[k] : listas[k][Math.floor(Math.random() * listas[k].length)])
      meta = { arriba: al('arriba'), abajo: al('abajo') }
      const cambia = PARTES.every((k) => fijas[k] || listas[k].length < 2 || meta[k].id !== antes[k])
      if (cambia && !chocan(meta.arriba, meta.abajo)) break
    }
    setHistoria((h) => [...h.slice(-29), antes])
    r.girarHasta({ arriba: meta.arriba.id, abajo: meta.abajo.id })
  }
  const volver = () => {
    const h = historia[historia.length - 1]
    if (!r || girando || !h) return
    setHistoria(historia.slice(0, -1))
    r.volverA(h)
  }
  const llevar = () => {
    for (const k of PARTES) {
      const p = pinta[k]
      const v = p.variantes.find((x) => tallas[k].includes(x.talla)) ?? p.variantes[0]
      if (!v || pedido.some((l) => l.varianteId === v.id)) continue
      agregar(p, v)
      medir('bolsa', p.id)
    }
    setPedidoAbierto(true)
  }
  const marcar = (k: Parte, t: string) =>
    setTallas((x) => ({ ...x, [k]: x[k].includes(t) ? x[k].filter((y) => y !== t) : [...x[k], t] }))

  const barra = (k: Parte) => {
    if (k === fijaK) return null
    const marcadas = tallas[k].filter((t) => opciones[k].includes(t))
    return (
      <div className={`pinta-barra pinta-barra-${k}`} role="group" aria-label={`Tallas: ${NOMBRE[k]}`}>
        <button className="pinta-todas" disabled={!marcadas.length} onClick={() => setTallas((x) => ({ ...x, [k]: [] }))}>
          {NOMBRE[k]}
          <small>{marcadas.length ? 'Ver todas' : `${base[k].length} prendas`}</small>
        </button>
        <div className="pinta-tallas">
          {opciones[k].map((t) => (
            <button key={t} className={t.length > 3 ? 'larga' : undefined} aria-pressed={marcadas.includes(t)} aria-label={`Talla ${t}`} onClick={() => marcar(k, t)}>
              <span>{t}</span>
            </button>
          ))}
        </div>
      </div>
    )
  }

  const Titulo = pagina ? 'h1' : 'h2'
  return (
    <section className={`pinta ${pagina ? 'pinta-pagina' : ''} ${con ? 'pinta-con' : ''}`} aria-label={con ? 'Combínala' : 'Arma tu pinta'}>
      <div className="pinta-cabeza">
        <Titulo>{con ? 'Combínala' : 'Arma tu pinta'}</Titulo>
        {!deUno && (
          <div className="pinta-genero" role="group" aria-label="Para quién">
            {(['', 'hombre', 'mujer'] as const).map((g) => (
              <button key={g} aria-pressed={genero === g} onClick={() => setGenero(g)}>
                <span>{g ? GENEROS[g] : 'Todos'}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {barra('arriba')}
      <div className="pinta-zona">
        <Pared viento={viento} luego />
        <canvas ref={lienzo} role="img" aria-label={`${pinta.arriba.nombre} con ${pinta.abajo.nombre}`} />
      </div>
      {barra('abajo')}
      <div className="pinta-panel" ref={panel}>
        <ul aria-live="polite">
          {PARTES.map((k) => {
            const p = pinta[k]
            const t = [...new Set(tallasDe(p))]
            return (
              <li key={k} className={r?.giraAhora(k) ? 'pinta-gira' : ''}>
                {!con && (
                  <button
                    className="pinta-fijar"
                    aria-pressed={fijas[k]}
                    aria-label={`${fijas[k] ? 'Soltar' : 'Dejar fija'} ${p.nombre}`}
                    onClick={() => setFijas((f) => ({ ...f, [k]: !f[k] }))}
                  >
                    <Candado cerrado={fijas[k]} />
                  </button>
                )}
                <Link to={`/catalogo/p/${p.id}`}>
                  <strong>{p.nombre}</strong>
                  <small>{[p.marca, t.length ? `Talla ${t.join(' y ')}` : 'Talla única'].filter(Boolean).join(' · ')}</small>
                </Link>
                <span className="pinta-precio">
                  {descuento(p) > 0 && <s>{cop(p.precio_antes!)}</s>}
                  {cop(p.precio)}
                </span>
              </li>
            )
          })}
        </ul>
        <p className={`pinta-total ${girando ? 'pinta-gira' : ''}`}>
          <span>{conEnvioGratis(total) ? 'Total con envío gratis' : 'Total'}</span>
          <span>{cop(total)}</span>
        </p>
        <div className="pinta-acciones">
          <button className="pinta-atras" onClick={volver} disabled={!historia.length} aria-label="Volver a la pinta anterior">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 7 4 12l5 5M4 12h11a5 5 0 0 1 5 5v1" />
            </svg>
          </button>
          <button className="pinta-girar" onClick={girar} disabled={!listo || PARTES.every((k) => fijas[k] || listas[k].length < 2)}>
            Girar
          </button>
          <button className="pinta-llevar" onClick={llevar} disabled={girando}>
            Me la llevo
          </button>
        </div>
      </div>
    </section>
  )
}

/** Página propia, para compartir el enlace en Instagram o WhatsApp. */
export function PintaPagina() {
  const { cargando, prendas } = useCatalogo()
  useEffect(() => window.scrollTo(0, 0), [])
  if (cargando && !prendas.length) return <Cargando />
  if (!hayPintas(prendas))
    return (
      <main className="cat-cuerpo">
        <div className="vacio">
          <div>
            Por ahora no hay pintas para armar. <Link to="/catalogo">Ver el catálogo</Link>
          </div>
        </div>
      </main>
    )
  return (
    <main>
      <ArmaTuPinta pagina />
    </main>
  )
}

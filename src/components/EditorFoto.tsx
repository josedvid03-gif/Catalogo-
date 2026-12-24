import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { AJUSTES, Maniqui, leerFoto, type Ajustes, type Estado, type Lado, type Prenda, type Punto, type Puntos, type Recuadro } from '../lib/maniqui'
import { CajaError, Cargando } from './Comunes'
import { Icono } from './Icono'
import './EditorFoto.css'

const PRENDAS: [Prenda, string][] = [
  ['camiseta', 'Camiseta'],
  ['cerrado', 'Buzo con capota'],
  ['cierre', 'Buzo con capota y cierre'],
  ['recorte', 'Otra prenda'],
]

type Herramienta = 'puntos' | 'partes' | 'tamano' | 'color' | 'etiqueta' | 'hoja'

const NOMBRES: Record<Exclude<Herramienta, 'hoja'>, string> = {
  puntos: 'Puntos',
  partes: 'Partes',
  tamano: 'Tamaño',
  color: 'Color',
  etiqueta: 'Etiquetas',
}

interface Props {
  /** Carpeta donde están los moldes. */
  base?: string
  /** Se llama solo cuando la persona aprueba la foto: primero el frente y después la espalda. */
  onUsar?: (archivo: File) => Promise<void>
  onGuardar: (foto: Blob, nombre: string) => Promise<void> | void
  onTerminar?: () => void
  /** Lo que falta por hacer después de aprobarla. */
  nota?: string
  /** Con qué tipo de prenda empieza. */
  inicial?: Prenda
}

interface Cara {
  id: number
  lado: Lado
  archivo: File
}

/** Lo que es igual en las dos caras: es la misma tela. */
interface Tela extends Pick<Ajustes, 'color' | 'claridad' | 'tapete' | 'pliegues'> {
  /** Hoja blanca, y en cuál de las fotos salió. */
  hoja: { id: number; color: [number, number, number] } | null
}
type Propios = Omit<Ajustes, 'color' | 'claridad' | 'tapete' | 'pliegues' | 'hoja'>

interface Salida {
  foto: { url: string; blob: Blob } | null
  trabajando: boolean
}

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e))
const hex = (c: [number, number, number]) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]

const LADOS = ['frente', 'espalda'] as const
const TITULO: Record<Lado, string> = { frente: 'Frente', espalda: 'Espalda' }
const DEL: Record<Lado, string> = { frente: 'del frente', espalda: 'de la espalda' }
const EL: Record<Lado, string> = { frente: 'el frente', espalda: 'la espalda' }
const otro = (l: Lado): Lado => (l === 'frente' ? 'espalda' : 'frente')
const TELA: Tela = { color: AJUSTES.color, claridad: AJUSTES.claridad, tapete: AJUSTES.tapete, pliegues: AJUSTES.pliegues, hoja: null }
const PROPIOS: Propios = { tam: AJUSTES.tam, dx: AJUSTES.dx, dy: AJUSTES.dy, etiqueta: AJUSTES.etiqueta, carton: AJUSTES.carton, giro: AJUSTES.giro }

/** Convierte las fotos de una prenda acostada en fotos de catálogo, dentro del celular y sin costo. */
export function EditorFoto({ base = '/editor/', onUsar, onGuardar, onTerminar, nota, inicial = 'camiseta' }: Props) {
  const [prenda, setPrenda] = useState<Prenda>(inicial)
  const [lado, setLado] = useState<Lado>('frente')
  const [caras, setCaras] = useState<Cara[]>([])
  const [tela, setTela] = useState<Tela>(TELA)
  const [salidas, setSalidas] = useState<Record<number, Salida>>({})
  /** La última versión de cada foto que ya quedó en la prenda. */
  const [usadas, setUsadas] = useState<Record<number, Blob>>({})
  const [herramienta, setHerramienta] = useState<Herramienta | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lista, setLista] = useState(false)
  const motor = useRef<Maniqui | null>(null)
  const camara = useRef<HTMLInputElement>(null)
  const galeria = useRef<Record<Lado, HTMLInputElement | null>>({ frente: null, espalda: null })
  const numero = useRef(0)

  useEffect(() => {
    const m = new Maniqui(new URL(base, document.baseURI).href)
    motor.current = m
    return () => {
      motor.current = null
      m.cerrar()
    }
  }, [base])

  const anotar = useCallback(
    (id: number, s: Salida | null) =>
      setSalidas((v) => {
        if (s) return { ...v, [id]: s }
        const { [id]: _, ...resto } = v
        return resto
      }),
    [],
  )

  const cara = (l: Lado) => caras.find((c) => c.lado === l)
  const actual = cara(lado)
  const falta = LADOS.find((l) => !cara(l))
  // El color lo decide la foto de la hoja blanca o la primera que se abrió.
  const manda = caras.find((c) => c.id === tela.hoja?.id)?.id ?? caras[0]?.id ?? 0
  const pendientes = LADOS.flatMap((l) => {
    const c = cara(l)
    const foto = c && salidas[c.id]?.foto
    return foto && usadas[c.id] !== foto.blob ? [{ ...c, blob: foto.blob }] : []
  })
  const trabajando = caras.some((c) => salidas[c.id]?.trabajando ?? true)

  const recibir = (l: Lado, entrada: HTMLInputElement) => {
    const archivos = [...(entrada.files ?? [])].slice(0, 2)
    entrada.value = ''
    if (!archivos.length) return
    // Si se escogen dos fotos de una vez, la primera es el frente.
    const nuevas = archivos.map((archivo, i): Cara => ({ id: ++numero.current, archivo, lado: archivos.length > 1 ? LADOS[i] : l }))
    const quedan = caras.filter((c) => !nuevas.some((n) => n.lado === c.lado))
    setCaras([...quedan, ...nuevas])
    if (!quedan.length) setTela((t) => ({ ...TELA, tapete: t.tapete, pliegues: t.pliegues }))
    else if (tela.hoja && !quedan.some((c) => c.id === tela.hoja?.id)) setTela({ ...tela, hoja: null })
    setLado(nuevas[0].lado)
    setHerramienta(null)
    setError(null)
    setLista(false)
  }

  const ir = (l: Lado) => {
    setLado(l)
    setHerramienta(null)
    setLista(false)
  }
  const poner = (l: Lado) => {
    ir(l)
    galeria.current[l]?.click()
  }

  const voltear = () => {
    setCaras((v) => v.map((c) => ({ ...c, lado: otro(c.lado) })))
    if (caras.length === 1) setLado(otro(caras[0].lado))
  }

  const nombre = (l: Lado) => `prenda-${l}-${Date.now()}.jpg`
  const usar = async () => {
    if (!onUsar) return
    setGuardando(true)
    setError(null)
    let van: Lado | null = null
    try {
      for (const c of pendientes) {
        van = c.lado
        await onUsar(new File([c.blob], nombre(c.lado), { type: 'image/jpeg' }))
        // Se anota una por una: si la segunda falla, la primera no se repite.
        setUsadas((u) => ({ ...u, [c.id]: c.blob }))
      }
      setLista(true)
    } catch (e) {
      setError(`No se pudo guardar la foto ${van ? DEL[van] : ''}: ${mensaje(e)}`)
    } finally {
      setGuardando(false)
    }
  }

  const entradas = (
    <>
      {LADOS.map((l) => (
        <input
          key={l}
          ref={(e) => void (galeria.current[l] = e)}
          data-lado={l}
          type="file"
          accept="image/*"
          multiple={!caras.length}
          hidden
          onChange={(e) => recibir(l, e.target)}
        />
      ))}
      <input ref={camara} type="file" accept="image/*" capture="environment" hidden onChange={(e) => recibir(lado, e.target)} />
    </>
  )

  const queEs = (
    <div className="campo">
      <span>¿Qué prenda es?</span>
      <div className="chips">
        {PRENDAS.map(([p, t]) => (
          <button
            key={p}
            type="button"
            className={`chip ${prenda === p ? 'chip-activo' : ''}`}
            aria-pressed={prenda === p}
            disabled={guardando}
            onClick={() => {
              setPrenda(p)
              setHerramienta(null)
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {prenda === 'recorte' && <small className="sutil">Aquí solo se recorta la prenda y se le pone el fondo de estudio, con su forma real.</small>}
    </div>
  )

  const casillas = (
    <div className={`ed-caras ${caras.length ? '' : 'ed-caras-grandes'}`} role="group" aria-label="Lados de la prenda">
      {LADOS.map((l) => {
        const c = cara(l)
        const s = c && salidas[c.id]
        const usada = c && s?.foto && usadas[c.id] === s.foto.blob
        return (
          <button
            key={l}
            type="button"
            className={`ed-cara ${c ? '' : 'ed-cara-vacia'} ${caras.length && lado === l ? 'ed-cara-activa' : ''}`}
            aria-pressed={caras.length ? lado === l : undefined}
            disabled={guardando}
            onClick={() => (c ? ir(l) : poner(l))}
          >
            <span className="ed-mini">
              {s?.foto ? <img src={s.foto.url} alt="" /> : c && (s?.trabajando ?? true) ? <span className="spinner" /> : <Icono nombre={c ? 'alerta' : 'mas'} />}
            </span>
            <span>
              <b>{TITULO[l]}</b>
              <small>{!c ? 'Poner foto' : (s?.trabajando ?? true) ? 'Armando…' : usada ? 'Agregada' : s?.foto ? 'Lista' : 'Revisar'}</small>
            </span>
          </button>
        )
      })}
    </div>
  )

  const tomar = (
    <button type="button" className="btn btn-bloque" onClick={() => camara.current?.click()}>
      <Icono nombre="camara" /> Tomar foto {DEL[lado]}
    </button>
  )

  const acciones = (
    <>
      {onUsar && (
        <button type="button" className="btn btn-primario btn-bloque btn-grande" disabled={!pendientes.length || trabajando || guardando} onClick={() => void usar()}>
          {guardando ? 'Guardando…' : pendientes.length > 1 ? 'Usar las dos fotos' : 'Usar esta foto'}
        </button>
      )}
      <div className="ed-dos">
        <button
          type="button"
          className={`btn ${onUsar ? '' : 'btn-primario'}`}
          disabled={!actual || !salidas[actual.id]?.foto || salidas[actual.id].trabajando || guardando}
          onClick={() => {
            const foto = actual && salidas[actual.id]?.foto
            if (foto) void onGuardar(foto.blob, nombre(lado))
          }}
        >
          <Icono nombre="descargar" /> Guardar {lado}
        </button>
        <button type="button" className="btn" disabled={guardando} onClick={() => galeria.current[lado]?.click()}>
          Otra foto
        </button>
      </div>
      <button type="button" className="btn btn-bloque" disabled={guardando} onClick={voltear}>
        <Icono nombre="cambio" /> {falta ? `Esta foto es ${EL[otro(lado)]}` : 'Están al revés: cambiarlas de lado'}
      </button>
      <small className="sutil">
        Antes de usarla, mira que el estampado y el color sean iguales a los de la prenda.
        {prenda !== 'recorte' && ' La forma es la del molde de la tienda: escribe las medidas reales en la descripción.'}
      </small>
    </>
  )

  const hechas = LADOS.flatMap((l) => {
    const c = cara(l)
    const foto = c && salidas[c.id]?.foto
    return foto && usadas[c.id] === foto.blob ? [{ lado: l, url: foto.url }] : []
  })

  return (
    <div className="editor-foto">
      {error && <CajaError mensaje={error} />}
      {lista ? (
        <>
          <div className="ed-hechas">
            {hechas.map((h) => (
              <img key={h.lado} src={h.url} alt={`Foto ${DEL[h.lado]}`} />
            ))}
          </div>
          <p className="ed-ok" role="status">
            <Icono nombre="check" /> {hechas.length > 1 ? 'Listo, las dos fotos quedaron agregadas.' : 'Listo, la foto quedó agregada.'}
            {nota && ` ${nota}`}
          </p>
          {falta && (
            <button type="button" className="btn btn-primario btn-bloque btn-grande" onClick={() => poner(falta)}>
              Agregar {EL[falta]}
            </button>
          )}
          {onTerminar && (
            <button type="button" className={`btn btn-bloque ${falta ? '' : 'btn-primario btn-grande'}`} onClick={onTerminar}>
              Terminar
            </button>
          )}
        </>
      ) : !caras.length ? (
        <>
          {queEs}
          {casillas}
          {tomar}
          <ul className="ed-consejos">
            <li>Puedes escoger las dos fotos de una vez: primero el frente.</li>
            <li>La prenda completa, con un poco de piso alrededor.</li>
            <li>Mangas abiertas y sin doblar.</li>
            <li>Una hoja blanca al lado ayuda a que el color salga igual.</li>
          </ul>
          <small className="sutil">La primera vez tarda un poco más mientras se descarga el editor. Las fotos no salen de tu celular hasta que tú las apruebes.</small>
        </>
      ) : (
        <>
          {!herramienta && casillas}
          {!actual && (
            <>
              <button type="button" className="btn btn-primario btn-bloque btn-grande" onClick={() => galeria.current[lado]?.click()}>
                Elegir foto {DEL[lado]}
              </button>
              {tomar}
            </>
          )}
        </>
      )}
      {caras.map((c, i) => (
        <CaraFoto
          key={c.id}
          cara={c}
          prenda={prenda}
          motor={motor}
          activa={!lista && c.id === actual?.id}
          espera={caras.slice(0, i).some((x) => salidas[x.id]?.trabajando ?? true)}
          tela={tela}
          manda={manda}
          onTela={(t) => setTela((v) => ({ ...v, ...t }))}
          herramienta={herramienta}
          onHerramienta={setHerramienta}
          onSalida={anotar}
          acciones={acciones}
        />
      ))}
      {!lista && caras.length > 0 && !herramienta && queEs}
      {entradas}
    </div>
  )
}

/** Un lado de la prenda. Sigue trabajando aunque se esté mirando el otro. */
function CaraFoto({
  cara: { id, lado, archivo },
  prenda,
  motor,
  activa,
  espera,
  tela,
  manda,
  onTela,
  herramienta,
  onHerramienta: setHerramienta,
  onSalida,
  acciones,
}: {
  cara: Cara
  prenda: Prenda
  motor: RefObject<Maniqui | null>
  activa: boolean
  espera: boolean
  tela: Tela
  manda: number
  onTela: (t: Partial<Tela>) => void
  herramienta: Herramienta | null
  onHerramienta: (h: Herramienta | null) => void
  onSalida: (id: number, s: Salida | null) => void
  acciones: ReactNode
}) {
  const [foto, setFoto] = useState<{ url: string; w: number; h: number } | null>(null)
  const [estado, setEstado] = useState<Estado | null>(null)
  const [propios, setPropios] = useState<Propios>(PROPIOS)
  const [resultado, setResultado] = useState<Salida['foto']>(null)
  const [armando, setArmando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [grande, setGrande] = useState(false)
  const ajustes = useMemo<Ajustes>(
    () => ({ ...propios, color: tela.color, claridad: tela.claridad, tapete: tela.tapete, pliegues: tela.pliegues, hoja: tela.hoja?.color ?? null }),
    [propios, tela],
  )

  /** Con qué prenda y lado está trabajando el motor. */
  const puesto = useRef('')
  const pedido = useRef({ prenda, lado })
  pedido.current = { prenda, lado }
  // Si se ponen dos fotos juntas, la segunda espera a que la primera ya se vea.
  const [turno, setTurno] = useState(!espera)
  if (!espera && !turno) setTurno(true)
  useEffect(() => {
    if (!turno) return
    let vivo = true
    const url = URL.createObjectURL(archivo)
    const m = motor.current
    void (async () => {
      try {
        const f = await leerFoto(archivo)
        if (!vivo || !m) return
        setFoto({ url, w: f.w, h: f.h })
        const { prenda: p, lado: l } = pedido.current
        puesto.current = p + l
        const e = await m.abrir(id, f, p, l)
        if (vivo) setEstado(e)
      } catch (e) {
        if (vivo) setError(mensaje(e))
      }
    })()
    return () => {
      vivo = false
      URL.revokeObjectURL(url)
      m?.soltar(id)
      onSalida(id, null)
    }
  }, [turno, id, archivo, motor, onSalida])

  // Suelta las imágenes viejas de la memoria del celular.
  useEffect(() => () => void (resultado && URL.revokeObjectURL(resultado.url)), [resultado])

  /** Cuál de las dos etiquetas se está acomodando. */
  const [cual, setCual] = useState<'marquilla' | 'carton'>('marquilla')
  const vuelta = useRef(0)
  const pedir = async (p: Promise<Estado> | undefined) => {
    if (!p) return
    // Desde ya la foto que se ve quedó vieja: que nadie la use mientras sale la nueva.
    const n = ++vuelta.current
    setArmando(true)
    try {
      setEstado(await p)
    } catch (e) {
      setError(mensaje(e))
      if (n === vuelta.current) setArmando(false)
    }
  }

  const abierta = !!estado
  useEffect(() => {
    if (!abierta || puesto.current === prenda + lado) return
    puesto.current = prenda + lado
    setPropios(PROPIOS)
    void pedir(motor.current?.cambiar(id, prenda, lado))
  }, [abierta, id, prenda, lado, motor])

  // Vuelve a armar la foto cuando algo cambia; si llegan varios cambios, solo cuenta el último.
  const activaAhora = useRef(activa)
  activaAhora.current = activa
  useEffect(() => {
    if (!estado) return
    const n = ++vuelta.current
    setArmando(true)
    // Primero la foto que se está mirando.
    const espera = setTimeout(
      async () => {
        const m = motor.current
        if (!m) return
        try {
          const imagen = await m.armar(id, ajustes, manda)
          if (n !== vuelta.current) return
          const blob = await aJpg(imagen)
          if (n !== vuelta.current) return
          setError(null)
          setResultado({ url: URL.createObjectURL(blob), blob })
        } catch (e) {
          if (n === vuelta.current) setError(mensaje(e))
        } finally {
          if (n === vuelta.current) setArmando(false)
        }
      },
      activaAhora.current ? 140 : 500,
    )
    return () => clearTimeout(espera)
  }, [estado, ajustes, manda, id, motor])

  const buscando = !resultado && !error
  useEffect(() => onSalida(id, { foto: resultado, trabajando: buscando || armando }), [id, resultado, buscando, armando, onSalida])

  if (!activa) return null
  if (!foto) return error ? <CajaError mensaje={error} /> : <Cargando texto="Abriendo la foto…" />

  const conMarquilla = prenda === 'camiseta' && lado === 'frente'
  const enCarton = !conMarquilla || cual === 'carton'
  const pieza = enCarton ? 'carton' : 'etiqueta'
  const cambiar = (c: Partial<Propios>) => setPropios((a) => ({ ...a, ...c }))
  const sobreOriginal = estado && (herramienta === 'puntos' || herramienta === 'partes' || herramienta === 'etiqueta' || herramienta === 'hoja')
  const herramientas: Exclude<Herramienta, 'hoja'>[] = prenda === 'recorte' ? ['tamano', 'color', 'etiqueta'] : ['puntos', 'partes', 'tamano', 'color', 'etiqueta']

  return (
    <>
      {error && <CajaError mensaje={error} />}

      {sobreOriginal ? (
        <Original
          foto={foto}
          estado={estado}
          herramienta={herramienta}
          prenda={prenda}
          etiqueta={enCarton ? null : ajustes.etiqueta === 'auto' ? estado.etiqueta : ajustes.etiqueta}
          enCarton={enCarton}
          carton={enCarton ? (ajustes.carton === 'auto' ? estado.carton : ajustes.carton) : null}
          onPuntos={(p) => void pedir(motor.current?.cambiar(id, prenda, lado, p))}
          onTocar={(x, y) => void pedir(motor.current?.tocar(id, x, y))}
          onEtiqueta={([x0, y0, x1, y1]) =>
            cambiar(
              enCarton
                ? {
                    carton: [
                      [Math.min(x0, x1), Math.min(y0, y1)],
                      [Math.max(x0, x1), Math.min(y0, y1)],
                      [Math.max(x0, x1), Math.max(y0, y1)],
                      [Math.min(x0, x1), Math.max(y0, y1)],
                    ],
                  }
                : { etiqueta: [x0, y0, x1, y1] },
            )
          }
          onCarton={(c) => cambiar({ carton: c })}
          onHoja={(c) => {
            onTela({ hoja: { id, color: c }, color: 'auto' })
            setHerramienta('color')
          }}
        />
      ) : (
        <div className="ed-comparar">
          <figure>
            <img src={foto.url} alt="Foto original" />
            <figcaption>Tu foto</figcaption>
          </figure>
          <figure>
            {resultado ? (
              <button type="button" className="ed-ampliar" onClick={() => setGrande(true)} aria-label="Ver grande">
                <img src={resultado.url} alt="Foto editada" className={armando ? 'ed-armando' : ''} />
              </button>
            ) : (
              <div className="ed-hueco">{!error && <span className="spinner" />}</div>
            )}
            <figcaption aria-live="polite">{!estado && !error ? 'Buscando la prenda…' : armando ? 'Armando…' : 'Así queda · toca para verla grande'}</figcaption>
          </figure>
        </div>
      )}

      {estado && !herramienta && estado.avisos.includes('cerca') && (
        <p className="ed-aviso">
          <Icono nombre="alerta" /> Algo no cuadra. Mira que el tipo de prenda sea el correcto y que en la foto se vea completa, con piso alrededor. Si está bien, acomoda
          los puntos.
        </p>
      )}
      {estado && !herramienta && estado.avisos.includes('manga') && prenda !== 'recorte' && (
        <p className="ed-aviso">
          <Icono nombre="alerta" /> Una manga llega al borde de la foto: si ahí hay un logo, puede salir cortado.
        </p>
      )}

      {!herramienta && acciones}

      {estado && herramienta === null && (
        <div className="campo">
          <span>¿Algo por ajustar?</span>
          <div className="chips">
            {herramientas.map((h) => (
              <button key={h} type="button" className="chip" onClick={() => setHerramienta(h)}>
                {NOMBRES[h]}
              </button>
            ))}
          </div>
        </div>
      )}

      {herramienta && (
        <section className="ed-panel" aria-label="Ajuste">
          {herramienta === 'puntos' && (
            <p>
              Arrastra cada punto a su lugar: {prenda === 'camiseta' ? 'cuello, axilas, puntas de las mangas y ruedo' : 'base de la capota, axilas y ruedo'}. Con eso se
              calcula dónde va el estampado.
            </p>
          )}
          {herramienta === 'partes' && (
            <p>
              Toca una parte para ponerla o quitarla. <b className="ed-si">Verde</b>: pasa a la foto. <b className="ed-no">Naranja</b>: se deja por fuera (sombras o
              arrugas).
            </p>
          )}
          {herramienta === 'etiqueta' && (
            <>
              {conMarquilla && (
                <div className="chips">
                  <button type="button" className={`chip ${enCarton ? '' : 'chip-activo'}`} onClick={() => setCual('marquilla')}>
                    Marquilla del cuello
                  </button>
                  <button type="button" className={`chip ${enCarton ? 'chip-activo' : ''}`} onClick={() => setCual('carton')}>
                    Cartón
                  </button>
                </div>
              )}
              <p>
                {!enCarton
                  ? estado?.etiqueta
                    ? 'La marquilla se encontró sola. Si quedó mal, enciérrala con el dedo.'
                    : 'Encierra con el dedo la marquilla que va por dentro del cuello.'
                  : (ajustes.carton === 'auto' ? estado?.carton : ajustes.carton)
                    ? `Arrastra las esquinas si el cartón quedó mal recortado.${estado?.alLado ? ' En la foto sale colgado de la manga; si quedó de cabeza, gíralo.' : ''}`
                    : 'Encierra con el dedo la etiqueta de cartón y después acomoda sus esquinas.'}
              </p>
            </>
          )}
          {herramienta === 'hoja' && <p>Toca la hoja blanca de la foto. Si no hay ninguna, vuelve y usa los colores.</p>}
          {herramienta === 'tamano' && (
            <>
              <Barra
                texto={prenda === 'recorte' ? 'Tamaño de la prenda' : 'Tamaño del estampado'}
                valor={ajustes.tam}
                min={0.7}
                max={1.3}
                paso={0.01}
                muestra={`${Math.round(ajustes.tam * 100)} %`}
                onChange={(tam) => cambiar({ tam })}
              />
              <Barra texto="Más arriba o más abajo" valor={ajustes.dy} min={-160} max={160} paso={2} onChange={(dy) => cambiar({ dy })} />
              <Barra texto="Más a un lado" valor={ajustes.dx} min={-120} max={120} paso={2} onChange={(dx) => cambiar({ dx })} />
            </>
          )}
          {herramienta === 'color' && (
            <>
              {prenda !== 'recorte' && (
                <div className="chips">
                  <button
                    type="button"
                    className={`chip ${ajustes.color === 'auto' && !ajustes.hoja ? 'chip-activo' : ''}`}
                    onClick={() => onTela({ color: 'auto', hoja: null })}
                  >
                    Automático
                  </button>
                  <button type="button" className={`chip ${ajustes.color === 'blanco' ? 'chip-activo' : ''}`} onClick={() => onTela({ color: 'blanco' })}>
                    Blanco
                  </button>
                  <button type="button" className={`chip ${ajustes.color === 'negro' ? 'chip-activo' : ''}`} onClick={() => onTela({ color: 'negro' })}>
                    Negro
                  </button>
                  <button type="button" className={`chip ${ajustes.color === 'auto' && ajustes.hoja ? 'chip-activo' : ''}`} onClick={() => setHerramienta('hoja')}>
                    Con hoja blanca
                  </button>
                  <label className={`chip ed-elegir ${Array.isArray(ajustes.color) ? 'chip-activo' : ''}`}>
                    Elegir color
                    <input type="color" value={Array.isArray(ajustes.color) ? hex(ajustes.color) : '#8f9a8f'} onChange={(e) => onTela({ color: rgb(e.target.value) })} />
                  </label>
                </div>
              )}
              <Barra texto="Más oscura o más clara" valor={ajustes.claridad} min={-1} max={1} paso={0.05} onChange={(claridad) => onTela({ claridad })} />
              {prenda !== 'recorte' && (
                <Barra
                  texto="Arrugas de la tela"
                  valor={ajustes.pliegues}
                  min={0}
                  max={0.7}
                  paso={0.05}
                  muestra={ajustes.pliegues < 0.1 ? 'Planchada' : ajustes.pliegues < 0.45 ? 'Natural' : 'Marcadas'}
                  onChange={(pliegues) => onTela({ pliegues })}
                />
              )}
              {estado?.piso && !estado.telaOscura && ajustes.color === 'auto' && !ajustes.hoja && (
                <label className="interruptor">
                  <input type="checkbox" checked={ajustes.tapete} onChange={(e) => onTela({ tapete: e.target.checked })} />
                  <span>Corregir el color con el tapete de siempre</span>
                </label>
              )}
            </>
          )}
          <div className={`fila-acciones ${herramienta === 'etiqueta' && enCarton && estado?.alLado ? 'ed-dos-filas' : ''}`}>
            {herramienta === 'etiqueta' && (ajustes[pieza] === 'auto' ? estado?.[pieza] : ajustes[pieza]) && (
              <button type="button" className="btn" onClick={() => cambiar({ [pieza]: null })}>
                {enCarton ? 'Quitarlo' : 'Quitarla'}
              </button>
            )}
            {herramienta === 'etiqueta' && enCarton && estado?.alLado && ajustes.carton && (
              <button type="button" className="btn" onClick={() => cambiar({ giro: (ajustes.giro + 1) % 4 })}>
                Girarlo
              </button>
            )}
            {herramienta === 'etiqueta' && estado?.[pieza] && (ajustes[pieza] !== 'auto' || (enCarton && ajustes.giro > 0)) && (
              <button type="button" className="btn" onClick={() => cambiar({ [pieza]: 'auto', ...(enCarton && { giro: 0 }) })}>
                Deshacer
              </button>
            )}
            <button type="button" className="btn btn-primario" onClick={() => setHerramienta(herramienta === 'hoja' ? 'color' : null)}>
              {herramienta === 'hoja' ? 'Volver' : 'Listo'}
            </button>
          </div>
        </section>
      )}
      {grande && resultado && <Grande url={resultado.url} original={foto.url} onCerrar={() => setGrande(false)} />}
    </>
  )
}

async function aJpg(imagen: ImageData): Promise<Blob> {
  const l = document.createElement('canvas')
  l.width = imagen.width
  l.height = imagen.height
  l.getContext('2d')!.putImageData(imagen, 0, 0)
  const b = await new Promise<Blob | null>((si) => l.toBlob(si, 'image/jpeg', 0.94))
  if (!b) throw new Error('El celular se quedó sin memoria. Cierra otras aplicaciones y prueba otra vez.')
  return b
}

function Barra({
  texto,
  valor,
  min,
  max,
  paso,
  muestra,
  onChange,
}: {
  texto: string
  valor: number
  min: number
  max: number
  paso: number
  muestra?: string
  onChange: (n: number) => void
}) {
  return (
    <label className="ed-barra">
      <span>
        {texto} {muestra && <b>{muestra}</b>}
      </span>
      <input type="range" min={min} max={max} step={paso} value={valor} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

/** Foto original en grande, para señalar cosas con el dedo. */
function Original({
  foto,
  estado,
  herramienta,
  prenda,
  etiqueta,
  enCarton,
  carton,
  onPuntos,
  onTocar,
  onEtiqueta,
  onCarton,
  onHoja,
}: {
  foto: { url: string; w: number; h: number }
  estado: Estado
  herramienta: Herramienta | null
  prenda: Prenda
  etiqueta: Recuadro | null
  enCarton: boolean
  carton: Punto[] | null
  onPuntos: (p: Puntos) => void
  onTocar: (x: number, y: number) => void
  onEtiqueta: (r: Recuadro) => void
  onCarton: (c: Punto[]) => void
  onHoja: (c: [number, number, number]) => void
}) {
  const caja = useRef<HTMLDivElement>(null)
  const img = useRef<HTMLImageElement>(null)
  const [puntos, setPuntos] = useState(estado.puntos)
  const [mueve, setMueve] = useState<{ k: keyof Puntos; dx: number; dy: number } | null>(null)
  const [cuadro, setCuadro] = useState<Recuadro | null>(null)
  /** Esquina del cartón que se está arrastrando. */
  const [esquina, setEsquina] = useState<{ k: number; dx: number; dy: number; q: Punto[] } | null>(null)
  useEffect(() => setPuntos(estado.puntos), [estado.puntos])

  const donde = (e: PointerEvent): Punto => {
    const r = caja.current!.getBoundingClientRect()
    const lim = (v: number, m: number) => Math.max(0, Math.min(m - 1, v))
    return [lim(((e.clientX - r.left) / r.width) * foto.w, foto.w), lim(((e.clientY - r.top) / r.height) * foto.h, foto.h)]
  }

  const bajar = (e: PointerEvent) => {
    const p = donde(e)
    if (herramienta === 'puntos') {
      const px = foto.w / caja.current!.clientWidth
      let mejor: keyof Puntos | null = null
      let d = 48 * px
      for (const [k, q] of Object.entries(puntos) as [keyof Puntos, Punto][]) {
        const t = Math.hypot(q[0] - p[0], q[1] - p[1])
        if (t < d) {
          d = t
          mejor = k
        }
      }
      if (!mejor) return
      const q = puntos[mejor]!
      // Se arrastra desde donde está el dedo, para que no tape el punto.
      setMueve({ k: mejor, dx: q[0] - p[0], dy: q[1] - p[1] })
      caja.current!.setPointerCapture(e.pointerId)
    } else if (herramienta === 'etiqueta') {
      const cerca = (carton ?? []).map((q, k) => ({ k, q, d: Math.hypot(q[0] - p[0], q[1] - p[1]) })).sort((a, b) => a.d - b.d)[0]
      if (carton && cerca && cerca.d < (30 * foto.w) / caja.current!.getBoundingClientRect().width) {
        setEsquina({ k: cerca.k, dx: cerca.q[0] - p[0], dy: cerca.q[1] - p[1], q: carton })
        caja.current!.setPointerCapture(e.pointerId)
        return
      }
      setCuadro([p[0], p[1], p[0], p[1]])
      caja.current!.setPointerCapture(e.pointerId)
    }
  }
  const mover = (e: PointerEvent) => {
    const p = donde(e)
    if (mueve) {
      const x = Math.max(0, Math.min(foto.w, p[0] + mueve.dx))
      const y = Math.max(0, Math.min(foto.h, p[1] + mueve.dy))
      setPuntos((v) => ({ ...v, [mueve.k]: [x, y] }))
    } else if (esquina) {
      const x = Math.max(0, Math.min(foto.w - 1, p[0] + esquina.dx))
      const y = Math.max(0, Math.min(foto.h - 1, p[1] + esquina.dy))
      setEsquina({ ...esquina, q: esquina.q.map((v, k) => (k === esquina.k ? [x, y] : v)) })
    } else if (cuadro) setCuadro([cuadro[0], cuadro[1], p[0], p[1]])
  }
  const soltar = () => {
    if (mueve) onPuntos(puntos)
    if (cuadro && Math.abs(cuadro[2] - cuadro[0]) > 14 && Math.abs(cuadro[3] - cuadro[1]) > 10) onEtiqueta(cuadro)
    if (esquina && esquina.q !== carton) onCarton(esquina.q)
    setMueve(null)
    setCuadro(null)
    setEsquina(null)
  }
  const tocar = (e: PointerEvent) => {
    const [x, y] = donde(e)
    if (herramienta === 'partes') onTocar(x, y)
    if (herramienta === 'hoja' && img.current) {
      // Promedio de un cuadrito alrededor del dedo.
      const l = document.createElement('canvas')
      l.width = l.height = 1
      const c = l.getContext('2d')!
      const e2 = img.current.naturalWidth / foto.w
      const n = 16 * e2
      c.drawImage(img.current, x * e2 - n / 2, y * e2 - n / 2, n, n, 0, 0, 1, 1)
      const d = c.getImageData(0, 0, 1, 1).data
      onHoja([d[0], d[1], d[2]])
    }
  }

  // Las etiquetas son pequeñas: se trabaja con la foto acercada al cuello, o a donde esté el cartón.
  const lupa = herramienta === 'etiqueta' && (carton || !enCarton) ? 2.4 : 1
  const foco = useRef<Punto | null>(null)
  if (!carton) foco.current = null
  else foco.current ??= [carton.reduce((t, p) => t + p[0], 0) / carton.length / foto.w, carton.reduce((t, p) => t + p[1], 0) / carton.length / foto.h]
  const centro = foco.current ?? [(estado.puntos.cuelloI[0] + estado.puntos.cuelloD[0]) / 2 / foto.w, (estado.puntos.cuelloI[1] + estado.puntos.cuelloD[1]) / 2 / foto.h]
  const r = (foto.w * 0.026) / lupa
  const pares: [keyof Puntos, keyof Puntos, string][] = [
    ['cuelloI', 'cuelloD', prenda === 'camiseta' ? 'Cuello' : 'Capota'],
    ['axilaI', 'axilaD', 'Axilas'],
    ['bajoI', 'bajoD', 'Ruedo'],
  ]
  const recuadro = cuadro ?? etiqueta
  const figura = cuadro ? null : (esquina?.q ?? carton)
  return (
    <div className="ed-lupa">
      <div
        ref={caja}
        className={`ed-original ${herramienta === 'partes' ? '' : 'ed-arrastra'}`}
        style={{ aspectRatio: `${foto.w} / ${foto.h}`, ...(lupa > 1 && { transform: `scale(${lupa})`, transformOrigin: `${centro[0] * 100}% ${centro[1] * 100}%` }) }}
        onPointerDown={bajar}
        onPointerMove={mover}
        onPointerUp={(e) => {
          soltar()
          tocar(e)
        }}
        onPointerCancel={soltar}
      >
        <img ref={img} src={foto.url} alt="Foto original" draggable={false} />
        {herramienta === 'partes' && estado.vista && <Partes vista={estado.vista} />}
        <svg viewBox={`0 0 ${foto.w} ${foto.h}`} aria-hidden="true">
          {herramienta === 'puntos' &&
            pares.map(([a, b, t]) => {
              const p = puntos[a]
              const q = puntos[b]
              if (!p || !q) return null
              return (
                <g key={a}>
                  <line x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} />
                  <text x={(p[0] + q[0]) / 2} y={(p[1] + q[1]) / 2 - r * 0.7} fontSize={r * 1.7}>
                    {t}
                  </text>
                </g>
              )
            })}
          {herramienta === 'puntos' &&
            (Object.entries(puntos) as [keyof Puntos, Punto | undefined][]).map(
              ([k, p]) =>
                p && (
                  <g key={k} className={mueve?.k === k ? 'ed-punto ed-punto-activo' : 'ed-punto'}>
                    <circle cx={p[0]} cy={p[1]} r={r} />
                    <circle cx={p[0]} cy={p[1]} r={r * 0.22} className="ed-centro" />
                  </g>
                ),
            )}
          {herramienta === 'etiqueta' && recuadro && (
            <rect
              x={Math.min(recuadro[0], recuadro[2])}
              y={Math.min(recuadro[1], recuadro[3])}
              width={Math.abs(recuadro[2] - recuadro[0])}
              height={Math.abs(recuadro[3] - recuadro[1])}
            />
          )}
          {herramienta === 'etiqueta' && figura && (
            <>
              <polygon points={figura.map((p) => p.join(',')).join(' ')} />
              {figura.map((p, k) => (
                <g key={k} className={`ed-punto ed-esquina ${esquina?.k === k ? 'ed-punto-activo' : ''}`}>
                  <circle cx={p[0]} cy={p[1]} r={r * 0.8} />
                </g>
              ))}
            </>
          )}
        </svg>
      </div>
    </div>
  )
}

function Partes({ vista }: { vista: NonNullable<Estado['vista']> }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current?.getContext('2d')
    if (!c) return
    const im = c.createImageData(vista.w, vista.h)
    for (let i = 0; i < vista.d.length; i++) {
      const v = vista.d[i]
      if (!v) continue
      im.data.set(v === 2 ? [38, 190, 90, 165] : [255, 140, 20, 150], i * 4)
    }
    c.putImageData(im, 0, 0)
  }, [vista])
  return <canvas ref={ref} width={vista.w} height={vista.h} />
}

/** Pantalla completa para revisar letras y costuras. */
function Grande({ url, original, onCerrar }: { url: string; original: string; onCerrar: () => void }) {
  const [antes, setAntes] = useState(false)
  const [cerca, setCerca] = useState(false)
  const cerrar = useCallback((e: KeyboardEvent) => e.key === 'Escape' && (e.stopImmediatePropagation(), onCerrar()), [onCerrar])
  useEffect(() => {
    document.addEventListener('keydown', cerrar, true)
    return () => document.removeEventListener('keydown', cerrar, true)
  }, [cerrar])
  return (
    <div className="ed-grande" role="dialog" aria-modal="true" aria-label="Foto en grande">
      <div className="ed-grande-foto">
        <img src={antes ? original : url} alt={antes ? 'Foto original' : 'Foto editada'} className={cerca ? 'ed-cerca' : ''} onClick={() => setCerca((v) => !v)} />
      </div>
      <Pie>
        <button type="button" className="btn" onClick={() => setAntes((v) => !v)}>
          {antes ? 'Ver cómo queda' : 'Ver la original'}
        </button>
        <button type="button" className="btn" onClick={() => setCerca((v) => !v)}>
          {cerca ? 'Alejar' : 'Acercar'}
        </button>
        <button type="button" className="btn" onClick={onCerrar}>
          Cerrar
        </button>
      </Pie>
    </div>
  )
}

const Pie = ({ children }: { children: ReactNode }) => <div className="ed-grande-pie">{children}</div>

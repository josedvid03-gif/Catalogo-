import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { avisarPedidoNuevo } from '../lib/push'
import {
  celularValido, cotizar, diasDeEntrega, enlaceWhatsapp, entregaValida, fechaCorta, fechaHoraLarga, primerDiaLibre,
  pesos, soloDigitos, valorAbono, pagoAhora, saldoDe, type Cotizacion, type Pago, type Tamano,
} from '../lib/reglas'
import {
  cargarInfoPublica, configurado, crearPedido, mensajeError, subirComprobante, urlPublica,
  type InfoPublica, type PedidoCreado,
} from '../lib/supabase'
import { mensajePedido, type DatosCliente } from '../lib/mensaje'
import { codigoValido } from '../lib/seguimiento'
import { Link } from 'react-router-dom'
import { BotonInstagram, Campo, Copiar, IconoWhatsapp, PieRedes } from '../components/Comunes'
import { enlaceMaps } from '../lib/ubicacion'
import { Portada } from '../components/Portada'
import { SelectorTamano } from '../components/SelectorTamano'
import { ComoSigue } from '../components/Escena'
import { irHasta, quieto } from '../lib/animar'

const Mapa = lazy(() => import('../components/Mapa'))

type Metodo = 'nequi' | 'transferencia'

interface Borrador {
  personas: number | null
  nombre: string
  celular: string
  direccion: string
  barrio: string
  indicaciones: string
  /** Punto exacto de entrega marcado en el mapa. */
  lat: number | null
  lng: number | null
  entrega: string | null
  metodo: Metodo | null
  /** Pagar solo el abono (el resto al recibir) o todo. */
  pago: Pago
}

interface Confirmado {
  pedido: PedidoCreado
  cliente: DatosCliente
  whatsapp: string | null
}

const VACIO: Borrador = {
  personas: null,
  nombre: '',
  celular: '',
  direccion: '',
  barrio: '',
  indicaciones: '',
  lat: null,
  lng: null,
  entrega: null,
  metodo: null,
  pago: 'abono',
}

const CLAVE_BORRADOR = 'la-economica:borrador'
const CLAVE_CONFIRMADO = 'la-economica:confirmado'

function leer<T>(clave: string): T | null {
  try {
    const s = localStorage.getItem(clave)
    return s ? (JSON.parse(s) as T) : null
  } catch {
    return null
  }
}

function guardar(clave: string, valor: unknown) {
  try {
    if (valor == null) localStorage.removeItem(clave)
    else localStorage.setItem(clave, JSON.stringify(valor))
  } catch {
    // Navegación privada sin almacenamiento: no pasa nada.
  }
}

export function Pedido() {
  const [info, setInfo] = useState<InfoPublica | null>(null)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  const [paso, setPaso] = useState<1 | 2 | 3>(1)
  const [b, setB] = useState<Borrador>(() => ({ ...VACIO, ...leer<Borrador>(CLAVE_BORRADOR) }))
  const [confirmado, setConfirmado] = useState<Confirmado | null>(() => leer<Confirmado>(CLAVE_CONFIRMADO))
  const [reloj, setReloj] = useState(() => Date.now())

  const cargar = useCallback(() => {
    setErrorCarga(null)
    cargarInfoPublica().then(setInfo, (e) => setErrorCarga(mensajeError(e)))
  }, [])
  useEffect(cargar, [cargar])

  // Los días se llenan con los pedidos de otros clientes: se revisa cada 2 minutos.
  useEffect(() => {
    const id = setInterval(() => cargarInfoPublica().then(setInfo, () => undefined), 120_000)
    return () => clearInterval(id)
  }, [])

  // La hora avanza: los turnos que ya no alcanzan desaparecen solos.
  useEffect(() => {
    const id = setInterval(() => setReloj(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])
  const ahora = reloj + (info?.desfase ?? 0)

  useEffect(() => guardar(CLAVE_BORRADOR, b), [b])

  const cambiar = useCallback((c: Partial<Borrador>) => setB((x) => ({ ...x, ...c })), [])

  const irA = (p: 1 | 2 | 3) => {
    setPaso(p)
    // Al volver al paso 1 se llega directo a los tamaños, no a la portada.
    if (p === 1) requestAnimationFrame(() => irHasta('tamanos'))
    else window.scrollTo({ top: 0, behavior: quieto() ? 'auto' : 'smooth' })
  }

  // Si el tamaño elegido dejó de venderse, se vuelve a elegir.
  const elegido = info?.tamanos.find((t) => t.personas === b.personas) ?? null
  useEffect(() => {
    if (info && paso > 1 && !elegido) setPaso(1)
  }, [info, paso, elegido])

  if (confirmado) {
    return (
      <Marco>
        <Confirmacion
          c={confirmado}
          info={info}
          nuevo={() => {
            guardar(CLAVE_CONFIRMADO, null)
            setConfirmado(null)
            setB((x) => ({ ...VACIO, nombre: x.nombre, celular: x.celular, direccion: x.direccion, barrio: x.barrio, indicaciones: x.indicaciones, lat: x.lat, lng: x.lng }))
            setPaso(1)
          }}
        />
      </Marco>
    )
  }

  if (errorCarga && !info) {
    return (
      <Marco>
        <div className="caja-error">
          <p>{errorCarga}</p>
          <button className="btn btn-secundario" onClick={cargar}>
            Intentar de nuevo
          </button>
        </div>
      </Marco>
    )
  }

  // En el paso 1 siempre hay un tamaño a la vista: el elegido, el más pedido o el de 50.
  const inicial = info
    ? (info.tamanos.find((t) => t.personas === (info.masPedido ?? 50)) ?? info.tamanos[Math.floor(info.tamanos.length / 2)] ?? null)
    : null
  const tamano = elegido ?? (paso === 1 ? inicial : null)
  const cot = info && tamano ? cotizar(tamano, info.ajustes, ahora) : null

  return (
    <Marco ancho={paso === 1}>
      {!configurado && (
        <div className="aviso-config">Vista de prueba: falta conectar Supabase. Los pedidos no se pueden enviar.</div>
      )}
      {paso === 1 ? (
        <Portada
          desde={info?.tamanos.length ? Math.min(...info.tamanos.map((t) => t.precio)) : null}
          horas={info?.ajustes.horas_cocina || 14}
        />
      ) : (
        <Pasos actual={paso} irA={(p) => (p < paso ? irA(p) : undefined)} />
      )}
      {!info && <div className="cargando">Cargando precios…</div>}
      {info && paso === 1 && (
        <PasoTamano
          info={info}
          tamano={tamano}
          elegir={(t) => cambiar({ personas: t.personas })}
          cot={cot}
          ahora={ahora}
          seguir={() => {
            if (!tamano) return
            cambiar({ personas: tamano.personas })
            irA(2)
          }}
        />
      )}
      {info && paso === 2 && cot && (
        <PasoEntrega info={info} b={b} cambiar={cambiar} cot={cot} ahora={ahora} volver={() => irA(1)} seguir={() => irA(3)} />
      )}
      {info && paso === 3 && cot && (
        <PasoPago
          info={info}
          b={b}
          cambiar={cambiar}
          cot={cot}
          ahora={ahora}
          volver={() => irA(2)}
          horaVencida={() => {
            cambiar({ entrega: null })
            cargar()
            irA(2)
          }}
          listo={(c) => {
            guardar(CLAVE_CONFIRMADO, c)
            setConfirmado(c)
            window.scrollTo({ top: 0 })
            if (c.whatsapp) {
              window.location.href = enlaceWhatsapp(c.whatsapp, mensajePedido(c.pedido, c.cliente, info.ajustes))
            }
          }}
        />
      )}
    </Marco>
  )
}

// ---------------------------------------------------------------------------

function Marco({ ancho, children }: { ancho?: boolean; children: ReactNode }) {
  return (
    <div className={`pagina cliente${ancho ? ' ancho' : ''}`}>
      <header className="cabecera">
        <div className="marca">
          <img className="marca-logo" src="/logo-192.png" alt="" width="40" height="40" />
          <span className="marca-nombre">La Mejor Lechonería</span>
          <BotonInstagram />
        </div>
      </header>
      <main className="contenido">{children}</main>
      <PieRedes />
    </div>
  )
}

function Pasos({ actual, irA }: { actual: 1 | 2 | 3; irA: (p: 1 | 2 | 3) => void }) {
  const nombres = ['Tamaño', 'Entrega', 'Pago'] as const
  return (
    <ol className="pasos" aria-label="Pasos del pedido">
      {nombres.map((n, i) => {
        const p = (i + 1) as 1 | 2 | 3
        const estado = p === actual ? 'actual' : p < actual ? 'hecho' : ''
        return (
          <li key={n} className={estado} aria-current={p === actual ? 'step' : undefined}>
            <button type="button" onClick={() => irA(p)} disabled={p >= actual}>
              {n}
            </button>
          </li>
        )
      })}
    </ol>
  )
}

function Barra({
  total,
  etiqueta = 'Total',
  texto,
  onClick,
  deshabilitado,
  whatsapp,
  ocupado,
  oculta,
}: {
  total: number | null
  etiqueta?: string
  texto: string
  onClick: () => void
  deshabilitado?: boolean
  whatsapp?: boolean
  ocupado?: boolean
  oculta?: boolean
}) {
  return (
    <div className={`barra${oculta ? ' oculta' : ''}`}>
      <div className="barra-total">
        <span>{etiqueta}</span>
        <strong>{total != null ? pesos(total) : '—'}</strong>
      </div>
      <button
        type="button"
        className={`btn ${whatsapp ? 'btn-whatsapp' : 'btn-primario'} barra-boton`}
        onClick={onClick}
        disabled={deshabilitado || ocupado}
        aria-disabled={deshabilitado}
      >
        {whatsapp && !ocupado && <IconoWhatsapp />}
        {ocupado ? 'Enviando…' : texto}
      </button>
    </div>
  )
}

/** Lo que se paga hoy y lo que queda para cuando llega. */
function Reparto({ total, abono }: { total: number; abono: number }) {
  return (
    <div className="reparto">
      <div className="reparto-barra" aria-hidden="true">
        <i style={{ transform: `scaleX(${total ? abono / total : 0})` }} />
      </div>
      <div className="reparto-partes">
        <div>
          <span>Hoy</span>
          <strong>{pesos(abono)}</strong>
        </div>
        {abono < total && (
          <div>
            <span>Al recibir</span>
            <strong>{pesos(total - abono)}</strong>
          </div>
        )}
      </div>
    </div>
  )
}

function BotonPdf({ cot, info, b }: { cot: Cotizacion; info: InfoPublica; b?: Borrador }) {
  const [creando, setCreando] = useState(false)
  return (
    <button
      type="button"
      className="btn-enlace"
      disabled={creando}
      onClick={async () => {
        setCreando(true)
        try {
          const { descargarPdf } = await import('../lib/pdf')
          await descargarPdf({
            ajustes: info.ajustes,
            emitida: cot.vigenteHasta - info.ajustes.vigencia_dias * 86_400_000,
            vigenteHasta: cot.vigenteHasta,
            lineas: cot.lineas,
            total: cot.total,
            abono: valorAbono(cot.total, info.ajustes),
            entrega: b?.entrega ? Date.parse(b.entrega) : null,
            cliente:
              b && b.nombre && b.direccion
                ? { nombre: b.nombre, celular: b.celular, direccion: b.direccion, barrio: b.barrio, indicaciones: b.indicaciones }
                : undefined,
          })
        } finally {
          setCreando(false)
        }
      }}
    >
      {creando ? 'Preparando PDF…' : 'Descargar cotización en PDF'}
    </button>
  )
}

function Cuenta({ cot, info, b }: { cot: Cotizacion; info: InfoPublica; b?: Borrador }) {
  return (
    <>
      <ul className="lineas">
        {cot.lineas.map((l) => (
          <li key={l.concepto}>
            <span>
              {l.concepto}
              {l.nota && <small>{l.nota}</small>}
            </span>
            <span>{pesos(l.valor)}</span>
          </li>
        ))}
      </ul>
      <div className="total">
        <span>Total</span>
        <strong>{pesos(cot.total)}</strong>
      </div>
      <Reparto total={cot.total} abono={valorAbono(cot.total, info.ajustes)} />
      <p className="vigencia">
        Precio vigente {info.ajustes.vigencia_dias} días, hasta el {fechaCorta(cot.vigenteHasta)}.
      </p>
      <BotonPdf cot={cot} info={info} b={b} />
    </>
  )
}

/** En los pasos 2 y 3 la cuenta va plegada: el total se ve siempre y el detalle se abre con un toque. */
function CuentaPlegada({ cot, info, b }: { cot: Cotizacion; info: InfoPublica; b: Borrador }) {
  return (
    <details className="tarjeta resumen-plegable">
      <summary>
        <span className="resumen-titulo">Tu cuenta</span>
        <strong>{pesos(cot.total)}</strong>
        <span className="resumen-ver">Ver detalle</span>
      </summary>
      <Cuenta cot={cot} info={info} b={b} />
    </details>
  )
}

// ---------------------------------------------------------------------------
//  Paso 1: tamaño
// ---------------------------------------------------------------------------

function PasoTamano({
  info,
  tamano,
  elegir,
  cot,
  ahora,
  seguir,
}: {
  info: InfoPublica
  tamano: Tamano | null
  elegir: (t: Tamano) => void
  cot: Cotizacion | null
  ahora: number
  seguir: () => void
}) {
  const a = info.ajustes
  const primerDia = useMemo(() => primerDiaLibre(diasDeEntrega(ahora, a, info.bloqueos)), [ahora, a, info.bloqueos])
  const boton = useRef<HTMLButtonElement>(null)
  const [barra, setBarra] = useState(false)

  // La barra de abajo aparece solo cuando el botón de pedir ya quedó arriba.
  useEffect(() => {
    if (!boton.current) return
    const ojo = new IntersectionObserver(([e]) => setBarra(!e.isIntersecting && e.boundingClientRect.bottom < 0))
    ojo.observe(boton.current)
    return () => ojo.disconnect()
  }, [tamano == null])

  if (!tamano || !cot) {
    return <p className="cargando">En este momento no hay tamaños disponibles. Escríbenos por WhatsApp.</p>
  }

  const conLata = a.lata_precio > 0 && tamano.personas >= a.lata_desde
  const abono = valorAbono(cot.total, a)
  const mayor = Math.max(...info.tamanos.map((t) => t.personas))
  const textoPedir = `Pedir para ${tamano.personas} personas`

  return (
    <>
      <section className="bloque elegir" id="tamanos">
        <h2>¿Para cuántas personas?</h2>
        <SelectorTamano tamanos={info.tamanos} elegido={tamano} elegir={elegir} masPedido={info.masPedido}>
          <p className="elegir-detalle" aria-live="polite">
            {pesos(Math.round(tamano.precio / tamano.personas / 100) * 100)} por persona. Con {conLata && `${a.lata_nombre} y `}
            domicilio queda en {pesos(cot.total)}.
          </p>
          <button ref={boton} type="button" className="btn btn-primario" onClick={seguir}>
            {textoPedir}
          </button>
          {primerDia && (
            <p className="elegir-nota">
              Si pides ahora, la primera entrega es {primerDia.nombre.toLowerCase()} {primerDia.fecha}, {primerDia.turnos[0].hora}
            </p>
          )}
        </SelectorTamano>
        {a.whatsapp && (
          <a
            className="evento-grande"
            href={enlaceWhatsapp(a.whatsapp, `Hola, quiero cotizar una lechona para un evento de más de ${mayor} personas.`)}
            target="_blank"
            rel="noreferrer"
          >
            ¿Son más de {mayor}? Cotiza por WhatsApp
          </a>
        )}
      </section>

      <section className="bloque">
        <div className="dos">
          <div className="bloque-texto">
            <h2>Tu cuenta, sin sorpresas</h2>
            <p>
              {abono < cot.total
                ? 'Separas con el abono por Nequi o transferencia. El resto lo pagas cuando te llega, en efectivo o por Nequi.'
                : 'Pagas por Nequi o transferencia y te la llevamos lista para servir.'}
            </p>
            <p>
              Pide con {a.anticipacion_horas} horas de anticipación: compramos todo fresco y la horneamos despacio.
            </p>
          </div>
          <div className="cuenta">
            <Cuenta cot={cot} info={info} />
          </div>
        </div>
      </section>

      <ComoSigue />

      <Barra total={cot.total} texto={textoPedir} onClick={seguir} oculta={!barra} />
    </>
  )
}

// ---------------------------------------------------------------------------
//  Paso 2: datos, dirección y hora de entrega
// ---------------------------------------------------------------------------

function PasoEntrega({
  info,
  b,
  cambiar,
  cot,
  ahora,
  volver,
  seguir,
}: {
  info: InfoPublica
  b: Borrador
  cambiar: (c: Partial<Borrador>) => void
  cot: Cotizacion
  ahora: number
  volver: () => void
  seguir: () => void
}) {
  const a = info.ajustes
  const dias = useMemo(() => diasDeEntrega(ahora, a, info.bloqueos), [ahora, a, info.bloqueos])
  const [intento, setIntento] = useState(false)
  const elegidaVale = entregaValida(b.entrega, ahora, a, info.bloqueos)
  const diaElegido = b.entrega && elegidaVale ? dias.find((d) => d.turnos.some((t) => t.iso === b.entrega))?.dia : null
  const [dia, setDia] = useState<string | null>(diaElegido ?? primerDiaLibre(dias)?.dia ?? null)
  const [mapaFallo, setMapaFallo] = useState(false)
  const diaActual = dias.find((d) => d.dia === dia && !d.bloqueo) ?? null

  // Si la hora elegida ya no alcanza (pasó el tiempo), se borra.
  useEffect(() => {
    if (b.entrega && !elegidaVale) cambiar({ entrega: null })
  }, [b.entrega, elegidaVale, cambiar])

  const errores = {
    nombre: b.nombre.trim().length < 2 ? 'Escribe tu nombre' : null,
    celular: !celularValido(b.celular) ? 'Escribe un celular de 10 dígitos (ej. 300 123 4567)' : null,
    direccion:
      b.direccion.trim().length < 5
        ? 'Escribe la dirección completa'
        : /#\s*$/.test(b.direccion)
          ? 'Completa el número de la casa después del #'
          : null,
    ubicacion: b.lat == null && !mapaFallo ? 'Marca en el mapa el lugar de entrega' : null,
    entrega: !elegidaVale ? 'Elige el día y la hora de entrega' : null,
  }
  const hayErrores = Object.values(errores).some(Boolean)
  const err = (k: keyof typeof errores) => (intento ? errores[k] : null)

  const continuar = () => {
    if (hayErrores) {
      setIntento(true)
      const primero = (Object.keys(errores) as (keyof typeof errores)[]).find((k) => errores[k])
      document.getElementById(`campo-${primero}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    seguir()
  }

  return (
    <>
      <section className="intro">
        <h1>¿Dónde y cuándo la llevamos?</h1>
        <p>
          Lechona para {b.personas} personas.{' '}
          <button type="button" className="btn-enlace en-linea" onClick={volver}>
            Cambiar
          </button>
        </p>
      </section>

      <section className="tarjeta">
        <h3>Tus datos</h3>
        <div id="campo-nombre">
          <Campo etiqueta="Nombre" error={err('nombre')}>
            <input
              value={b.nombre}
              onChange={(e) => cambiar({ nombre: e.target.value })}
              autoComplete="name"
              maxLength={80}
              placeholder="¿A nombre de quién?"
            />
          </Campo>
        </div>
        <div id="campo-celular">
          <Campo etiqueta="Celular" error={err('celular')}>
            <input
              value={b.celular}
              onChange={(e) => cambiar({ celular: e.target.value })}
              inputMode="tel"
              type="tel"
              autoComplete="tel"
              maxLength={20}
              placeholder="300 123 4567"
            />
          </Campo>
        </div>
      </section>

      <section className="tarjeta">
        <h3>Dirección en Bogotá</h3>
        <div id="campo-direccion">
          <Campo etiqueta="Dirección" error={err('direccion')}>
            <input
              value={b.direccion}
              onChange={(e) => cambiar({ direccion: e.target.value })}
              autoComplete="street-address"
              maxLength={200}
              placeholder="Calle 80 # 20-15"
            />
          </Campo>
        </div>
        <Campo etiqueta="Barrio (opcional)">
          <input value={b.barrio} onChange={(e) => cambiar({ barrio: e.target.value })} maxLength={100} placeholder="Ej. Kennedy" />
        </Campo>
        <Campo etiqueta="Indicaciones (opcional)">
          <input
            value={b.indicaciones}
            onChange={(e) => cambiar({ indicaciones: e.target.value })}
            maxLength={300}
            placeholder="Torre, apto, a quién entregar…"
          />
        </Campo>
        <div id="campo-ubicacion" className="ubicacion">
          <span className="campo-etiqueta">Marca el lugar en el mapa</span>
          <span className="campo-ayuda">Así el conductor llega directo con Google Maps o Waze.</span>
          <SinMapa alFallar={() => setMapaFallo(true)}>
            <Suspense fallback={<div className="mapa mapa-cargando">Cargando mapa…</div>}>
              <Mapa
                punto={b.lat != null && b.lng != null ? { lat: b.lat, lng: b.lng } : null}
                cambiar={(p) => cambiar({ lat: p.lat, lng: p.lng })}
                direccion={b.direccion}
                barrio={b.barrio}
                completar={(d) => cambiar(d)}
              />
            </Suspense>
          </SinMapa>
          {err('ubicacion') && <p className="campo-error">{err('ubicacion')}</p>}
        </div>
        <p className="campo-ayuda">Envío a cualquier barrio de Bogotá: {pesos(a.envio)}.</p>
      </section>

      <section className="tarjeta" id="campo-entrega">
        <h3>Día y hora de entrega</h3>
        <p className="campo-ayuda">
          Necesitamos {a.anticipacion_horas} horas para comprar y cocinar tu lechona. Solo ves los horarios que alcanzamos a cumplir.
        </p>
        {!primerDiaLibre(dias) ? (
          <p className="caja-error">No hay horarios disponibles. Escríbenos por WhatsApp.</p>
        ) : (
          <>
            <div className="dias" role="radiogroup" aria-label="Día de entrega">
              {dias.map((d) => {
                const sel = d.dia === dia && !d.bloqueo
                return (
                  <button
                    key={d.dia}
                    type="button"
                    role="radio"
                    aria-checked={sel}
                    disabled={Boolean(d.bloqueo)}
                    className={`dia${sel ? ' sel' : ''}${d.bloqueo ? ' bloqueado' : ''}`}
                    onClick={() => {
                      setDia(d.dia)
                      if (!d.turnos.some((t) => t.iso === b.entrega)) cambiar({ entrega: null })
                    }}
                  >
                    <span className="dia-nombre">{d.nombre}</span>
                    <span className="dia-fecha">{d.fecha}</span>
                    {d.bloqueo ? (
                      <span className="dia-bloqueo">{d.bloqueo === 'lleno' ? 'Agotado' : 'Cerrado'}</span>
                    ) : (
                      info.cupos[d.dia] > 0 && (
                        <span className="dia-cupos">{info.cupos[d.dia] === 1 ? 'Queda 1' : `Quedan ${info.cupos[d.dia]}`}</span>
                      )
                    )}
                  </button>
                )
              })}
            </div>
            {diaActual ? (
              <div className="turnos" role="radiogroup" aria-label="Hora de entrega">
                {diaActual.turnos.map((t) => {
                  const sel = t.iso === b.entrega
                  return (
                    <button
                      key={t.iso}
                      type="button"
                      role="radio"
                      aria-checked={sel}
                      className={`turno${sel ? ' sel' : ''}`}
                      onClick={() => cambiar({ entrega: t.iso })}
                    >
                      {t.hora}
                    </button>
                  )
                })}
              </div>
            ) : (
              <p className="campo-ayuda">Toca un día para ver las horas.</p>
            )}
          </>
        )}
        {err('entrega') && <p className="campo-error">{err('entrega')}</p>}
        {b.entrega && elegidaVale && (
          <p className="elegido">
            Entrega el <strong>{fechaHoraLarga(Date.parse(b.entrega))}</strong>
          </p>
        )}
      </section>

      <CuentaPlegada cot={cot} info={info} b={b} />

      <Barra total={cot.total} texto="Continuar al pago" onClick={continuar} />
    </>
  )
}

// ---------------------------------------------------------------------------
//  Paso 3: pago y comprobante
// ---------------------------------------------------------------------------

function PasoPago({
  info,
  b,
  cambiar,
  cot,
  ahora,
  volver,
  horaVencida,
  listo,
}: {
  info: InfoPublica
  b: Borrador
  cambiar: (c: Partial<Borrador>) => void
  cot: Cotizacion
  ahora: number
  volver: () => void
  horaVencida: () => void
  listo: (c: Confirmado) => void
}) {
  const a = info.ajustes
  const [archivo, setArchivo] = useState<File | null>(null)
  const [vista, setVista] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [intento, setIntento] = useState(false)
  const qr = urlPublica(a.nequi_qr)
  const abono = valorAbono(cot.total, a)
  const hayAbono = abono < cot.total
  const pago: Pago = hayAbono ? b.pago : 'total'
  const ahoraPaga = pagoAhora(cot.total, a, pago)

  useEffect(() => {
    if (!archivo || !archivo.type.startsWith('image/')) {
      setVista(null)
      return
    }
    const u = URL.createObjectURL(archivo)
    setVista(u)
    return () => URL.revokeObjectURL(u)
  }, [archivo])

  const enviar = async () => {
    setError(null)
    if (!b.metodo || !archivo) {
      setIntento(true)
      document.getElementById(!b.metodo ? 'zona-metodo' : 'zona-comprobante')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    if (!entregaValida(b.entrega, ahora, a, info.bloqueos)) {
      alert('La hora de entrega que elegiste ya no está disponible. Elige otra.')
      horaVencida()
      return
    }
    setOcupado(true)
    try {
      const ruta = await subirComprobante(archivo)
      const cliente: DatosCliente = {
        nombre: b.nombre.trim(),
        celular: soloDigitos(b.celular).replace(/^57(?=3\d{9}$)/, ''),
        direccion: b.direccion.trim(),
        barrio: b.barrio.trim(),
        indicaciones: b.indicaciones.trim(),
        metodo: b.metodo,
      }
      const pedido = await crearPedido({
        personas: b.personas,
        nombre: cliente.nombre,
        celular: cliente.celular,
        direccion: cliente.direccion,
        barrio: cliente.barrio,
        indicaciones: cliente.indicaciones,
        lat: b.lat,
        lng: b.lng,
        entrega: b.entrega,
        metodo_pago: b.metodo,
        comprobante: ruta,
        pago,
      })
      avisarPedidoNuevo(pedido.id)
      listo({ pedido, cliente, whatsapp: a.whatsapp })
    } catch (e) {
      const m = mensajeError(e)
      // El día se llenó o se cerró mientras el cliente pagaba: elige otra fecha.
      if (m.includes('ya no alcanza') || m.includes('no tiene cupo') || m.includes('no hacemos entregas')) {
        alert(m)
        horaVencida()
        return
      }
      setError(m)
    } finally {
      setOcupado(false)
    }
  }

  const sinDatos = !a.nequi_numero && !a.banco_numero

  return (
    <>
      <section className="intro">
        <h1>Paga y envía tu pedido</h1>
        <p>
          {hayAbono ? (
            <>
              Separa tu lechona con un abono de <strong>{pesos(abono)}</strong> por Nequi o transferencia y sube el comprobante. El
              resto lo pagas cuando la recibes, en <strong>efectivo</strong> o por Nequi.
            </>
          ) : (
            <>
              Paga <strong>{pesos(cot.total)}</strong> por Nequi o transferencia y sube el comprobante.
            </>
          )}
        </p>
      </section>

      <section className="tarjeta mini-resumen">
        <div>
          <strong>Lechona para {b.personas} personas</strong>
          <span>{b.entrega && fechaHoraLarga(Date.parse(b.entrega))}</span>
          <span>{[b.direccion, b.barrio].filter(Boolean).join(', ')}</span>
          {b.lat != null && <span className="marcado">Ubicación marcada en el mapa</span>}
        </div>
        <button type="button" className="btn-enlace" onClick={volver}>
          Cambiar
        </button>
      </section>

      {hayAbono && (
        <section className="tarjeta">
          <h3>1. ¿Cuánto pagas ahora?</h3>
          <div className="metodos opciones-pago" role="radiogroup" aria-label="Cuánto pagas ahora">
            <button
              type="button"
              role="radio"
              aria-checked={pago === 'abono'}
              className={`metodo${pago === 'abono' ? ' sel' : ''}`}
              onClick={() => cambiar({ pago: 'abono' })}
            >
              <span className="opcion-titulo">Abono</span>
              <strong className="opcion-valor">{pesos(abono)}</strong>
              <span className="opcion-nota">El resto ({pesos(cot.total - abono)}) al recibir, en efectivo o Nequi</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={pago === 'total'}
              className={`metodo${pago === 'total' ? ' sel' : ''}`}
              onClick={() => cambiar({ pago: 'total' })}
            >
              <span className="opcion-titulo">Todo</span>
              <strong className="opcion-valor">{pesos(cot.total)}</strong>
              <span className="opcion-nota">No pagas nada al recibir</span>
            </button>
          </div>
        </section>
      )}

      <section className="tarjeta" id="zona-metodo">
        <h3>
          {hayAbono ? '2' : '1'}. {hayAbono && pago === 'abono' ? '¿Cómo pagas el abono?' : '¿Cómo vas a pagar?'}
        </h3>
        <div className="metodos" role="radiogroup" aria-label="Método de pago">
          {(['nequi', 'transferencia'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={b.metodo === m}
              className={`metodo${b.metodo === m ? ' sel' : ''}`}
              onClick={() => cambiar({ metodo: m })}
            >
              {m === 'nequi' ? 'Nequi' : 'Transferencia'}
            </button>
          ))}
        </div>
        {intento && !b.metodo && <p className="campo-error">Elige Nequi o transferencia</p>}

        {b.metodo === 'nequi' && (
          <div className="datos-pago">
            {a.nequi_numero ? (
              <>
                <div className="dato">
                  <span>Número Nequi</span>
                  <strong>{a.nequi_numero}</strong>
                  <Copiar texto={soloDigitos(a.nequi_numero)} etiqueta="Copiar número" />
                </div>
                {a.nequi_titular && <p className="campo-ayuda">A nombre de {a.nequi_titular}</p>}
              </>
            ) : (
              !qr && <p className="campo-ayuda">Pide el número de Nequi por WhatsApp.</p>
            )}
            {qr && (
              <figure className="qr">
                <img src={qr} alt="Código QR de Nequi" />
                <figcaption>Escanea el QR desde la app de Nequi o de tu banco</figcaption>
              </figure>
            )}
          </div>
        )}

        {b.metodo === 'transferencia' && (
          <div className="datos-pago">
            {a.banco_numero ? (
              <>
                <div className="dato">
                  <span>
                    {a.banco_nombre || 'Banco'} · {a.banco_tipo || 'Cuenta'}
                  </span>
                  <strong>{a.banco_numero}</strong>
                  <Copiar texto={soloDigitos(a.banco_numero)} etiqueta="Copiar cuenta" />
                </div>
                {(a.banco_titular || a.banco_documento) && (
                  <p className="campo-ayuda">
                    {a.banco_titular && <>A nombre de {a.banco_titular}</>}
                    {a.banco_documento && <> · {a.banco_documento}</>}
                  </p>
                )}
              </>
            ) : (
              <p className="campo-ayuda">Pide los datos de la cuenta por WhatsApp.</p>
            )}
          </div>
        )}

        {b.metodo && !sinDatos && (
          <div className="dato valor">
            <span>{pago === 'abono' && hayAbono ? 'Valor del abono' : 'Valor a pagar'}</span>
            <strong>{pesos(ahoraPaga)}</strong>
            <Copiar texto={String(ahoraPaga)} etiqueta="Copiar valor" />
          </div>
        )}
      </section>

      <section className="tarjeta" id="zona-comprobante">
        <h3>{hayAbono ? '3' : '2'}. Sube el comprobante</h3>
        <label className={`subir${archivo ? ' con-archivo' : ''}${intento && !archivo ? ' con-error' : ''}`}>
          <input
            type="file"
            accept="image/*,application/pdf"
            onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
          />
          {archivo ? (
            <>
              {vista ? <img src={vista} alt="Comprobante" /> : null}
              <span className="subir-nombre">{archivo.name}</span>
              <span className="subir-cambiar">Toca para cambiarlo</span>
            </>
          ) : (
            <>
              <strong>Toca para subir la captura del pago</strong>
              <span>Foto, captura de pantalla o PDF</span>
            </>
          )}
        </label>
        {intento && !archivo && <p className="campo-error">Sube el comprobante para enviar el pedido</p>}
      </section>

      <CuentaPlegada cot={cot} info={info} b={b} />

      {error && (
        <div className="caja-error" role="alert">
          {error}
        </div>
      )}

      <p className="nota-envio">
        Al tocar el botón guardamos tu pedido y se abre WhatsApp con el mensaje listo: solo dale <strong>Enviar</strong>.
      </p>

      <Barra
        total={ahoraPaga}
        etiqueta={hayAbono && pago === 'abono' ? 'Abono' : 'Total'}
        texto="Enviar pedido por WhatsApp"
        whatsapp
        ocupado={ocupado}
        deshabilitado={!configurado}
        onClick={enviar}
      />
    </>
  )
}

// ---------------------------------------------------------------------------
//  Confirmación
// ---------------------------------------------------------------------------

function Confirmacion({ c, info, nuevo }: { c: Confirmado; info: InfoPublica | null; nuevo: () => void }) {
  const p = c.pedido
  const [creando, setCreando] = useState(false)
  const lineas = [
    { concepto: `Lechona para ${p.personas} personas`, valor: p.precio_lechona, nota: info?.ajustes.incluye },
    ...(p.lata_precio > 0 ? [{ concepto: p.lata_nombre || 'Finca lata', valor: p.lata_precio }] : []),
    { concepto: 'Envío en Bogotá', valor: p.envio },
  ]
  const enlace = c.whatsapp && info ? enlaceWhatsapp(c.whatsapp, mensajePedido(p, c.cliente, info.ajustes)) : null
  const saldo = saldoDe(p)
  const pagado = p.abono ?? p.total

  return (
    <div className="confirmacion">
      <svg className="check" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="50" />
        <path d="M31 51L44 64L69 37" pathLength={1} />
      </svg>
      <h1>Pedido <span className="junto">N.° {p.numero}</span> recibido</h1>
      <p>
        Gracias, {c.cliente.nombre.split(' ')[0]}. Revisamos tu comprobante y te confirmamos por WhatsApp.
      </p>

      <section className="tarjeta resumen">
        <ul className="lineas">
          {lineas.map((l) => (
            <li key={l.concepto}>
              <span>
                {l.concepto}
                {l.nota && <small>{l.nota}</small>}
              </span>
              <span>{pesos(l.valor)}</span>
            </li>
          ))}
        </ul>
        <div className="total">
          <span>Total</span>
          <strong>{pesos(p.total)}</strong>
        </div>
        {saldo > 0 && (
          <ul className="lineas abono-lineas">
            <li>
              <span>Abono pagado</span>
              <span>{pesos(pagado)}</span>
            </li>
            <li className="saldo">
              <span>
                Saldo al recibir
                <small>En efectivo o por Nequi, cuando te entreguemos la lechona</small>
              </span>
              <span>{pesos(saldo)}</span>
            </li>
          </ul>
        )}
        <dl className="detalle">
          <dt>Entrega</dt>
          <dd>{fechaHoraLarga(Date.parse(p.entrega))}</dd>
          <dt>Dirección</dt>
          <dd>
            {[c.cliente.direccion, c.cliente.barrio].filter(Boolean).join(', ')}
            {p.lat != null && p.lng != null && (
              <>
                {' · '}
                <a href={enlaceMaps({ lat: p.lat, lng: p.lng })} target="_blank" rel="noreferrer">
                  ver en el mapa
                </a>
              </>
            )}
          </dd>
          <dt>Pago</dt>
          <dd>
            {c.cliente.metodo === 'nequi' ? 'Nequi' : 'Transferencia'} · {saldo > 0 ? 'abono' : 'pago completo'}, comprobante
            recibido
          </dd>
        </dl>
        <p className="vigencia">
          Cotización vigente hasta el <strong>{fechaCorta(Date.parse(p.vigente_hasta))}</strong>
        </p>
      </section>

      {enlace && (
        <a className="btn btn-whatsapp btn-bloque" href={enlace}>
          <IconoWhatsapp /> Enviar el pedido por WhatsApp
        </a>
      )}
      {enlace && <p className="campo-ayuda centro">¿No se abrió WhatsApp? Toca el botón de arriba.</p>}

      {codigoValido(p.codigo) && (
        <Link className="btn btn-secundario btn-bloque" to={`/seguimiento/${p.codigo}`}>
          Ver cómo va mi pedido
        </Link>
      )}

      {info && (
        <button
          type="button"
          className="btn btn-secundario btn-bloque"
          disabled={creando}
          onClick={async () => {
            setCreando(true)
            try {
              const { descargarPdf } = await import('../lib/pdf')
              await descargarPdf({
                ajustes: info.ajustes,
                numero: p.numero,
                emitida: Date.parse(p.creado),
                vigenteHasta: Date.parse(p.vigente_hasta),
                lineas,
                total: p.total,
                abono: pagado,
                pagado: true,
                entrega: Date.parse(p.entrega),
                metodo: c.cliente.metodo,
                cliente: c.cliente,
              })
            } finally {
              setCreando(false)
            }
          }}
        >
          {creando ? 'Preparando PDF…' : 'Descargar pedido en PDF'}
        </button>
      )}

      <button type="button" className="btn-enlace centro" onClick={nuevo}>
        Hacer otro pedido
      </button>
    </div>
  )
}

/** Si el mapa no carga (sin señal, navegador viejo), el pedido sigue sin él. */
class SinMapa extends Component<{ alFallar: () => void; children: ReactNode }, { fallo: boolean }> {
  state = { fallo: false }
  static getDerivedStateFromError() {
    return { fallo: true }
  }
  componentDidCatch() {
    this.props.alFallar()
  }
  render() {
    return this.state.fallo ? (
      <p className="campo-ayuda">No pudimos cargar el mapa. Escribe bien la dirección y el barrio, y te llamamos si hace falta.</p>
    ) : (
      this.props.children
    )
  }
}

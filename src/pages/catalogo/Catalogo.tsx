import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useMatch, useNavigate, useSearchParams } from 'react-router-dom'
import { fotoResponsive, supabase, urlFoto, urlFotoAncho } from '../../lib/supabase'
import { cop, enlaceWhatsapp, ocultarNombre, ordenTalla } from '../../lib/format'
import { CajaError, Cantidad, Cargando, Hoja } from '../../components/Comunes'
import { Icono } from '../../components/Icono'
import { useAvisar } from '../../lib/aviso'
import { ENVIO_GRATIS_DESDE, conEnvioGratis } from '../../lib/dominio'
import {
  ProveedorCatalogo,
  descuento,
  esNueva,
  esPara,
  esUnica,
  lineaMarca,
  urlPrendaPublica,
  useCatalogo,
  type PrendaCatalogo,
} from './datos'
import { GuiaTallas, InfoCompra, tablasPara } from './Ayudas'
import { OpinionesInicio, PuntajePrenda } from './Opiniones'
import { ArmaTuPinta, hayPintas } from './Pinta'
import { Perchero, hayPerchero } from './Perchero'
import { Filtrar, type Orden } from './Filtrar'
import { BarraTallas, enTallas, tallasDe, textoTallas } from './Tallas'
import { GENEROS, type Genero } from '../../lib/types'
import { ProximoDrop, RecienLlegado, YaSeFue } from './Drops'
import { claveCategoria, menuCategorias, nombresCategorias, plural, type GrupoMenu } from './categorias'

/** Videos de la marca que vienen con la página y tienen versión vertical para celular. */
const VIDEO_VERTICAL: Record<string, string> = { '/video/portada.mp4': '/video/portada-vertical.mp4' }

/** En pantallas verticales (celular) usa la versión vertical del video si existe. */
function videoPortada(ruta: string): { src: string; poster?: string } {
  const vertical = VIDEO_VERTICAL[ruta]
  const usar = vertical && window.matchMedia('(max-aspect-ratio: 4/5)').matches ? vertical : ruta
  return {
    src: urlFoto(usar),
    poster: usar.startsWith('/video/') ? usar.replace(/\.\w+$/, '.jpg') : undefined,
  }
}

function normalizar(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/* ------------------------------------------------------------------ */
/*  Marco común: barra, pedido y pie                                   */
/* ------------------------------------------------------------------ */

export function MarcoCatalogo() {
  return (
    <ProveedorCatalogo>
      <MarcoInterno />
    </ProveedorCatalogo>
  )
}

function MarcoInterno() {
  const { tienda, pedido, setPedidoAbierto, prendas, cargando, registrar } = useCatalogo()
  const [params] = useSearchParams()
  const { pathname, key: claveRuta } = useLocation()
  const navigate = useNavigate()
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const grupos = useMemo(() => menuCategorias(prendas), [prendas])
  const hayRebajas = prendas.some((p) => descuento(p) > 0)
  const hayNovedades = prendas.some(esNueva)
  const generos = (['hombre', 'mujer'] as const).filter((g) => prendas.some((p) => esPara(p, g)))
  const enInicio = pathname === '/catalogo' && !params.get('c') && !params.has('rebajas') && !params.get('g')
  // Panel desplegable de la barra: Hombre, Mujer o todas las categorías.
  const [panel, setPanel] = useState<'hombre' | 'mujer' | 'todo' | null>(null)
  const conMouse = typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches
  useEffect(() => setPanel(null), [claveRuta])
  useEffect(() => {
    if (!panel) return
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && setPanel(null)
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [panel])
  // Las tallas que el cliente escogió siguen puestas al pasar de una sección a otra.
  const tallas = params.getAll('t').map((t) => `t=${encodeURIComponent(t)}`)
  const seccion = (...q: string[]) => (q.length + tallas.length ? `/catalogo?${[...q, ...tallas].join('&')}` : '/catalogo')
  const buscar = (q: string) =>
    navigate(q.trim() ? seccion(`q=${encodeURIComponent(q)}`) : seccion(), { replace: pathname === '/catalogo' })
  const irNovedades = (alTocar?: () => void) => {
    alTocar?.()
    navigate('/catalogo')
    // Con el perchero de portada, las novedades son las primeras que cuelgan.
    const destino = () => document.querySelector('.perchero, .cat-nuevos:not(.cat-vendidas)')
    setTimeout(() => (destino()?.matches('.perchero') ? irInicio() : destino()?.scrollIntoView({ behavior: 'smooth' })), 150)
  }
  const irInicio = (alTocar?: () => void) => {
    alTocar?.()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const enlaceCategoria = (c: string, g?: string) =>
    seccion(...(g ? [`g=${g}`] : []), `c=${encodeURIComponent(c)}`)
  /** Botón de la barra que abre un panel (con mouse: se abre al pasar y al hacer clic lleva a la sección). */
  const botonPanel = (id: 'hombre' | 'mujer' | 'todo', texto: string, activo: boolean, destino?: string) => (
    <button
      key={id}
      className={`cat-nav-abre ${id !== 'todo' ? 'cat-nav-genero' : ''} ${id === (generos[0] ?? 'todo') ? 'cat-nav-sep' : ''} ${activo ? 'activo' : ''} ${panel === id ? 'abierto' : ''}`}
      aria-expanded={panel === id}
      onMouseEnter={() => conMouse && setPanel(id)}
      onClick={() => {
        if (conMouse && destino) navigate(destino)
        else setPanel(panel === id ? null : id)
      }}
    >
      {texto}
      <Icono nombre="abajo" tam={12} />
    </button>
  )
  const nuevaDe = (g: 'hombre' | 'mujer' | 'todo') =>
    [...prendas]
      .filter((p) => p.fotos.length > 0 && (g === 'todo' || esPara(p, g)))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  const enPrenda = useMatch('/catalogo/p/:id')
  const prendaActual = enPrenda ? prendas.find((p) => p.id === enPrenda.params.id) : undefined
  const mensajeFlotante = prendaActual
    ? `Hola ${tienda?.nombre ?? ''} 👋 Tengo una pregunta sobre: ${prendaActual.nombre} — ${cop(prendaActual.precio)}\n${urlPrendaPublica(prendaActual.id)}`
    : `Hola ${tienda?.nombre ?? ''} 👋 Vi su catálogo y tengo una pregunta.`
  const unidades = pedido.reduce((s, l) => s + l.cantidad, 0)
  const total = pedido.reduce((s, l) => s + l.cantidad * l.precio, 0)

  // Antes de pintar: con el celular en modo claro, el catálogo no alcanza a verse blanco.
  useLayoutEffect(() => {
    document.body.classList.add('modo-catalogo')
    return () => document.body.classList.remove('modo-catalogo')
  }, [])
  const enPoliticas = useMatch('/catalogo/envios-y-cambios')
  // En la página de una prenda (o la de envíos y cambios) el título lo pone esa página.
  const tituloPropio = !!enPrenda || !!enPoliticas
  useEffect(() => {
    if (!tituloPropio) document.title = `${tienda?.nombre?.replace(/_/g, ' ') || 'Alma Fuerte'} · Ropa original en Bogotá`
  }, [tienda?.nombre, tituloPropio])

  return (
    <div className="cat">
      <FranjaEnvioGratis />
      <header className="cat-barra">
        <div className="cat-barra-fila">
          <div className="cat-barra-lado">
            <button className="cat-icono-barra" onClick={() => setMenuAbierto(true)} aria-label="Menú">
              <Icono nombre="menu" tam={24} />
            </button>
            <button
              className="cat-icono-barra"
              onClick={() => setBuscando(!buscando)}
              aria-label="Buscar"
              aria-expanded={buscando}
            >
              <Icono nombre="buscar" tam={22} />
            </button>
          </div>
          <Link
            to="/catalogo"
            className="cat-barra-logo"
            aria-label={tienda?.nombre ?? 'Inicio'}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            <img src="/logo-128.png" alt="" width="46" height="46" />
            <span>{tienda?.nombre ?? ''}</span>
          </Link>
          <div className="cat-barra-lado cat-barra-derecha">
            <button className="cat-bolsa" onClick={() => setPedidoAbierto(true)} aria-label={`Ver pedido (${unidades})`}>
              <Icono nombre="bolsa" tam={22} />
              {unidades > 0 && <span className="cat-bolsa-num">{unidades}</span>}
            </button>
          </div>
        </div>
        {buscando && (
          <div className="cat-barra-buscar">
            <Icono nombre="buscar" tam={18} />
            <input
              type="search"
              autoFocus
              placeholder="Buscar prenda o marca…"
              defaultValue={params.get('q') ?? ''}
              onChange={(e) => buscar(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              aria-label="Buscar"
            />
            <button
              className="cat-icono-barra"
              aria-label="Cerrar búsqueda"
              onClick={() => {
                setBuscando(false)
                if (params.get('q')) buscar('')
              }}
            >
              <Icono nombre="cerrar" tam={18} />
            </button>
          </div>
        )}
        {/* Mientras carga se guarda el espacio del menú, para que la portada no salte. */}
        {cargando && !prendas.length && <div className="cat-nav-hueco" />}
        {(grupos.length > 0 || hayRebajas) && (
          <div className="cat-nav-zona" onMouseLeave={() => conMouse && setPanel(null)}>
            <nav className="cat-nav" aria-label="Secciones">
              <Link
                to="/catalogo"
                className={`cat-nav-opcional ${enInicio ? 'activo' : ''}`}
                onClick={() => irInicio()}
                onMouseEnter={() => setPanel(null)}
              >
                Inicio
              </Link>
              {hayNovedades && (
                <button className="cat-nav-opcional" onClick={() => irNovedades()} onMouseEnter={() => setPanel(null)}>
                  Novedades
                </button>
              )}
              {generos.map((g) => botonPanel(g, GENEROS[g], params.get('g') === g, seccion(`g=${g}`)))}
              {grupos.length > 0 && botonPanel('todo', 'Categorías', Boolean(params.get('c')) && !params.get('g'))}
              {hayPintas(prendas) && (
                <Link
                  to="/catalogo/arma-tu-pinta"
                  className={`cat-nav-opcional ${pathname.endsWith('/arma-tu-pinta') ? 'activo' : ''}`}
                  onMouseEnter={() => setPanel(null)}
                >
                  Arma tu pinta
                </Link>
              )}
              {hayRebajas && (
                <Link
                  to={seccion('rebajas')}
                  className={`cat-nav-rebajas ${params.has('rebajas') ? 'activo' : ''}`}
                  onMouseEnter={() => setPanel(null)}
                >
                  Rebajas
                </Link>
              )}
            </nav>
            {panel && (
              <PanelMenu
                titulo={panel === 'todo' ? 'Todo' : GENEROS[panel]}
                grupos={panel === 'todo' ? grupos : menuCategorias(prendas, panel)}
                enlace={(c) => enlaceCategoria(c, panel === 'todo' ? undefined : panel)}
                verTodo={panel === 'todo' ? undefined : seccion(`g=${panel}`)}
                nueva={nuevaDe(panel)}
              />
            )}
          </div>
        )}
      </header>
      {panel && <div className="cat-nav-velo" onClick={() => setPanel(null)} onMouseEnter={() => conMouse && setPanel(null)} />}

      <Hoja titulo="Menú" abierta={menuAbierto} onCerrar={() => setMenuAbierto(false)}>
        <nav className="cat-menu" aria-label="Menú">
          <Link to="/catalogo" className={enInicio ? 'activo' : ''} onClick={() => irInicio(() => setMenuAbierto(false))}>
            Inicio
          </Link>
          {hayNovedades && (
            <button className="cat-menu-enlace" onClick={() => irNovedades(() => setMenuAbierto(false))}>
              Novedades
            </button>
          )}
          {generos.map((g) => (
            <Link
              key={g}
              to={seccion(`g=${g}`)}
              className={`cat-nav-genero ${params.get('g') === g ? 'activo' : ''}`}
              onClick={() => setMenuAbierto(false)}
            >
              {GENEROS[g]}
            </Link>
          ))}
          {hayRebajas && (
            <Link
              to={seccion('rebajas')}
              className={`cat-nav-rebajas ${params.has('rebajas') ? 'activo' : ''}`}
              onClick={() => setMenuAbierto(false)}
            >
              Rebajas
            </Link>
          )}
          {hayPintas(prendas) && (
            <Link to="/catalogo/arma-tu-pinta" className={pathname.endsWith('/arma-tu-pinta') ? 'activo' : ''} onClick={() => setMenuAbierto(false)}>
              Arma tu pinta
            </Link>
          )}
          {grupos.map((gr) => (
            <div key={gr.familia} className="cat-menu-grupo">
              <span className="cat-menu-titulo">{gr.titulo}</span>
              {gr.items.map((it) => (
                <Link
                  key={it.nombre}
                  to={enlaceCategoria(it.nombre)}
                  className={params.get('c') && claveCategoria(params.get('c')!) === claveCategoria(it.nombre) && !params.get('g') ? 'activo' : ''}
                  onClick={() => setMenuAbierto(false)}
                >
                  {it.plural}
                  <small>{it.cantidad}</small>
                </Link>
              ))}
            </div>
          ))}
          {(tienda?.envios || tienda?.cambios) && (
            <Link to="/catalogo/envios-y-cambios" onClick={() => setMenuAbierto(false)}>
              Envíos y cambios
            </Link>
          )}
          {tienda?.whatsapp && (
            <a
              href={enlaceWhatsapp(tienda.whatsapp, `Hola ${tienda.nombre} 👋`)}
              onClick={() => registrar({ tipo: 'general', mensaje: `Hola ${tienda.nombre} 👋` })}
              target="_blank"
              rel="noreferrer"
            >
              <Icono nombre="chat" tam={18} /> WhatsApp
            </a>
          )}
          {tienda?.instagram && (
            <a href={`https://instagram.com/${tienda.instagram}`} target="_blank" rel="noreferrer">
              <Icono nombre="instagram" tam={18} /> Instagram
            </a>
          )}
        </nav>
      </Hoja>

      <Outlet />

      <PieCatalogo />

      {unidades > 0 && (
        <button className="cat-pedido-flotante" onClick={() => setPedidoAbierto(true)}>
          <Icono nombre="bolsa" />
          Ver pedido ({unidades}) · {cop(total)}
        </button>
      )}
      {tienda?.whatsapp && (
        <a
          className={`cat-wa-flotante ${unidades > 0 ? 'elevado' : ''}`}
          href={enlaceWhatsapp(tienda.whatsapp, mensajeFlotante)}
          onClick={() =>
            registrar({
              tipo: prendaActual ? 'pregunta' : 'general',
              mensaje: mensajeFlotante,
              producto_id: prendaActual?.id,
              producto_nombre: prendaActual?.nombre,
            })
          }
          target="_blank"
          rel="noreferrer"
          aria-label="Escríbenos por WhatsApp"
        >
          <Icono nombre="chat" tam={26} />
          <span className="cat-wa-texto">¿Preguntas?</span>
        </a>
      )}
      <Pedido />
    </div>
  )
}

/** Panel que se despliega bajo la barra: categorías agrupadas, con cantidades y la prenda más nueva. */
function PanelMenu({
  titulo,
  grupos,
  enlace,
  verTodo,
  nueva,
}: {
  titulo: string
  grupos: GrupoMenu[]
  enlace: (categoria: string) => string
  verTodo?: string
  nueva?: PrendaCatalogo
}) {
  return (
    <div className="cat-panel" role="region" aria-label={`Menú ${titulo}`}>
      <div className="cat-panel-columnas">
        {grupos.map((g) => (
          <div key={g.familia} className="cat-panel-grupo">
            <span className="cat-panel-titulo">{g.titulo}</span>
            {g.items.map((it) => (
              <Link key={it.nombre} to={enlace(it.nombre)}>
                {it.plural}
                <small>{it.cantidad}</small>
              </Link>
            ))}
          </div>
        ))}
        {verTodo && (
          <Link to={verTodo} className="cat-panel-todo">
            Ver todo {titulo} <Icono nombre="adelante" tam={14} />
          </Link>
        )}
      </div>
      {nueva && (
        <Link to={`/catalogo/p/${nueva.id}`} className="cat-panel-foto">
          <img {...fotoResponsive(nueva.fotos[0], '(min-width: 760px) 300px, 60vw')} alt="" loading="lazy" />
          <span>
            <small>Lo más nuevo</small>
            {nueva.nombre}
          </span>
        </Link>
      )}
    </div>
  )
}

function PieCatalogo() {
  const { tienda, registrar } = useCatalogo()
  if (!tienda) return null
  return (
    <footer className="cat-pie">
      <img src="/logo-128.png" alt="" width="64" height="64" />
      <strong className="cat-pie-nombre">{tienda.nombre}</strong>
      {tienda.eslogan && <span className="cat-pie-eslogan">{tienda.eslogan}</span>}
      {tienda.info && <p className="cat-pie-info">{tienda.info}</p>}
      {tienda.pago?.nequi && <p className="cat-pie-info">Pagos por Nequi: {tienda.pago.nequi}</p>}
      <div className="cat-redes">
        {tienda.whatsapp && (
          <a
            href={enlaceWhatsapp(tienda.whatsapp, `Hola ${tienda.nombre} 👋`)}
            onClick={() => registrar({ tipo: 'general', mensaje: `Hola ${tienda.nombre} 👋` })}
            target="_blank"
            rel="noreferrer"
            className="cat-btn cat-btn-claro"
          >
            <Icono nombre="chat" tam={18} /> WhatsApp
          </a>
        )}
        {tienda.instagram && (
          <a
            href={`https://instagram.com/${tienda.instagram}`}
            target="_blank"
            rel="noreferrer"
            className="cat-btn cat-btn-claro"
          >
            <Icono nombre="instagram" tam={18} /> @{tienda.instagram}
          </a>
        )}
      </div>
      <span className="cat-pie-copy">
        © {new Date().getFullYear()} {tienda.nombre}
      </span>
    </footer>
  )
}

/* ------------------------------------------------------------------ */
/*  Envío gratis                                                       */
/* ------------------------------------------------------------------ */

/** Franja de arriba del catálogo con la promoción de envío gratis. */
function FranjaEnvioGratis() {
  return (
    <Link to="/catalogo/envios-y-cambios" className="cat-franja">
      <Icono nombre="camion" tam={16} />
      <span className="cat-franja-gratis">Envío gratis</span>
      <span>
        en compras de más de <strong>{cop(ENVIO_GRATIS_DESDE)}</strong>
      </span>
    </Link>
  )
}

/** En el pedido: cuánto lleva y si ya tiene envío gratis. */
function ProgresoEnvio({ total }: { total: number }) {
  if (conEnvioGratis(total)) {
    return (
      <div className="cat-envio-progreso cat-envio-listo">
        <Icono nombre="camion" tam={18} />
        <span>
          <strong>¡Tu envío es gratis!</strong> Tu compra supera {cop(ENVIO_GRATIS_DESDE)}.
        </span>
      </div>
    )
  }
  return (
    <div className="cat-envio-progreso">
      <span>
        <Icono nombre="camion" tam={18} /> Supera <strong>{cop(ENVIO_GRATIS_DESDE)}</strong> y tu envío es gratis. Llevas{' '}
        {cop(total)}.
      </span>
      <span className="cat-envio-barra" aria-hidden="true">
        <i style={{ width: `${Math.min(100, (total / ENVIO_GRATIS_DESDE) * 100)}%` }} />
      </span>
      <span className="sutil">Si no, el valor del envío te lo confirmamos por WhatsApp.</span>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Pedido (bolsa)                                                     */
/* ------------------------------------------------------------------ */

interface DatosEnvio {
  entrega: 'envio' | 'recoger'
  nombre: string
  celular: string
  cedula: string
  ciudad: string
  direccion: string
  barrio: string
}

const CLAVE_DATOS = 'datos-envio-catalogo-v1'
const datosVacios: DatosEnvio = { entrega: 'envio', nombre: '', celular: '', cedula: '', ciudad: '', direccion: '', barrio: '' }

function leerDatos(): DatosEnvio {
  try {
    const t = localStorage.getItem(CLAVE_DATOS)
    return t ? { ...datosVacios, ...(JSON.parse(t) as Partial<DatosEnvio>) } : datosVacios
  } catch {
    return datosVacios
  }
}

function Pedido() {
  const avisar = useAvisar()
  const { tienda, pedido, cambiarCantidad, quitar, vaciar, maximo, pedidoAbierto, setPedidoAbierto, asesor, registrar, medir } =
    useCatalogo()
  const [d, setD] = useState<DatosEnvio>(leerDatos)
  const [verQr, setVerQr] = useState(false)
  const [intento, setIntento] = useState(false)
  const total = pedido.reduce((s, l) => s + l.cantidad * l.precio, 0)
  const unidades = pedido.reduce((s, l) => s + l.cantidad, 0)
  const pago = tienda?.pago
  const envio = d.entrega === 'envio'
  const gratis = envio && conEnvioGratis(total)

  useEffect(() => {
    try {
      localStorage.setItem(CLAVE_DATOS, JSON.stringify(d))
    } catch {
      /* navegador sin almacenamiento */
    }
  }, [d])

  const faltan = [
    !d.nombre.trim() && 'nombre',
    d.celular.replace(/\D/g, '').length < 7 && 'celular',
    envio && !d.ciudad.trim() && 'ciudad',
    envio && !d.direccion.trim() && 'dirección',
  ].filter(Boolean) as string[]

  const mensaje = () =>
    [
      `Hola ${tienda?.nombre ?? ''} 👋 Quiero hacer este pedido:`,
      '',
      ...pedido.map(
        (l) =>
          `• ${l.cantidad > 1 ? `${l.cantidad} x ` : ''}${l.nombre}${l.talla ? ` — Talla ${l.talla}` : ''}${
            l.color ? ` — ${l.color}` : ''
          } — ${cop(l.precio * l.cantidad)}\n  ${urlPrendaPublica(l.productoId)}`,
      ),
      '',
      `*Total: ${cop(total)}* (${unidades} prenda${unidades === 1 ? '' : 's'})${gratis ? ' · 🚚 Envío gratis' : envio ? ' + envío' : ''}`,
      '',
      envio ? '📦 *Datos de envío*' : '🛍️ *Recojo en persona*',
      `Nombre: ${d.nombre.trim()}`,
      `Celular: ${d.celular.trim()}`,
      ...(d.cedula.trim() ? [`Cédula: ${d.cedula.trim()}`] : []),
      ...(envio
        ? [
            `Ciudad: ${d.ciudad.trim()}`,
            `Dirección: ${d.direccion.trim()}`,
            ...(d.barrio.trim() ? [`Barrio / indicaciones: ${d.barrio.trim()}`] : []),
          ]
        : []),
      '',
      pago?.nequi
        ? `💳 Pago por Nequi. Apenas me confirmes disponibilidad${envio && !gratis ? ' y el valor del envío' : ''}, pago y te envío el comprobante.`
        : `Quedo atento${envio && !gratis ? ' al valor del envío y' : ''} a la forma de pago.`,
    ].join('\n')

  const enviar = () => {
    setIntento(true)
    if (faltan.length) {
      avisar(`Falta: ${faltan.join(', ')}`, 'error')
      return
    }
    if (!tienda?.whatsapp) return
    const texto = mensaje()
    registrar({
      tipo: 'pedido',
      mensaje: texto,
      total,
      cliente_nombre: d.nombre.trim(),
      cliente_celular: d.celular.trim(),
      cliente_cedula: d.cedula.trim() || undefined,
      cliente_ciudad: envio ? d.ciudad.trim() : undefined,
      cliente_direccion: envio ? [d.direccion.trim(), d.barrio.trim()].filter(Boolean).join(' · ') : undefined,
      entrega: d.entrega,
    })
    medir('pedido')
    for (const id of new Set(pedido.map((l) => l.productoId))) medir('pedido', id)
    window.open(enlaceWhatsapp(tienda.whatsapp, texto), '_blank', 'noopener')
  }

  const copiar = async (texto: string, que: string) => {
    try {
      await navigator.clipboard.writeText(texto)
      avisar(`${que} copiado`)
    } catch {
      avisar(texto)
    }
  }

  const campo = (k: keyof Omit<DatosEnvio, 'entrega'>, etiqueta: string, extra: Record<string, string> = {}, requerido = false) => (
    <label className={`campo ${intento && requerido && faltan.length && !String(d[k]).trim() ? 'campo-error' : ''}`}>
      <span>
        {etiqueta}
        {requerido ? ' *' : ''}
      </span>
      <input value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} {...extra} />
    </label>
  )

  return (
    <Hoja titulo="Tu pedido" abierta={pedidoAbierto} onCerrar={() => setPedidoAbierto(false)}>
      {pedido.length === 0 ? (
        <div className="vacio">
          <Icono nombre="bolsa" tam={32} />
          <div>Tu pedido está vacío. Toca una prenda y elige tu talla.</div>
        </div>
      ) : (
        <>
          <ul className="lineas">
            {pedido.map((l) => (
              <li key={l.varianteId} className="linea">
                {l.foto ? (
                  <img className="foto foto-sm" src={urlFotoAncho(l.foto, 256)} alt="" />
                ) : (
                  <span className="foto foto-sm foto-vacia" />
                )}
                <div className="linea-info">
                  <strong>{l.nombre}</strong>
                  <span className="sutil">{[l.talla && `Talla ${l.talla}`, l.color].filter(Boolean).join(' · ')}</span>
                  <div className="linea-controles">
                    <Cantidad
                      valor={l.cantidad}
                      max={maximo(l.varianteId)}
                      onChange={(n) => cambiarCantidad(l.varianteId, n)}
                    />
                    <strong className="linea-precio">{cop(l.precio * l.cantidad)}</strong>
                  </div>
                </div>
                <button className="btn-icono" aria-label={`Quitar ${l.nombre}`} onClick={() => quitar(l.varianteId)}>
                  <Icono nombre="basura" />
                </button>
              </li>
            ))}
          </ul>
          <div className="fila-total fuerte">
            <span>Total</span>
            <span>{cop(total)}</span>
          </div>
          {envio && <ProgresoEnvio total={total} />}

          <section className="cat-form">
            <span className="cat-etiqueta">¿Cómo lo recibes?</span>
            <div className="cat-tallas">
              <button
                type="button"
                className={`cat-talla ${envio ? 'activo' : ''}`}
                onClick={() => setD({ ...d, entrega: 'envio' })}
              >
                Envío a domicilio
              </button>
              <button
                type="button"
                className={`cat-talla ${!envio ? 'activo' : ''}`}
                onClick={() => setD({ ...d, entrega: 'recoger' })}
              >
                Recoger en persona
              </button>
            </div>

            <span className="cat-etiqueta">Tus datos</span>
            {campo('nombre', 'Nombre completo', { autoComplete: 'name' }, true)}
            <div className="dos-columnas">
              {campo('celular', 'Celular', { type: 'tel', inputMode: 'tel', autoComplete: 'tel', placeholder: '300 123 4567' }, true)}
              {campo('cedula', 'Cédula', { inputMode: 'numeric', placeholder: 'Para la guía' })}
            </div>
            {envio && (
              <>
                {campo('ciudad', 'Ciudad', { autoComplete: 'address-level2', placeholder: 'Ej: Bogotá' }, true)}
                {campo('direccion', 'Dirección', { autoComplete: 'street-address', placeholder: 'Ej: Calle 45 # 12-34 apto 301' }, true)}
                {campo('barrio', 'Barrio / indicaciones', { placeholder: 'Ej: Chapinero, portería, torre 2' })}
              </>
            )}
          </section>

          {(pago?.nequi || pago?.otros) && (
            <section className="cat-pago">
              <span className="cat-etiqueta">Cómo pagar</span>
              <ol className="cat-pasos">
                <li>Envía tu pedido por WhatsApp.</li>
                <li>Te confirmamos disponibilidad{envio && !gratis ? ' y el valor del envío' : ''}.</li>
                <li>Pagas y nos envías el comprobante.</li>
              </ol>
              {pago.nequi && (
                <div className="cat-nequi">
                  <div className="cat-nequi-datos">
                    <span className="cat-nequi-marca">Nequi</span>
                    <strong className="cat-nequi-numero">{pago.nequi}</strong>
                    {pago.titular && <span className="sutil">A nombre de {ocultarNombre(pago.titular)}</span>}
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => copiar(pago.nequi!.replace(/\D/g, ''), 'Número')}
                  >
                    <Icono nombre="copiar" tam={16} /> Copiar
                  </button>
                </div>
              )}
              {pago.qr && (
                <>
                  <button type="button" className="enlace" onClick={() => setVerQr(!verQr)}>
                    {verQr ? 'Ocultar código QR' : 'Ver código QR de Nequi'}
                  </button>
                  {verQr && <img className="cat-qr" src={urlFoto(pago.qr)} alt="Código QR de Nequi" />}
                </>
              )}
              {pago.otros && <p className="sutil cat-pago-otros">{pago.otros}</p>}
            </section>
          )}

          {asesor && <p className="cat-asesor">Te atiende: <strong>{asesor.nombre}</strong></p>}
          {tienda?.whatsapp ? (
            <button type="button" className="cat-btn cat-btn-oscuro cat-btn-bloque" onClick={enviar}>
              <Icono nombre="chat" /> Enviar pedido por WhatsApp
            </button>
          ) : (
            <p className="sutil">La tienda aún no tiene WhatsApp configurado.</p>
          )}
          <p className="sutil centrado">Tus datos solo se envían a la tienda por WhatsApp.</p>
          <button className="enlace centrado" onClick={vaciar}>
            Vaciar pedido
          </button>
        </>
      )}
    </Hoja>
  )
}

/* ------------------------------------------------------------------ */
/*  Lista de prendas                                                   */
/* ------------------------------------------------------------------ */

export function Catalogo() {
  const { tienda, prendas, cargando, error, recargar, registrar } = useCatalogo()
  // Categoría, rebajas y búsqueda viven en la dirección (?c=Buzo, ?rebajas, ?q=nike)
  // para que la barra de arriba y los enlaces compartidos lleven directo a ellas.
  const [params, setParams] = useSearchParams()
  const categoria = params.get('c') ?? ''
  // Sección Hombre o Mujer (?g=hombre): se puede combinar con una categoría.
  const g = params.get('g')
  const genero: Genero | '' = g === 'hombre' || g === 'mujer' ? g : ''
  const soloRebajas = params.has('rebajas')
  const busqueda = params.get('q') ?? ''
  const cambiar = (cambios: Record<string, string | null>) => {
    const n = new URLSearchParams(params)
    for (const [k, v] of Object.entries(cambios)) {
      if (v === null) n.delete(k)
      else n.set(k, v)
    }
    setParams(n, { replace: true })
  }
  const [marca, setMarca] = useState('')
  const [orden, setOrden] = useState<Orden>('recientes')
  const [verGuia, setVerGuia] = useState(false)
  const [verFiltros, setVerFiltros] = useState(false)
  // Las tallas también van en la dirección (?t=M&t=L): se puede compartir "todo lo que hay en M".
  const escogidas = params.getAll('t')
  /** Pone o quita una talla; sin talla, las quita todas. Lee la dirección en el momento, por si tocan dos muy rápido. */
  const marcarTalla = (talla?: string) => {
    const n = new URLSearchParams(window.location.search)
    const ya = n.getAll('t')
    n.delete('t')
    if (talla) for (const t of ya.includes(talla) ? ya.filter((x) => x !== talla) : [...ya, talla]) n.append('t', t)
    setParams(n, { replace: true })
  }

  const marcas = useMemo(() => [...new Set(prendas.map((p) => p.marca).filter(Boolean) as string[])].sort(), [prendas])
  const hayRebajas = prendas.some((p) => descuento(p) > 0)
  const maxDescuento = Math.max(0, ...prendas.map(descuento))
  const verRebajas = () => cambiar({ rebajas: '', c: null })

  // Al elegir una categoría, las rebajas o buscar (también desde la barra de arriba) se baja a las prendas.
  const buscandoAlgo = Boolean(busqueda)
  useEffect(() => {
    if (categoria || soloRebajas || buscandoAlgo || genero)
      document.querySelector('.cat-filtros')?.scrollIntoView({ behavior: 'smooth' })
  }, [categoria, soloRebajas, buscandoAlgo, genero])
  // Quien llega por un enlace con talla o sección ve de una vez esas prendas, apenas cargan.
  const llegoFiltrando = useRef(Boolean(categoria || soloRebajas || buscandoAlgo || genero || escogidas.length))
  useEffect(() => {
    if (!llegoFiltrando.current || !prendas.length) return
    llegoFiltrando.current = false
    document.querySelector('.cat-filtros')?.scrollIntoView({ behavior: 'smooth' })
  }, [prendas.length])
  const categoriasGenero = useMemo(
    () =>
      genero
        ? menuCategorias(prendas, genero).flatMap((gr) => gr.items.map((it) => it.nombre))
        : [],
    [prendas, genero],
  )

  const deTodaTalla = useMemo(() => {
    const q = normalizar(busqueda.trim())
    const lista = prendas.filter(
      (p) =>
        (!soloRebajas || descuento(p) > 0) &&
        (!genero || esPara(p, genero)) &&
        (!categoria || (p.categoria !== null && claveCategoria(p.categoria) === claveCategoria(categoria))) &&
        (!marca || p.marca === marca) &&
        (!q || normalizar(`${p.nombre} ${p.marca ?? ''} ${p.categoria ?? ''}`).includes(q)),
    )
    const ordenada = [...lista]
    if (orden === 'menor') ordenada.sort((a, b) => a.precio - b.precio)
    if (orden === 'mayor') ordenada.sort((a, b) => b.precio - a.precio)
    if (orden === 'rebajas') ordenada.sort((a, b) => descuento(b) - descuento(a))
    return ordenada
  }, [prendas, busqueda, categoria, marca, orden, soloRebajas, genero])
  const { opciones, marcadas } = tallasDe(deTodaTalla, escogidas)
  const visibles = marcadas.length ? deTodaTalla.filter((p) => enTallas(p, marcadas)) : deTodaTalla

  // Talla y marca filtran la lista sin quitar lo que va encima: así la pantalla no salta al tocarlas.
  const enSeccion = Boolean(busqueda || categoria || soloRebajas || genero)
  const filtrando = Boolean(enSeccion || marca || marcadas.length)
  // Filas completas antes de la ruleta: 4 en el celular (de a 2), 3 o 4 en pantallas anchas. Si sobran pocas, van juntas.
  const antes = window.matchMedia('(min-width: 760px)').matches ? 12 : 8
  const corte = enSeccion || visibles.length < antes * 1.5 ? visibles.length : antes
  // Búsqueda sin resultados (solo buscando, sin otros filtros): se cuenta para la Guía de compras.
  // Se espera a que deje de escribir y se cuenta una vez por búsqueda en la visita.
  const sinResultados = Boolean(busqueda.trim()) && deTodaTalla.length === 0 && prendas.length > 0 &&
    !categoria && !marca && !soloRebajas && !genero
  useEffect(() => {
    const q = normalizar(busqueda.trim())
    if (!sinResultados || q.length < 3) return
    const t = setTimeout(() => {
      try {
        if (sessionStorage.getItem(`buscado-${q}`)) return
        sessionStorage.setItem(`buscado-${q}`, '1')
      } catch {
        /* sin almacenamiento: se cuenta igual */
      }
      // Si falta la actualización 14 simplemente no se cuenta.
      void supabase.rpc('registrar_demanda', { p_tipo: 'busqueda_sin', p_valor: q }).then(
        () => undefined,
        () => undefined,
      )
    }, 2500)
    return () => clearTimeout(t)
  }, [sinResultados, busqueda])
  // "pantalon" o "Pantalón" en la dirección se muestran igual.
  const nombreCategoria = categoria ? (nombresCategorias(prendas).get(claveCategoria(categoria)) ?? categoria) : ''
  const esCategoria = (c: string) => Boolean(categoria) && claveCategoria(c) === claveCategoria(categoria)

  /** Baja hasta las primeras prendas (Novedades si hay; si no, la lista). */
  const verPrendas = () => {
    const destino = document.querySelector('.cat-drop, .cat-nuevos, .cat-cuerpo')
    if (!destino) return
    // La barra de arriba queda fija: se baja hasta justo debajo de ella.
    const barra = document.querySelector('.cat-barra')?.getBoundingClientRect().bottom ?? 0
    window.scrollTo({ top: window.scrollY + destino.getBoundingClientRect().top - Math.max(0, barra), behavior: 'smooth' })
  }

  const verLista = () => document.querySelector('.cat-filtros')?.scrollIntoView({ behavior: 'smooth' })
  const conPerchero = prendas.length ? hayPerchero(prendas) : cargando

  return (
    <>
      {/* Con pocas prendas recortadas (o sin poder cargar el catálogo) la portada sigue siendo la del video. */}
      {conPerchero ? (
        <Perchero escogidas={escogidas} onTalla={marcarTalla} onVerLista={verLista} />
      ) : (
        <section className={`cat-hero ${tienda?.video ? 'cat-hero-con-video' : ''}`}>
          {tienda?.video && (
            <video
              className="cat-hero-video"
              {...videoPortada(tienda.video)}
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
              aria-hidden="true"
            />
          )}
          <img src="/logo.png" alt={tienda?.nombre ?? ''} className="cat-hero-logo" width="150" height="150" />
          <h1 className="cat-hero-nombre">{tienda?.nombre ?? ' '}</h1>
          {tienda?.eslogan && <p className="cat-hero-eslogan">{tienda.eslogan}</p>}
          <div className="cat-redes">
            <button className="cat-btn cat-btn-claro cat-hero-ver" onClick={verPrendas}>
              Ver prendas <Icono nombre="abajo" tam={18} />
            </button>
            {tienda?.whatsapp && (
              <a
                href={enlaceWhatsapp(tienda.whatsapp, `Hola ${tienda.nombre} 👋 vi su catálogo y quisiera más información.`)}
                onClick={() =>
                  registrar({ tipo: 'general', mensaje: `Hola ${tienda.nombre} 👋 vi su catálogo y quisiera más información.` })
                }
                target="_blank"
                rel="noreferrer"
                className="cat-btn cat-btn-contorno cat-hero-wa"
              >
                <Icono nombre="chat" tam={18} /> WhatsApp
              </a>
            )}
            {tienda?.instagram && (
              <a
                href={`https://instagram.com/${tienda.instagram}`}
                target="_blank"
                rel="noreferrer"
                className="cat-btn cat-btn-contorno"
              >
                <Icono nombre="instagram" tam={18} /> Instagram
              </a>
            )}
          </div>
        </section>
      )}

      {hayRebajas && !soloRebajas && (
        <button className="cat-banda-rebajas" onClick={verRebajas}>
          <span className="cat-banda-titulo">Rebajas</span>
          <span>
            Hasta -{maxDescuento}%<span className="cat-banda-mas"> en prendas seleccionadas</span>
          </span>
          <span className="cat-banda-ir">
            Ver <Icono nombre="adelante" tam={16} />
          </span>
        </button>
      )}

      {!enSeccion && <ProximoDrop />}
      {!enSeccion && !conPerchero && <RecienLlegado prendas={prendas} />}

      <main className="cat-cuerpo cat-cuerpo-lista">
        <div className="cat-filtros">
          <div className="cat-lista-cabeza">
            <div>
              <h2 className="cat-titulo-lista">
                {soloRebajas
                  ? 'Rebajas'
                  : genero
                    ? `${GENEROS[genero]}${categoria ? ` · ${plural(nombreCategoria)}` : ''}`
                    : categoria
                      ? plural(nombreCategoria)
                      : 'Catálogo'}
              </h2>
              <p className="cat-conteo">
                {!cargando && (
                  <span aria-live="polite">
                    {visibles.length} prenda{visibles.length === 1 ? '' : 's'}
                    {busqueda && ` con “${busqueda.trim()}”`}
                    {/* La talla y la marca ya se ven marcadas: aquí van solo para quien usa lector de pantalla. */}
                    <span className="solo-lector">
                      {marca && ` de ${marca}`}
                      {marcadas.length > 0 && ` en ${textoTallas(marcadas)}`}
                    </span>
                  </span>
                )}
                {!cargando && filtrando && (
                  <button
                    className="enlace"
                    onClick={() => {
                      cambiar({ q: null, c: null, rebajas: null, g: null, t: null })
                      setMarca('')
                      setOrden('recientes')
                    }}
                  >
                    Quitar filtros
                  </button>
                )}
              </p>
            </div>
            <button
              className={`cat-filtrar ${marca || orden !== 'recientes' ? 'activo' : ''}`}
              aria-haspopup="dialog"
              onClick={() => setVerFiltros(true)}
            >
              <Icono nombre="filtrar" tam={18} /> <span>{marca || 'Filtrar'}</span>
            </button>
          </div>
          {genero && categoriasGenero.length > 1 && (
            <div className="cat-chips-genero">
              <button className={!categoria ? 'activo' : ''} onClick={() => cambiar({ c: null })}>
                Todo
              </button>
              {categoriasGenero.map((c) => (
                <button key={c} className={esCategoria(c) ? 'activo' : ''} onClick={() => cambiar({ c })}>
                  {plural(c)}
                </button>
              ))}
            </div>
          )}
          {(opciones.length > 1 || marcadas.length > 0) && (
            <BarraTallas opciones={opciones} marcadas={marcadas} onMarcar={marcarTalla} />
          )}
        </div>

        {error && <CajaError mensaje={error} reintentar={recargar} />}
        {cargando && prendas.length === 0 && <Cargando />}
        {!cargando && visibles.length === 0 && (
          <div className="vacio">
            <Icono nombre="prendas" tam={32} />
            <div>{prendas.length ? 'No hay prendas con esos filtros.' : 'Pronto tendremos prendas nuevas.'}</div>
            {deTodaTalla.length > 0 && (
              <button className="btn" onClick={() => marcarTalla()}>
                Ver en otras tallas ({deTodaTalla.length})
              </button>
            )}
          </div>
        )}

        <div className="cat-rejilla">
          {visibles.slice(0, corte).map((p) => (
            <TarjetaPrenda key={p.id} prenda={p} />
          ))}
        </div>
      </main>

      {/* La ruleta va en la mitad: primero se escoge y después se combina. */}
      {!enSeccion && <ArmaTuPinta deTalla={escogidas} />}
      {visibles.length > corte && (
        <section className="cat-cuerpo cat-cuerpo-lista cat-cuerpo-sigue" aria-label="Más prendas">
          <div className="cat-rejilla">
            {visibles.slice(corte).map((p) => (
              <TarjetaPrenda key={p.id} prenda={p} />
            ))}
          </div>
        </section>
      )}

      {!filtrando && <YaSeFue />}

      <div className="cat-cuerpo cat-cuerpo-fin">

        {!filtrando && <OpinionesInicio />}
        <InfoCompra />
        <Filtrar
          abierta={verFiltros}
          onCerrar={() => setVerFiltros(false)}
          orden={orden}
          setOrden={setOrden}
          conRebajas={hayRebajas}
          marca={marca}
          setMarca={setMarca}
          marcas={marcas}
          cuantas={visibles.length}
          onGuia={
            tablasPara(tienda?.guia_tallas, null).length > 0
              ? () => {
                  setVerFiltros(false)
                  setVerGuia(true)
                }
              : undefined
          }
        />
        <GuiaTallas categoria={categoria || null} abierta={verGuia} onCerrar={() => setVerGuia(false)} />
      </div>
    </>
  )
}

/** Cuánto ocupa la foto de una tarjeta del catálogo (para que baje del tamaño justo). */
const TAM_TARJETA = '(min-width: 1000px) 280px, (min-width: 760px) 33vw, 50vw'

export function TarjetaPrenda({ prenda: p }: { prenda: PrendaCatalogo }) {
  const { search, state } = useLocation()
  const d = descuento(p)
  const tallas = [...new Set(p.variantes.map((v) => v.talla).filter(Boolean))].sort((a, b) => ordenTalla(a) - ordenTalla(b))
  return (
    <Link to={`/catalogo/p/${p.id}`} state={{ lista: state?.lista ?? search }} className="cat-tarjeta">
      <div className="cat-tarjeta-foto">
        {p.fotos[0] ? (
          <>
            <img {...fotoResponsive(p.fotos[0], TAM_TARJETA)} alt={p.nombre} loading="lazy" />
            {p.fotos[1] && <img {...fotoResponsive(p.fotos[1], TAM_TARJETA)} alt="" loading="lazy" className="cat-foto-2" />}
          </>
        ) : (
          <div className="cat-sin-foto">
            <img src="/logo-128.png" alt="" width="56" height="56" />
          </div>
        )}
        {conEnvioGratis(p.precio) && (
          <span className="cat-envio-gratis">
            <Icono nombre="camion" tam={14} /> Envío gratis
          </span>
        )}
        <div className="cat-insignias">
          {d > 0 && <span className="cat-insignia cat-insignia-rebaja">-{d}%</span>}
          {esNueva(p) && <span className="cat-insignia">Nuevo</span>}
          {esUnica(p) && <span className="cat-insignia cat-insignia-unica">Pieza única</span>}
        </div>
      </div>
      <div className="cat-tarjeta-info">
        {lineaMarca(p) && <span className="cat-marca">{lineaMarca(p)}</span>}
        <span className="cat-nombre">{p.nombre}</span>
        <span className="cat-precio">
          <span className={d ? 'cat-precio-rebaja' : ''}>{cop(p.precio)}</span>
          {d > 0 && <s>{cop(p.precio_antes!)}</s>}
        </span>
        <PuntajePrenda productoId={p.id} />
        {tallas.length > 0 && (
          <span className="cat-tallas-mini">
            {tallas.slice(0, 6).map((t) => (
              <span key={t}>{t}</span>
            ))}
          </span>
        )}
      </div>
    </Link>
  )
}

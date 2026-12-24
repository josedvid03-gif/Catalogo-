import { useEffect } from 'react'
import { NavLink, Outlet, Link, useLocation, useNavigate } from 'react-router-dom'
import { useColaVideos } from '../lib/colaVideos'
import { useAjustes } from '../lib/sesion'
import { useCarga } from '../lib/hooks'
import { contarMensajesNuevos } from '../pages/Mensajes'
import { contarOpinionesPendientes } from '../pages/OpinionesEquipo'
import { Icono, type NombreIcono } from './Icono'
import { AvisosPinta } from './PintaPrenda'

interface Seccion {
  a: string
  nombre: string
  icono: NombreIcono
}

/** Barra de abajo en el celular. */
const INFERIOR: Seccion[] = [
  { a: '/', nombre: 'Inicio', icono: 'inicio' },
  { a: '/productos', nombre: 'Productos', icono: 'prendas' },
  { a: '/vender', nombre: 'Vender', icono: 'vender' },
  { a: '/apartados', nombre: 'Apartados', icono: 'apartados' },
  { a: '/mas', nombre: 'Más', icono: 'menu' },
]

/** Todo lo que está en "Más". */
export const SECCIONES_MAS: (Seccion & { detalle: string })[] = [
  { a: '/mensajes', nombre: 'Mensajes', icono: 'chat', detalle: 'Lo que llega por WhatsApp desde el catálogo' },
  { a: '/opiniones', nombre: 'Opiniones', icono: 'estrella', detalle: 'Reseñas de clientes en el catálogo' },
  { a: '/ventas', nombre: 'Ventas', icono: 'ventas', detalle: 'Historial y anulaciones' },
  { a: '/caja', nombre: 'Caja y gastos', icono: 'billetera', detalle: 'Cierre del día y gastos' },
  { a: '/clientes', nombre: 'Clientes', icono: 'clientes', detalle: 'Historial y avisos por talla' },
  { a: '/inversores', nombre: 'Inversores', icono: 'inversores', detalle: 'Pagos, plazos y rentabilidad' },
  { a: '/reportes/compras', nombre: 'Guía de compras', icono: 'bolsa', detalle: 'Qué tallas y prendas traer' },
  { a: '/reportes', nombre: 'Reportes', icono: 'grafica', detalle: 'Ventas por mes y marcas' },
  { a: '/productos/revista', nombre: 'Catálogo para revendedores', icono: 'descargar', detalle: 'PDF estilo revista, sin precios' },
  { a: '/exportar', nombre: 'Exportar a Excel', icono: 'descargar', detalle: 'Copia de seguridad' },
  { a: '/ajustes', nombre: 'Ajustes', icono: 'ajustes', detalle: 'Tienda, catálogo y equipo' },
]

/** Barra de arriba en el computador. */
const SUPERIOR: Seccion[] = [
  ...INFERIOR.slice(0, 4),
  { a: '/ventas', nombre: 'Ventas', icono: 'ventas' },
  { a: '/caja', nombre: 'Caja', icono: 'billetera' },
  { a: '/clientes', nombre: 'Clientes', icono: 'clientes' },
  { a: '/mas', nombre: 'Más', icono: 'menu' },
]

export function Layout() {
  const ajustes = useAjustes()
  const { pathname } = useLocation()
  // "Más" queda marcado también cuando se está en una de sus secciones.
  const enMas = SECCIONES_MAS.some((s) => pathname.startsWith(s.a))
  const nuevos = useCarga(contarMensajesNuevos, [pathname]).data ?? 0
  const navigate = useNavigate()
  const cola = useColaVideos()
  const pendientes = cola.filter((t) => t.estado === 'espera' || t.estado === 'creando').length
  const listos = cola.filter((t) => t.estado === 'listo').length

  // Al tocar la notificación de "videos listos" se cambia de pantalla sin recargar.
  useEffect(() => {
    const sw = navigator.serviceWorker
    if (!sw) return
    const alRecibir = (e: MessageEvent) => {
      const url = (e.data as { tipo?: string; url?: unknown } | null)?.url
      if ((e.data as { tipo?: string } | null)?.tipo === 'ir' && typeof url === 'string' && url.startsWith('/')) navigate(url)
    }
    sw.addEventListener('message', alRecibir)
    return () => sw.removeEventListener('message', alRecibir)
  }, [navigate])

  // Los videos viven en la memoria de la app: avisar antes de cerrarla o recargarla.
  useEffect(() => {
    if (!pendientes && !listos) return
    const alSalir = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', alSalir)
    return () => window.removeEventListener('beforeunload', alSalir)
  }, [pendientes, listos])

  return (
    <div className="app">
      <header className="cabecera">
        <Link to="/" className="marca">
          <img src="/logo-128.png" alt="" className="marca-logo" width="34" height="34" />
          <span>{ajustes.nombre_tienda}</span>
        </Link>
        <nav className="nav-superior" aria-label="Secciones">
          {SUPERIOR.map((s) => (
            <NavLink
              key={s.a}
              to={s.a}
              end={s.a === '/'}
              className={({ isActive }) =>
                isActive || (s.a === '/mas' && enMas && !SUPERIOR.some((x) => x.a !== '/mas' && pathname.startsWith(x.a)))
                  ? 'active'
                  : ''
              }
            >
              <span className="nav-icono">
                <Icono nombre={s.icono} />
                {s.a === '/mas' && nuevos > 0 && <span className="insignia">{nuevos}</span>}
              </span>
              <span>{s.nombre}</span>
            </NavLink>
          ))}
        </nav>
        <a href="/catalogo" target="_blank" rel="noreferrer" className="btn btn-sm btn-catalogo">
          <Icono nombre="ojo" tam={16} /> Catálogo
        </a>
      </header>
      <main className="contenido">
        <Outlet />
      </main>
      <AvisosPinta />
      {cola.length > 0 && pathname !== '/productos/estado' && (
        <Link to="/productos/estado" className={`aviso-videos ${pendientes ? '' : 'listo'}`}>
          <Icono nombre={pendientes ? 'camara' : 'check'} tam={16} />
          {pendientes ? (
            <span>
              Creando videos · {cola.length - pendientes + 1} de {cola.length}
              <span className="aviso-videos-barra">
                <span
                  style={{
                    width: `${Math.round(((cola.length - pendientes + (cola.find((t) => t.estado === 'creando')?.avance ?? 0)) / cola.length) * 100)}%`,
                  }}
                />
              </span>
            </span>
          ) : (
            <span>
              {listos} video{listos === 1 ? '' : 's'} listo{listos === 1 ? '' : 's'} · Ver
            </span>
          )}
        </Link>
      )}
      <nav className="nav-inferior" aria-label="Secciones">
        {INFERIOR.map((s) => (
          <NavLink
            key={s.a}
            to={s.a}
            end={s.a === '/'}
            className={({ isActive }) => (isActive || (s.a === '/mas' && enMas) ? 'active' : '')}
          >
            <span className="nav-icono">
              <Icono nombre={s.icono} tam={22} />
              {s.a === '/mas' && nuevos > 0 && <span className="insignia">{nuevos}</span>}
            </span>
            <span>{s.nombre}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

export function Mas() {
  const nuevos = useCarga(contarMensajesNuevos).data ?? 0
  const porAprobar = useCarga(contarOpinionesPendientes).data ?? 0
  return (
    <div className="pagina">
      <div className="titulo-pagina">
        <h1>Más</h1>
      </div>
      <ul className="menu-mas">
        {SECCIONES_MAS.map((s) => (
          <li key={s.a}>
            <Link to={s.a}>
              <span className="menu-mas-icono">
                <Icono nombre={s.icono} tam={22} />
              </span>
              <span className="resultado-texto">
                <strong>{s.nombre}</strong>
                <span className="sutil">{s.detalle}</span>
              </span>
              {s.a === '/mensajes' && nuevos > 0 && <span className="etiqueta etiqueta-aviso">{nuevos} nuevos</span>}
              {s.a === '/opiniones' && porAprobar > 0 && (
                <span className="etiqueta etiqueta-aviso">{porAprobar} por aprobar</span>
              )}
              <Icono nombre="adelante" tam={18} className="sutil" />
            </Link>
          </li>
        ))}
        <li>
          <a href="/catalogo" target="_blank" rel="noreferrer">
            <span className="menu-mas-icono">
              <Icono nombre="ojo" tam={22} />
            </span>
            <span className="resultado-texto">
              <strong>Ver catálogo de clientes</strong>
              <span className="sutil">Lo que ven tus clientes</span>
            </span>
            <Icono nombre="adelante" tam={18} className="sutil" />
          </a>
        </li>
      </ul>
    </div>
  )
}

import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import '../panel.css'
import { configurado, mensajeError, supabase } from '../lib/supabase'
import { Campo } from '../components/Comunes'
import { AvisoNuevos, useAlertaPedidos } from '../components/AlertaPedidos'
import { usePanel, type PedidoFila } from '../panel/usePanel'
import { Hoy } from '../panel/Hoy'
import { Pedidos, type Vista } from '../panel/Pedidos'
import { Detalle } from '../panel/Detalle'
import { FormPedido } from '../panel/FormPedido'
import { Calendario } from '../panel/Calendario'
import { Mas } from '../panel/Mas'
import { AjustesForm } from '../panel/Ajustes'
import { Rutas } from './Rutas'
import { Ventas } from './Ventas'

export default function Admin() {
  const [session, setSession] = useState<Session | null>(null)
  const [listo, setListo] = useState(false)
  const [autorizado, setAutorizado] = useState<boolean | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setListo(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) {
      setAutorizado(null)
      return
    }
    supabase.rpc('es_equipo').then(({ data }) => setAutorizado(Boolean(data)))
  }, [session])

  if (!configurado) return <div className="cliente panel"><p className="caja-error">Falta configurar Supabase (ver README).</p></div>
  if (!listo) return <div className="cargando">Cargando…</div>
  if (!session) return <Login />
  if (autorizado === null) return <div className="cargando">Cargando…</div>
  if (!autorizado) {
    return (
      <div className="cliente panel">
        <div className="tarjeta">
          <p>
            El correo <strong>{session.user.email}</strong> no está en el equipo. Agrégalo en Supabase (tabla <code>equipo</code>).
          </p>
          <button className="btn btn-secundario" onClick={() => supabase.auth.signOut()}>
            Salir
          </button>
        </div>
      </div>
    )
  }
  return <Panel email={session.user.email ?? ''} />
}

function Login() {
  const [email, setEmail] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const entrar = async (e: FormEvent) => {
    e.preventDefault()
    setOcupado(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: clave })
    setOcupado(false)
    if (error) setError(error.message.includes('Invalid login') ? 'Correo o contraseña incorrectos' : mensajeError(error))
  }

  return (
    <div className="cliente panel">
      <form className="tarjeta login" onSubmit={entrar}>
        <img className="login-logo" src="/logo-192.png" alt="La Mejor Lechonería" width="120" height="120" />
        <h1>Panel</h1>
        <Campo etiqueta="Correo">
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Campo>
        <Campo etiqueta="Contraseña">
          <input type="password" autoComplete="current-password" required value={clave} onChange={(e) => setClave(e.target.value)} />
        </Campo>
        {error && <p className="campo-error">{error}</p>}
        <button className="btn btn-primario btn-bloque" disabled={ocupado}>
          {ocupado ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  )
}

const PESTANAS = [
  ['hoy', 'Hoy'],
  ['pedidos', 'Pedidos'],
  ['mas', 'Más'],
] as const

/** Cada pantalla y la pestaña de abajo a la que pertenece. */
const PANTALLAS = {
  hoy: 'hoy',
  pedidos: 'pedidos',
  pedido: 'pedidos',
  nuevo: 'pedidos',
  corregir: 'pedidos',
  calendario: 'pedidos',
  mas: 'mas',
  rutas: 'mas',
  ventas: 'mas',
  ajustes: 'mas',
} as const
type Pantalla = keyof typeof PANTALLAS

/**
 * El panel: Hoy (lo que toca hacer), Pedidos y Más. La pantalla va en la
 * dirección (/admin?ver=…), así el botón Atrás del celular funciona.
 */
function Panel({ email }: { email: string }) {
  const [params] = useSearchParams()
  const lugar = useLocation()
  const navegar = useNavigate()
  const panel = usePanel()
  const alerta = useAlertaPedidos()
  const [vista, setVista] = useState<Vista>({ texto: '', todos: false })

  const pedida = params.get('ver') ?? 'hoy'
  const pantalla: Pantalla = pedida in PANTALLAS ? (pedida as Pantalla) : 'hoy'
  const id = params.get('id')
  const abierto = id ? panel.pedidos.find((p) => p.id === id) : undefined

  const ir = (ver: Pantalla, pedido?: string) =>
    navegar({ pathname: '/admin', search: ver === 'hoy' ? '' : `?ver=${ver}${pedido ? `&id=${pedido}` : ''}` }, { state: { dentro: true } })
  const volver = () => ((lugar.state as { dentro?: boolean } | null)?.dentro ? navegar(-1) : ir(PANTALLAS[pantalla]))
  const abrir = (p: PedidoFila) => {
    panel.fijar(p.id, p)
    ir('pedido', p.id)
  }

  // Al llegar directo a un pedido (o recargar la página), se trae aunque sea viejo.
  const { fijar } = panel
  useEffect(() => {
    if (id && /^[0-9a-f-]{36}$/i.test(id)) fijar(id)
  }, [id, fijar])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pantalla, id])

  // En Hoy el pedido nuevo ya sale de primero en la lista: no hace falta otro aviso encima.
  const { nuevos, visto } = alerta
  useEffect(() => {
    if (pantalla !== 'hoy' || !nuevos.length) return
    const ver = () => {
      if (document.visibilityState === 'visible') visto()
    }
    ver()
    document.addEventListener('visibilitychange', ver)
    return () => document.removeEventListener('visibilitychange', ver)
  }, [pantalla, nuevos, visto])

  const n = panel.tareas.porHacer.length
  const principal = pantalla === 'hoy' || pantalla === 'pedidos' || pantalla === 'mas'
  return (
    <div className="cliente panel">
      <main className="panel-contenido">
        {!principal && (
          <button className="btn-enlace volver" onClick={volver}>
            Volver
          </button>
        )}
        {pantalla !== 'hoy' && <AvisoNuevos alerta={alerta} ver={() => ir('hoy')} />}
        {panel.error && (
          <p className="caja-error" role="alert">
            {panel.error}
          </p>
        )}
        {pantalla === 'hoy' && <Hoy panel={panel} abrir={abrir} />}
        {pantalla === 'pedidos' && (
          <Pedidos panel={panel} vista={vista} cambiar={setVista} abrir={abrir} agregar={() => ir('nuevo')} calendario={() => ir('calendario')} />
        )}
        {(pantalla === 'pedido' || pantalla === 'corregir') &&
          (abierto ? (
            pantalla === 'pedido' ? (
              <Detalle key={abierto.id} p={abierto} panel={panel} corregir={() => ir('corregir', abierto.id)} />
            ) : (
              <FormPedido key={abierto.id} panel={panel} pedido={abierto} listo={volver} ver={abrir} />
            )
          ) : (
            <p className="nada">{panel.buscado === id ? 'No encontramos este pedido.' : 'Cargando el pedido…'}</p>
          ))}
        {pantalla === 'nuevo' && (panel.cargado ? <FormPedido panel={panel} listo={volver} ver={abrir} /> : <p className="nada">Cargando…</p>)}
        {pantalla === 'calendario' && (
          <>
            <h1>Calendario</h1>
            <Calendario irAAjustes={() => ir('ajustes')} abrir={(x) => ir('pedido', x)} />
          </>
        )}
        {pantalla === 'mas' && <Mas ir={ir} alerta={alerta} email={email} />}
        {pantalla === 'rutas' && (
          <>
            <h1>Rutas</h1>
            <Rutas />
          </>
        )}
        {pantalla === 'ventas' && (
          <>
            <h1>Ventas</h1>
            <Ventas />
          </>
        )}
        {pantalla === 'ajustes' && (
          <>
            <h1>Ajustes</h1>
            <AjustesForm alGuardar={() => void panel.recargar()} />
          </>
        )}
      </main>
      <nav className="panel-nav" aria-label="Secciones del panel">
        {PESTANAS.map(([clave, nombre]) => (
          <button key={clave} aria-current={PANTALLAS[pantalla] === clave ? 'page' : undefined} onClick={() => ir(clave)}>
            {nombre}
            {clave === 'hoy' && n > 0 && (
              <span className="cuantas" aria-label={`${n} por hacer`}>
                {n}
              </span>
            )}
          </button>
        ))}
      </nav>
    </div>
  )
}

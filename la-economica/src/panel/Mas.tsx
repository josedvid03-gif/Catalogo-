import { supabase } from '../lib/supabase'
import { AvisosPush } from '../components/AvisosPush'
import { InstalarPanel } from '../components/Instalar'
import type { AlertaPedidos } from '../components/AlertaPedidos'

const LUGARES = [
  ['rutas', 'Rutas', 'Entregas por conductor, orden y mapa en vivo'],
  ['ventas', 'Ventas', 'Por semana, mes o año, y archivo para Excel'],
  ['calendario', 'Calendario', 'Cupo de cada día y días cerrados'],
  ['ajustes', 'Ajustes', 'Precios, envío, abono, horarios y datos de pago'],
] as const

export function Mas({ ir, alerta, email }: { ir: (v: (typeof LUGARES)[number][0]) => void; alerta: AlertaPedidos; email: string }) {
  return (
    <section>
      <h1>Más</h1>
      <ul className="filas">
        {LUGARES.map(([clave, nombre, que]) => (
          <li key={clave}>
            <button className="fila" onClick={() => ir(clave)}>
              <span className="fila-titulo">
                <strong>{nombre}</strong>
              </span>
              <span className="fila-sub">{que}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="grupo">
        <h2>Este celular</h2>
        <label className="casilla suelta">
          <input type="checkbox" checked={alerta.sonido} onChange={alerta.alternarSonido} />
          <span>
            Sonar cuando entre un pedido
            <span className="sutil">Con el panel abierto</span>
          </span>
        </label>
        <AvisosPush />
        <InstalarPanel />
      </div>
      <p className="sesion sutil">
        {email}
        <button className="btn-enlace" onClick={() => supabase.auth.signOut()}>
          Salir
        </button>
      </p>
    </section>
  )
}

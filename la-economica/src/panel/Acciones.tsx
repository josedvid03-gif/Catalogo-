import { useState, type ReactNode } from 'react'
import { enlaceWhatsapp, pesos, type MetodoSaldo } from '../lib/reglas'
import { textoSinPago, type TipoAviso } from '../lib/avisos'
import { cobro, debe, nombreCorto, type DatosPanel, type PedidoFila } from './usePanel'

/** Enlace que abre el chat del cliente con el mensaje escrito. */
export function AlWhatsapp({ p, texto, alTocar, clase, children }: { p: PedidoFila; texto: string; alTocar?: () => void; clase: string; children: ReactNode }) {
  return (
    <a className={clase} href={enlaceWhatsapp(p.cliente_celular, texto)} target="_blank" rel="noreferrer" onClick={alTocar}>
      {children}
    </a>
  )
}

export const Escribirle = ({ p }: { p: PedidoFila }) => (
  <AlWhatsapp p={p} texto={`Hola ${nombreCorto(p)}, `} clase="btn-enlace">
    Escribirle
  </AlWhatsapp>
)

/** Un toque: guarda el cambio y, si el mensaje todavía no se ha mandado, abre WhatsApp con él listo. */
function Paso({
  p, panel, cambio, tipo, conAviso, sinAviso, clase = 'btn btn-primario',
}: {
  p: PedidoFila
  panel: DatosPanel
  cambio: Partial<PedidoFila>
  tipo: TipoAviso
  conAviso: string
  sinAviso: string
  clase?: string
}) {
  if (!panel.falta(tipo, p)) {
    return (
      <button className={clase} onClick={() => void panel.pasar(p, cambio, null)}>
        {sinAviso}
      </button>
    )
  }
  // El mensaje se arma como va a quedar el pedido: si ya pagó el saldo, no se le vuelve a pedir.
  return (
    <AlWhatsapp p={p} texto={panel.armar(tipo, { ...p, ...cambio }).texto} clase={clase} alTocar={() => void panel.pasar(p, cambio, tipo)}>
      {conAviso}
    </AlWhatsapp>
  )
}

export function RevisarPago({ p, panel }: { p: PedidoFila; panel: DatosPanel }) {
  return (
    <div className="acciones">
      <Paso p={p} panel={panel} cambio={{ estado: 'confirmado' }} tipo="confirmado" conAviso="Pago OK y avisar" sinAviso="Pago OK" />
      <AlWhatsapp p={p} texto={textoSinPago(p, panel.ajustes.nombre_negocio)} clase="btn-enlace">
        No llegó
      </AlWhatsapp>
    </div>
  )
}

export const Empezar = ({ p, panel, children }: { p: PedidoFila; panel: DatosPanel; children?: ReactNode }) => (
  <div className="acciones">
    <button className="btn btn-primario" onClick={() => void panel.pasar(p, { estado: 'preparando' }, null)}>
      Empezar a hornear
    </button>
    {children}
  </div>
)

export const Salida = ({ p, panel, children }: { p: PedidoFila; panel: DatosPanel; children?: ReactNode }) => (
  <div className="acciones">
    <Paso p={p} panel={panel} cambio={{ estado: 'en_camino' }} tipo="en_camino" conAviso="Ya salió y avisar" sinAviso="Ya salió" />
    {children}
  </div>
)

const METODOS: [MetodoSaldo, string][] = [
  ['efectivo', 'Efectivo'],
  ['nequi', 'Nequi'],
  ['transferencia', 'Transferencia'],
]

/** Cierra la entrega. Si falta cobrar, primero pregunta cómo pagó; esa respuesta ya guarda todo. */
export function Entrega({ p, panel, children }: { p: PedidoFila; panel: DatosPanel; children?: ReactNode }) {
  const [pregunta, setPregunta] = useState(false)
  const saldo = debe(p)
  const gracias = panel.falta('entregado', p)
  const nombre = gracias ? 'Entregada y dar las gracias' : 'Marcar entregada'
  const paso = (metodo: MetodoSaldo | null, texto: string, clase: string) => (
    <Paso
      key={texto} p={p} panel={panel} tipo="entregado" conAviso={texto} sinAviso={texto} clase={clase}
      cambio={{ estado: 'entregado', ...(metodo ? cobro(metodo) : {}) }}
    />
  )
  if (saldo === 0) {
    return (
      <div className="acciones">
        {paso(null, nombre, 'btn btn-primario')}
        {children}
      </div>
    )
  }
  if (!pregunta) {
    return (
      <div className="acciones">
        <button className="btn btn-primario" onClick={() => setPregunta(true)}>
          {nombre}
        </button>
        {children}
      </div>
    )
  }
  return (
    <div className="pregunta" role="group" aria-label="Cómo pagó el saldo">
      <p>¿Cómo pagó los {pesos(saldo)}?</p>
      <div className="acciones">{METODOS.map(([m, t]) => paso(m, t, 'btn btn-secundario'))}</div>
      <div className="acciones">
        {paso(null, 'Todavía no ha pagado', 'btn-enlace')}
        <button className="btn-enlace" onClick={() => setPregunta(false)}>
          Volver
        </button>
      </div>
    </div>
  )
}

/** Mensaje suelto por enviar: recordatorio, gracias, cancelación… */
export function Avisar({ p, panel, tipo, texto, boton, children }: { p: PedidoFila; panel: DatosPanel; tipo: TipoAviso; texto?: string; boton: string; children?: ReactNode }) {
  return (
    <div className="acciones">
      <AlWhatsapp p={p} texto={texto ?? panel.armar(tipo, p).texto} clase="btn btn-primario" alTocar={() => void panel.marcar(p.id, tipo, false)}>
        {boton}
      </AlWhatsapp>
      {children}
    </div>
  )
}

export function CobrarSaldo({ p, panel }: { p: PedidoFila; panel: DatosPanel }) {
  return (
    <label className="ya-cobre">
      <select value="" onChange={(e) => e.target.value && void panel.actualizar(p, cobro(e.target.value as MetodoSaldo))} aria-label="Marcar saldo cobrado">
        <option value="">Ya cobré</option>
        {METODOS.map(([m, t]) => (
          <option key={m} value={m}>
            {t}
          </option>
        ))}
      </select>
    </label>
  )
}

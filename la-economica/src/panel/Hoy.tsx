import { useState, type ReactNode } from 'react'
import { fechaLarga, horaTexto, pesos } from '../lib/reglas'
import { NOMBRE_AVISO, type TipoAviso } from '../lib/avisos'
import { cuandoEs, diaCercano, type GrupoTarea, type TareaHoy } from '../lib/hoy'
import { AvisosPush } from '../components/AvisosPush'
import { Avisar, Empezar, Entrega, RevisarPago, Salida } from './Acciones'
import { Comprobante } from './Comprobante'
import { debe, nombreCorto, type DatosPanel, type PedidoFila } from './usePanel'

type T = TareaHoy<PedidoFila>

const GRUPOS: [GrupoTarea, string][] = [
  ['avisar', 'Por avisar al cliente'],
  ['cocina', 'En la cocina'],
  ['entregas', 'Entregas'],
  ['cerrar', 'De otros días, por cerrar'],
]

const MENSAJE: Record<TipoAviso, [string, string]> = {
  confirmado: ['Confirmarle a', 'Enviar confirmación'],
  recordatorio: ['Recordarle a', 'Enviar recordatorio'],
  en_camino: ['Avisarle que va en camino a', 'Enviar aviso'],
  entregado: ['Darle las gracias a', 'Dar las gracias'],
  cancelado: ['Avisar la cancelación a', 'Enviar aviso'],
}

/** Cierra la frase sin repetir el punto de "a. m.". */
const fin = (s: string) => (s.endsWith('.') ? s : `${s}.`)
const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function Hoy({ panel, abrir }: { panel: DatosPanel; abrir: (p: PedidoFila) => void }) {
  const { porHacer, luego, proxima } = panel.tareas
  const n = porHacer.length
  return (
    <section>
      <p className="ante">{mayuscula(fechaLarga(panel.reloj))}</p>
      <h1>{!panel.cargado ? 'Cargando…' : n === 0 ? 'Todo al día' : `${n} ${n === 1 ? 'cosa' : 'cosas'} por hacer`}</h1>
      <AvisosPush compacto />
      {panel.cargado && n === 0 && (
        <p className="nada">
          {proxima
            ? `La próxima entrega es ${cuandoEs(Date.parse(proxima.entrega), panel.reloj).replace(/^(Hoy|Mañana)/, (x) => x.toLowerCase())}, la de ${nombreCorto(proxima)} para ${proxima.personas} personas.`
            : 'No hay entregas pendientes. Cuando entre un pedido, aparece aquí.'}
        </p>
      )}
      {GRUPOS.map(([grupo, titulo]) => {
        const lista = porHacer.filter((t) => t.grupo === grupo)
        if (!lista.length) return null
        return (
          <div key={grupo} className="grupo">
            <h2>{titulo}</h2>
            <ul className="filas">
              {lista.map((t) => (
                <Tarea key={t.clave} t={t} panel={panel} abrir={abrir} />
              ))}
            </ul>
          </div>
        )
      })}
      {luego.length > 0 && (
        <div className="grupo">
          <h2>En marcha y para mañana</h2>
          <ul className="filas">
            {luego.map((t) => (
              <li key={t.clave}>
                <button className="fila" onClick={() => abrir(t.pedido)}>
                  <span className="fila-titulo">
                    <strong>{enMarcha(t, panel)}</strong>
                  </span>
                  <span className="fila-sub">
                    {t.pedido.personas} personas, entrega {cuandoEs(Date.parse(t.pedido.entrega), panel.reloj).toLowerCase()}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Enviados panel={panel} />
    </section>
  )
}

function enMarcha(t: T, panel: DatosPanel): string {
  const nombre = nombreCorto(t.pedido)
  if (t.tipo === 'empezar') return `Hornear la de ${nombre} ${cuandoEs(t.inicio!, panel.reloj).toLowerCase()}`
  const conductor = t.conductor && panel.conductores.find((c) => c.id === t.pedido.conductor_id)?.nombre.split(' ')[0]
  if (t.tipo === 'entrega') return `${conductor || 'El conductor'} lleva la de ${nombre}`
  return conductor ? `La de ${nombre} sale con ${conductor}` : `La de ${nombre} está en el horno`
}

function Tarea({ t, panel, abrir }: { t: T; panel: DatosPanel; abrir: (p: PedidoFila) => void }) {
  const p = t.pedido
  const nombre = nombreCorto(p)
  const entrega = Date.parse(p.entrega)
  const cuando = cuandoEs(entrega, panel.reloj)
  const lugar = [`${p.personas} personas`, cuando.toLowerCase(), p.barrio].filter(Boolean).join(', ')

  if (t.tipo === 'pago') {
    return (
      <Fila titulo={`Revisar el pago de ${nombre}`} etiqueta="Nuevo" abrir={() => abrir(p)}
        sub={<>{pesos(p.abono ?? p.total)} por {p.metodo_pago === 'nequi' ? 'Nequi' : 'transferencia'}. Entrega {lugar.replace(/^[^,]+, /, '')}</>}>
        <Comprobante p={p} />
        <RevisarPago p={p} panel={panel} />
      </Fila>
    )
  }
  if (t.tipo === 'mensaje') return <Mensaje t={t} panel={panel} abrir={abrir} lugar={lugar} />
  if (t.tipo === 'empezar') {
    const tarde = t.inicio! <= panel.reloj
    const comprar = !tarde && t.compras! <= panel.reloj
    return (
      <Fila titulo={`Hornear la de ${nombre}`} etiqueta={tarde ? `Era a las ${horaTexto(t.inicio!)}` : cuandoCorto(t.inicio!, panel.reloj)} urgente={tarde} abrir={() => abrir(p)}
        sub={[
          fin(`${p.personas} personas${p.lata_precio > 0 ? ` y ${p.lata_nombre ?? 'Finca lata'}` : ''}, entrega ${cuando.toLowerCase()}`),
          !tarde && t.compras! < t.inicio! && (comprar ? 'Ya es hora de comprar.' : fin(`Compras desde las ${horaTexto(t.compras!)}`)),
        ].filter(Boolean).join(' ')}>
        <Empezar p={p} panel={panel} />
      </Fila>
    )
  }
  if (t.tipo === 'salida') {
    return (
      <Fila titulo={`Entregar la de ${nombre}`} etiqueta={horaTexto(entrega)} urgente={entrega < panel.reloj} abrir={() => abrir(p)} sub={<>{p.personas} personas{p.barrio && `, ${p.barrio}`}. En el horno.</>}>
        <Salida p={p} panel={panel} />
      </Fila>
    )
  }
  const cobrar = debe(p) > 0 ? ` Cobrar ${pesos(debe(p))}.` : ''
  if (t.tipo === 'entrega') {
    return (
      <Fila titulo={`La de ${nombre} va en camino`} etiqueta={horaTexto(entrega)} urgente={entrega < panel.reloj} abrir={() => abrir(p)} sub={<>{p.personas} personas{p.barrio && `, ${p.barrio}`}.{cobrar}</>}>
        <Entrega p={p} panel={panel} />
      </Fila>
    )
  }
  return (
    <Fila titulo={`¿Se entregó la de ${nombre}?`} etiqueta={diaCercano(entrega, panel.reloj)} urgente abrir={() => abrir(p)} sub={<>{p.personas} personas{p.barrio && `, ${p.barrio}`}.{cobrar}</>}>
      <Entrega p={p} panel={panel}>
        <button className="btn-enlace" onClick={() => abrir(p)}>
          No se entregó
        </button>
      </Entrega>
    </Fila>
  )
}

/** "9:00 p. m." si es hoy; con el día si no. */
const cuandoCorto = (ms: number, ahora: number) => (diaCercano(ms, ahora) === 'Hoy' ? horaTexto(ms) : cuandoEs(ms, ahora))

function Mensaje({ t, panel, abrir, lugar }: { t: T; panel: DatosPanel; abrir: (p: PedidoFila) => void; lugar: string }) {
  const a = t.aviso!
  const [texto, setTexto] = useState<string | null>(null)
  const [titulo, boton] = MENSAJE[a.tipo]
  const dia = diaCercano(Date.parse(t.pedido.entrega), panel.reloj)
  const etiqueta = a.tipo === 'recordatorio' ? `Llega ${dia.toLowerCase()}` : a.tipo === 'confirmado' ? 'Pago revisado' : NOMBRE_AVISO[a.tipo]
  return (
    <Fila titulo={`${titulo} ${nombreCorto(t.pedido)}`} etiqueta={a.tipo === 'entregado' || a.tipo === 'en_camino' ? '' : etiqueta} abrir={() => abrir(t.pedido)} sub={lugar}>
      <Avisar p={t.pedido} panel={panel} tipo={a.tipo} texto={texto ?? a.texto} boton={boton}>
        <button className="btn-enlace" onClick={() => void panel.marcar(t.pedido.id, a.tipo, true)}>
          Omitir
        </button>
      </Avisar>
      <details className="plegable">
        <summary>Ver o cambiar el mensaje</summary>
        <textarea value={texto ?? a.texto} onChange={(e) => setTexto(e.target.value)} rows={7} aria-label="Mensaje" />
      </details>
    </Fila>
  )
}

/** Una tarea: qué es, cuándo, de quién y su botón. Al tocar el título se abre el pedido completo. */
function Fila({ titulo, etiqueta, urgente, sub, abrir, children }: { titulo: string; etiqueta?: string; urgente?: boolean; sub: ReactNode; abrir: () => void; children: ReactNode }) {
  return (
    <li className="tarea">
      <button className="fila" onClick={abrir}>
        <span className="fila-titulo">
          <strong>{titulo}</strong>
          {etiqueta && <span className={`etiqueta${urgente ? ' urgente' : ''}`}>{etiqueta}</span>}
        </span>
        <span className="fila-sub">{sub}</span>
      </button>
      {children}
    </li>
  )
}

/** Lo enviado en las últimas 24 horas, por si WhatsApp se abrió pero el mensaje no salió. */
function Enviados({ panel }: { panel: DatosPanel }) {
  const lista = panel.enviados
    .filter((e) => Date.parse(e.enviado_at) > panel.reloj - 86_400_000)
    .sort((a, b) => b.enviado_at.localeCompare(a.enviado_at))
    .flatMap((e) => {
      const p = panel.pedidos.find((x) => x.id === e.pedido_id)
      return p ? [{ e, p }] : []
    })
  if (!lista.length) return null
  return (
    <details className="plegable enviados">
      <summary>Mensajes de las últimas 24 horas ({lista.length})</summary>
      <ul className="filas">
        {lista.map(({ e, p }) => (
          <li key={`${e.pedido_id}:${e.tipo}`} className="linea">
            <span>
              {nombreCorto(p)}, N.° {p.numero}
              <span className="fila-sub">
                {NOMBRE_AVISO[e.tipo]}, {e.omitido ? 'omitido' : 'enviado'} {horaTexto(Date.parse(e.enviado_at))}
                {e.enviado_por ? ` por ${e.enviado_por.split('@')[0]}` : ''}
              </span>
            </span>
            <button className="btn-enlace" onClick={() => panel.desmarcar(e.pedido_id, e.tipo)}>
              No salió
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}

import { useEffect, useState, type ReactNode } from 'react'
import { mensajeError, supabase, urlPublica } from '../lib/supabase'
import { AJUSTES_BASE, cop, type Ajustes, type Tamano } from '../lib/reglas'
import { Campo } from '../components/Comunes'

// ---------------------------------------------------------------------------
//  Ajustes: envío, pagos, horarios y precios
// ---------------------------------------------------------------------------

type Texto = keyof Pick<
  Ajustes,
  'nombre_negocio' | 'whatsapp' | 'incluye' | 'lata_nombre' | 'nequi_numero' | 'nequi_titular' | 'banco_nombre' | 'banco_tipo' | 'banco_numero' | 'banco_titular' | 'banco_documento'
>
type Numero = keyof Pick<
  Ajustes,
  | 'envio' | 'anticipacion_horas' | 'hora_desde' | 'hora_hasta' | 'intervalo_min' | 'dias_adelante' | 'vigencia_dias'
  | 'lata_precio' | 'lata_desde' | 'cupo_diario' | 'abono' | 'horas_cocina' | 'horas_compras'
>

interface TamanoFila extends Tamano {
  activo: boolean
}

export function AjustesForm({ alGuardar }: { alGuardar: () => void }) {
  const [a, setA] = useState<Ajustes | null>(null)
  const [tamanos, setTamanos] = useState<TamanoFila[]>([])
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  // Las horas de cocina y compras existen después de volver a correr schema.sql.
  const [conCocina, setConCocina] = useState(false)

  useEffect(() => {
    ;(async () => {
      const [r1, r2] = await Promise.all([
        supabase.from('ajustes').select('*').eq('id', 1).single(),
        supabase.from('tamanos').select('*').order('personas'),
      ])
      if (r1.error || r2.error) return setError(mensajeError(r1.error || r2.error))
      setA({ ...AJUSTES_BASE, ...(r1.data as Ajustes) })
      setConCocina('horas_cocina' in (r1.data as object))
      setTamanos(r2.data as TamanoFila[])
    })()
  }, [])

  if (error && !a) return <p className="caja-error">{error}</p>
  if (!a) return <div className="cargando">Cargando…</div>

  const txt = (k: Texto, etiqueta: string, ayuda?: string) => (
    <Campo etiqueta={etiqueta} ayuda={ayuda}>
      <input value={a[k] ?? ''} onChange={(e) => setA({ ...a, [k]: e.target.value })} />
    </Campo>
  )
  const num = (k: Numero, etiqueta: string, ayuda?: string) => (
    <Campo etiqueta={etiqueta} ayuda={ayuda}>
      <input
        inputMode="numeric"
        value={a[k]}
        onChange={(e) => setA({ ...a, [k]: Number(e.target.value.replace(/\D/g, '')) || 0 })}
      />
    </Campo>
  )

  const subirQr = async (f: File) => {
    setError(null)
    const ext = (f.name.split('.').pop() || 'png').toLowerCase()
    const ruta = `qr-nequi-${Date.now()}.${ext}`
    const { error } = await supabase.storage.from('publico').upload(ruta, f, { contentType: f.type, upsert: true })
    if (error) return setError(mensajeError(error))
    setA({ ...a, nequi_qr: ruta })
  }

  const guardar = async () => {
    setOcupado(true)
    setMensaje(null)
    setError(null)
    try {
      if (a.hora_hasta < a.hora_desde) throw new Error('La última hora de entrega debe ser después de la primera')
      if (conCocina && a.anticipacion_horas < a.horas_compras + a.horas_cocina)
        throw new Error(`La anticipación debe ser de al menos ${a.horas_compras + a.horas_cocina} horas (compras + cocina)`)
      const vacio = (s: string | null) => (s && s.trim() ? s.trim() : null)
      const { error: e1 } = await supabase
        .from('ajustes')
        .update({
          nombre_negocio: a.nombre_negocio.trim() || 'La Mejor Lechonería',
          whatsapp: vacio(a.whatsapp),
          envio: a.envio,
          anticipacion_horas: a.anticipacion_horas,
          hora_desde: a.hora_desde,
          hora_hasta: a.hora_hasta,
          intervalo_min: a.intervalo_min,
          dias_adelante: a.dias_adelante,
          cupo_diario: a.cupo_diario,
          abono: a.abono,
          ...(conCocina ? { horas_cocina: a.horas_cocina, horas_compras: a.horas_compras } : {}),
          vigencia_dias: a.vigencia_dias,
          incluye: a.incluye.trim(),
          lata_nombre: a.lata_nombre.trim() || 'Finca lata',
          lata_precio: a.lata_precio,
          lata_desde: a.lata_desde,
          nequi_numero: vacio(a.nequi_numero),
          nequi_titular: vacio(a.nequi_titular),
          nequi_qr: a.nequi_qr,
          banco_nombre: vacio(a.banco_nombre),
          banco_tipo: vacio(a.banco_tipo),
          banco_numero: vacio(a.banco_numero),
          banco_titular: vacio(a.banco_titular),
          banco_documento: vacio(a.banco_documento),
          updated_at: new Date().toISOString(),
        })
        .eq('id', 1)
      if (e1) throw e1
      const { error: e2 } = await supabase.from('tamanos').upsert(tamanos)
      if (e2) throw e2
      setMensaje('Guardado. Los clientes ya ven los cambios.')
      alGuardar()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setOcupado(false)
    }
  }

  const qr = urlPublica(a.nequi_qr)

  return (
    <section className="admin-seccion">
      <p className="sutil ajustes-intro">Toca una sección para abrirla y guarda al terminar.</p>
      <Grupo titulo="Negocio, envío y abono" resumen={`Envío ${cop(a.envio)}, abono ${a.abono > 0 ? cop(a.abono) : 'no'}`}>
        {txt('nombre_negocio', 'Nombre del negocio', 'Sale en los mensajes, las rutas y los PDF')}
        {txt('whatsapp', 'WhatsApp que recibe los pedidos', 'Ej. 300 123 4567')}
        {num('envio', 'Envío en Bogotá ($)', `Hoy: ${cop(a.envio)}`)}
        {num(
          'abono',
          'Abono para separar el pedido ($)',
          a.abono > 0
            ? `El cliente paga ${cop(a.abono)} (o todo, si quiere) y el resto al recibir. 0 = se paga todo antes.`
            : 'Hoy: el cliente paga todo al pedir. Escribe el valor del abono para separar con abono.',
        )}
        {num('vigencia_dias', 'Días de vigencia de la cotización')}
        {txt('incluye', 'Qué incluye la lechona')}
      </Grupo>

      <Grupo
        titulo="Horarios y cupo"
        resumen={`${a.anticipacion_horas} h antes, ${a.cupo_diario > 0 ? `${a.cupo_diario} por día` : 'sin cupo'}`}
      >
        {conCocina && num('horas_compras', 'Horas de compras', 'Se sale a comprar esto antes de empezar a cocinar')}
        {conCocina && num('horas_cocina', 'Horas de cocina', 'Se empieza a cocinar esto antes de la entrega')}
        {num(
          'anticipacion_horas',
          'Anticipación mínima para pedir (horas)',
          conCocina
            ? `Compras + cocina = ${a.horas_compras + a.horas_cocina} h. Deja un margen: el cliente solo ve horarios desde ${a.anticipacion_horas} h después de pedir.`
            : 'El cliente solo ve horarios desde estas horas después de pedir.',
        )}
        {num('hora_desde', 'Primera hora de entrega (0–23)', 'Ej. 8 = 8:00 a. m.')}
        {num('hora_hasta', 'Última hora de entrega (0–23)', 'Ej. 18 = 6:00 p. m.')}
        <Campo etiqueta="Cada cuánto hay turno">
          <select value={a.intervalo_min} onChange={(e) => setA({ ...a, intervalo_min: Number(e.target.value) })}>
            <option value={30}>Cada 30 minutos</option>
            <option value={60}>Cada hora</option>
            <option value={120}>Cada 2 horas</option>
          </select>
        </Campo>
        {num('dias_adelante', 'Hasta cuántos días adelante se puede pedir')}
        {num(
          'cupo_diario',
          'Máximo de lechonas por día',
          a.cupo_diario > 0
            ? `Cuando un día llega a ${a.cupo_diario}, los clientes lo ven "Agotado". 0 = sin límite.`
            : 'Hoy: sin límite. Escribe cuántas lechonas alcanzan a preparar en un día.',
        )}
      </Grupo>

      <Grupo titulo="Precios" resumen={`${tamanos.filter((t) => t.activo).length} tamaños visibles`}>
        <ul className="tabla-precios">
          {tamanos.map((t, i) => (
            <li key={t.personas}>
              <span>{t.personas} personas</span>
              <input
                inputMode="numeric"
                value={t.precio}
                aria-label={`Precio ${t.personas} personas`}
                onChange={(e) => {
                  const precio = Number(e.target.value.replace(/\D/g, '')) || 0
                  setTamanos((ts) => ts.map((x, j) => (j === i ? { ...x, precio } : x)))
                }}
              />
              <label className="activo">
                <input
                  type="checkbox"
                  checked={t.activo}
                  onChange={(e) => setTamanos((ts) => ts.map((x, j) => (j === i ? { ...x, activo: e.target.checked } : x)))}
                />
                Visible
              </label>
            </li>
          ))}
        </ul>
        {txt('lata_nombre', 'Nombre del cobro aparte')}
        {num('lata_precio', 'Valor del cobro aparte ($)')}
        {num('lata_desde', 'Se cobra desde (personas)')}
      </Grupo>

      <Grupo titulo="Nequi" resumen={a.nequi_numero || 'sin número'}>
        {txt('nequi_numero', 'Número Nequi')}
        {txt('nequi_titular', 'Titular', 'Como aparece en Nequi')}
        <Campo etiqueta="Código QR">
          <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && subirQr(e.target.files[0])} />
        </Campo>
        {qr && (
          <div className="qr-admin">
            <img src={qr} alt="QR de Nequi" />
            <button className="btn-enlace" onClick={() => setA({ ...a, nequi_qr: null })}>
              Quitar QR
            </button>
          </div>
        )}
      </Grupo>

      <Grupo titulo="Transferencia bancaria" resumen={a.banco_nombre || 'sin cuenta'}>
        {txt('banco_nombre', 'Banco', 'Ej. Bancolombia')}
        {txt('banco_tipo', 'Tipo de cuenta', 'Ahorros o Corriente')}
        {txt('banco_numero', 'Número de cuenta')}
        {txt('banco_titular', 'Titular')}
        {txt('banco_documento', 'Documento del titular (opcional)', 'Ej. CC 1.234.567')}
      </Grupo>

      {error && <p className="caja-error">{error}</p>}
      {mensaje && <p className="ok">{mensaje}</p>}
      <button className="btn btn-primario btn-bloque guardar" onClick={guardar} disabled={ocupado}>
        {ocupado ? 'Guardando…' : 'Guardar cambios'}
      </button>
    </section>
  )
}

/** Sección plegable de Ajustes: el título y un resumen de cómo está hoy. */
function Grupo({ titulo, resumen, children }: { titulo: string; resumen: string; children: ReactNode }) {
  return (
    <details className="tarjeta grupo-ajustes">
      <summary>
        <span className="grupo-titulo">{titulo}</span>
        <span className="grupo-resumen">{resumen}</span>
      </summary>
      <div className="grupo-cuerpo">{children}</div>
    </details>
  )
}

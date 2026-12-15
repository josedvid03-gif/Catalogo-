/**
 * Avisos push de pedidos nuevos (función de Vercel: POST /api/avisar-pedido).
 *
 * - { pedido: id }: la página del cliente la llama apenas se crea el pedido. Se
 *   pide a Supabase aviso_push(id) —responde una sola vez y en los primeros 10
 *   minutos— y se avisa a cada celular del equipo que activó los avisos.
 * - { prueba: true } con la sesión del panel (Authorization): aviso de prueba,
 *   solo para el equipo (push_prueba()).
 *
 * Variables en Vercel: VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (las mismas
 * de la página) y VAPID_PRIVATE_KEY (la llave privada que se genera en el panel,
 * Ajustes → Avisos). La pública está en ajustes.vapid_publica.
 */
import webpush from 'web-push'

interface Suscripcion {
  endpoint: string
  p256dh: string
  auth: string
}

interface DatosAviso {
  vapid_publica: string | null
  numero?: number
  cliente?: string
  personas?: number
  lata?: boolean
  entrega?: string
  barrio?: string | null
  total?: number
  abono?: number
  suscripciones: Suscripcion[]
}

interface Peticion {
  method?: string
  body?: unknown
  headers?: Record<string, string | string[] | undefined>
}

interface Respuesta {
  status: (codigo: number) => Respuesta
  json: (cuerpo: unknown) => void
}

const cop = (n: number) => '$ ' + n.toLocaleString('es-CO')

export function textoAviso(d: DatosAviso): { titulo: string; cuerpo: string } {
  const entrega = new Date(d.entrega ?? Date.now()).toLocaleString('es-CO', {
    timeZone: 'America/Bogota',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
  const total = d.total ?? 0
  const abono = d.abono ?? total
  const pago = abono < total ? `abono ${cop(abono)}` : `pagó ${cop(total)}`
  return {
    titulo: `🐷 Pedido nuevo N.° ${d.numero}`,
    cuerpo: `${d.cliente} · ${d.personas} personas${d.lata ? ' + lata' : ''} · entrega ${entrega}${d.barrio ? ` · ${d.barrio}` : ''} · ${pago}. Revisa el comprobante.`,
  }
}

export default async function handler(req: Peticion, res: Respuesta) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Solo POST' })
  let cuerpo: { pedido?: unknown; prueba?: unknown }
  try {
    cuerpo = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body ?? {}) as typeof cuerpo
  } catch {
    return res.status(400).json({ error: 'Cuerpo no válido' })
  }
  const prueba = cuerpo.prueba === true
  const id = cuerpo.pedido
  if (!prueba && (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id))) return res.status(400).json({ error: 'Pedido no válido' })

  const url = process.env.VITE_SUPABASE_URL
  const anon = process.env.VITE_SUPABASE_ANON_KEY
  const privada = process.env.VAPID_PRIVATE_KEY?.trim()
  if (!url || !anon) return res.status(503).json({ error: 'Faltan las variables de Supabase en Vercel' })
  if (!privada) return res.status(503).json({ error: 'Falta la variable VAPID_PRIVATE_KEY en Vercel (y luego Redeploy)' })

  // La prueba va con la sesión de quien la pide: push_prueba() solo responde al equipo.
  const sesion = String(req.headers?.authorization ?? '').replace(/^Bearer\s+/i, '')
  if (prueba && !sesion) return res.status(401).json({ error: 'Inicia sesión en el panel' })
  const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/${prueba ? 'push_prueba' : 'aviso_push'}`, {
    method: 'POST',
    headers: { apikey: anon, Authorization: `Bearer ${prueba ? sesion : anon}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(prueba ? {} : { p_pedido: id }),
  })
  if (!r.ok) return res.status(502).json({ error: `Supabase respondió ${r.status}. ¿Volviste a correr schema.sql?` })
  const d = (await r.json().catch(() => null)) as DatosAviso | null
  if (!d) return res.status(prueba ? 403 : 200).json(prueba ? { error: 'Solo el equipo puede probar' } : { enviados: 0 })
  if (!d.vapid_publica) return res.status(503).json({ error: 'Faltan las llaves de los avisos: genéralas en el panel, Ajustes' })

  try {
    webpush.setVapidDetails('https://la-economica.vercel.app', d.vapid_publica, privada)
  } catch {
    return res.status(503).json({ error: 'La llave VAPID_PRIVATE_KEY de Vercel no es válida' })
  }
  const { titulo, cuerpo: texto } = prueba
    ? { titulo: '🐷 Prueba de aviso', cuerpo: 'Los avisos de pedidos nuevos funcionan en este celular.' }
    : textoAviso(d)
  const carga = JSON.stringify({ titulo, cuerpo: texto, tag: prueba ? 'prueba' : `pedido-${d.numero}`, url: '/admin' })
  const resultados = await Promise.allSettled(
    d.suscripciones.map((s) =>
      webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, carga, {
        TTL: 60 * 60 * 6,
        urgency: 'high',
      }),
    ),
  )
  const enviados = resultados.filter((x) => x.status === 'fulfilled').length
  const errores = resultados
    .filter((x): x is PromiseRejectedResult => x.status === 'rejected')
    .map((x) => (x.reason as { statusCode?: number })?.statusCode ?? 0)
  // 403 de Apple/Google: la llave privada de Vercel no corresponde a la pública guardada.
  const llaveMala = errores.includes(403) && enviados === 0
  return res.status(200).json({ enviados, fallidos: errores.length, llaveMala })
}

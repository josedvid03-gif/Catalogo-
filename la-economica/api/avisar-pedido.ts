/**
 * Aviso push de pedido nuevo (función de Vercel: POST /api/avisar-pedido).
 *
 * La página del cliente la llama apenas se crea el pedido, con su id. Aquí se
 * pide a Supabase aviso_push(id) —que solo responde una vez y en los primeros
 * 10 minutos— y se manda la notificación a cada celular del equipo que activó
 * los avisos en el panel.
 *
 * Variables en Vercel: VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (las mismas
 * de la página) y VAPID_PRIVATE_KEY (la llave privada de los avisos).
 */
import webpush from 'web-push'

/** Llave pública (la misma de src/lib/push-clave.ts; una prueba revisa que coincidan). */
export const VAPID_PUBLICA = 'BNuNqu3wdzfFaReYVqF9OsuzwFU7Qh0YwxZjxd2aAsHOKRpo9TaL4hQKLxV243KeSuj3vn64NCki7RO5w6X4Mag'

interface Suscripcion {
  endpoint: string
  p256dh: string
  auth: string
}

interface DatosAviso {
  numero: number
  cliente: string
  personas: number
  lata: boolean
  entrega: string
  barrio: string | null
  total: number
  abono: number
  suscripciones: Suscripcion[]
}

interface Peticion {
  method?: string
  body?: unknown
}

interface Respuesta {
  status: (codigo: number) => Respuesta
  json: (cuerpo: unknown) => void
}

const cop = (n: number) => '$ ' + n.toLocaleString('es-CO')

export function textoAviso(d: DatosAviso): { titulo: string; cuerpo: string } {
  const entrega = new Date(d.entrega).toLocaleString('es-CO', {
    timeZone: 'America/Bogota',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
  const pago = d.abono < d.total ? `abono ${cop(d.abono)}` : `pagó ${cop(d.total)}`
  return {
    titulo: `🐷 Pedido nuevo N.° ${d.numero}`,
    cuerpo: `${d.cliente} · ${d.personas} personas${d.lata ? ' + lata' : ''} · entrega ${entrega}${d.barrio ? ` · ${d.barrio}` : ''} · ${pago}. Revisa el comprobante.`,
  }
}

export default async function handler(req: Peticion, res: Respuesta) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Solo POST' })
  const cuerpo = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body ?? {}) as { pedido?: unknown }
  const id = cuerpo.pedido
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'Pedido no válido' })

  const url = process.env.VITE_SUPABASE_URL
  const anon = process.env.VITE_SUPABASE_ANON_KEY
  const privada = process.env.VAPID_PRIVATE_KEY
  if (!url || !anon || !privada) return res.status(503).json({ error: 'Faltan variables de entorno en Vercel' })

  const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/aviso_push`, {
    method: 'POST',
    headers: { apikey: anon, Authorization: `Bearer ${anon}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_pedido: id }),
  })
  if (!r.ok) return res.status(502).json({ error: `Supabase respondió ${r.status}` })
  const d = (await r.json()) as DatosAviso | null
  if (!d) return res.status(200).json({ enviados: 0 }) // ya avisado, viejo o inexistente

  webpush.setVapidDetails('https://la-economica.vercel.app', VAPID_PUBLICA, privada)
  const { titulo, cuerpo: texto } = textoAviso(d)
  const carga = JSON.stringify({ titulo, cuerpo: texto, tag: `pedido-${d.numero}`, url: '/admin' })
  const resultados = await Promise.allSettled(
    d.suscripciones.map((s) =>
      webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, carga, {
        TTL: 60 * 60 * 6,
        urgency: 'high',
      }),
    ),
  )
  const enviados = resultados.filter((x) => x.status === 'fulfilled').length
  return res.status(200).json({ enviados, fallidos: resultados.length - enviados })
}

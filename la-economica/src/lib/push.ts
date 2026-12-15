/**
 * Avisos push de pedidos nuevos en los celulares del equipo.
 * Funcionan aunque el panel esté cerrado o el celular bloqueado.
 * En iPhone solo con el panel instalado (Compartir → Agregar a inicio).
 */
import { supabase } from './supabase'

export type EstadoPush = 'cargando' | 'no-soportado' | 'instalar' | 'bloqueado' | 'apagado' | 'activo'

/** Llave pública guardada en Ajustes (null si aún no se generan las llaves). */
export async function llavePublica(): Promise<string | null> {
  const { data, error } = await supabase.from('ajustes').select('vapid_publica').eq('id', 1).single()
  if (error) return null
  return (data as { vapid_publica?: string | null }).vapid_publica ?? null
}


const CLAVE = 'le-push-activo'
const SW = '/sw-panel.js'

const esIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
const instalado = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

export function pushActivo(): boolean {
  try {
    return localStorage.getItem(CLAVE) === 'si'
  } catch {
    return false
  }
}

function marcar(activo: boolean) {
  try {
    if (activo) localStorage.setItem(CLAVE, 'si')
    else localStorage.removeItem(CLAVE)
  } catch {
    // nada
  }
}

function llaveBytes(base64: string): Uint8Array<ArrayBuffer> {
  const relleno = '='.repeat((4 - (base64.length % 4)) % 4)
  const b = atob((base64 + relleno).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(b.length))
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i)
  return out
}

const b64u = (b: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

const soportado = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function registro() {
  return navigator.serviceWorker.register(SW, { scope: '/admin' })
}

async function guardar(sub: PushSubscription) {
  const j = sub.toJSON()
  const { data } = await supabase.auth.getSession()
  const { error } = await supabase.from('push_suscripciones').upsert({
    endpoint: sub.endpoint,
    p256dh: j.keys?.p256dh ?? '',
    auth: j.keys?.auth ?? '',
    correo: data.session?.user.email ?? null,
    aparato: esIphone() ? 'iPhone' : /android/i.test(navigator.userAgent) ? 'Android' : 'Computador',
  })
  if (error) throw error
}

/** Cómo están los avisos en este aparato (y renueva la suscripción si ya estaba activa). */
export async function estadoPush(): Promise<EstadoPush> {
  if (!soportado()) return esIphone() && !instalado() ? 'instalar' : 'no-soportado'
  if (Notification.permission === 'denied') return 'bloqueado'
  if (Notification.permission !== 'granted') return 'apagado'
  try {
    const reg = await registro()
    const sub = await reg.pushManager.getSubscription()
    if (!sub) {
      marcar(false)
      return 'apagado'
    }
    // Si las llaves cambiaron en Ajustes, esta suscripción ya no sirve: hay que activar de nuevo.
    const publica = await llavePublica()
    const usada = sub.options.applicationServerKey
    if (!publica || (usada && b64u(usada) !== publica)) {
      await sub.unsubscribe().catch(() => false)
      marcar(false)
      return 'apagado'
    }
    await guardar(sub)
    marcar(true)
    return 'activo'
  } catch {
    return pushActivo() ? 'activo' : 'apagado'
  }
}

/** Registra el service worker apenas se abre el panel, para que al tocar «Activar» no haya que esperar nada. */
export function prepararPush() {
  if (soportado()) registro().catch(() => {})
}

/**
 * Pide permiso y suscribe este aparato. Debe llamarse al tocar un botón y con la
 * llave pública ya cargada: en iPhone, si antes de pedir el permiso se espera
 * algo de internet, Safari ya no muestra la pregunta.
 */
export async function activarPush(publica: string | null): Promise<EstadoPush> {
  if (!soportado()) return esIphone() && !instalado() ? 'instalar' : 'no-soportado'
  if (!publica) throw new Error('Primero hay que configurar los avisos en Ajustes (una sola vez).')
  const permiso = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
  if (permiso === 'denied') return 'bloqueado'
  if (permiso !== 'granted') return 'apagado'
  const reg = (await navigator.serviceWorker.getRegistration('/admin')) ?? (await registro())
  const vieja = await reg.pushManager.getSubscription()
  const usada = vieja?.options.applicationServerKey
  if (vieja && usada && b64u(usada) !== publica) await vieja.unsubscribe().catch(() => false)
  const sub =
    vieja && (!usada || b64u(usada) === publica)
      ? vieja
      : await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: llaveBytes(publica) })
  await guardar(sub)
  marcar(true)
  return 'activo'
}

export async function desactivarPush(): Promise<EstadoPush> {
  try {
    const reg = await registro()
    const sub = await reg.pushManager.getSubscription()
    if (sub) {
      await supabase.from('push_suscripciones').delete().eq('endpoint', sub.endpoint)
      await sub.unsubscribe()
    }
  } finally {
    marcar(false)
  }
  return 'apagado'
}

/** Pide al servidor un aviso de prueba para todos los celulares activos (así se prueba todo el camino). */
export async function probarPush(): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const r = await fetch('/api/avisar-pedido', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
    body: JSON.stringify({ prueba: true }),
  })
  const j = (await r.json().catch(() => ({}))) as { error?: string; enviados?: number; fallidos?: number; llaveMala?: boolean }
  if (!r.ok) throw new Error(j.error ?? `El servidor respondió ${r.status}`)
  if (j.llaveMala) throw new Error('La llave VAPID_PRIVATE_KEY de Vercel no es la de estas llaves. Vuelve a pegarla y haz Redeploy.')
  if (!j.enviados) throw new Error('No llegó a ningún celular. Desactiva y vuelve a activar los avisos aquí.')
  return `Enviado a ${j.enviados} ${j.enviados === 1 ? 'celular' : 'celulares'}${j.fallidos ? ` (${j.fallidos} ya no reciben: se pueden ignorar)` : ''}.`
}

/**
 * Crea las llaves de los avisos en este navegador: guarda la pública en Ajustes
 * y devuelve la privada para pegarla en Vercel (VAPID_PRIVATE_KEY). La privada
 * no se guarda en ningún otro lado. Los celulares activados con llaves viejas
 * se borran: hay que volver a activarlos.
 */
export async function generarLlaves(): Promise<{ privada: string; publica: string }> {
  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const publica = b64u(await crypto.subtle.exportKey('raw', par.publicKey))
  const jwk = await crypto.subtle.exportKey('jwk', par.privateKey)
  if (!jwk.d) throw new Error('No se pudo crear la llave privada')
  const { error } = await supabase.from('ajustes').update({ vapid_publica: publica }).eq('id', 1)
  if (error) throw error
  await supabase.from('push_suscripciones').delete().neq('endpoint', '')
  marcar(false)
  return { privada: jwk.d, publica }
}

/** Lo llama la página del cliente al crear el pedido: el servidor avisa al equipo. */
export function avisarPedidoNuevo(id: string) {
  try {
    void fetch('/api/avisar-pedido', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pedido: id }),
    }).catch(() => {})
  } catch {
    // Si falla, el panel igual avisa cuando está abierto.
  }
}

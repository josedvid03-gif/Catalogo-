/**
 * Avisos push de pedidos nuevos en los celulares del equipo.
 * Funcionan aunque el panel esté cerrado o el celular bloqueado.
 * En iPhone solo con el panel instalado (Compartir → Agregar a inicio).
 */
import { supabase } from './supabase'
import { VAPID_PUBLICA } from './push-clave'

export type EstadoPush = 'cargando' | 'no-soportado' | 'instalar' | 'bloqueado' | 'apagado' | 'activo'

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
    await guardar(sub)
    marcar(true)
    return 'activo'
  } catch {
    return pushActivo() ? 'activo' : 'apagado'
  }
}

/** Pide permiso y suscribe este aparato. Debe llamarse al tocar un botón. */
export async function activarPush(): Promise<EstadoPush> {
  if (!soportado()) return esIphone() && !instalado() ? 'instalar' : 'no-soportado'
  const permiso = await Notification.requestPermission()
  if (permiso === 'denied') return 'bloqueado'
  if (permiso !== 'granted') return 'apagado'
  const reg = await registro()
  await navigator.serviceWorker.ready
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: llaveBytes(VAPID_PUBLICA) }))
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

/** Muestra un aviso de prueba en este aparato. */
export async function probarPush() {
  const reg = await registro()
  await navigator.serviceWorker.ready
  await reg.showNotification('🐷 Prueba de aviso', {
    body: 'Así te llegan los pedidos nuevos, aunque el celular esté bloqueado.',
    icon: '/icons/panel-192.png',
    tag: 'prueba',
  })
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

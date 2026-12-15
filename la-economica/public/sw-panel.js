/*
 * Service worker del panel (/admin): solo muestra los avisos push de pedidos
 * nuevos y abre el panel al tocarlos. No guarda nada en caché.
 */
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('push', (e) => {
  let d = {}
  try {
    d = e.data ? e.data.json() : {}
  } catch {
    d = { cuerpo: e.data ? e.data.text() : '' }
  }
  e.waitUntil(
    self.registration.showNotification(d.titulo || '🐷 Pedido nuevo', {
      body: d.cuerpo || 'Entró un pedido nuevo. Ábrelo en el panel.',
      icon: '/icons/panel-192.png',
      badge: '/icons/panel-192.png',
      tag: d.tag || 'pedido',
      renotify: true,
      data: { url: d.url || '/admin' },
    }),
  )
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = (e.notification.data && e.notification.data.url) || '/admin'
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      for (const v of ventanas) if (v.url.includes('/admin') && 'focus' in v) return v.focus()
      return self.clients.openWindow(url)
    }),
  )
})

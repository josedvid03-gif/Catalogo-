// Pruebas de los mensajes a clientes: `npm test`
import assert from 'node:assert/strict'
import { agruparAvisos, avisosPendientes, textoAviso, textoSalida, type PedidoAviso } from './avisos.ts'

let n = 0
function prueba(nombre: string, f: () => void) {
  f()
  n++
  console.log('ok -', nombre)
}

const ahora = Date.parse('2026-12-15T10:00:00-05:00')
const base: PedidoAviso = {
  id: 'p1', numero: 1001, created_at: '2026-12-15T09:00:00-05:00', cliente_nombre: 'Ana María Pérez',
  cliente_celular: '3001234567', direccion: 'Calle 80 # 20-15', barrio: 'Kennedy',
  entrega: '2026-12-18T12:00:00-05:00', personas: 50, total: 440000, estado: 'nuevo',
}
const p = (c: Partial<PedidoAviso>): PedidoAviso => ({ ...base, ...c })
const tipos = (l: ReturnType<typeof avisosPendientes>) => l.map((a) => `${a.pedido.id}:${a.tipo}`)

prueba('pedido nuevo: sin mensaje hasta revisar el pago', () => {
  assert.deepEqual(avisosPendientes([p({})], [], ahora, 'X'), [])
})

prueba('el conductor se presenta, recuerda el saldo y deja el enlace', () => {
  const c = 'b'.repeat(32)
  const t = textoSalida('Juan Pérez', { ...base, saldo: 390000, codigo: c }, 'La Mejor Lechonería', 'https://x.co')
  assert.match(t, /^Hola Ana, soy Juan de La Mejor Lechonería\. ¡Ya voy en camino/)
  assert.ok(t.includes('Calle 80 # 20-15, Kennedy') && t.includes('$ 390.000'))
  assert.ok(t.endsWith(`https://x.co/seguimiento/${c}`))
  const pago = textoSalida('Juan', { ...base, saldo: 0 }, 'X', 'https://x.co')
  assert.ok(!pago.includes('saldo') && !pago.includes('/seguimiento/'), 'pagó todo y sin código')
})

prueba('solo el mensaje del estado actual (no los viejos)', () => {
  assert.deepEqual(tipos(avisosPendientes([p({ estado: 'en_camino' })], [], ahora, 'X')), ['p1:en_camino'])
  assert.deepEqual(tipos(avisosPendientes([p({ estado: 'preparando' })], [], ahora, 'X')), ['p1:confirmado'])
})

prueba('lo ya enviado u omitido no vuelve a salir', () => {
  assert.deepEqual(avisosPendientes([p({ estado: 'confirmado' })], [{ pedido_id: 'p1', tipo: 'confirmado' }], ahora, 'X'), [])
})

prueba('el pago confirmado dice el valor y la dirección', () => {
  const t = textoAviso('confirmado', p({ estado: 'confirmado' }), 'X')
  assert.ok(t.startsWith('¡Hola Ana! 👋 Somos X, por tu pedido N.° 1001.'))
  assert.ok(t.includes('$ 440.000') && t.includes('Calle 80 # 20-15, Kennedy'))
})

prueba('recordatorio el día antes, solo si pidió con más de un día', () => {
  const conf = p({ estado: 'confirmado', created_at: '2026-12-10T10:00:00-05:00', entrega: '2026-12-16T09:00:00-05:00' })
  assert.deepEqual(tipos(avisosPendientes([conf], [{ pedido_id: 'p1', tipo: 'confirmado' }], ahora, 'X')), ['p1:recordatorio'])
  // pidió ayer para mañana: con la confirmación basta
  const corto = p({ estado: 'confirmado', created_at: '2026-12-15T08:00:00-05:00', entrega: '2026-12-16T09:00:00-05:00' })
  assert.deepEqual(avisosPendientes([corto], [{ pedido_id: 'p1', tipo: 'confirmado' }], ahora, 'X'), [])
  // faltan 3 días: todavía no
  const lejos = p({ estado: 'confirmado', created_at: '2026-12-01T10:00:00-05:00' })
  assert.deepEqual(avisosPendientes([lejos], [{ pedido_id: 'p1', tipo: 'confirmado' }], ahora, 'X'), [])
})

prueba('van por hora de entrega', () => {
  const l = avisosPendientes(
    [
      p({ id: 'a', estado: 'en_camino', entrega: '2026-12-15T11:00:00-05:00' }),
      p({ id: 'b', estado: 'confirmado', entrega: '2026-12-15T15:00:00-05:00' }),
      p({ id: 'c', estado: 'confirmado', entrega: '2026-12-20T12:00:00-05:00' }),
    ],
    [],
    ahora,
    'X',
  )
  assert.deepEqual(tipos(l), ['a:en_camino', 'b:confirmado', 'c:confirmado'])
})

prueba('pedidos cerrados hace más de 3 días ya no generan mensajes', () => {
  const viejo = p({ estado: 'entregado', entrega: '2026-12-10T12:00:00-05:00' })
  assert.deepEqual(avisosPendientes([viejo], [], ahora, 'X'), [])
})

prueba('el enlace de seguimiento va en los mensajes que lo necesitan', () => {
  const c = 'b'.repeat(32)
  const conCodigo = p({ codigo: c, estado: 'confirmado' })
  const t = textoAviso('confirmado', conCodigo, 'X', 'https://la-economica.vercel.app')
  assert.ok(t.endsWith(`Mira cómo va tu pedido aquí: https://la-economica.vercel.app/seguimiento/${c}`))
  assert.ok(!textoAviso('entregado', conCodigo, 'X', 'https://x.co').includes('/seguimiento/'))
  assert.ok(!textoAviso('confirmado', p({ estado: 'confirmado' }), 'X', 'https://x.co').includes('/seguimiento/'), 'sin código, sin enlace')
  const l = avisosPendientes([conCodigo], [], ahora, 'X', 'https://x.co')
  assert.ok(l[0].texto.includes(`/seguimiento/${c}`))
})

prueba('con abono, los mensajes recuerdan el saldo por cobrar', () => {
  const conAbono = p({ estado: 'confirmado', abono: 50000 })
  assert.match(textoAviso('confirmado', conAbono, 'X'), /Confirmamos tu abono de \$ 50\.000.*El saldo de \$ 390\.000 lo pagas al recibir/)
  assert.match(textoAviso('en_camino', conAbono, 'X'), /saldo de \$ 390\.000/)
  assert.match(textoAviso('recordatorio', conAbono, 'X'), /saldo de \$ 390\.000/)
  const cobrado = p({ estado: 'en_camino', abono: 50000, saldo_pagado_at: '2026-12-18T12:00:00-05:00' })
  assert.doesNotMatch(textoAviso('en_camino', cobrado, 'X'), /saldo/)
  assert.match(textoAviso('confirmado', p({ estado: 'confirmado' }), 'X'), /Confirmamos tu pago de \$ 440\.000/)
})

prueba('agrupa: entregas de hoy y mañana primero, el resto después', () => {
  const a = (numero: number, entrega: string) => ({ pedido: p({ id: String(numero), numero, entrega }), tipo: 'confirmado' as const, texto: '' })
  const g = agruparAvisos(
    [a(1, '2026-12-18T10:00:00-05:00'), a(2, '2026-12-16T20:30:00-05:00'), a(3, '2026-12-15T15:00:00-05:00'), a(4, '2026-12-17T08:00:00-05:00')],
    ahora,
  )
  assert.deepEqual(g.pronto.map((x) => x.pedido.numero), [3, 2]) // 8:30 p. m. del 16 en Bogotá sigue siendo mañana
  assert.deepEqual(g.despues.map((x) => x.pedido.numero), [4, 1])
})

prueba('gracias: pide la opinión, el Instagram y deja el enlace para volver a pedir', () => {
  const t = textoAviso('entregado', p({ estado: 'entregado' }), 'X', 'https://x.co')
  assert.ok(t.includes('qué tal les pareció'))
  assert.ok(t.includes('@lamejor_lechoneria_bogota'))
  assert.ok(t.endsWith('pide aquí: https://x.co/'))
  assert.ok(!textoAviso('entregado', p({ estado: 'entregado' }), 'X').includes('pide aquí'))
})

console.log(`\n${n} pruebas de mensajes pasaron`)

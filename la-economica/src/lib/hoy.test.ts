// Pruebas de la pantalla Hoy del panel: `npm test`
import assert from 'node:assert/strict'
import { cuandoEs, tareasDeHoy, type PedidoHoy } from './hoy.ts'

let n = 0
function prueba(nombre: string, f: () => void) {
  f()
  n++
  console.log('ok -', nombre)
}

const ahora = Date.parse('2026-12-15T10:00:00-05:00')
const base: PedidoHoy = {
  id: 'p', numero: 1001, created_at: '2026-12-10T09:00:00-05:00', cliente_nombre: 'Ana Pérez', cliente_celular: '3001234567',
  direccion: 'Calle 80 # 20-15', barrio: 'Kennedy', entrega: '2026-12-15T15:00:00-05:00', personas: 50, total: 440000, abono: 50000, estado: 'nuevo',
}
const p = (c: Partial<PedidoHoy>): PedidoHoy => ({ ...base, ...c })
const enviado = (pedido_id: string, tipo: 'confirmado' | 'recordatorio' | 'en_camino' | 'entregado', hace = 48, omitido = false) => ({
  pedido_id, tipo, omitido, enviado_at: new Date(ahora - hace * 3600e3).toISOString(),
})
const o = { negocio: 'X', horasCocina: 14, horasCompras: 2 }
const ver = (ps: PedidoHoy[], es: ReturnType<typeof enviado>[] = [], cuando = ahora) => {
  const t = tareasDeHoy(ps, es, cuando, o)
  const f = (l: typeof t.porHacer) => l.map((x) => `${x.pedido.id}:${x.tipo}${x.aviso ? `:${x.aviso.tipo}` : ''}`)
  return { hacer: f(t.porHacer), luego: f(t.luego), t }
}

prueba('pedido nuevo: una sola tarea, revisar el pago', () => {
  assert.deepEqual(ver([p({})]).hacer, ['p:pago'])
})

prueba('confirmado sin avisar: avisar y, si toca hoy, hornear', () => {
  const m = p({ estado: 'confirmado', entrega: '2026-12-16T11:00:00-05:00' }) // hornear hoy 9 p. m., compras 7 p. m.
  const r = ver([m])
  assert.deepEqual(r.hacer, ['p:mensaje:confirmado', 'p:empezar'], 'el recordatorio no se junta con la confirmación')
  assert.equal(new Date(r.t.porHacer[1].compras!).toISOString(), '2026-12-16T00:00:00.000Z')
})

prueba('el recordatorio no sale si la confirmación se mandó hace poco; si fue hace días, sí', () => {
  const m = p({ estado: 'confirmado', entrega: '2026-12-16T11:00:00-05:00' })
  assert.deepEqual(ver([m], [enviado('p', 'confirmado', 2)]).hacer, ['p:empezar'])
  assert.deepEqual(ver([m], [enviado('p', 'confirmado', 48)]).hacer, ['p:mensaje:recordatorio', 'p:empezar'])
  assert.deepEqual(ver([m], [enviado('p', 'confirmado', 2, true)]).hacer, ['p:mensaje:recordatorio', 'p:empezar'], 'omitida no es enviada')
})

prueba('lo de mañana se ve pero no cuenta; más lejos no sale', () => {
  const m = p({ id: 'm', estado: 'confirmado', entrega: '2026-12-17T15:00:00-05:00' }) // compras el 16
  const l = p({ id: 'l', estado: 'confirmado', entrega: '2026-12-20T15:00:00-05:00' })
  const es = [enviado('m', 'confirmado'), enviado('l', 'confirmado')]
  const r = ver([m, l], es)
  assert.deepEqual(r.hacer, [])
  assert.deepEqual(r.luego, ['m:empezar'])
  assert.equal(r.t.proxima?.id, 'm')
})

prueba('en el horno para hoy: ya salió; para mañana: espera', () => {
  const es = [enviado('a', 'confirmado'), enviado('a', 'recordatorio', 20), enviado('b', 'confirmado', 3)]
  const r = ver([p({ id: 'a', estado: 'preparando' }), p({ id: 'b', estado: 'preparando', entrega: '2026-12-16T11:00:00-05:00' })], es)
  assert.deepEqual(r.hacer, ['a:salida'])
  assert.deepEqual(r.luego, ['b:salida'])
})

prueba('con conductor, él avisa y marca: no se pide dos veces', () => {
  const es = [enviado('a', 'confirmado'), enviado('a', 'recordatorio', 20), enviado('b', 'en_camino')]
  const ps = [p({ id: 'a', estado: 'preparando', conductor_id: 'c' }), p({ id: 'b', estado: 'en_camino', conductor_id: 'c' })]
  const r = ver(ps, es)
  assert.deepEqual(r.hacer, [])
  assert.deepEqual(r.luego, ['a:salida', 'b:entrega'])
  // Pasó más de una hora de la entrega y no marcó nada: vuelve a la lista.
  assert.deepEqual(ver(ps, es, Date.parse('2026-12-15T16:30:00-05:00')).hacer, ['a:salida', 'b:entrega'])
})

prueba('un pedido de otro día sin cerrar da una sola tarea, sin mensajes', () => {
  for (const estado of ['nuevo', 'confirmado', 'preparando', 'en_camino'] as const) {
    assert.deepEqual(ver([p({ estado, entrega: '2026-12-14T15:00:00-05:00' })]).hacer, ['p:cerrar'], estado)
  }
})

prueba('entregado: solo dar las gracias; ya enviado, nada', () => {
  assert.deepEqual(ver([p({ estado: 'entregado' })]).hacer, ['p:mensaje:entregado'])
  assert.deepEqual(ver([p({ estado: 'entregado' })], [enviado('p', 'entregado', 0)]).hacer, [])
})

prueba('orden: pagos, mensajes, cocina, entregas y por cerrar', () => {
  const r = ver(
    [
      p({ id: 'z', estado: 'en_camino', entrega: '2026-12-13T15:00:00-05:00' }),
      p({ id: 'e', estado: 'en_camino' }),
      p({ id: 'c', estado: 'confirmado', entrega: '2026-12-16T09:00:00-05:00' }),
      p({ id: 'n', entrega: '2026-12-20T15:00:00-05:00' }),
    ],
    [enviado('e', 'en_camino')],
  )
  assert.deepEqual(r.hacer, ['n:pago', 'c:mensaje:confirmado', 'c:empezar', 'e:entrega', 'z:cerrar'])
})

prueba('cuándo, en palabras', () => {
  assert.match(cuandoEs(Date.parse('2026-12-15T18:00:00-05:00'), ahora), /^Hoy, 6:00\sp\.\sm\.$/)
  assert.match(cuandoEs(Date.parse('2026-12-16T11:00:00-05:00'), ahora), /^Mañana, 11:00\sa\.\sm\.$/)
  assert.match(cuandoEs(Date.parse('2026-12-25T15:00:00-05:00'), ahora), /^Vie 25 dic, 3:00\sp\.\sm\.$/)
})

console.log(`\n${n} pruebas de Hoy pasaron`)

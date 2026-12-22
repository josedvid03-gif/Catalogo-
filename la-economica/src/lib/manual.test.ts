// Pruebas de los pedidos agregados a mano: `npm test`
import assert from 'node:assert/strict'
import { AJUSTES_BASE, TAMANOS_BASE } from './reglas.ts'
import { dudasDelDia, filaManual, revisarManual, totalSugerido, type DatosManual } from './manual.ts'

let n = 0
function prueba(nombre: string, f: () => void) {
  f()
  n++
  console.log('ok -', nombre)
}

const d: DatosManual = {
  nombre: ' Jorge  León ', celular: '+57 300 123 4567', personas: 70, fecha: '2026-12-24', hora: '11:30', direccion: 'Calle 53 # 20-15',
  barrio: '', indicaciones: '', punto: null, total: 530000, abono: 50000, metodo: 'nequi',
}

prueba('el total sugerido es el mismo de la página', () => {
  assert.equal(totalSugerido(50, TAMANOS_BASE, AJUSTES_BASE), 440000)
  assert.equal(totalSugerido(70, TAMANOS_BASE, AJUSTES_BASE), 530000) // con Finca lata
  assert.equal(totalSugerido(55, TAMANOS_BASE, AJUSTES_BASE), 0)
})

prueba('la fila queda como un pedido de la página', () => {
  const f = filaManual(d, AJUSTES_BASE)
  assert.equal(f.cliente_nombre, 'Jorge León')
  assert.equal(f.cliente_celular, '3001234567')
  assert.equal(f.entrega, '2026-12-24T16:30:00.000Z')
  assert.equal(f.precio_lechona, 470000)
  assert.equal(f.precio_lechona + f.lata_precio + f.envio, f.total)
  assert.equal(f.lata_nombre, 'Finca lata')
  assert.equal(f.barrio, null)
})

prueba('otro precio acordado: la diferencia va en la lechona', () => {
  const f = filaManual({ ...d, personas: 50, total: 420000, abono: 0 }, AJUSTES_BASE)
  assert.deepEqual([f.precio_lechona, f.lata_precio, f.envio, f.total, f.abono], [390000, 0, 30000, 420000, 0])
})

prueba('revisa lo que falta', () => {
  assert.deepEqual(revisarManual(d, AJUSTES_BASE), {})
  const mal = revisarManual({ ...d, nombre: '', celular: '123', personas: 0, fecha: '', hora: '', direccion: 'x', total: 0, abono: 10 }, AJUSTES_BASE)
  assert.deepEqual(Object.keys(mal).sort(), ['celular', 'direccion', 'fecha', 'hora', 'nombre', 'personas', 'total'])
})

prueba('el abono no pasa del total', () => {
  assert.deepEqual(Object.keys(revisarManual({ ...d, abono: 540000 }, AJUSTES_BASE)), ['abono'])
  assert.deepEqual(revisarManual({ ...d, abono: 530000 }, AJUSTES_BASE), {})
})

prueba('avisa si el día está lleno o cerrado', () => {
  const e = ['2026-12-24T16:00:00.000Z']
  assert.match(dudasDelDia(e, '2026-12-24', 1, false)!, /ya tiene 1 lechona y el cupo es 1/)
  assert.equal(dudasDelDia(e, '2026-12-25', 1, false), null)
  assert.equal(dudasDelDia(e, '2026-12-24', 0, false), null)
  assert.match(dudasDelDia([], '2026-12-24', 1, true)!, /cerrado/)
})

console.log(`\n${n} pruebas de pedidos a mano pasaron`)

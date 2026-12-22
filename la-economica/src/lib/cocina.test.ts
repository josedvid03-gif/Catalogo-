// Pruebas de la cocina: `npm test`
import assert from 'node:assert/strict'
import {
  cuandoCorto, inicioPreparacion, nivelCupo, nombreMes, resumenPorDia, semanasDelMes, sumarMes,
  type EstadoPedido, type PedidoCocina,
} from './cocina.ts'

let n = 0
function prueba(nombre: string, f: () => void) {
  f()
  n++
  console.log('ok -', nombre)
}

let numero = 1000
function pedido(entrega: string, personas: number, estado: EstadoPedido = 'confirmado'): PedidoCocina {
  numero++
  return {
    id: String(numero), numero, entrega: new Date(Date.parse(entrega)).toISOString(), personas,
    lata_nombre: personas >= 70 ? 'Finca lata' : null, lata_precio: personas >= 70 ? 30000 : 0,
    estado, cliente_nombre: 'Ana', barrio: 'Kennedy', direccion: 'Calle 1 # 2-3',
  }
}

prueba('se empieza 14 horas antes de la entrega', () => {
  const entrega = Date.parse('2026-12-16T08:00:00-05:00')
  assert.equal(new Date(inicioPreparacion(entrega, 14)).toISOString(), '2026-12-15T23:00:00.000Z') // 6 p. m. del 15
})

prueba('cuándo, en palabras cortas', () => {
  const ahora = Date.parse('2026-12-15T10:00:00-05:00')
  assert.match(cuandoCorto(Date.parse('2026-12-15T18:00:00-05:00'), ahora), /^hoy 6:00\sp\.\sm\.$/)
  assert.match(cuandoCorto(Date.parse('2026-12-16T08:00:00-05:00'), ahora), /^mañana 8:00\sa\.\sm\.$/)
  assert.match(cuandoCorto(Date.parse('2026-12-14T21:00:00-05:00'), ahora), /^ayer 9:00\sp\.\sm\.$/)
  assert.match(cuandoCorto(Date.parse('2026-12-18T10:00:00-05:00'), ahora), /^vie 18, 10:00\sa\.\sm\.$/)
})

prueba('resumen por día: tamaños, Finca latas y sin cancelados', () => {
  const ps = [
    pedido('2026-12-16T08:00:00-05:00', 70),
    pedido('2026-12-16T15:00:00-05:00', 20),
    pedido('2026-12-16T10:00:00-05:00', 70),
    pedido('2026-12-16T11:00:00-05:00', 100, 'cancelado'),
    pedido('2026-12-16T20:30:00-05:00', 10), // 8:30 p. m. del 16 en Bogotá (ya es 17 en UTC)
  ]
  const r = resumenPorDia(ps).get('2026-12-16')!
  assert.equal(r.lechonas, 4)
  assert.equal(r.personas, 170)
  assert.equal(r.latas, 2)
  assert.deepEqual(r.porTamano, [[70, 2], [20, 1], [10, 1]])
  assert.deepEqual(r.pedidos.map((p) => p.personas), [70, 70, 20, 10])
})

prueba('color del cupo', () => {
  assert.equal(nivelCupo(0, 5), 'vacio')
  assert.equal(nivelCupo(3, 0), 'libre')
  assert.equal(nivelCupo(2, 5), 'libre')
  assert.equal(nivelCupo(4, 5), 'casi')
  assert.equal(nivelCupo(5, 5), 'lleno')
  assert.equal(nivelCupo(6, 5), 'lleno')
})

prueba('calendario de lunes a domingo', () => {
  const s = semanasDelMes('2026-12') // 1 de diciembre de 2026 es martes
  assert.deepEqual(s[0], [null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'])
  assert.equal(s.at(-1)!.filter(Boolean).at(-1), '2026-12-31')
  assert.equal(s.flat().filter(Boolean).length, 31)
  assert.equal(sumarMes('2026-12', 1), '2027-01')
  assert.equal(sumarMes('2027-01', -1), '2026-12')
  assert.equal(nombreMes('2027-02'), 'febrero 2027')
  assert.equal(semanasDelMes('2027-02').flat().filter(Boolean).length, 28)
})

console.log(`\n${n} pruebas de cocina pasaron`)

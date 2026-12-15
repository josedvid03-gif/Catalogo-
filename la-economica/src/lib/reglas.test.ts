// Pruebas de las reglas del negocio: `npm test`
import assert from 'node:assert/strict'
import {
  AJUSTES_BASE, TAMANOS_BASE, cop, cotizar, diasDeEntrega, entregaValida, primerDiaLibre, celularValido,
  instanteColombia, diaColombia, horaTexto, fechaCorta, valorAbono, pagoAhora, saldoDe, saldoPendiente,
} from './reglas.ts'

// Casos escritos con 14 h de anticipación; el valor de fábrica (18 h) se prueba aparte.
const A = { ...AJUSTES_BASE, anticipacion_horas: 14 }

let n = 0
function prueba(nombre: string, f: () => void) {
  f()
  n++
  console.log('ok -', nombre)
}

const t = (p: number) => TAMANOS_BASE.find((x) => x.personas === p)!

prueba('pesos sin decimales', () => {
  assert.equal(cop(160000), '$ 160.000')
  assert.equal(cop(1250000), '$ 1.250.000')
  assert.equal(cop(0), '$ 0')
})

prueba('10 personas: lechona + envío', () => {
  const c = cotizar(t(10), A, 0)
  assert.deepEqual(c.lineas.map((l) => l.valor), [160000, 30000])
  assert.equal(c.total, 190000)
})

prueba('60 personas: todavía sin Finca lata', () => {
  const c = cotizar(t(60), A, 0)
  assert.equal(c.lineas.some((l) => l.concepto === 'Finca lata'), false)
  assert.equal(c.total, 470000)
})

prueba('desde 70 personas: Finca lata $30.000 en línea aparte', () => {
  for (const p of [70, 80, 100, 120, 150]) {
    const c = cotizar(t(p), A, 0)
    const lata = c.lineas.find((l) => l.concepto === 'Finca lata')
    assert.ok(lata, `falta lata en ${p}`)
    assert.equal(lata!.valor, 30000)
    assert.equal(c.total, t(p).precio + 30000 + 30000)
  }
})

prueba('el envío lo cambia el administrador', () => {
  assert.equal(cotizar(t(10), { ...A, envio: 45000 }, 0).total, 205000)
})

prueba('cotización vigente 3 días', () => {
  const ahora = Date.parse('2026-12-15T10:00:00-05:00')
  assert.equal(cotizar(t(10), A, ahora).vigenteHasta, Date.parse('2026-12-18T10:00:00-05:00'))
})

prueba('hora de Colombia', () => {
  assert.equal(instanteColombia('2026-12-15', 8 * 60), Date.parse('2026-12-15T13:00:00Z'))
  assert.equal(diaColombia(Date.parse('2026-12-16T03:00:00Z')), '2026-12-15') // 10 p. m. en Bogotá
  assert.match(horaTexto(Date.parse('2026-12-15T17:00:00Z')), /^12:00\sp\.\sm\.$/)
})

prueba('pedido a las 10 a. m. → mañana desde las 8 a. m.', () => {
  const ahora = Date.parse('2026-12-15T10:00:00-05:00')
  const dias = diasDeEntrega(ahora, A)
  assert.equal(dias[0].dia, '2026-12-16')
  assert.equal(dias[0].nombre, 'Mañana')
  assert.equal(dias[0].turnos[0].iso, new Date(Date.parse('2026-12-16T08:00:00-05:00')).toISOString())
  assert.equal(dias[0].turnos.length, 11) // 8 a. m. a 6 p. m.
})

prueba('mínimo 14 horas: pedido a las 6 p. m. → mañana desde las 8 a. m.', () => {
  const ahora = Date.parse('2026-12-15T18:00:00-05:00')
  const dias = diasDeEntrega(ahora, A)
  assert.equal(dias[0].dia, '2026-12-16')
  assert.equal(dias[0].turnos[0].hora.startsWith('8:00'), true)
})

prueba('mínimo 14 horas: pedido a las 10:30 p. m. → mañana desde la 1 p. m.', () => {
  const ahora = Date.parse('2026-12-15T22:30:00-05:00')
  const dias = diasDeEntrega(ahora, A)
  assert.equal(dias[0].dia, '2026-12-16')
  // 22:30 + 14 h = 12:30 → primer turno en punto: 1:00 p. m.
  assert.equal(dias[0].turnos[0].ms, Date.parse('2026-12-16T13:00:00-05:00'))
  for (const d of dias) for (const x of d.turnos) assert.ok(x.ms >= ahora + 14 * 3600e3)
})

prueba('de fábrica: 18 h (14 de cocina + 2 de compras + margen); a las 6 p. m. → mañana desde el mediodía', () => {
  assert.equal(AJUSTES_BASE.anticipacion_horas, 18)
  assert.ok(AJUSTES_BASE.anticipacion_horas >= AJUSTES_BASE.horas_cocina + AJUSTES_BASE.horas_compras)
  const ahora = Date.parse('2026-12-15T18:00:00-05:00')
  const dias = diasDeEntrega(ahora, AJUSTES_BASE)
  assert.equal(dias[0].dia, '2026-12-16')
  assert.equal(dias[0].turnos[0].ms, Date.parse('2026-12-16T12:00:00-05:00'))
})

prueba('pedido a las 5 a. m. → hoy mismo no; primer turno 7 p. m. no existe, entonces mañana', () => {
  const ahora = Date.parse('2026-12-15T05:00:00-05:00')
  const dias = diasDeEntrega(ahora, A)
  // 5 a. m. + 14 h = 7 p. m.; el último turno es a las 6 p. m.
  assert.equal(dias[0].dia, '2026-12-16')
})

prueba('pedido a las 3 a. m. → hoy a las 5 p. m. y 6 p. m.', () => {
  const ahora = Date.parse('2026-12-15T03:00:00-05:00')
  const dias = diasDeEntrega(ahora, A)
  assert.equal(dias[0].nombre, 'Hoy')
  assert.equal(dias[0].turnos.length, 2)
})

prueba('una hora elegida deja de valer cuando pasa el tiempo', () => {
  const ahora = Date.parse('2026-12-15T17:00:00-05:00')
  const iso = new Date(Date.parse('2026-12-16T08:00:00-05:00')).toISOString()
  assert.equal(entregaValida(iso, ahora, A), true)
  assert.equal(entregaValida(iso, ahora + 2 * 3600e3, A), false)
  assert.equal(entregaValida(null, ahora, A), false)
})

prueba('días hacia adelante y fin de mes / año', () => {
  const ahora = Date.parse('2026-12-30T12:00:00-05:00')
  const dias = diasDeEntrega(ahora, { ...A, dias_adelante: 5 })
  assert.deepEqual(dias.map((d) => d.dia), ['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'])
  assert.equal(dias[1].fecha, '1 ene')
  assert.equal(dias[1].nombre, 'Vie')
})

prueba('días sin cupo o cerrados: se ven pero no se pueden elegir', () => {
  const ahora = Date.parse('2026-12-15T10:00:00-05:00')
  const bloqueos = { '2026-12-16': 'lleno', '2026-12-17': 'cerrado' } as const
  const dias = diasDeEntrega(ahora, A, bloqueos)
  assert.equal(dias[0].dia, '2026-12-16')
  assert.equal(dias[0].bloqueo, 'lleno')
  assert.equal(dias[1].bloqueo, 'cerrado')
  assert.equal(dias[2].bloqueo, undefined)
  assert.equal(primerDiaLibre(dias)?.dia, '2026-12-18')
  const iso16 = new Date(Date.parse('2026-12-16T10:00:00-05:00')).toISOString()
  const iso18 = new Date(Date.parse('2026-12-18T10:00:00-05:00')).toISOString()
  assert.equal(entregaValida(iso16, ahora, A), true)
  assert.equal(entregaValida(iso16, ahora, A, bloqueos), false)
  assert.equal(entregaValida(iso18, ahora, A, bloqueos), true)
})

prueba('fecha corta en hora de Colombia', () => {
  assert.equal(fechaCorta(Date.parse('2026-12-19T03:00:00Z')), '18 dic 2026') // 10 p. m. del 18 en Bogotá
})

prueba('celular colombiano', () => {
  assert.equal(celularValido('300 123 4567'), true)
  assert.equal(celularValido('+57 300 123 4567'), true)
  assert.equal(celularValido('1234567'), false)
})

prueba('abono de $50.000 y saldo al recibir', () => {
  assert.equal(A.abono, 50000)
  const total = cotizar(t(50), A, 0).total // 410.000 + 30.000
  assert.equal(valorAbono(total, A), 50000)
  assert.equal(pagoAhora(total, A, 'abono'), 50000)
  assert.equal(pagoAhora(total, A, 'total'), 440000)
  assert.equal(valorAbono(40000, A), 40000, 'si el abono alcanza para todo, se paga todo')
  assert.equal(valorAbono(total, { abono: 0 }), total, 'abono 0 = pago completo')
  assert.equal(saldoDe({ total, abono: 50000 }), 390000)
  assert.equal(saldoDe({ total }), 0, 'pedidos de antes del abono pagaron todo')
  assert.equal(saldoPendiente({ total, abono: 50000, saldo_pagado_at: '2026-12-15T10:00:00Z' }), 0)
  assert.equal(saldoPendiente({ total, abono: 50000, saldo_pagado_at: null }), 390000)
})

console.log(`\n${n} pruebas pasaron`)

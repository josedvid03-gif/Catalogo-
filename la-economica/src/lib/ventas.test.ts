import assert from 'node:assert/strict'
import { copCorto, csvVentas, moverPeriodo, rangoPeriodo, resumenVentas, variacion, type PedidoVenta } from './ventas.ts'

let n = 0
function prueba(nombre: string, f: () => void) {
  f()
  n++
  console.log('ok -', nombre)
}

const base: PedidoVenta = {
  numero: 1001, created_at: '2026-12-10T09:00:00-05:00', entrega: '2026-12-15T12:00:00-05:00',
  cliente_nombre: 'Ana Pérez', cliente_celular: '3001234567', barrio: 'Kennedy', personas: 50,
  precio_lechona: 410000, lata_nombre: null, lata_precio: 0, envio: 30000, total: 440000,
  metodo_pago: 'nequi', estado: 'confirmado',
}
const p = (c: Partial<PedidoVenta>): PedidoVenta => ({ ...base, ...c })

prueba('semana de lunes a domingo, aunque cruce de mes', () => {
  const r = rangoPeriodo('semana', '2026-12-15') // martes
  assert.equal(r.desde, '2026-12-14')
  assert.equal(r.hasta, '2026-12-21')
  assert.equal(r.titulo, '14 – 20 dic 2026')
  const r2 = rangoPeriodo('semana', '2027-01-01') // viernes
  assert.equal(r2.desde, '2026-12-28')
  assert.equal(r2.titulo, '28 dic – 3 ene 2027')
  assert.equal(moverPeriodo(r, -1).desde, '2026-12-07')
})

prueba('mes y año, con anterior y siguiente', () => {
  const m = rangoPeriodo('mes', '2026-12-15')
  assert.deepEqual([m.desde, m.hasta, m.titulo], ['2026-12-01', '2027-01-01', 'Diciembre 2026'])
  assert.equal(moverPeriodo(m, 1).titulo, 'Enero 2027')
  assert.equal(moverPeriodo(m, -1).desde, '2026-11-01')
  const a = rangoPeriodo('anio', '2026-12-15')
  assert.deepEqual([a.desde, a.hasta], ['2026-01-01', '2027-01-01'])
  assert.equal(moverPeriodo(a, -1).titulo, '2025')
})

prueba('solo cuentan los pagos confirmados; pendientes y cancelados aparte', () => {
  const r = rangoPeriodo('semana', '2026-12-15')
  const s = resumenVentas(
    [
      p({}),
      p({ numero: 1002, personas: 70, precio_lechona: 470000, lata_nombre: 'Finca lata', lata_precio: 30000, total: 530000, estado: 'entregado', metodo_pago: 'transferencia', barrio: 'kennedy ' }),
      p({ numero: 1003, estado: 'nuevo', total: 190000 }),
      p({ numero: 1004, estado: 'cancelado', total: 320000 }),
      p({ numero: 1005, entrega: '2026-12-21T10:00:00-05:00' }), // la semana siguiente
    ],
    r,
  )
  assert.equal(s.ventas, 970000)
  assert.equal(s.lechonas, 2)
  assert.equal(s.personas, 120)
  assert.equal(s.ticket, 485000)
  assert.equal(s.envios, 60000)
  assert.deepEqual(s.latas, { n: 1, total: 30000 })
  assert.deepEqual(s.porConfirmar, { n: 1, total: 190000 })
  assert.deepEqual(s.cancelados, { n: 1, total: 320000 })
  assert.deepEqual(s.porTamano.map((t) => [t.personas, t.n]), [[50, 1], [70, 1]])
  assert.deepEqual(s.recibido.transferencia, { n: 1, total: 530000 })
  assert.deepEqual(s.barrios, [{ barrio: 'Kennedy', n: 2 }])
})

prueba('barras: 7 días en la semana, días del mes y 12 meses en el año', () => {
  const sem = resumenVentas([p({})], rangoPeriodo('semana', '2026-12-15')).barras
  assert.equal(sem.length, 7)
  assert.deepEqual(sem.map((b) => b.corta), ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'])
  assert.equal(sem[1].total, 440000)
  assert.equal(sem[1].larga, 'mar 15 dic')
  const mes = resumenVentas([p({})], rangoPeriodo('mes', '2026-12-15')).barras
  assert.equal(mes.length, 31)
  assert.equal(mes[14].n, 1)
  assert.deepEqual(mes.filter((b) => b.corta).map((b) => b.corta), ['1', '5', '10', '15', '20', '25', '30'])
  const anio = resumenVentas([p({}), p({ entrega: '2026-03-02T23:00:00-05:00' })], rangoPeriodo('anio', '2026-06-01')).barras
  assert.equal(anio.length, 12)
  assert.deepEqual([anio[2].n, anio[11].n], [1, 1])
})

prueba('la entrega cuenta en el día de Colombia, no en UTC', () => {
  // 8:00 p. m. del domingo 20 en Bogotá = lunes 21 en UTC: sigue siendo de esa semana.
  const s = resumenVentas([p({ entrega: '2026-12-20T20:00:00-05:00' })], rangoPeriodo('semana', '2026-12-15'))
  assert.equal(s.lechonas, 1)
  assert.equal(s.barras[6].n, 1)
})

prueba('variación y cifras cortas', () => {
  assert.equal(variacion(1_200_000, 1_000_000), 20)
  assert.equal(variacion(500, 0), null)
  assert.equal(copCorto(1_250_000), '$ 1,3 M')
  assert.equal(copCorto(12_400_000), '$ 12 M')
  assert.equal(copCorto(850_000), '$ 850 mil')
  assert.equal(copCorto(0), '$ 0')
})

prueba('archivo para Excel: punto y coma, tildes y comillas', () => {
  const csv = csvVentas([p({ cliente_nombre: 'Ana "La Mona"; Pérez' })])
  assert.ok(csv.startsWith('﻿Número;Pedido hecho;Entrega'))
  const fila = csv.split('\r\n')[1]
  assert.equal(fila, '1001;2026-12-10 09:00;2026-12-15 12:00;"Ana ""La Mona""; Pérez";3001234567;Kennedy;50;410000;0;30000;440000;440000;0;Nequi;;Pago confirmado')
  const conAbono = csvVentas([p({ abono: 50000, saldo_metodo: 'efectivo', saldo_pagado_at: '2026-12-15T12:30:00-05:00' })]).split('\r\n')[1]
  assert.ok(conAbono.endsWith(';440000;50000;390000;Nequi;Sí (efectivo);Pago confirmado'))
})

prueba('saldos por cobrar y por dónde entró la plata', () => {
  const r = rangoPeriodo('semana', '2026-12-15')
  const s = resumenVentas(
    [
      p({ abono: 50000 }), // falta cobrar 390.000
      p({ numero: 1002, abono: 50000, saldo_metodo: 'efectivo', saldo_pagado_at: '2026-12-15T12:30:00-05:00', estado: 'entregado' }),
      p({ numero: 1003, abono: 50000, saldo_metodo: 'nequi', saldo_pagado_at: '2026-12-15T12:30:00-05:00', estado: 'entregado' }),
      p({ numero: 1004 }), // pagó todo
      p({ numero: 1005, abono: 50000, estado: 'nuevo' }), // sin confirmar: no cuenta
    ],
    r,
  )
  assert.deepEqual(s.porCobrar, { n: 1, total: 390000 })
  // El abono cuenta donde se pagó y el saldo donde se cobró, no todo en el método del abono.
  assert.deepEqual(s.recibido.efectivo, { n: 1, total: 390000 })
  assert.deepEqual(s.recibido.nequi, { n: 5, total: 3 * 50000 + 390000 + 440000 })
  const entro = s.recibido.nequi.total + s.recibido.transferencia.total + s.recibido.efectivo.total
  assert.equal(entro + s.porCobrar.total, s.ventas, 'recibido + por cobrar = vendido')
  assert.equal(s.ventas, 4 * 440000, 'la venta es el total del pedido, se haya cobrado o no el saldo')
})

console.log(`\n${n} pruebas de ventas pasaron`)

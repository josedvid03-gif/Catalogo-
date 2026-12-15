// Pruebas de rutas: `npm test`
import assert from 'node:assert/strict'
import { distanciaKm, enlaceRutaMaps, ordenarRuta, ordenSugerido, textoDistancia, textoRuta, tokenNuevo, type Parada } from './rutas.ts'

let n = 0
function prueba(nombre: string, f: () => void) {
  f()
  n++
  console.log('ok -', nombre)
}

let numero = 2000
function parada(hora: string, lat: number | null, lng: number | null, extra: Partial<Parada> = {}): Parada {
  numero++
  return {
    id: 'p' + numero, numero, entrega: new Date(Date.parse(`2026-12-16T${hora}:00-05:00`)).toISOString(), personas: 20,
    lata_nombre: null, lata_precio: 0, cliente_nombre: 'Ana María', cliente_celular: '3001234567',
    direccion: 'Calle 80 # 20-15', barrio: 'Kennedy', indicaciones: null, lat, lng, estado: 'confirmado', orden_ruta: null, ...extra,
  }
}

// Puntos de referencia en Bogotá
const SUBA = { lat: 4.7400, lng: -74.0840 }
const CHAPINERO = { lat: 4.6486, lng: -74.0628 }
const KENNEDY = { lat: 4.6280, lng: -74.1520 }
const USAQUEN = { lat: 4.6950, lng: -74.0300 }

prueba('distancias en Bogotá', () => {
  const d = distanciaKm(CHAPINERO, KENNEDY)
  assert.ok(d > 9 && d < 11, String(d))
  assert.equal(textoDistancia(0.32), '300 m')
  assert.equal(textoDistancia(0.01), '50 m')
  assert.equal(textoDistancia(9.87), '9,9 km')
})

prueba('orden sugerido: manda la hora; a la misma hora, la más cercana', () => {
  const a = parada('09:00', CHAPINERO.lat, CHAPINERO.lng)
  const b = parada('11:00', KENNEDY.lat, KENNEDY.lng)
  const c = parada('11:00', USAQUEN.lat, USAQUEN.lng) // más cerca de Chapinero que Kennedy
  const d = parada('11:00', SUBA.lat, SUBA.lng) // cerca de Usaquén
  const e = parada('08:00', null, null) // sin mapa: igual va por hora
  const ruta = ordenSugerido([b, d, a, c, e])
  assert.deepEqual(ruta.map((p) => p.numero), [e.numero, a.numero, c.numero, d.numero, b.numero])
})

prueba('orden guardado: número de parada, luego hora', () => {
  const a = parada('09:00', null, null, { orden_ruta: 2 })
  const b = parada('08:00', null, null, { orden_ruta: 1 })
  const c = parada('07:00', null, null)
  assert.deepEqual(ordenarRuta([a, c, b]).map((p) => p.numero), [b.numero, a.numero, c.numero])
})

prueba('ruta en Google Maps con paradas intermedias', () => {
  const a = parada('09:00', CHAPINERO.lat, CHAPINERO.lng)
  const b = parada('10:00', null, null, { direccion: 'Cra 68 # 10-20', barrio: 'Fontibón' })
  const c = parada('11:00', KENNEDY.lat, KENNEDY.lng)
  const u = enlaceRutaMaps([a, b, c])!
  assert.ok(u.startsWith('https://www.google.com/maps/dir/?api=1&destination=4.628000,-74.152000'), u)
  assert.ok(u.includes('&waypoints=4.648600,-74.062800|Cra+68+%23+10-20,+Fontib%C3%B3n,+Bogot%C3%A1'), u)
  assert.ok(u.includes('travelmode=driving'))
  assert.equal(enlaceRutaMaps([]), null)
  assert.ok(!enlaceRutaMaps([a])!.includes('waypoints'))
})

prueba('mensaje de la ruta para el conductor', () => {
  const a = parada('09:00', null, null, { personas: 70, lata_nombre: 'Finca lata', lata_precio: 30000 })
  const t = textoRuta('Juan Pérez', 'miércoles 16 de diciembre', [a], 'https://x.co/conductor/abc')
  assert.match(t, /^Hola Juan 👋 Tu ruta de La Mejor Lechonería para miércoles 16 de diciembre:/)
  assert.match(t, /1\. 9:00\sa\.\sm\. · Lechona 70 personas \+ Finca lata · Calle 80 # 20-15, Kennedy · Ana \(N\.° \d+\)/)
  assert.ok(t.endsWith('https://x.co/conductor/abc'))
  assert.doesNotMatch(t, /Cobrar/, 'sin saldo no hay nada que cobrar')
})

prueba('la ruta dice cuánto cobrar en cada parada y en total', () => {
  const a = parada('09:00', null, null, { total: 440000, abono: 50000 })
  const b = parada('11:00', null, null, { total: 320000, abono: 50000 })
  const c = parada('12:00', null, null, { total: 500000, abono: 50000, saldo_pagado_at: '2026-12-16T10:00:00-05:00' })
  const t = textoRuta('Juan', 'hoy', [a, b, c], 'https://x.co/c')
  assert.match(t, /^1\. .*· 💵 Cobrar \$ 390\.000$/m)
  assert.match(t, /^2\. .*· 💵 Cobrar \$ 270\.000$/m)
  assert.doesNotMatch(t.split('\n').find((l) => l.startsWith('3.'))!, /Cobrar/)
  assert.match(t, /💵 Total a cobrar: \$ 660\.000/)
})

prueba('enlace del conductor: 64 caracteres al azar', () => {
  const t = tokenNuevo()
  assert.match(t, /^[0-9a-f]{64}$/)
  assert.notEqual(t, tokenNuevo())
})

console.log(`\n${n} pruebas de rutas pasaron`)

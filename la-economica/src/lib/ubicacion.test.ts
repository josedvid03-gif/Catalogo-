// Pruebas de direcciones y enlaces de mapas: `npm test`
import assert from 'node:assert/strict'
import { barrioDe, direccionAproximada, enBogota, enlaceMaps, enlaceWaze, enlaceWazeTexto, leerDireccion, leerNombreVia, patronNombre } from './ubicacion.ts'

let n = 0
function prueba(nombre: string, f: () => void) {
  f()
  n++
  console.log('ok -', nombre)
}

prueba('enlaces de Google Maps y Waze', () => {
  const p = { lat: 4.6683, lng: -74.0569 }
  assert.equal(enlaceMaps(p), 'https://www.google.com/maps/search/?api=1&query=4.668300,-74.056900')
  assert.equal(enlaceWaze(p), 'https://waze.com/ul?ll=4.668300,-74.056900&navigate=yes')
  assert.equal(enlaceWazeTexto('Calle 80 # 20-15, Bogotá'), 'https://waze.com/ul?q=Calle%2080%20%23%2020-15%2C%20Bogot%C3%A1&navigate=yes')
})

prueba('dentro y fuera de Bogotá', () => {
  assert.equal(enBogota({ lat: 4.6683, lng: -74.0569 }), true)
  assert.equal(enBogota({ lat: 6.2442, lng: -75.5812 }), false) // Medellín
})

const casos: [string, Partial<ReturnType<typeof leerDireccion>>][] = [
  ['Calle 80 # 20-15', { via: 'Calle', numero: '80', cruce: '20', placa: '15', sur: false, cruceSur: false }],
  ['cll 80a #20-15 apto 301', { via: 'Calle', numero: '80A', cruce: '20', placa: '15' }],
  ['Cra 68 No. 10 - 20', { via: 'Carrera', numero: '68', cruce: '10', placa: '20' }],
  ['KR 20 BIS # 40-15 sur', { via: 'Carrera', numero: '20 Bis', cruce: '40', cruceSur: true }],
  ['Calle 40 Sur # 72-10', { via: 'Calle', numero: '40', sur: true, cruce: '72' }],
  ['AK 68 # 10-20', { via: 'Carrera', numero: '68', cruce: '10' }],
  ['Avenida Calle 26 # 69-76', { via: 'Calle', numero: '26', cruce: '69' }],
  ['Diagonal 45 b # 12-30', { via: 'Diagonal', numero: '45B', cruce: '12' }],
  ['tv 93 # 63-10', { via: 'Transversal', numero: '93', cruce: '63' }],
  ['Cl. 80 n° 20-15', { via: 'Calle', numero: '80', cruce: '20' }],
  // Sin guion entre el cruce y la placa, como se escribe a menudo en el celular.
  ['Carrera 19 # 70 A 90', { via: 'Carrera', numero: '19', cruce: '70A', placa: '90' }],
  ['Carrera 19 # 70A 90', { via: 'Carrera', numero: '19', cruce: '70A', placa: '90' }],
  ['Calle 80 # 20 15', { via: 'Calle', numero: '80', cruce: '20', placa: '15' }],
  ['cra 19 70a 90', { via: 'Carrera', numero: '19', cruce: '70A', placa: '90' }],
  ['Calle 80 # 20 B 15 sur', { via: 'Calle', numero: '80', cruce: '20B', placa: '15', cruceSur: true }],
  // Sin placa: igual sirve para la esquina.
  ['Calle 80 # 20', { via: 'Calle', numero: '80', cruce: '20', placa: '' }],
]
prueba('lee direcciones de Bogotá escritas de muchas formas', () => {
  for (const [texto, esperado] of casos) {
    const d = leerDireccion(texto)
    assert.ok(d, `no entendió "${texto}"`)
    for (const [k, v] of Object.entries(esperado)) assert.equal(d![k as keyof typeof d], v, `"${texto}" → ${k}`)
  }
})

prueba('no inventa cuando no es una dirección', () => {
  assert.equal(leerDireccion('Conjunto Los Pinos casa 4'), null)
  assert.equal(leerDireccion('Por el parque del barrio'), null)
})

prueba('nombre de la vía para buscar en el mapa', () => {
  assert.equal(patronNombre(['Calle'], '80A', false), '^(Avenida )?(Calle) 80 ?A( Sur)?$')
  assert.equal(patronNombre(['Carrera', 'Transversal'], '20 Bis', true), '^(Avenida )?(Carrera|Transversal) 20 ?Bis Sur$')
  const re = new RegExp(patronNombre(['Calle'], '80A', false), 'i')
  assert.ok(re.test('Calle 80A') && re.test('Avenida Calle 80 A') && re.test('Calle 80A Sur'))
  assert.ok(!re.test('Calle 80') && !re.test('Calle 180A'))
})

prueba('nombres de vías de OpenStreetMap', () => {
  assert.deepEqual(leerNombreVia('Avenida Carrera 68'), { via: 'Carrera', numero: '68', sur: false })
  assert.deepEqual(leerNombreVia('Calle 80A Bis'), { via: 'Calle', numero: '80A Bis', sur: false })
  assert.deepEqual(leerNombreVia('Calle 40 Sur'), { via: 'Calle', numero: '40', sur: true })
  assert.equal(leerNombreVia('Avenida El Dorado'), null)
})

// Cuadrícula de prueba: las calles van de oriente a occidente (latitud fija) y
// las carreras de sur a norte (longitud fija); la Carrera 21 queda al occidente.
const via = (name: string, puntos: [number, number][]) => ({ name, geometry: puntos.map(([lat, lon]) => ({ lat, lon })) })
const cuadra = [
  via('Calle 80', [[4.67, -74.07], [4.67, -74.06]]),
  via('Calle 81', [[4.6709, -74.07], [4.6709, -74.06]]),
  via('Carrera 20', [[4.665, -74.065], [4.675, -74.065]]),
  via('Avenida Carrera 21', [[4.665, -74.066], [4.675, -74.066]]),
  via('Avenida El Dorado', [[4.6701, -74.07], [4.6701, -74.06]]),
]

prueba('dirección desde el mapa: sobre una calle, 15 m después de la carrera', () => {
  assert.equal(direccionAproximada({ lat: 4.67004, lng: -74.065135 }, cuadra), 'Calle 80 # 20-15')
})

prueba('dirección desde el mapa: sobre una carrera, 30 m después de la calle', () => {
  assert.equal(direccionAproximada({ lat: 4.670271, lng: -74.06505 }, cuadra), 'Carrera 20 # 80-30')
})

prueba('dirección desde el mapa: sin vías cerca, no se inventa', () => {
  assert.equal(direccionAproximada({ lat: 4.69, lng: -74.065 }, cuadra), null)
  assert.equal(direccionAproximada({ lat: 4.67, lng: -74.065 }, []), null)
})

prueba('barrio: el más útil de lo que dice el mapa', () => {
  assert.equal(barrioDe({ neighbourhood: 'Barrios Unidos', suburb: 'UPZ Los Alcázares' }), 'Barrios Unidos')
  assert.equal(barrioDe({ suburb: 'UPZ Chicó Lago', city: 'Bogotá' }), null)
  assert.equal(barrioDe({ suburb: 'Chapinero' }), 'Chapinero')
})

console.log(`\n${n} pruebas de ubicación pasaron`)

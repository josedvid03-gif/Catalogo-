import assert from 'node:assert/strict'
import { debeEnviar, textoCercania, textoHace } from './rastreo.ts'

let n = 0
function prueba(nombre: string, f: () => void) {
  f()
  n++
  console.log('ok -', nombre)
}

const a = { lat: 4.65, lng: -74.1 }
const t0 = 1_000_000

prueba('manda la primera vez y cada 25 s aunque esté quieto', () => {
  assert.equal(debeEnviar(null, a, t0), true)
  assert.equal(debeEnviar({ ...a, t: t0 }, a, t0 + 10_000), false)
  assert.equal(debeEnviar({ ...a, t: t0 }, a, t0 + 25_000), true)
})

prueba('si se movió más de 80 m manda antes, pero no más de una vez cada 8 s', () => {
  const lejos = { lat: 4.6512, lng: -74.1 } // ~133 m
  assert.equal(debeEnviar({ ...a, t: t0 }, lejos, t0 + 5_000), false)
  assert.equal(debeEnviar({ ...a, t: t0 }, lejos, t0 + 9_000), true)
  const cerca = { lat: 4.6503, lng: -74.1 } // ~33 m
  assert.equal(debeEnviar({ ...a, t: t0 }, cerca, t0 + 9_000), false)
})

prueba('hace cuánto', () => {
  assert.equal(textoHace(20_000), 'hace un momento')
  assert.equal(textoHace(3 * 60_000 + 5_000), 'hace 3 min')
  assert.equal(textoHace(65 * 60_000), 'hace 1 h 5 min')
  assert.equal(textoHace(120 * 60_000), 'hace 2 h')
})

prueba('lo que ve el cliente', () => {
  assert.deepEqual(textoCercania('Juan', 2.34, 1), { titulo: 'Juan está a 2,3 km de tu casa', detalle: 'Tiene 1 entrega antes de la tuya.' })
  assert.equal(textoCercania('Juan', 0.2, 0).titulo, '¡Juan está llegando! 🎉')
  assert.equal(textoCercania('Juan', 0.2, 0).detalle, 'Tu entrega es la siguiente.')
  assert.equal(textoCercania(null, null, 3).titulo, 'El conductor va con tu lechona')
  assert.equal(textoCercania('Juan', 0.6, null).detalle, null)
})

console.log(`\n${n} pruebas de ubicación en vivo pasaron`)

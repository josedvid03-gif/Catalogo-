import assert from 'node:assert/strict'
import { codigoValido, enlaceSeguimiento, mensajeSeguimiento, pasosSeguimiento } from './seguimiento.ts'

const pruebas: [string, () => void][] = [
  [
    'pasos: en preparación marca los dos primeros hechos',
    () => {
      const p = pasosSeguimiento('preparando')
      assert.deepEqual(
        p.map((x) => x.estado),
        ['hecho', 'hecho', 'actual', 'pendiente', 'pendiente'],
      )
      assert.equal(p[2].titulo, 'Preparando tu lechona')
    },
  ],
  [
    'pasos: entregado deja todo hecho, cancelado deja todo pendiente',
    () => {
      assert.ok(pasosSeguimiento('entregado').every((x) => x.estado === 'hecho'))
      assert.ok(pasosSeguimiento('cancelado').every((x) => x.estado === 'pendiente'))
      assert.equal(pasosSeguimiento('nuevo')[0].estado, 'actual')
    },
  ],
  [
    'mensaje: en camino nombra al conductor si lo hay',
    () => {
      assert.match(mensajeSeguimiento({ estado: 'en_camino', nombre: 'Ana', conductor: 'Juan' }).detalle, /^Juan la lleva/)
      assert.doesNotMatch(mensajeSeguimiento({ estado: 'en_camino', nombre: 'Ana', conductor: null }).detalle, /null/)
      assert.match(mensajeSeguimiento({ estado: 'nuevo', nombre: 'Ana', conductor: null }).titulo, /^Ana, recibimos/)
    },
  ],
  [
    'enlace y código',
    () => {
      const c = 'a'.repeat(32)
      assert.equal(enlaceSeguimiento(c, 'https://la-economica.vercel.app/'), `https://la-economica.vercel.app/seguimiento/${c}`)
      assert.ok(codigoValido(c))
      assert.ok(!codigoValido('abc'))
      assert.ok(!codigoValido('Z'.repeat(32)))
      assert.ok(!codigoValido(undefined))
    },
  ],
]

for (const [nombre, f] of pruebas) {
  f()
  console.log(`ok - ${nombre}`)
}
console.log(`\n${pruebas.length} pruebas de seguimiento pasaron`)

import assert from 'node:assert/strict'
import { avanceDibujo, codigoValido, enlaceSeguimiento, mensajeSeguimiento, pasosSeguimiento } from './seguimiento.ts'

const pruebas: [string, () => void][] = [
  [
    'pasos: en preparación deja el pago hecho y el horno en curso',
    () => {
      const p = pasosSeguimiento('preparando')
      assert.deepEqual(
        p.map((x) => x.estado),
        ['hecho', 'actual', 'pendiente', 'pendiente'],
      )
      assert.equal(p[1].titulo, 'Horno')
    },
  ],
  [
    'pasos: entregado deja todo hecho, cancelado deja todo pendiente',
    () => {
      assert.ok(pasosSeguimiento('entregado').every((x) => x.estado === 'hecho'))
      assert.ok(pasosSeguimiento('cancelado').every((x) => x.estado === 'pendiente'))
      assert.equal(pasosSeguimiento('nuevo')[0].estado, 'actual')
      assert.deepEqual(
        pasosSeguimiento('confirmado').map((x) => x.estado),
        ['hecho', 'pendiente', 'pendiente', 'pendiente'],
      )
    },
  ],
  [
    'dibujo: avanza con el tiempo de horno y con la cercanía del conductor',
    () => {
      const base = { ahora: '2026-12-22T10:00:00Z', entrega: '2026-12-22T17:00:00Z' }
      assert.equal(avanceDibujo({ ...base, estado: 'preparando' }), 0.5)
      assert.equal(avanceDibujo({ ...base, ahora: '2026-12-22T20:00:00Z', estado: 'preparando' }), 0.94)
      assert.equal(avanceDibujo({ ...base, estado: 'en_camino', conductor_km: 6 }), 0.5)
      assert.equal(avanceDibujo({ ...base, estado: 'en_camino', conductor_km: 40 }), 0.08)
      assert.equal(avanceDibujo({ ...base, estado: 'en_camino', conductor_km: null }), 0.5)
      assert.equal(avanceDibujo({ ...base, estado: 'entregado' }), 0)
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

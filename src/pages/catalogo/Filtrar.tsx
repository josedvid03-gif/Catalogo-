import type { ReactNode } from 'react'
import { Hoja } from '../../components/Comunes'

export type Orden = 'recientes' | 'menor' | 'mayor' | 'rebajas'

/** Lo que se usa de vez en cuando: ordenar, marca y guía de tallas. Los cambios se ven de una vez en la lista. */
export function Filtrar({
  abierta,
  onCerrar,
  orden,
  setOrden,
  conRebajas,
  marca,
  setMarca,
  marcas,
  cuantas,
  onGuia,
}: {
  abierta: boolean
  onCerrar: () => void
  orden: Orden
  setOrden: (o: Orden) => void
  conRebajas: boolean
  marca: string
  setMarca: (m: string) => void
  marcas: string[]
  cuantas: number
  onGuia?: () => void
}) {
  const opcion = (texto: string, activa: boolean, alTocar: () => void) => (
    <button key={texto} aria-pressed={activa} onClick={alTocar}>
      {texto}
    </button>
  )
  const grupo = (nombre: string, opciones: ReactNode) => (
    <section className="filtro-grupo" role="group" aria-label={nombre}>
      <h3>{nombre}</h3>
      <div className="filtro-opciones">{opciones}</div>
    </section>
  )
  return (
    <Hoja titulo="Filtrar" abierta={abierta} onCerrar={onCerrar}>
      {grupo(
        'Ordenar',
        <>
          {opcion('Más recientes', orden === 'recientes', () => setOrden('recientes'))}
          {opcion('Menor precio', orden === 'menor', () => setOrden('menor'))}
          {opcion('Mayor precio', orden === 'mayor', () => setOrden('mayor'))}
          {conRebajas && opcion('Mayor descuento', orden === 'rebajas', () => setOrden('rebajas'))}
        </>,
      )}
      {marcas.length > 1 &&
        grupo(
          'Marca',
          <>
            {opcion('Todas', !marca, () => setMarca(''))}
            {marcas.map((m) => opcion(m, marca === m, () => setMarca(m)))}
          </>,
        )}
      {onGuia && (
        <button className="enlace filtro-guia" onClick={onGuia}>
          Ver guía de tallas
        </button>
      )}
      <div className="filtro-pie">
        <button className="cat-btn cat-btn-oscuro cat-btn-bloque" onClick={onCerrar}>
          {cuantas ? `Ver ${cuantas} prenda${cuantas === 1 ? '' : 's'}` : 'No hay prendas así'}
        </button>
      </div>
    </Hoja>
  )
}

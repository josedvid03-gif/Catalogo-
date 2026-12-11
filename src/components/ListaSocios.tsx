import { urlFotoAncho } from '../lib/supabase'
import { codigoPrenda, cop, ordenTalla } from '../lib/format'
import type { PrendaCatalogo } from '../pages/catalogo/datos'

export type SeccionLista = { titulo: string; prendas: PrendaCatalogo[] }

type Fila = { tipo: 'seccion'; titulo: string; cantidad: number } | { tipo: 'prenda'; prenda: PrendaCatalogo }

// Cupo de filas por hoja A4 (una sección ocupa menos alto que una prenda).
const CUPO_PRIMERA = 10
const CUPO_HOJA = 13
const PESO_SECCION = 0.6
const PESO_TOTALES = 1.6

/** Descuento para socios cuando no se ha puesto otro. */
export const DESCUENTO_SOCIO = 30

/** Precio para el socio: precio al público menos el descuento, redondeado a miles si se pide. */
export function precioSocio(precio: number, descuento: number, redondear: boolean): number {
  const v = precio * (1 - descuento / 100)
  return redondear ? Math.round(v / 1000) * 1000 : Math.round(v)
}

function tallas(p: PrendaCatalogo): string {
  const t = new Set<string>()
  for (const v of p.variantes ?? []) if (v.disponible > 0 && v.talla?.trim()) t.add(v.talla.trim())
  return [...t].sort((a, b) => ordenTalla(a) - ordenTalla(b)).join(' · ')
}

/** Reparte las filas en hojas sin dejar el nombre de una sección solo al final de una hoja. */
function enHojas(secciones: SeccionLista[]): Fila[][] {
  const filas: Fila[] = secciones.flatMap((s) => [
    { tipo: 'seccion' as const, titulo: s.titulo, cantidad: s.prendas.length },
    ...s.prendas.map((prenda) => ({ tipo: 'prenda' as const, prenda })),
  ])
  const hojas: Fila[][] = [[]]
  let usado = 0
  filas.forEach((f, i) => {
    const cupo = hojas.length === 1 ? CUPO_PRIMERA : CUPO_HOJA
    const peso = f.tipo === 'seccion' ? PESO_SECCION + 1 : 1 // la sección necesita al menos una prenda debajo
    const ultima = i === filas.length - 1 ? PESO_TOTALES : 0
    if (usado + peso + ultima > cupo && hojas[hojas.length - 1].length) {
      hojas.push([])
      usado = 0
    }
    hojas[hojas.length - 1].push(f)
    usado += f.tipo === 'seccion' ? PESO_SECCION : 1
  })
  // Si los totales no caben en la última hoja, van en una hoja aparte.
  const resto = hojas[hojas.length - 1].reduce((n, f) => n + (f.tipo === 'seccion' ? PESO_SECCION : 1), 0)
  if (resto + PESO_TOTALES > (hojas.length === 1 ? CUPO_PRIMERA : CUPO_HOJA)) hojas.push([])
  return hojas
}

export function contarHojasSocios(secciones: SeccionLista[]): number {
  return enHojas(secciones).length
}

/**
 * Lista de precios para socios (revendedores): precio al público como sugerido,
 * precio para el socio con el descuento y lo que gana el socio por prenda.
 */
export function ListaSocios({
  secciones,
  descuento,
  redondear,
  tienda,
  hoy,
}: {
  secciones: SeccionLista[]
  descuento: number
  redondear: boolean
  tienda: string | null
  hoy: string
}) {
  const hojas = enHojas(secciones)
  const todas = secciones.flatMap((s) => s.prendas)
  const totalPublico = todas.reduce((n, p) => n + p.precio, 0)
  const totalSocio = todas.reduce((n, p) => n + precioSocio(p.precio, descuento, redondear), 0)

  return (
    <>
      {hojas.map((hoja, i) => (
        <section key={i} className="revista-pagina socios-hoja">
          {i === 0 ? (
            <header className="socios-cabeza">
              <div className="socios-cabeza-marca">
                {tienda && <img src="/logo.png" alt="" />}
                {tienda && <span>{tienda}</span>}
              </div>
              <h2>Lista de precios para socios</h2>
              <p className="socios-cabeza-dato">
                Descuento socio <strong>{descuento} %</strong> · Precios al {hoy}
              </p>
              <p className="socios-cabeza-nota">
                Solo para socios: no compartir con clientes. El precio sugerido es el mismo de nuestra tienda. Piezas únicas:
                confirma la talla antes de vender. Los códigos AF-… son los mismos del catálogo.
              </p>
            </header>
          ) : (
            <header className="revista-hoja-cabeza">
              <span>Precios socios</span>
              {tienda && <span>{tienda}</span>}
            </header>
          )}

          <table className="socios-tabla">
            <thead>
              <tr>
                <th colSpan={2}>Prenda</th>
                <th>Precio sugerido</th>
                <th>Precio socio</th>
                <th>Ganancia socio</th>
              </tr>
            </thead>
            <tbody>
              {hoja.map((f) =>
                f.tipo === 'seccion' ? (
                  <tr key={'s' + f.titulo} className="socios-seccion">
                    <td colSpan={5}>
                      {f.titulo} <span>{f.cantidad}</span>
                    </td>
                  </tr>
                ) : (
                  <FilaPrenda key={f.prenda.id} p={f.prenda} descuento={descuento} redondear={redondear} />
                ),
              )}
            </tbody>
          </table>

          {i === hojas.length - 1 && (
            <div className="socios-totales">
              <div>
                <span>Prendas</span>
                <strong>{todas.length}</strong>
              </div>
              <div>
                <span>Total al público</span>
                <strong>{cop(totalPublico)}</strong>
              </div>
              <div>
                <span>Total precio socio</span>
                <strong>{cop(totalSocio)}</strong>
              </div>
              <div>
                <span>Ganancia del socio</span>
                <strong>{cop(totalPublico - totalSocio)}</strong>
              </div>
            </div>
          )}

          <footer className="revista-hoja-pie">
            <span>Solo para socios · {hoy}</span>
            <span>
              {i + 1} / {hojas.length}
            </span>
          </footer>
        </section>
      ))}
    </>
  )
}

function FilaPrenda({ p, descuento, redondear }: { p: PrendaCatalogo; descuento: number; redondear: boolean }) {
  const socio = precioSocio(p.precio, descuento, redondear)
  const t = tallas(p)
  return (
    <tr>
      <td className="socios-foto">{p.fotos[0] && <img src={urlFotoAncho(p.fotos[0], 256)} alt="" />}</td>
      <td className="socios-prenda">
        <div className="socios-prenda-caja">
          <span className="socios-codigo">{codigoPrenda(p.id)}</span>
          <strong>{p.nombre.replace(/[.,]$/, '')}</strong>
          <span className="socios-detalle">
            {[p.marca?.trim().replace(/\.$/, ''), t ? `Talla ${t}` : 'Talla por confirmar'].filter(Boolean).join(' · ')}
          </span>
        </div>
      </td>
      <td className="socios-num">{cop(p.precio)}</td>
      <td className="socios-num socios-socio">{cop(socio)}</td>
      <td className="socios-num">{cop(p.precio - socio)}</td>
    </tr>
  )
}

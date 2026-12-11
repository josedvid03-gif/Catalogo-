import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, datos, urlFotoAncho } from '../lib/supabase'
import { useCarga } from '../lib/hooks'
import { codigoPrenda, hoyColombia, nombreMes, ordenTalla } from '../lib/format'
import type { PrendaCatalogo, TiendaCatalogo } from './catalogo/datos'
import { claveCategoria, plural } from './catalogo/categorias'
import { CajaError, Cargando, Vacio } from '../components/Comunes'
import { Icono } from '../components/Icono'
import { ListaSocios, contarHojasSocios } from '../components/ListaSocios'

type FiltroGenero = '' | 'hombre' | 'mujer'
type Documento = 'revista' | 'socios'

function leerDescuento(): number {
  try {
    const n = Number(localStorage.getItem('socios-descuento'))
    return n > 0 && n < 100 ? n : 30
  } catch {
    return 30
  }
}

/** Secciones que van primero, en este orden, cada una con su portada. */
const SECCIONES_PRINCIPALES = ['pantalon', 'camiseta', 'chaqueta']

type Hoja =
  | { tipo: 'seccion'; titulo: string; numero: number; cantidad: number; destacada: PrendaCatalogo }
  | { tipo: 'prendas'; seccion: string; prendas: PrendaCatalogo[] }

/** Tallas con unidades disponibles, en orden (S, M, L…). */
function tallasDisponibles(p: PrendaCatalogo): string[] {
  const t = new Set<string>()
  for (const v of p.variantes ?? []) if (v.disponible > 0 && v.talla?.trim()) t.add(v.talla.trim())
  return [...t].sort((a, b) => ordenTalla(a) - ordenTalla(b))
}

function fechaLarga(dia: string): string {
  return new Date(dia + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })
}

/**
 * Catálogo para revendedores, estilo revista y sin precios.
 * Se descarga en PDF con "Imprimir → Guardar como PDF" del navegador.
 */
export function Revista() {
  const mesTexto = nombreMes(hoyColombia().slice(0, 7)).split(' ')[0]
  const [titulo, setTitulo] = useState(`Colección ${mesTexto}`)
  const [genero, setGenero] = useState<FiltroGenero>('')
  const [categoria, setCategoria] = useState('')
  const [porPagina, setPorPagina] = useState<4 | 6>(4)
  const [conPrecio, setConPrecio] = useState(true)
  const [conMarca, setConMarca] = useState(true)
  const [preparando, setPreparando] = useState(false)
  const [documento, setDocumento] = useState<Documento>('revista')
  const [descuento, setDescuentoEstado] = useState(leerDescuento)
  const [redondear, setRedondear] = useState(true)
  const setDescuento = (n: number) => {
    setDescuentoEstado(n)
    try {
      if (n > 0 && n < 100) localStorage.setItem('socios-descuento', String(n))
    } catch {
      /* sin almacenamiento: solo dura esta visita */
    }
  }
  const descuentoValido = descuento > 0 && descuento < 100

  const carga = useCarga(async () => {
    const r = datos(await supabase.rpc('catalogo_publico')) as { tienda: TiendaCatalogo; productos: PrendaCatalogo[] }
    return r
  })

  // Solo para imprimir: oculta los menús de la app y usa el título como nombre del PDF.
  useEffect(() => {
    document.documentElement.classList.add('modo-revista')
    return () => document.documentElement.classList.remove('modo-revista')
  }, [])
  const tienda = carga.data?.tienda
  useEffect(() => {
    const antes = document.title
    const nombre = documento === 'socios' ? 'Lista de precios socios' : titulo.trim() || 'Catálogo'
    document.title = [nombre, conMarca ? tienda?.nombre?.replace(/_/g, ' ') : ''].filter(Boolean).join(' · ')
    return () => {
      document.title = antes
    }
  }, [titulo, conMarca, tienda?.nombre, documento])

  const disponibles = useMemo(
    () => (carga.data?.productos ?? []).filter((p) => (p.variantes ?? []).some((v) => v.disponible > 0)),
    [carga.data],
  )

  const categorias = useMemo(() => {
    const m = new Map<string, { nombre: string; n: number }>()
    for (const p of disponibles) {
      const c = p.categoria?.trim()
      if (!c) continue
      const k = claveCategoria(c)
      const x = m.get(k) ?? { nombre: c, n: 0 }
      x.n++
      m.set(k, x)
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n)
  }, [disponibles])

  // Prendas agrupadas en secciones: Pantalones, Camisetas, Chaquetas y luego el resto.
  const agrupado = useMemo(() => {
    const lista = disponibles.filter(
      (p) =>
        (!genero || !p.genero || p.genero === genero || p.genero === 'unisex') &&
        (!categoria || claveCategoria(p.categoria ?? '') === categoria),
    )
    const grupos = new Map<string, PrendaCatalogo[]>()
    for (const p of lista) {
      const k = p.categoria?.trim() ? claveCategoria(p.categoria) : '~otros'
      grupos.set(k, [...(grupos.get(k) ?? []), p])
    }
    const nombreDe = (k: string, ps: PrendaCatalogo[]) =>
      plural(categorias.find(([c]) => c === k)?.[1].nombre ?? ps[0].categoria ?? '')
    const porMarca = (ps: PrendaCatalogo[]) =>
      [...ps].sort((a, b) => (a.marca ?? '').localeCompare(b.marca ?? '') || a.nombre.localeCompare(b.nombre))

    // Primero Pantalones, Camisetas y Chaquetas (cada una en su sección); el resto va junto en "Más prendas".
    const secciones: { titulo: string; prendas: { cat: string; prenda: PrendaCatalogo }[] }[] = []
    for (const k of SECCIONES_PRINCIPALES) {
      const ps = grupos.get(k)
      if (!ps?.length) continue
      const titulo = nombreDe(k, ps)
      secciones.push({ titulo, prendas: porMarca(ps).map((prenda) => ({ cat: titulo, prenda })) })
      grupos.delete(k)
    }
    const resto = [...grupos.entries()].sort((a, b) =>
      a[0] === '~otros' ? 1 : b[0] === '~otros' ? -1 : b[1].length - a[1].length,
    )
    if (resto.length) {
      const prendas = resto.flatMap(([k, ps]) => {
        const cat = k === '~otros' ? 'Más prendas' : nombreDe(k, ps)
        return porMarca(ps).map((prenda) => ({ cat, prenda }))
      })
      secciones.push({ titulo: resto.length === 1 ? prendas[0].cat : secciones.length ? 'Más prendas' : 'Prendas', prendas })
    }
    return { secciones, lista }
  }, [disponibles, genero, categoria, categorias])

  // La revista: cada sección en sus hojas.
  const paginas = useMemo(() => {
    const { secciones, lista } = agrupado

    // Cada sección abre con su portada (la prenda más cara) y sigue con sus hojas.
    const out: Hoja[] = []
    secciones.forEach((sec, n) => {
      const destacada = [...sec.prendas.map((x) => x.prenda)].filter((p) => p.fotos[0]).sort((a, b) => b.precio - a.precio)[0]
      if (destacada) out.push({ tipo: 'seccion', titulo: sec.titulo, numero: n + 1, cantidad: sec.prendas.length, destacada })
      for (let i = 0; i < sec.prendas.length; i += porPagina) {
        const hoja = sec.prendas.slice(i, i + porPagina)
        const cats = [...new Set(hoja.map((x) => x.cat))]
        out.push({
          tipo: 'prendas',
          seccion: cats.length > 2 ? `${cats.slice(0, 2).join(' · ')} y más` : cats.join(' · '),
          prendas: hoja.map((x) => x.prenda),
        })
      }
    })
    return { paginas: out, total: lista.length, lista }
  }, [agrupado, porPagina])

  const seccionesSocios = useMemo(
    () => agrupado.secciones.map((s) => ({ titulo: s.titulo, prendas: s.prendas.map((x) => x.prenda) })),
    [agrupado],
  )
  const hojasTotal = documento === 'socios' ? contarHojasSocios(seccionesSocios) : paginas.paginas.length + 1

  // Portada: el pantalón, la chaqueta y la camiseta más caros (el precio no se imprime).
  // El pantalón va en el recuadro alto; si falta alguna categoría, se completa con lo más caro.
  const portada = useMemo(() => {
    const caras = paginas.lista.filter((p) => p.fotos[0]).sort((a, b) => b.precio - a.precio)
    const elegidas: PrendaCatalogo[] = []
    for (const cat of ['pantalon', 'chaqueta', 'camiseta']) {
      const p = caras.find((x) => claveCategoria(x.categoria ?? '') === cat && !elegidas.includes(x))
      if (p) elegidas.push(p)
    }
    for (const p of caras) {
      if (elegidas.length >= 3) break
      if (!elegidas.includes(p)) elegidas.push(p)
    }
    return elegidas
  }, [paginas.lista])
  const hoy = fechaLarga(hoyColombia())

  const descargar = async () => {
    setPreparando(true)
    // Espera a que carguen todas las fotos para que no salgan hojas en blanco.
    const fotos = [...document.querySelectorAll<HTMLImageElement>('.revista img')]
    await Promise.all(
      fotos.map((f) =>
        f.complete
          ? null
          : new Promise((ok) => {
              f.addEventListener('load', ok, { once: true })
              f.addEventListener('error', ok, { once: true })
            }),
      ),
    )
    setPreparando(false)
    window.print()
  }

  if (carga.error) return <CajaError mensaje={carga.error} reintentar={carga.recargar} />

  return (
    <div className="pagina">
      <div className="titulo-pagina no-imprimir">
        <Link to="/productos" className="btn-icono" aria-label="Volver a productos">
          <Icono nombre="atras" />
        </Link>
        <h1>Catálogo para revendedores</h1>
      </div>

      <div className="pestanas no-imprimir" role="tablist" aria-label="Documento">
        <button
          role="tab"
          aria-selected={documento === 'revista'}
          className={documento === 'revista' ? 'activa' : ''}
          onClick={() => setDocumento('revista')}
        >
          Catálogo sin precios
        </button>
        <button
          role="tab"
          aria-selected={documento === 'socios'}
          className={documento === 'socios' ? 'activa' : ''}
          onClick={() => setDocumento('socios')}
        >
          Precios socios
        </button>
      </div>

      <section className="tarjeta no-imprimir revista-opciones">
        {documento === 'revista' ? (
          <>
            <p className="sutil">
              Revista sin precios con las prendas disponibles hoy. Cada prenda lleva un código (AF-…): el revendedor te pide por
              código y talla, y tú lo buscas en Productos.
            </p>
            <label className="campo">
              <span>Título de la portada</span>
              <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={40} />
            </label>
          </>
        ) : (
          <>
            <p className="sutil">
              Lista solo para tus socios: precio al público (sugerido), precio para el socio con el descuento y lo que gana por
              prenda. Usa los mismos códigos y el mismo orden del catálogo.
            </p>
            <div className="fila-filtros socios-opciones">
              <label className="campo socios-porcentaje">
                <span>Descuento para socios</span>
                <span className="socios-porcentaje-caja">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={1}
                    max={90}
                    step={1}
                    value={Number.isNaN(descuento) ? '' : descuento}
                    onChange={(e) => setDescuento(e.target.valueAsNumber)}
                  />
                  %
                </span>
              </label>
              <label className="interruptor">
                <input type="checkbox" checked={redondear} onChange={(e) => setRedondear(e.target.checked)} />
                <span>Redondear a miles</span>
              </label>
            </div>
            {!descuentoValido && <p className="texto-aviso">Escribe un descuento entre 1 y 90 %.</p>}
          </>
        )}
        <div className="fila-filtros">
          <select value={genero} onChange={(e) => setGenero(e.target.value as FiltroGenero)} aria-label="Género">
            <option value="">Hombre y mujer</option>
            <option value="hombre">Solo hombre</option>
            <option value="mujer">Solo mujer</option>
          </select>
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoría">
            <option value="">Todas las categorías</option>
            {categorias.map(([k, c]) => (
              <option key={k} value={k}>
                {plural(c.nombre)} ({c.n})
              </option>
            ))}
          </select>
          {documento === 'revista' && (
            <select
              value={porPagina}
              onChange={(e) => setPorPagina(Number(e.target.value) as 4 | 6)}
              aria-label="Prendas por página"
            >
              <option value={4}>4 prendas por página</option>
              <option value={6}>6 prendas por página</option>
            </select>
          )}
        </div>
        <div className="fila-filtros">
          {documento === 'revista' && (
            <label className="interruptor">
              <input type="checkbox" checked={conPrecio} onChange={(e) => setConPrecio(e.target.checked)} />
              <span>Espacio para escribir el precio</span>
            </label>
          )}
          <label className="interruptor">
            <input type="checkbox" checked={conMarca} onChange={(e) => setConMarca(e.target.checked)} />
            <span>Logo y nombre de {tienda?.nombre ?? 'la tienda'}</span>
          </label>
        </div>
        <div className="revista-descargar">
          <button
            className="btn btn-primario"
            onClick={descargar}
            disabled={!paginas.total || preparando || (documento === 'socios' && !descuentoValido)}
          >
            <Icono nombre="descargar" /> {preparando ? 'Preparando fotos…' : 'Descargar PDF'}
          </button>
          <span className="sutil">
            {paginas.total} prenda{paginas.total === 1 ? '' : 's'} · {hojasTotal} página{hojasTotal === 1 ? '' : 's'}. En la
            ventana que se abre, elige <strong>Guardar como PDF</strong>.
          </span>
        </div>
      </section>

      {!carga.data ? (
        <Cargando />
      ) : paginas.total === 0 ? (
        <Vacio icono="prendas">No hay prendas disponibles con esos filtros.</Vacio>
      ) : documento === 'socios' ? (
        descuentoValido && (
          <div className="revista">
            <ListaSocios
              secciones={seccionesSocios}
              descuento={descuento}
              redondear={redondear}
              tienda={conMarca && tienda?.nombre ? tienda.nombre.replace(/_/g, ' ') : null}
              hoy={hoy}
            />
          </div>
        )
      ) : (
        <div className="revista">
          <section className="revista-pagina revista-portada">
            <div className="revista-portada-arriba">
              {conMarca && <img className="revista-portada-logo" src="/logo.png" alt="" />}
              {conMarca && tienda?.nombre && <p className="revista-portada-tienda">{tienda.nombre.replace(/_/g, ' ')}</p>}
            </div>
            {portada.length > 0 && (
              <div className={`revista-collage revista-collage-${portada.length}`}>
                {portada.map((p, i) => (
                  <img key={p.id} src={urlFotoAncho(p.fotos[0], i === 0 ? 1600 : 1080)} alt={p.nombre} />
                ))}
              </div>
            )}
            <div className="revista-portada-abajo">
              <h2 className="revista-portada-titulo">{titulo || 'Catálogo'}</h2>
              {conMarca && tienda?.eslogan && <p className="revista-portada-eslogan">{tienda.eslogan}</p>}
              <p className="revista-portada-pie">
                {paginas.total} prendas originales · Disponibles al {hoy}
                <br />
                Piezas únicas: confirma la talla antes de vender
              </p>
            </div>
          </section>

          {paginas.paginas.map((pg, i) =>
            pg.tipo === 'seccion' ? (
              <section key={i} className="revista-pagina revista-seccion">
                <div className="revista-seccion-foto">
                  <img src={urlFotoAncho(pg.destacada.fotos[0], 1600)} alt={pg.destacada.nombre} />
                  <span className="revista-codigo">{codigoPrenda(pg.destacada.id)}</span>
                </div>
                <div className="revista-seccion-texto">
                  <span className="revista-seccion-numero">{String(pg.numero).padStart(2, '0')}</span>
                  <h2>{pg.titulo}</h2>
                  <p>
                    {pg.cantidad} prenda{pg.cantidad === 1 ? '' : 's'} · Destacada: {pg.destacada.nombre.replace(/[.,]$/, '')}
                  </p>
                </div>
              </section>
            ) : (
              <section key={i} className={`revista-pagina revista-hoja revista-de-${porPagina}`}>
                <header className="revista-hoja-cabeza">
                  <span>{pg.seccion}</span>
                  {conMarca && tienda?.nombre && <span>{tienda.nombre.replace(/_/g, ' ')}</span>}
                </header>
                <div className="revista-rejilla">
                  {pg.prendas.map((p) => {
                    const tallas = tallasDisponibles(p)
                    const extras = p.fotos.slice(1, 4)
                    return (
                      <article key={p.id} className="revista-prenda">
                        <div className="revista-prenda-fotos">
                          <div className="revista-prenda-foto">
                            {p.fotos[0] ? <img src={urlFotoAncho(p.fotos[0], 1080)} alt={p.nombre} /> : <span>Sin foto</span>}
                            <span className="revista-codigo">{codigoPrenda(p.id)}</span>
                          </div>
                          {extras.length > 0 && (
                            <div
                              className="revista-miniaturas"
                              style={{ gridTemplateRows: `repeat(${extras.length}, minmax(0, 1fr))` }}
                            >
                              {extras.map((f) => (
                                <img key={f} src={urlFotoAncho(f, 384)} alt="" />
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="revista-prenda-info">
                          {p.marca?.trim() && <span className="revista-prenda-marca">{p.marca.replace(/\.$/, '')}</span>}
                          <strong className="revista-prenda-nombre">{p.nombre.replace(/[.,]$/, '')}</strong>
                          <span className="revista-prenda-tallas">
                            {tallas.length ? `Talla${tallas.length > 1 ? 's' : ''} ${tallas.join(' · ')}` : 'Talla por confirmar'}
                          </span>
                          {conPrecio && (
                            <span className="revista-prenda-precio">
                              Precio <i />
                            </span>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </div>
                <footer className="revista-hoja-pie">
                  <span>Disponibles al {hoy}</span>
                  <span>{i + 2}</span>
                </footer>
              </section>
            ),
          )}
        </div>
      )}
    </div>
  )
}

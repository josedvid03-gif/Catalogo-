import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { fotoResponsive, urlFoto } from '../../lib/supabase'
import { ENVIO_GRATIS_DESDE, conEnvioGratis, envioYCambios, PUBLICO, opinionesGoogle, ponerCanonica, ponerDatosGoogle } from '../../lib/dominio'
import { claveCategoria } from './categorias'
import { cop, enlaceWhatsapp, ordenTalla, varianteTexto } from '../../lib/format'
import { useAvisar } from '../../lib/aviso'
import { Cargando } from '../../components/Comunes'
import { EstadoPrenda } from '../../components/EstadoPrenda'
import { Icono } from '../../components/Icono'
import { TarjetaPrenda } from './Catalogo'
import { descuento, esNueva, esUnica, lineaMarca, urlPrendaPublica, useCatalogo } from './datos'
import { Descripcion, FraseImpulso, GuiaTallas, InfoCompra, Sellos, tablasPara } from './Ayudas'
import { OpinionesPrenda, PuntajePrenda } from './Opiniones'
import { BotonParecida } from './Drops'
import { ArmaTuPinta } from './Pinta'

export function PrendaPublica() {
  const { id } = useParams()
  // La lista de donde viene (con su sección y sus tallas), para volver a la misma.
  const { state } = useLocation()
  const avisar = useAvisar()
  const { prendas, vendidas, opiniones, tienda, cargando, agregar, setPedidoAbierto, pedido, registrar, medir } = useCatalogo()
  const p = prendas.find((x) => x.id === id)
  const opinionesPropias = useMemo(() => opiniones.filter((o) => o.producto_id === id), [opiniones, id])
  const [varianteId, setVarianteId] = useState<string | null>(null)
  const [foto, setFoto] = useState(0)
  const [verGuia, setVerGuia] = useState(false)
  const galeria = useRef<HTMLDivElement>(null)
  const botonCompra = useRef<HTMLButtonElement>(null)
  const [barraCompra, setBarraCompra] = useState(false)
  const [verCompartir, setVerCompartir] = useState(false)

  const variantes = useMemo(
    () =>
      [...(p?.variantes ?? [])].sort(
        (a, b) => a.color.localeCompare(b.color) || ordenTalla(a.talla) - ordenTalla(b.talla),
      ),
    [p],
  )

  useEffect(() => {
    window.scrollTo(0, 0)
    setFoto(0)
    setVarianteId(null)
  }, [id])
  useEffect(() => {
    if (variantes.length === 1) setVarianteId(variantes[0].id)
  }, [variantes])
  useEffect(() => {
    if (p && tienda) document.title = `${p.nombre} · ${tienda.nombre.replace(/_/g, ' ')}`
  }, [p, tienda])
  useEffect(() => {
    if (!id) return
    ponerCanonica(`/catalogo/p/${id}`)
    return () => ponerCanonica('/catalogo')
  }, [id])
  // Datos de producto para Google: así puede mostrar la prenda con foto, precio y disponibilidad.
  useEffect(() => {
    if (!p) return
    const enlace = `${PUBLICO}/catalogo/p/${p.id}`
    ponerDatosGoogle({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: p.nombre,
      description: p.descripcion || [p.marca, p.categoria].filter(Boolean).join(' · ') || p.nombre,
      image: p.fotos.map(urlFoto),
      url: enlace,
      sku: p.id,
      category: p.categoria || undefined,
      brand: p.marca ? { '@type': 'Brand', name: p.marca } : undefined,
      ...opinionesGoogle(opinionesPropias),
      offers: {
        '@type': 'Offer',
        url: enlace,
        priceCurrency: 'COP',
        price: p.precio,
        availability: 'https://schema.org/InStock',
        itemCondition: 'https://schema.org/NewCondition',
        seller: { '@type': 'Organization', name: 'Alma Fuerte' },
        ...envioYCambios(p.precio),
      },
    })
    return () => ponerDatosGoogle(null)
  }, [p, opinionesPropias])
  const idVista = p?.id
  useEffect(() => {
    if (idVista) medir('vista', idVista)
  }, [idVista, medir])

  // Barra de compra fija abajo cuando el botón principal ya quedó arriba, fuera de la pantalla.
  const hayPrenda = Boolean(p)
  useEffect(() => {
    if (!hayPrenda) return
    let cuadro = 0
    const revisar = () => {
      cancelAnimationFrame(cuadro)
      cuadro = requestAnimationFrame(() => {
        const b = botonCompra.current
        setBarraCompra(Boolean(b && b.getBoundingClientRect().bottom < 0))
      })
    }
    window.addEventListener('scroll', revisar, { passive: true })
    revisar()
    return () => {
      window.removeEventListener('scroll', revisar)
      cancelAnimationFrame(cuadro)
    }
  }, [hayPrenda])
  useEffect(() => {
    document.body.classList.toggle('con-barra-compra', barraCompra)
    return () => document.body.classList.remove('con-barra-compra')
  }, [barraCompra])

  const relacionadas = useMemo(() => {
    if (!p) return []
    return prendas
      .filter((x) => x.id !== p.id && ((x.categoria && p.categoria ? claveCategoria(x.categoria) === claveCategoria(p.categoria) : x.categoria === p.categoria) || (p.marca && x.marca === p.marca)))
      .slice(0, 4)
  }, [p, prendas])

  if (!p) {
    if (cargando) return <Cargando />
    // Enlace a una pieza que ya se vendió (p. ej. desde un estado viejo): se muestra en gris y se ofrece algo parecido.
    const vendida = vendidas.find((x) => x.id === id)
    if (vendida) {
      const parecidas = prendas
        .filter((x) => vendida.categoria && x.categoria && claveCategoria(x.categoria) === claveCategoria(vendida.categoria))
        .slice(0, 4)
      return (
        <main className="cat-cuerpo">
          <div className="cat-prenda-vendida">
            <div className="cat-vendida cat-prenda-vendida-foto">
              <span className="cat-nuevo-foto">
                {vendida.fotos[0] && <img {...fotoResponsive(vendida.fotos[0], '(min-width: 480px) 420px, 100vw')} alt={vendida.nombre} />}
                <span className="cat-vendida-sello">{vendida.estado === 'vendida' ? 'Vendida' : 'Separada'}</span>
              </span>
            </div>
            <div className="cat-prenda-vendida-info">
              {vendida.marca && <span className="cat-prenda-vendida-marca">{vendida.marca}</span>}
              <h1>{vendida.nombre}</h1>
              <p>
                {vendida.estado === 'vendida'
                  ? 'Esta pieza ya se vendió. Era única, pero te podemos conseguir algo parecido.'
                  : 'Esta pieza está separada por otro cliente. Si no la recoge, vuelve a estar disponible.'}
              </p>
              <BotonParecida prenda={vendida} className="cat-btn cat-btn-oscuro" />
              <Link to="/catalogo" className="cat-btn cat-btn-contorno-oscuro">
                Ver el catálogo
              </Link>
            </div>
          </div>
          {parecidas.length > 0 && (
            <section className="cat-relacionadas">
              <h2>También te puede gustar</h2>
              <div className="cat-rejilla">
                {parecidas.map((x) => (
                  <TarjetaPrenda key={x.id} prenda={x} />
                ))}
              </div>
            </section>
          )}
        </main>
      )
    }
    return (
      <main className="cat-cuerpo">
        <div className="vacio">
          <Icono nombre="prendas" tam={32} />
          <div>
            Esta prenda ya no está disponible. <Link to="/catalogo">Ver el catálogo</Link>
          </div>
        </div>
      </main>
    )
  }

  const d = descuento(p)
  const hayGuia = tablasPara(tienda?.guia_tallas, p.categoria).length > 0
  const elegida = variantes.find((v) => v.id === varianteId)
  const enPedido = pedido.find((l) => l.varianteId === varianteId)

  const agregarABolsa = () => {
    if (!elegida) return
    agregar(p, elegida)
    medir('bolsa', p.id)
    avisar('Agregado a tu bolsa')
  }
  /** Para quien compra una sola prenda: la agrega y abre el pedido de una vez (datos de envío y WhatsApp). */
  const comprarAhora = () => {
    if (!elegida) return
    if (!enPedido) agregar(p, elegida)
    medir('comprar', p.id)
    setPedidoAbierto(true)
  }

  const mensajePregunta = (pregunta: string) =>
    `Hola 👋 ${pregunta}${pregunta.endsWith('?') ? '' : ':'}\n${p.nombre}${
      elegida ? ` — Talla ${varianteTexto(elegida.talla, elegida.color)}` : ''
    } — ${cop(p.precio)}\n${urlPrendaPublica(p.id)}`

  const irAFoto = (i: number) => {
    setFoto(i)
    const g = galeria.current
    if (g) g.scrollTo({ left: g.clientWidth * i, behavior: 'smooth' })
  }

  return (
    <main className="cat-cuerpo cat-detalle">
      <Link to={`/catalogo${state?.lista ?? ''}`} className="cat-volver">
        <Icono nombre="atras" tam={18} /> Catálogo
      </Link>

      <div className="cat-detalle-grid">
        <div className="cat-galeria-marco">
          {p.fotos.length > 0 ? (
            <>
              <div
                className="cat-galeria"
                ref={galeria}
                onScroll={(e) => {
                  const g = e.currentTarget
                  setFoto(Math.round(g.scrollLeft / g.clientWidth))
                }}
              >
                {p.fotos.map((f, i) => (
                  <img
                    key={f}
                    {...fotoResponsive(f, '(min-width: 900px) 50vw, 100vw', [640, 1080, 1600])}
                    alt={`${p.nombre} foto ${i + 1}`}
                    loading={i ? 'lazy' : 'eager'}
                  />
                ))}
              </div>
              {p.fotos.length > 1 && (
                <div className="cat-puntos">
                  {p.fotos.map((f, i) => (
                    <button
                      key={f}
                      className={i === foto ? 'activo' : ''}
                      onClick={() => irAFoto(i)}
                      aria-label={`Foto ${i + 1}`}
                    />
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="cat-sin-foto cat-sin-foto-grande">
              <img src="/logo.png" alt="" width="120" height="120" />
            </div>
          )}
          <div className="cat-insignias">
            {d > 0 && <span className="cat-insignia cat-insignia-rebaja">-{d}%</span>}
            {esNueva(p) && <span className="cat-insignia">Nuevo</span>}
            {esUnica(p) && <span className="cat-insignia cat-insignia-unica">Pieza única</span>}
          </div>
          <button className="cat-foto-compartir" onClick={() => setVerCompartir(true)} aria-label="Compartir">
            <Icono nombre="compartir" tam={20} />
          </button>
        </div>

        <div className="cat-detalle-info">
          {lineaMarca(p) && <span className="cat-marca">{lineaMarca(p)}</span>}
          <h1 className="cat-detalle-nombre">{p.nombre}</h1>
          <PuntajePrenda productoId={p.id} />
          <p className="cat-precio cat-precio-grande">
            <span className={d ? 'cat-precio-rebaja' : ''}>{cop(p.precio)}</span>
            {d > 0 && (
              <>
                <s>{cop(p.precio_antes!)}</s>
                <span className="cat-ahorro">Ahorras {cop(p.precio_antes! - p.precio)}</span>
              </>
            )}
          </p>
          <p className={`cat-envio-linea ${conEnvioGratis(p.precio) ? 'cat-envio-linea-gratis' : ''}`}>
            <Icono nombre="camion" tam={18} />
            {conEnvioGratis(p.precio) ? (
              <span>
                <strong>Envío gratis</strong> con esta prenda
              </span>
            ) : (
              <span>Envío gratis en compras de más de {cop(ENVIO_GRATIS_DESDE)}</span>
            )}
          </p>

          {variantes.length > 0 && (
            <div className="cat-elegir">
              <span className="cat-etiqueta cat-etiqueta-fila">
                <span>
                  {variantes.length === 1 ? 'Talla' : 'Elige tu talla'}
                  {esUnica(p) ? (
                    <em> · Pieza única, solo 1 disponible</em>
                  ) : (
                    elegida && elegida.disponible === 1 && <em> · ¡Última unidad!</em>
                  )}
                </span>
                {hayGuia && (
                  <button className="enlace" onClick={() => setVerGuia(true)}>
                    Guía de tallas
                  </button>
                )}
              </span>
              <div className="cat-tallas">
                {variantes.map((v) => (
                  <button
                    key={v.id}
                    className={`cat-talla ${varianteId === v.id ? 'activo' : ''}`}
                    onClick={() => setVarianteId(v.id)}
                    aria-pressed={varianteId === v.id}
                  >
                    {varianteTexto(v.talla, v.color) || 'Única'}
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            ref={botonCompra}
            className="cat-btn cat-btn-oscuro cat-btn-bloque"
            disabled={!elegida}
            onClick={() => comprarAhora()}
          >
            {elegida ? 'Comprar ahora' : 'Elige una talla'}
          </button>
          <button
            className="cat-btn cat-btn-contorno-oscuro cat-btn-bloque cat-btn-agregar"
            disabled={!elegida}
            onClick={() => agregarABolsa()}
          >
            <Icono nombre="bolsa" tam={18} />
            {enPedido ? 'Agregar otra a la bolsa' : 'Agregar a la bolsa'}
          </button>
          {enPedido && (
            <button className="enlace centrado" onClick={() => setPedidoAbierto(true)}>
              Ver mi pedido →
            </button>
          )}

          <div className="cat-acciones-sec">
            {tienda?.whatsapp && (
              <a
                className="cat-btn cat-btn-contorno-oscuro"
                href={enlaceWhatsapp(tienda.whatsapp, mensajePregunta('Me interesa'))}
                onClick={() => registrar({ tipo: 'pregunta', mensaje: mensajePregunta('Me interesa'), producto_id: p.id, producto_nombre: p.nombre })}
                target="_blank"
                rel="noreferrer"
              >
                <Icono nombre="chat" tam={18} /> Preguntar
              </a>
            )}
            <button className="cat-btn cat-btn-contorno-oscuro" onClick={() => setVerCompartir(true)}>
              <Icono nombre="compartir" tam={18} /> Compartir
            </button>
          </div>

          {tienda?.whatsapp && (
            <div className="cat-preguntas">
              <span className="cat-etiqueta">Pregúntanos por WhatsApp</span>
              <div className="cat-preguntas-lista">
                {[
                  '¿Está disponible?',
                  '¿Tienen otra talla o color?',
                  '¿Cuánto cuesta el envío a mi ciudad?',
                  '¿Me envías más fotos o un video?',
                  '¿Me la pueden apartar?',
                ].map((pregunta) => (
                  <a
                    key={pregunta}
                    className="cat-pregunta"
                    href={enlaceWhatsapp(tienda.whatsapp!, mensajePregunta(pregunta))}
                    onClick={() =>
                      registrar({ tipo: 'pregunta', mensaje: mensajePregunta(pregunta), producto_id: p.id, producto_nombre: p.nombre })
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    {pregunta}
                  </a>
                ))}
              </div>
            </div>
          )}

          {p.descripcion && <Descripcion texto={p.descripcion} />}

          <FraseImpulso />
          <Sellos />
          <InfoCompra compacta />

          <ul className="cat-datos">
            {p.categoria && (
              <li>
                <span>Categoría</span>
                <strong>{p.categoria}</strong>
              </li>
            )}
            {p.marca && (
              <li>
                <span>Marca</span>
                <strong>{p.marca}</strong>
              </li>
            )}
          </ul>
          {tienda?.info && <p className="cat-info-tienda">{tienda.info}</p>}
        </div>
      </div>

      <ArmaTuPinta key={p.id} con={p} />

      <OpinionesPrenda productoId={p.id} />

      {barraCompra && (
        <div className="cat-barra-compra">
          <span className="cat-barra-compra-precio">
            <strong className={d ? 'cat-precio-rebaja' : ''}>{cop(p.precio)}</strong>
            {d > 0 && <s>{cop(p.precio_antes!)}</s>}
          </span>
          <button
            className="cat-btn cat-btn-oscuro"
            onClick={() => {
              if (!elegida) {
                document.querySelector('.cat-elegir')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                return
              }
              comprarAhora()
            }}
          >
            {elegida ? 'Comprar ahora' : 'Elegir talla'}
          </button>
        </div>
      )}
      <GuiaTallas categoria={p.categoria} abierta={verGuia} onCerrar={() => setVerGuia(false)} />

      {relacionadas.length > 0 && (
        <section className="cat-relacionadas">
          <h2>También te puede gustar</h2>
          <div className="cat-rejilla">
            {relacionadas.map((x) => (
              <TarjetaPrenda key={x.id} prenda={x} />
            ))}
          </div>
        </section>
      )}
      <EstadoPrenda
        abierta={verCompartir}
        onCerrar={() => setVerCompartir(false)}
        fotos={p.fotos}
        url={urlPrendaPublica(p.id)}
        pedidoInicial="whatsapp"
        datos={{
          nombre: p.nombre,
          marca: p.marca,
          genero: p.genero,
          precio: p.precio,
          precio_antes: p.precio_antes,
          foto: p.fotos[0] ?? null,
          unica: esUnica(p),
          tienda: tienda?.nombre ?? '',
          whatsapp: tienda?.whatsapp ?? null,
          instagram: tienda?.instagram ?? null,
        }}
      />
    </main>
  )
}

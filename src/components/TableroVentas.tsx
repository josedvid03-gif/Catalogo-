import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, datos } from '../lib/supabase'
import { useCarga } from '../lib/hooks'
import { cop, hoyColombia, mesActual, moverMes, nombreMes, num, ordenTalla, rangoMes } from '../lib/format'
import { fechaColombia } from '../lib/inversiones'
import { GENEROS, type Genero, type MetodoPago } from '../lib/types'
import { CajaError, Cargando, Dato, Vacio } from './Comunes'
import { nombreMetodo } from './MetodoPago'
import { Icono } from './Icono'
import { claveCategoria } from '../pages/catalogo/categorias'

interface ItemT {
  producto_id: string | null
  variante_id: string | null
  descripcion: string
  cantidad: number
  precio_unit: number
  costo_unit: number
}
interface VentaT {
  id: string
  fecha: string
  total: number
  costo_total: number
  metodo_pago: MetodoPago
  cliente_id: string | null
  venta_items: ItemT[]
}
interface ProductoT {
  id: string
  nombre: string
  marca: string | null
  categoria: string | null
  genero?: Genero | null
  created_at: string
  costo: number
  precio: number
  activo: boolean
}
interface InvT {
  id: string
  producto_id: string
  talla: string
  disponible: number
  activo: boolean
}

type Grupo = 'marcas' | 'categorias' | 'genero'

/** Días que una prenda puede estar en tienda antes de considerarla "quieta". */
const DIAS_QUIETA = 60
const DIA = 86_400_000
const SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const COLORES_METODO = ['var(--acento)', 'var(--bien)', 'var(--aviso)', 'var(--texto-2)', 'var(--mal)']

/** Meses que se muestran en "Mes a mes" (terminando en el mes elegido). */
const MESES_HISTORIA = 6

/** 1.250.000 → "1,3 M"; 450.000 → "450 mil" */
function corto(n: number): string {
  const a = Math.abs(n)
  const s = n < 0 ? '−' : ''
  if (a >= 1_000_000) return `${s}${(a / 1_000_000).toLocaleString('es-CO', { maximumFractionDigits: 2 })} M`
  if (a >= 1_000) return `${s}${Math.round(a / 1_000)} mil`
  return `${s}${a}`
}

const mesCorto = (mes: string) => new Date(mes + '-15T12:00:00').toLocaleDateString('es-CO', { month: 'short' }).replace('.', '')

/** Talla de la línea vendida: la de la variante o, si se borró, la que quedó escrita al final ("… · L"). */
function tallaDe(it: ItemT, tallas: Map<string, string>): string {
  const t = (it.variante_id && tallas.get(it.variante_id)) || it.descripcion.split(' · ').slice(1).pop()?.split(' / ')[0] || ''
  const limpia = t.trim()
  if (!limpia) return 'Sin talla'
  return /^[a-z]+$/i.test(limpia) && limpia.length <= 4 ? limpia.toUpperCase() : limpia
}

interface Resumen {
  vendido: number
  costo: number
  gastos: number
  ventas: number
  prendas: number
}
function resumir(vs: VentaT[], gastos: number): Resumen & { bruta: number; neta: number; ticket: number; margen: number } {
  const vendido = vs.reduce((s, v) => s + v.total, 0)
  const costo = vs.reduce((s, v) => s + v.costo_total, 0)
  const prendas = vs.reduce((s, v) => s + v.venta_items.reduce((x, i) => x + i.cantidad, 0), 0)
  const bruta = vendido - costo
  return {
    vendido,
    costo,
    gastos,
    ventas: vs.length,
    prendas,
    bruta,
    neta: bruta - gastos,
    ticket: vs.length ? vendido / vs.length : 0,
    margen: vendido ? bruta / vendido : 0,
  }
}

/** "▲ 25 % vs 1–11 nov" */
function cambio(actual: number, antes: number, contra: string): string {
  if (!antes) return actual ? `${contra}: sin ventas` : ''
  const p = Math.round(((actual - antes) / Math.abs(antes)) * 100)
  if (p === 0) return `Igual que ${contra}`
  return `${p > 0 ? '▲' : '▼'} ${Math.abs(p)} % vs ${contra}`
}

export function TableroVentas({ mes }: { mes: string }) {
  const [grupo, setGrupo] = useState<Grupo>('marcas')
  const anterior = moverMes(mes, -1)

  const carga = useCarga(async () => {
    const primerMes = moverMes(mes, -(MESES_HISTORIA - 1))
    const desde = rangoMes(primerMes).desde
    const { desde: inicioMes, hasta } = rangoMes(mes)
    const [vs, gs, ps, inv] = await Promise.all([
      supabase
        .from('ventas')
        .select(
          'id, fecha, total, costo_total, metodo_pago, cliente_id, venta_items(producto_id, variante_id, descripcion, cantidad, precio_unit, costo_unit)',
        )
        .eq('anulada', false)
        .gte('fecha', desde)
        .lt('fecha', hasta),
      supabase.from('gastos').select('fecha, categoria, monto').gte('fecha', `${primerMes}-01`).lt('fecha', hasta.slice(0, 10)),
      supabase.from('productos').select('*'),
      supabase.from('inventario').select('id, producto_id, talla, disponible, activo'),
    ])
    const ventas = datos(vs) as VentaT[]
    // Clientes que ya habían comprado antes de este mes (para saber quién vuelve).
    const ids = [...new Set(ventas.filter((v) => v.cliente_id && v.fecha >= inicioMes).map((v) => v.cliente_id!))]
    let antiguos: string[] = []
    if (ids.length) {
      const r = await supabase
        .from('ventas')
        .select('cliente_id')
        .in('cliente_id', ids)
        .eq('anulada', false)
        .lt('fecha', inicioMes)
      antiguos = r.error ? [] : (r.data as { cliente_id: string }[]).map((x) => x.cliente_id)
    }
    return {
      ventas,
      // Sin la tabla de gastos (falta actualización) se calcula sin gastos.
      gastos: gs.error ? [] : (gs.data as { fecha: string; categoria: string; monto: number }[]),
      productos: datos(ps) as ProductoT[],
      inventario: datos(inv) as InvT[],
      antiguos: new Set(antiguos),
    }
  }, [mes, anterior])

  const t = useMemo(() => {
    if (!carga.data) return null
    const { ventas, gastos, productos, inventario, antiguos } = carga.data
    const hoy = hoyColombia()
    const enCurso = mes === mesActual()
    // Mes en curso: se compara con los mismos días del mes anterior (1 al día de hoy).
    const corte = enCurso ? Number(hoy.slice(8, 10)) : 31
    const contra = enCurso ? `1–${corte} ${mesCorto(anterior)}` : mesCorto(anterior)

    const diaDe = (iso: string) => fechaColombia(iso)
    const actuales = ventas.filter((v) => diaDe(v.fecha).startsWith(mes))
    const previas = ventas.filter((v) => diaDe(v.fecha).startsWith(anterior) && Number(diaDe(v.fecha).slice(8, 10)) <= corte)
    const gastosMes = gastos.filter((g) => g.fecha.startsWith(mes))
    const gastosPrev = gastos.filter((g) => g.fecha.startsWith(anterior) && Number(g.fecha.slice(8, 10)) <= corte)
    const ahora = resumir(
      actuales,
      gastosMes.reduce((s, g) => s + g.monto, 0),
    )
    const antes = resumir(
      previas,
      gastosPrev.reduce((s, g) => s + g.monto, 0),
    )

    const porCategoriaGasto = new Map<string, number>()
    for (const g of gastosMes) porCategoriaGasto.set(g.categoria, (porCategoriaGasto.get(g.categoria) ?? 0) + g.monto)
    const gastoMayor = [...porCategoriaGasto.entries()].sort((a, b) => b[1] - a[1])[0]

    // Mes a mes (los últimos meses, terminando en el elegido)
    const historia = Array.from({ length: MESES_HISTORIA }, (_, i) => moverMes(mes, i - (MESES_HISTORIA - 1))).map((mm) => {
      const r = resumir(
        ventas.filter((v) => diaDe(v.fecha).startsWith(mm)),
        gastos.filter((g) => g.fecha.startsWith(mm)).reduce((s, g) => s + g.monto, 0),
      )
      return { mes: mm, vendido: r.vendido, neta: r.neta, prendas: r.prendas, enCurso: mm === mesActual() }
    })
    // Promedio: meses completos desde la primera venta (un mes sin ventas después de esa fecha sí cuenta, como $0).
    const primera = historia.findIndex((h) => h.vendido > 0)
    const completos = primera < 0 ? [] : historia.slice(primera).filter((h) => !h.enCurso)
    const promedioMes = completos.length ? completos.reduce((s, h) => s + h.vendido, 0) / completos.length : 0
    const mejorMes = historia.reduce((b, h) => (h.vendido > b.vendido ? h : b), historia[0])

    // Día a día
    const [y, m] = mes.split('-').map(Number)
    const diasMes = new Date(y, m, 0).getDate()
    const porDia = Array.from({ length: diasMes }, () => 0)
    for (const v of actuales) porDia[Number(diaDe(v.fecha).slice(8, 10)) - 1] += v.total
    const mejorDia = porDia.reduce((b, v, i) => (v > porDia[b] ? i : b), 0)
    // Día de la semana: con los últimos meses para tener más datos.
    const semana = SEMANA.map(() => ({ ventas: 0, vendido: 0 }))
    for (const v of ventas) {
      const d = new Date(diaDe(v.fecha) + 'T12:00:00').getDay()
      semana[d].ventas++
      semana[d].vendido += v.total
    }
    const mejorSemana = semana.reduce((b, s, i) => (s.vendido > semana[b].vendido ? i : b), 0)

    // Tallas: vendidas este mes vs. lo que queda disponible ahora.
    const tallaVariante = new Map(inventario.map((i) => [i.id, i.talla]))
    const prod = new Map(productos.map((p) => [p.id, p]))
    const vendidasTalla = new Map<string, number>()
    for (const v of actuales)
      for (const it of v.venta_items) {
        const tl = tallaDe(it, tallaVariante)
        vendidasTalla.set(tl, (vendidasTalla.get(tl) ?? 0) + it.cantidad)
      }
    const quedanTalla = new Map<string, number>()
    for (const i of inventario) {
      if (!i.activo || i.disponible <= 0 || prod.get(i.producto_id)?.activo === false) continue
      const tl = tallaDe({ variante_id: i.id, descripcion: '' } as ItemT, tallaVariante)
      quedanTalla.set(tl, (quedanTalla.get(tl) ?? 0) + i.disponible)
    }
    const tallas = [...new Set([...vendidasTalla.keys(), ...quedanTalla.keys()])]
      .map((nombre) => ({
        nombre,
        vendidas: vendidasTalla.get(nombre) ?? 0,
        quedan: quedanTalla.get(nombre) ?? 0,
      }))
      .filter((x) => x.vendidas > 0 || x.quedan > 0)
      .sort(
        (a, b) => ordenTalla(a.nombre === 'Sin talla' ? '~' : a.nombre) - ordenTalla(b.nombre === 'Sin talla' ? '~' : b.nombre),
      )

    // Marcas / categorías / género
    const agrupar = (nombreDe: (p: ProductoT | undefined) => string) => {
      // "Pantalón" y "Pantalon", o "Tommy Hilfiger." y "Tommy Hilfiger", cuentan juntos;
      // se muestra la forma más usada en el inventario (con tilde si empata).
      const limpio = (n: string) => n.replace(/[.\s]+$/, '')
      const formas = new Map<string, Map<string, number>>()
      for (const p of productos) {
        const n = limpio(nombreDe(p))
        const f = formas.get(claveCategoria(n)) ?? new Map<string, number>()
        f.set(n, (f.get(n) ?? 0) + 1)
        formas.set(claveCategoria(n), f)
      }
      const puntaje = (n: string) => n.normalize('NFD').length - n.length + (n.match(/(^|\s)\p{Lu}/gu)?.length ?? 0)
      const g = new Map<string, { nombre: string; unidades: number; vendido: number; ganancia: number }>()
      for (const v of actuales)
        for (const it of v.venta_items) {
          const n = limpio(nombreDe(it.producto_id ? prod.get(it.producto_id) : undefined))
          const k = claveCategoria(n)
          const f = formas.get(k)
          const nombre = f ? [...f.entries()].sort((a, b) => b[1] - a[1] || puntaje(b[0]) - puntaje(a[0]))[0][0] : n
          const x = g.get(k) ?? { nombre, unidades: 0, vendido: 0, ganancia: 0 }
          x.unidades += it.cantidad
          x.vendido += it.cantidad * it.precio_unit
          x.ganancia += it.cantidad * (it.precio_unit - it.costo_unit)
          g.set(k, x)
        }
      return [...g.values()].sort((a, b) => b.vendido - a.vendido)
    }
    const grupos = {
      marcas: agrupar((p) => p?.marca?.trim() || 'Sin marca'),
      categorias: agrupar((p) => p?.categoria?.trim() || 'Sin categoría'),
      genero: agrupar((p) => (p?.genero ? GENEROS[p.genero] : 'Sin definir')),
    }

    // Prendas que más plata dejaron
    const lineas = actuales.flatMap((v) =>
      v.venta_items.map((it) => {
        const p = it.producto_id ? prod.get(it.producto_id) : undefined
        return {
          descripcion: it.descripcion,
          vendido: it.cantidad * it.precio_unit,
          ganancia: it.cantidad * (it.precio_unit - it.costo_unit),
          sinCosto: it.costo_unit === 0 && it.precio_unit > 0,
          dias: p ? Math.max(0, Math.round((Date.parse(v.fecha) - Date.parse(p.created_at)) / DIA)) : null,
        }
      }),
    )
    const top = [...lineas]
      .filter((l) => !l.sinCosto)
      .sort((a, b) => b.ganancia - a.ganancia)
      .slice(0, 5)
    const conDias = lineas.filter((l) => l.dias !== null)
    const diasPromedio = conDias.length ? conDias.reduce((s, l) => s + l.dias!, 0) / conDias.length : null
    const sinCosto = lineas.filter((l) => l.sinCosto)

    // Métodos de pago
    const metodos = new Map<MetodoPago, number>()
    for (const v of actuales) metodos.set(v.metodo_pago, (metodos.get(v.metodo_pago) ?? 0) + v.total)
    const pagos = [...metodos.entries()].sort((a, b) => b[1] - a[1])

    // Clientes
    const clientesMes = new Set(actuales.filter((v) => v.cliente_id).map((v) => v.cliente_id!))
    const repiten = [...clientesMes].filter(
      (c) => antiguos.has(c) || actuales.filter((v) => v.cliente_id === c).length > 1,
    ).length
    const sinCliente = actuales.filter((v) => !v.cliente_id).length

    // Inventario quieto (hoy, no depende del mes)
    const disponible = new Map<string, number>()
    for (const i of inventario)
      if (i.activo) disponible.set(i.producto_id, (disponible.get(i.producto_id) ?? 0) + Math.max(0, i.disponible))
    const limite = Date.now() - DIAS_QUIETA * DIA
    const quietas = productos.filter((p) => p.activo && (disponible.get(p.id) ?? 0) > 0 && Date.parse(p.created_at) < limite)
    const quietasCosto = quietas.reduce((s, p) => s + p.costo * (disponible.get(p.id) ?? 0), 0)

    // Para decidir
    const ideas: {
      icono: 'alerta' | 'bolsa' | 'ventas' | 'prendas'
      texto: string
      enlace?: { a: string; texto: string }
    }[] = []
    const tallaFuerte = [...tallas]
      .filter((x) => x.nombre !== 'Sin talla' && x.nombre.toLowerCase() !== 'única')
      .sort((a, b) => b.vendidas - a.vendidas)[0]
    if (tallaFuerte && tallaFuerte.vendidas >= 2 && tallaFuerte.quedan <= tallaFuerte.vendidas)
      ideas.push({
        icono: 'bolsa',
        texto: `La ${tallaFuerte.nombre} es la talla que más se vende (${tallaFuerte.vendidas} este mes) y ${tallaFuerte.quedan ? `solo te ${tallaFuerte.quedan === 1 ? 'queda 1' : `quedan ${tallaFuerte.quedan}`}` : 'ya no te queda ninguna'}. Prioriza esa talla en la próxima compra.`,
        enlace: { a: '/reportes/compras', texto: 'Guía de compras' },
      })
    const mejorMarca = [...grupos.marcas].filter((g) => g.nombre !== 'Sin marca').sort((a, b) => b.ganancia - a.ganancia)[0]
    if (mejorMarca && mejorMarca.ganancia > 0)
      ideas.push({
        icono: 'ventas',
        texto: `${mejorMarca.nombre} es la marca que más plata te dejó: ${cop(mejorMarca.ganancia)} de ganancia en ${mejorMarca.unidades} prenda${mejorMarca.unidades === 1 ? '' : 's'}.`,
      })
    if (quietas.length)
      ideas.push({
        icono: 'prendas',
        texto: `${quietas.length} prenda${quietas.length === 1 ? ' lleva' : 's llevan'} más de ${DIAS_QUIETA} días sin venderse (${cop(quietasCosto)} invertidos). Una rebaja las mueve y libera plata para mercancía nueva.`,
        enlace: { a: '/productos/promociones', texto: 'Poner rebajas' },
      })
    if (sinCosto.length)
      ideas.push({
        icono: 'alerta',
        texto: `${sinCosto.length} prenda${sinCosto.length === 1 ? '' : 's'} vendida${sinCosto.length === 1 ? '' : 's'} este mes no tiene${sinCosto.length === 1 ? '' : 'n'} costo registrado, así que la ganancia sale más alta de lo real.`,
        enlace: { a: '/productos/costos', texto: 'Completar costos' },
      })

    return {
      enCurso,
      contra,
      historia,
      promedioMes,
      mejorMes,
      ahora,
      antes,
      gastoMayor,
      porDia,
      mejorDia,
      corte,
      semana,
      mejorSemana,
      tallas,
      grupos,
      top,
      diasPromedio,
      pagos,
      clientes: {
        total: clientesMes.size,
        repiten,
        nuevos: clientesMes.size - repiten,
        sinCliente,
      },
      ideas,
    }
  }, [carga.data, mes, anterior])

  if (carga.error) return <CajaError mensaje={carga.error} reintentar={carga.recargar} />
  if (!t) return <Cargando />

  const { ahora, antes } = t
  if (!ahora.ventas)
    return (
      <>
        <Vacio icono="ventas">
          {mes === mesActual() ? 'Todavía no hay ventas este mes para armar el tablero.' : 'No hubo ventas en este mes.'}
        </Vacio>
        {t.ideas.length > 0 && <Ideas ideas={t.ideas} />}
      </>
    )

  const maxDia = Math.max(1, ...t.porDia)
  const maxTalla = Math.max(1, ...t.tallas.map((x) => x.vendidas))
  const lista = t.grupos[grupo]
  const maxGrupo = Math.max(1, ...lista.map((g) => g.vendido))
  const totalPagos = t.pagos.reduce((s, [, v]) => s + v, 0) || 1

  return (
    <div className="tablero">
      <div className="datos tablero-datos">
        <Dato etiqueta="Vendido" valor={cop(ahora.vendido)} nota={cambio(ahora.vendido, antes.vendido, t.contra)} />
        <Dato
          etiqueta="Ganancia neta"
          valor={cop(ahora.neta)}
          tono={ahora.neta >= 0 ? 'bien' : 'mal'}
          nota={ahora.gastos ? 'Ventas − costo − gastos' : 'Ventas − costo (sin gastos este mes)'}
        />
        <Dato
          etiqueta="Prendas vendidas"
          valor={num(ahora.prendas)}
          nota={`${ahora.ventas} venta${ahora.ventas === 1 ? '' : 's'} · ${cambio(ahora.prendas, antes.prendas, t.contra) || 'primer mes'}`}
        />
        <Dato etiqueta="Ticket promedio" valor={cop(ahora.ticket)} nota={cambio(ahora.ticket, antes.ticket, t.contra)} />
        <Dato
          etiqueta="Margen"
          valor={`${Math.round(ahora.margen * 100)} %`}
          nota={`De cada $100.000 vendidos, ${cop(Math.round(ahora.margen * 100) * 1000)} son ganancia`}
        />
        <Dato
          etiqueta="Gastos"
          valor={cop(ahora.gastos)}
          nota={t.gastoMayor ? `El mayor: ${t.gastoMayor[0]} (${cop(t.gastoMayor[1])})` : 'Se anotan en Caja'}
        />
      </div>

      <MesAMes historia={t.historia} mes={mes} promedio={t.promedioMes} mejor={t.mejorMes} />

      {t.ideas.length > 0 && <Ideas ideas={t.ideas} />}

      <section className="tarjeta">
        <h2>Día a día</h2>
        <p className="sutil">
          Mejor día: <strong className="texto-principal">{t.mejorDia + 1}</strong> con {cop(t.porDia[t.mejorDia])}. Los{' '}
          <strong className="texto-principal">{SEMANA[t.mejorSemana]}</strong> son los que más vendes (últimos {MESES_HISTORIA}{' '}
          meses).
        </p>
        <div className="tablero-dias" role="img" aria-label="Ventas por día del mes">
          {t.porDia.map((v, i) => (
            <span
              key={i}
              className={`tablero-dia ${t.enCurso && i + 1 > t.corte ? 'futuro' : ''} ${i === t.mejorDia ? 'mejor' : ''}`}
              title={`Día ${i + 1}: ${cop(v)}`}
            >
              <span style={{ height: `${(v / maxDia) * 100}%` }} />
            </span>
          ))}
        </div>
        <div className="tablero-dias-eje">
          {t.porDia.map((_, i) => (
            <span key={i}>{[0, 4, 9, 14, 19, 24].includes(i) || i === t.porDia.length - 1 ? i + 1 : ''}</span>
          ))}
        </div>
      </section>

      {t.tallas.length > 0 && (
        <section className="tarjeta">
          <h2>Tallas</h2>
          <p className="sutil">Lo que se vendió este mes y lo que te queda disponible hoy de cada talla.</p>
          <ul className="tablero-tallas">
            {t.tallas.map((x) => {
              const poca = x.vendidas >= 2 && x.quedan <= x.vendidas
              return (
                <li key={x.nombre}>
                  <strong>{x.nombre}</strong>
                  <div className="barra-h" title={`${x.vendidas} vendidas`}>
                    <span style={{ width: `${(x.vendidas / maxTalla) * 100}%` }} />
                  </div>
                  <span className="tablero-tallas-num">{x.vendidas} vend.</span>
                  <span className={`tablero-tallas-num ${poca ? 'tono-mal' : 'sutil'}`}>
                    {x.quedan} {x.quedan === 1 ? 'queda' : 'quedan'}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section className="tarjeta">
        <div className="seccion-cabeza">
          <h2>Qué se vendió</h2>
          <div className="pestanas pestanas-sm" role="tablist">
            {(
              [
                ['marcas', 'Marcas'],
                ['categorias', 'Categorías'],
                ['genero', 'Género'],
              ] as const
            ).map(([k, txt]) => (
              <button
                key={k}
                role="tab"
                aria-selected={grupo === k}
                className={grupo === k ? 'activa' : ''}
                onClick={() => setGrupo(k)}
              >
                {txt}
              </button>
            ))}
          </div>
        </div>
        <ul className="barras-h">
          {lista.slice(0, 8).map((g) => (
            <li key={g.nombre}>
              <div className="fila-total">
                <strong>{g.nombre}</strong>
                <span>
                  {g.unidades} und · {cop(g.vendido)}
                </span>
              </div>
              <div className="barra-h">
                <span style={{ width: `${(g.vendido / maxGrupo) * 100}%` }} />
              </div>
              <span className="sutil">
                Ganancia {cop(g.ganancia)}
                {g.vendido > 0 && ` · margen ${Math.round((g.ganancia / g.vendido) * 100)} %`}
              </span>
            </li>
          ))}
        </ul>
        {lista.length > 8 && <p className="sutil">Y {lista.length - 8} más.</p>}
      </section>

      {t.top.length > 0 && (
        <section className="tarjeta">
          <h2>Las que más plata dejaron</h2>
          {t.diasPromedio !== null && (
            <p className="sutil">
              En promedio una prenda se vende <strong className="texto-principal">{Math.round(t.diasPromedio)} días</strong>{' '}
              después de entrar al inventario.
            </p>
          )}
          <ol className="tablero-top">
            {t.top.map((l, i) => (
              <li key={i}>
                <span className="tablero-top-texto">
                  <strong>{l.descripcion}</strong>
                  <span className="sutil">
                    Vendida en {cop(l.vendido)}
                    {l.dias !== null && ` · ${l.dias === 0 ? 'el mismo día' : `en ${l.dias} día${l.dias === 1 ? '' : 's'}`}`}
                  </span>
                </span>
                <strong className="tono-bien">+{cop(l.ganancia)}</strong>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="tablero-par">
        <section className="tarjeta">
          <h2>Cómo te pagan</h2>
          <div className="tablero-pila" role="img" aria-label="Ventas por método de pago">
            {t.pagos.map(([m, v], i) => (
              <span
                key={m}
                style={{
                  width: `${(v / totalPagos) * 100}%`,
                  background: COLORES_METODO[i % COLORES_METODO.length],
                }}
              />
            ))}
          </div>
          <ul className="tablero-leyenda">
            {t.pagos.map(([m, v], i) => (
              <li key={m}>
                <i
                  style={{
                    background: COLORES_METODO[i % COLORES_METODO.length],
                  }}
                />
                <span>{nombreMetodo(m)}</span>
                <strong>{Math.round((v / totalPagos) * 100)} %</strong>
                <span className="sutil">{cop(v)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="tarjeta">
          <h2>Clientes</h2>
          <div className="datos">
            <Dato etiqueta="Nuevos" valor={num(t.clientes.nuevos)} />
            <Dato etiqueta="Volvieron a comprar" valor={num(t.clientes.repiten)} tono={t.clientes.repiten ? 'bien' : undefined} />
          </div>
          {t.clientes.sinCliente > 0 && (
            <p className="sutil">
              {t.clientes.sinCliente} de {ahora.ventas} ventas no tienen cliente registrado. Anotarlo al vender te deja ver quién
              vuelve y a quién avisarle cuando llega algo nuevo.
            </p>
          )}
        </section>
      </div>

      <div className="tablero-enlaces">
        <Link to="/reportes" className="btn">
          <Icono nombre="grafica" /> Tendencia de 12 meses
        </Link>
        <Link to="/reportes/compras" className="btn">
          <Icono nombre="bolsa" /> Guía de compras
        </Link>
        <Link to="/caja" className="btn">
          <Icono nombre="caja" /> Gastos y caja
        </Link>
      </div>
    </div>
  )
}

/** "Dic 2026" para la tabla (cabe en el celular). */
function mesTabla(mes: string): string {
  const m = mesCorto(mes)
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${mes.slice(0, 4)}`
}

interface MesHistoria {
  mes: string
  vendido: number
  neta: number
  prendas: number
  enCurso: boolean
}

function MesAMes({
  historia,
  mes,
  promedio,
  mejor,
}: {
  historia: MesHistoria[]
  mes: string
  promedio: number
  mejor: MesHistoria
}) {
  const max = Math.max(1, ...historia.map((h) => h.vendido))
  const total = historia.reduce(
    (s, h) => ({ vendido: s.vendido + h.vendido, neta: s.neta + h.neta, prendas: s.prendas + h.prendas }),
    { vendido: 0, neta: 0, prendas: 0 },
  )
  const rango = `${mesTabla(historia[0].mes)} – ${mesTabla(historia[historia.length - 1].mes)}`
  return (
    <section className="tarjeta">
      <h2>Mes a mes</h2>
      <div className="datos tablero-datos tablero-totales">
        <Dato etiqueta={`Total vendido en ${historia.length} meses`} valor={cop(total.vendido)} nota={rango} />
        <Dato
          etiqueta="Ganancia neta total"
          valor={cop(total.neta)}
          tono={total.neta >= 0 ? 'bien' : 'mal'}
          nota="Ventas − costo − gastos"
        />
        <Dato etiqueta="Prendas vendidas" valor={num(total.prendas)} nota={rango} />
      </div>
      <p className="sutil">
        Últimos {historia.length} meses
        {promedio > 0 && (
          <>
            {' '}
            · promedio <strong className="texto-principal">{cop(promedio)}</strong> por mes
          </>
        )}
        {mejor.vendido > 0 && (
          <>
            {' '}
            · mejor mes: <strong className="texto-principal">{nombreMes(mejor.mes)}</strong>
          </>
        )}
        .
      </p>
      <div className="tablero-meses" role="img" aria-label="Total vendido por mes">
        {historia.map((h) => (
          <div key={h.mes} className={`tablero-mes ${h.mes === mes ? 'activo' : ''} ${h.enCurso ? 'en-curso' : ''}`}>
            <span className="tablero-mes-valor">{h.vendido ? corto(h.vendido) : '—'}</span>
            <span className="tablero-mes-barra">
              <span style={{ height: `${(h.vendido / max) * 100}%` }} />
            </span>
            <span className="tablero-mes-nombre">{mesCorto(h.mes)}</span>
          </div>
        ))}
      </div>
      <div className="tabla-scroll">
        <table className="tabla-caja tablero-tabla-meses">
          <thead>
            <tr>
              <th>Mes</th>
              <th>Vendido</th>
              <th>Prendas</th>
              <th>Ganancia</th>
            </tr>
          </thead>
          <tbody>
            {[...historia].reverse().map((h) => (
              <tr key={h.mes} className={h.mes === mes ? 'activa' : ''}>
                <th>
                  {mesTabla(h.mes)}
                  {h.enCurso && <span className="sutil"> (va)</span>}
                </th>
                <td>{cop(h.vendido)}</td>
                <td>{num(h.prendas)}</td>
                <td>
                  <strong className={h.neta < 0 ? 'tono-mal' : ''}>{cop(h.neta)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>Total</th>
              <td>
                <strong>{cop(total.vendido)}</strong>
              </td>
              <td>
                <strong>{num(total.prendas)}</strong>
              </td>
              <td>
                <strong className={total.neta < 0 ? 'tono-mal' : ''}>{cop(total.neta)}</strong>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}

function Ideas({
  ideas,
}: {
  ideas: {
    icono: 'alerta' | 'bolsa' | 'ventas' | 'prendas'
    texto: string
    enlace?: { a: string; texto: string }
  }[]
}) {
  return (
    <section className="tarjeta tablero-ideas">
      <h2>Para decidir</h2>
      <ul>
        {ideas.map((x, i) => (
          <li key={i} className={x.icono === 'alerta' ? 'tablero-idea-aviso' : ''}>
            <Icono nombre={x.icono} />
            <span>
              {x.texto}
              {x.enlace && (
                <>
                  {' '}
                  <Link to={x.enlace.a} className="enlace">
                    {x.enlace.texto} →
                  </Link>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

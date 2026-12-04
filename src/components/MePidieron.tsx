import { useState } from 'react'
import { supabase, datos, mensajeError } from '../lib/supabase'
import { useCarga } from '../lib/hooks'
import { useAvisar } from '../lib/aviso'
import { GENEROS, type Genero } from '../lib/types'
import { BotonAccion, Hoja } from './Comunes'

/** Tallas que se ofrecen con un toque (también se puede escribir otra). */
export const TALLAS_COMUNES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '28', '30', '32', '34', '36']

/**
 * "Me pidieron": anotar en dos toques lo que un cliente pidió (en la tienda o por WhatsApp)
 * y no había. Alimenta la Guía de compras.
 */
export function MePidieron({ abierta, onCerrar }: { abierta: boolean; onCerrar: () => void }) {
  const avisar = useAvisar()
  const [categoria, setCategoria] = useState('')
  const [talla, setTalla] = useState('')
  const [genero, setGenero] = useState<Genero | ''>('')
  const [marca, setMarca] = useState('')
  const [nota, setNota] = useState('')

  const listas = useCarga(async () => {
    const r = datos(await supabase.from('productos').select('categoria, marca').eq('activo', true)) as {
      categoria: string | null
      marca: string | null
    }[]
    // Categorías sin repetir por tildes o mayúsculas, las más usadas primero.
    const contar = (xs: (string | null)[]) => {
      const m = new Map<string, { nombre: string; n: number }>()
      for (const x of xs) {
        const t = x?.trim()
        if (!t) continue
        const k = t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
        const y = m.get(k) ?? { nombre: t.charAt(0).toUpperCase() + t.slice(1), n: 0 }
        y.n++
        m.set(k, y)
      }
      return [...m.values()].sort((a, b) => b.n - a.n).map((y) => y.nombre)
    }
    return { categorias: contar(r.map((x) => x.categoria)), marcas: contar(r.map((x) => x.marca)) }
  })

  const limpiar = () => {
    setCategoria('')
    setTalla('')
    setGenero('')
    setMarca('')
    setNota('')
  }

  const guardar = async () => {
    if (!categoria.trim() && !talla.trim() && !marca.trim() && !nota.trim()) {
      avisar('Elige al menos qué prenda o qué talla pidieron', 'error')
      return
    }
    const r = await supabase.from('pedidos_perdidos').insert({
      categoria: categoria.trim() || null,
      talla: talla.trim().toUpperCase() || null,
      genero: genero || null,
      marca: marca.trim() || null,
      nota: nota.trim() || null,
    })
    if (r.error) {
      avisar(
        r.error.code === '42P01' || r.error.code === 'PGRST205'
          ? 'Para esto falta la actualización 14 de la base de datos (ver README)'
          : mensajeError(r.error),
        'error',
      )
      return
    }
    avisar('Anotado. Lo verás en la Guía de compras')
    limpiar()
    onCerrar()
  }

  const chips = (opciones: string[], valor: string, cambiar: (v: string) => void) => (
    <div className="chips">
      {opciones.map((o) => (
        <button
          key={o}
          type="button"
          className={`chip ${valor === o ? 'chip-activo' : ''}`}
          aria-pressed={valor === o}
          onClick={() => cambiar(valor === o ? '' : o)}
        >
          {o}
        </button>
      ))}
    </div>
  )

  return (
    <Hoja titulo="Me pidieron algo que no tenía" abierta={abierta} onCerrar={onCerrar}>
      <div className="me-pidieron">
        <p className="sutil">Anota lo que te pidieron y no había. Con esto la Guía de compras te dice qué traer.</p>

        <div className="campo">
          <span>¿Qué prenda?</span>
          {chips((listas.data?.categorias ?? []).slice(0, 12), categoria, setCategoria)}
          <input
            list="me-pidieron-categorias"
            value={categoria}
            onChange={(e) => setCategoria(e.target.value)}
            placeholder="O escribe otra: Short, Jogger…"
          />
          <datalist id="me-pidieron-categorias">
            {(listas.data?.categorias ?? []).map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>

        <div className="campo">
          <span>¿Qué talla?</span>
          {chips(TALLAS_COMUNES, talla, setTalla)}
          <input value={talla} onChange={(e) => setTalla(e.target.value)} placeholder="O escribe otra: 38, 10, Única…" />
        </div>

        <div className="campo">
          <span>¿Para quién?</span>
          <div className="chips">
            {(Object.keys(GENEROS) as Genero[]).map((g) => (
              <button
                key={g}
                type="button"
                className={`chip ${genero === g ? 'chip-activo' : ''}`}
                aria-pressed={genero === g}
                onClick={() => setGenero(genero === g ? '' : g)}
              >
                {GENEROS[g]}
              </button>
            ))}
          </div>
        </div>

        <label className="campo">
          <span>Marca (opcional)</span>
          <input list="me-pidieron-marcas" value={marca} onChange={(e) => setMarca(e.target.value)} placeholder="Nike, Dickies…" />
          <datalist id="me-pidieron-marcas">
            {(listas.data?.marcas ?? []).map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>

        <label className="campo">
          <span>Nota (opcional)</span>
          <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej: Jordan negras, color beige, oversize…" />
        </label>

        <BotonAccion className="btn btn-primario btn-bloque" onClick={guardar}>
          Anotar
        </BotonAccion>
      </div>
    </Hoja>
  )
}

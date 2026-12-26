import { useEffect, useState } from 'react'
import { useAvisar } from '../lib/aviso'
import { mensajeError, urlFoto } from '../lib/supabase'
import { encolarPinta, faltaRecorte, guardarPinta, olvidarPinta, useColaPintas } from '../lib/pinta/cola'
import { enPerchero } from '../lib/pinta/perchero'
import { A_MANO, parteDeCategoria, rutaAMano, type Parte, type Pinta } from '../lib/pinta/pinta'
import type { Producto } from '../lib/types'
import { DetallesPrenda } from './DetallesPrenda'

const PARTES: [Parte, string][] = [
  ['arriba', 'Arriba'],
  ['abajo', 'Pantalón'],
]

/** En el producto: cómo va en "Arma tu pinta". Se recorta sola al guardar; aquí se ve, se cambia de lado o se quita. */
export function PintaPrenda({ producto, fotos, aLaVenta }: { producto: Producto | null; fotos: string[]; aLaVenta: boolean }) {
  const avisar = useAvisar()
  const id = producto?.id ?? ''
  const trabajo = useColaPintas().find((t) => t.id === id)
  const [cambiada, setCambiada] = useState<Pinta | null>(null)
  useEffect(() => setCambiada(null), [producto])

  if (!fotos.length) return null
  if (!producto)
    return <p className="sutil pinta-nota">Al guardar, la foto principal se recorta sola y entra a la portada y a “Arma tu pinta”.</p>

  const aMano = A_MANO[id]
  const deAntes: Pinta | null = aMano
    ? { foto: producto.fotos[0], estado: 'lista', parte: aMano.k, color: aMano.c, ruta: rutaAMano(id) }
    : null
  const pinta = cambiada ?? trabajo?.pinta ?? producto.pinta ?? deAntes
  const actual = { ...producto, pinta: cambiada ?? trabajo?.pinta ?? producto.pinta }
  const ocupada = trabajo?.estado === 'espera' || trabajo?.estado === 'recortando'
  // Sin la actualización 18 de la base de datos, la columna no llega.
  const sinBase = !('pinta' in producto)
  const cambioFoto = fotos[0] !== producto.fotos[0]
  const sirveRecorte = !!pinta?.ruta && pinta.foto === producto.fotos[0]

  const conEspalda = !!enPerchero({ id, pinta: actual.pinta })?.espalda

  const guardar = async (nueva: Pinta, texto: string) => {
    try {
      await guardarPinta(id, nueva, actual.pinta)
      olvidarPinta(id)
      setCambiada(nueva)
      avisar(texto)
    } catch (e) {
      avisar(mensajeError(e), 'error')
    }
  }
  const recortar = (parte?: Parte) =>
    encolarPinta({ id, nombre: producto.nombre, categoria: producto.categoria, foto: producto.fotos[0], parte })
  const poner = (parte: Parte) => {
    if (sirveRecorte) void guardar({ ...pinta, parte, estado: 'lista' }, 'Listo: ya está en la ruleta')
    else recortar(parte)
  }
  const quitar = () => void guardar({ ...(pinta ?? { foto: producto.fotos[0] }), estado: 'fuera' }, 'Ya no sale en la ruleta')

  const noVa = !pinta && parteDeCategoria(producto.categoria, producto.nombre) === 'ninguna'
  const texto = sinBase
    ? 'Para que las prendas entren solas falta la actualización 18 de la base de datos (ver README).'
    : ocupada
      ? 'Recortando la foto… Puedes seguir usando la app.'
      : cambioFoto
        ? 'Cuando guardes, se recorta con la nueva foto principal.'
        : trabajo?.estado === 'error'
          ? `No se pudo recortar: ${trabajo.error}`
          : noVa
            ? 'Esta categoría no va en la ruleta.'
            : !pinta || faltaRecorte(actual)
              ? 'Todavía no está recortada.'
              : pinta.estado === 'fuera'
                ? 'No sale en la ruleta.'
                : pinta.estado === 'no'
                  ? 'No se pudo recortar. Pon de principal una foto con la prenda completa y fondo liso.'
                  : pinta.estado === 'revisar'
                    ? 'La foto no tiene fondo de estudio: mira si el recorte quedó bien antes de usarlo.'
                    : aLaVenta
                      ? conEspalda
                        ? 'Ya está en la portada, por delante y por detrás, y en la ruleta.'
                        : 'Ya está en la portada y en la ruleta. Para que se pueda voltear, agrega una foto de la espalda.'
                      : 'Lista. Sale cuando esté en el catálogo y con unidades.'
  const pedirRecorte =
    !ocupada && !cambioFoto && !noVa && !sinBase && (trabajo?.estado === 'error' || !pinta || faltaRecorte(actual))
  const conBotones = !ocupada && !cambioFoto && !sinBase && (noVa || !!pinta) && pinta?.estado !== 'no' && !pedirRecorte

  return (
    <div className="pinta-prenda">
      {(ocupada || pinta?.ruta) && (
        <div className="pinta-prenda-foto">
          {ocupada ? <span className="spinner" /> : <img src={urlFoto(pinta!.ruta!)} alt="Recorte de la prenda" />}
        </div>
      )}
      {!ocupada && pinta?.espalda && (
        <div className="pinta-prenda-foto">
          <img src={urlFoto(pinta.espalda.ruta)} alt="Recorte de la espalda" />
        </div>
      )}
      <div className="pinta-prenda-texto">
        <strong>Portada y “Arma tu pinta”</strong>
        <small className="sutil" role="status">
          {texto}
        </small>
        {pedirRecorte && (
          <button type="button" className="btn btn-sm" onClick={() => recortar(pinta?.parte)}>
            {trabajo?.estado === 'error' ? 'Intentar otra vez' : 'Recortar ahora'}
          </button>
        )}
        {conBotones && pinta?.estado === 'revisar' && (
          <div className="chips">
            <button type="button" className="btn btn-sm btn-primario" onClick={() => poner(pinta.parte ?? 'arriba')}>
              Usar este recorte
            </button>
            <button type="button" className="btn btn-sm" onClick={quitar}>
              No usarlo
            </button>
          </div>
        )}
        {conBotones && pinta?.estado !== 'revisar' && (
          <div className="chips" role="group" aria-label="Dónde va en la ruleta">
            {PARTES.map(([k, nombre]) => (
              <button
                key={k}
                type="button"
                className={`chip ${pinta?.estado === 'lista' && pinta.parte === k ? 'chip-activo' : ''}`}
                aria-pressed={pinta?.estado === 'lista' && pinta.parte === k}
                onClick={() => poner(k)}
              >
                {nombre}
              </button>
            ))}
            <button
              type="button"
              className={`chip ${pinta?.estado === 'fuera' || noVa ? 'chip-activo' : ''}`}
              aria-pressed={pinta?.estado === 'fuera' || noVa}
              onClick={quitar}
              disabled={noVa}
            >
              No mostrar
            </button>
            {pinta?.estado === 'lista' && pinta.espalda && (
              <button
                type="button"
                className="chip"
                onClick={() => void guardar({ ...pinta, espalda: undefined }, 'Listo: ya no se voltea')}
              >
                Quitar la espalda
              </button>
            )}
          </div>
        )}
      </div>
      {conBotones && pinta?.estado === 'lista' && (
        <DetallesPrenda id={id} fotos={producto.fotos} pinta={pinta} onGuardar={(p, texto) => void guardar(p, texto)} />
      )}
    </div>
  )
}

/** Avisa cuando termina un recorte, en cualquier pantalla del panel. */
export function AvisosPinta() {
  const avisar = useAvisar()
  const cola = useColaPintas()
  const [dichas] = useState(() => new Map<string, string>())
  useEffect(() => {
    for (const t of cola) {
      const clave = `${t.estado}${t.pinta?.ruta ?? ''}`
      if (dichas.get(t.id) === clave) continue
      dichas.set(t.id, clave)
      if (t.estado !== 'hecho') continue
      if (t.pinta?.estado === 'lista') avisar(`${t.nombre}: lista para la portada y la ruleta`)
      else avisar(`${t.nombre}: revisa su foto en “Arma tu pinta”`, 'error')
    }
  }, [cola, avisar, dichas])
  return null
}

import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { PedidoFila } from './usePanel'

/** Enlace al comprobante del pago: es privado, por eso se pide uno firmado que vence en una hora. */
export function Comprobante({ p }: { p: Pick<PedidoFila, 'comprobante'> }) {
  const [url, setUrl] = useState<string | null>(null)
  const ruta = p.comprobante
  useEffect(() => {
    if (!ruta) return
    let vivo = true
    const firmar = () =>
      supabase.storage
        .from('comprobantes')
        .createSignedUrl(ruta, 3600)
        .then(({ data }) => vivo && setUrl(data?.signedUrl ?? null))
    void firmar()
    const id = setInterval(firmar, 50 * 60_000)
    return () => {
      vivo = false
      clearInterval(id)
    }
  }, [ruta])
  if (!ruta) return <span className="sutil">Sin comprobante</span>
  if (!url) return <span className="sutil">Buscando el comprobante…</span>
  return (
    <a className="btn-enlace" href={url} target="_blank" rel="noreferrer">
      Ver comprobante
    </a>
  )
}

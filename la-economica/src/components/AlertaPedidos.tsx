import { useCallback, useEffect, useRef, useState } from 'react'
import { pushActivo } from '../lib/push'
import { supabase } from '../lib/supabase'
import { cuandoCorto } from '../lib/cocina'

interface Nuevo {
  id: string
  numero: number
  cliente_nombre: string
  personas: number
  entrega: string
  estado: string
}

const CLAVE_ULTIMO = 'le-ultimo-pedido-visto'
const CLAVE_SONIDO = 'le-sonido-pedidos'
const TITULO = 'La Mejor Lechonería · Panel'

let audio: AudioContext | null = null

/** El navegador solo deja sonar después de que la persona toca la página: se prepara en el primer toque. */
function prepararAudio() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    audio ??= new Ctx()
    if (audio.state === 'suspended') void audio.resume()
  } catch {
    // Sin sonido en este navegador: queda el aviso en pantalla.
  }
}

/** Campanita de tres notas, dos veces. */
function sonar() {
  prepararAudio()
  if (!audio || audio.state !== 'running') return
  const t0 = audio.currentTime + 0.05
  const notas = [880, 1175, 1568]
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    notas.forEach((f, i) => {
      const t = t0 + vuelta * 0.9 + i * 0.16
      const osc = audio!.createOscillator()
      const vol = audio!.createGain()
      osc.type = 'sine'
      osc.frequency.value = f
      vol.gain.setValueAtTime(0.0001, t)
      vol.gain.exponentialRampToValueAtTime(0.35, t + 0.02)
      vol.gain.exponentialRampToValueAtTime(0.0001, t + 0.45)
      osc.connect(vol).connect(audio!.destination)
      osc.start(t)
      osc.stop(t + 0.5)
    })
  }
}

function leerUltimo(): number {
  try {
    return Number(localStorage.getItem(CLAVE_ULTIMO)) || 0
  } catch {
    return 0
  }
}
function guardarUltimo(n: number) {
  try {
    if (n > leerUltimo()) localStorage.setItem(CLAVE_ULTIMO, String(n))
  } catch {
    // Modo privado: igual funciona mientras la página esté abierta.
  }
}

export interface AlertaPedidos {
  nuevos: Nuevo[]
  sonido: boolean
  alternarSonido: () => void
  visto: () => void
}

/**
 * Avisa en el panel cuando entra un pedido: suena, vibra (Android), muestra un
 * aviso arriba y cambia el título de la pestaña. Revisa en vivo, cada 30
 * segundos y al volver a la página. Un pedido deja de avisar cuando se marca
 * "visto" en este aparato o cuando alguien del equipo le cambia el estado.
 */
export function useAlertaPedidos(): AlertaPedidos {
  const [nuevos, setNuevos] = useState<Nuevo[]>([])
  const [sonido, setSonido] = useState(() => {
    try {
      return localStorage.getItem(CLAVE_SONIDO) !== 'no'
    } catch {
      return true
    }
  })
  const sonidoRef = useRef(sonido)
  sonidoRef.current = sonido
  const avisados = useRef(new Set<string>())

  const revisar = useCallback(async () => {
    const { data, error } = await supabase
      .from('pedidos')
      .select('id, numero, cliente_nombre, personas, entrega, estado')
      .order('numero', { ascending: false })
      .limit(20)
    if (error || !data) return
    const lista = data as Nuevo[]
    const ultimo = leerUltimo()
    if (!ultimo) {
      // Primera vez en este aparato: no avisa de los pedidos viejos.
      guardarUltimo(lista[0]?.numero ?? 1000)
      return
    }
    const sinVer = lista.filter((p) => p.numero > ultimo && p.estado === 'nuevo').sort((a, b) => a.numero - b.numero)
    const llegaron = sinVer.filter((p) => !avisados.current.has(p.id))
    for (const p of llegaron) avisados.current.add(p.id)
    setNuevos(sinVer)
    if (llegaron.length) {
      if (sonidoRef.current) sonar()
      navigator.vibrate?.([300, 150, 300, 150, 300])
      // Con los avisos push activos ya llega la notificación del servidor: no se repite.
      if (document.visibilityState !== 'visible' && !pushActivo() && 'Notification' in window && Notification.permission === 'granted') {
        const p = llegaron[llegaron.length - 1]
        try {
          new Notification(`🐷 Pedido nuevo N.° ${p.numero}`, {
            body: `${p.cliente_nombre.split(' ')[0]} · ${p.personas} personas`,
            icon: '/logo-192.png',
            tag: `pedido-${p.id}`,
          })
        } catch {
          // Algunos celulares no permiten avisos sin app instalada.
        }
      }
    }
  }, [])

  useEffect(() => {
    revisar()
    const canal = supabase
      .channel('alerta-pedidos')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, () => revisar())
      .subscribe()
    const id = setInterval(revisar, 30_000)
    const alVolver = () => document.visibilityState === 'visible' && revisar()
    document.addEventListener('visibilitychange', alVolver)
    document.addEventListener('pointerdown', prepararAudio)
    document.addEventListener('keydown', prepararAudio)
    return () => {
      clearInterval(id)
      supabase.removeChannel(canal)
      document.removeEventListener('visibilitychange', alVolver)
      document.removeEventListener('pointerdown', prepararAudio)
      document.removeEventListener('keydown', prepararAudio)
    }
  }, [revisar])

  useEffect(() => {
    document.title = nuevos.length ? `(${nuevos.length}) 🐷 Pedido nuevo · La Mejor Lechonería` : TITULO
    return () => {
      document.title = TITULO
    }
  }, [nuevos.length])

  const alternarSonido = () => {
    const activo = !sonido
    setSonido(activo)
    try {
      localStorage.setItem(CLAVE_SONIDO, activo ? 'si' : 'no')
    } catch {
      // nada
    }
    if (activo) {
      prepararAudio()
      // Prueba para que se oiga cómo suena (y el celular deje sonar después).
      setTimeout(sonar, 60)
      if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission()
    }
  }

  const visto = () => {
    guardarUltimo(Math.max(0, ...nuevos.map((p) => p.numero)))
    setNuevos([])
  }

  return { nuevos, sonido, alternarSonido, visto }
}

export function AvisoNuevos({ alerta, ver, compacto }: { alerta: AlertaPedidos; ver: () => void; compacto?: boolean }) {
  const { nuevos } = alerta
  if (!nuevos.length) return null
  const ahora = Date.now()
  const titulo = nuevos.length === 1 ? '¡Pedido nuevo!' : `¡${nuevos.length} pedidos nuevos!`
  // Fuera de la pestaña Pedidos basta una línea: no empuja hacia abajo lo que se está mirando.
  if (compacto) {
    return (
      <div className="aviso-nuevo aviso-nuevo-compacto" role="alert">
        <strong className="aviso-nuevo-titulo">🐷 {titulo}</strong>
        <button
          className="btn btn-primario"
          onClick={() => {
            alerta.visto()
            ver()
          }}
        >
          Ver
        </button>
        <button className="btn-enlace" onClick={alerta.visto}>
          Ya lo vi
        </button>
      </div>
    )
  }
  return (
    <div className="aviso-nuevo" role="alert">
      <strong className="aviso-nuevo-titulo">
        🐷 {titulo}
      </strong>
      <ul>
        {nuevos.slice(-4).map((p) => (
          <li key={p.id}>
            N.° {p.numero} · {p.cliente_nombre.split(' ')[0]} · {p.personas} personas · entrega {cuandoCorto(Date.parse(p.entrega), ahora)}
          </li>
        ))}
      </ul>
      <div className="aviso-nuevo-botones">
        <button
          className="btn btn-primario"
          onClick={() => {
            alerta.visto()
            ver()
          }}
        >
          Ver y revisar el pago
        </button>
        <button className="btn-enlace" onClick={alerta.visto}>
          Ya lo vi
        </button>
      </div>
    </div>
  )
}

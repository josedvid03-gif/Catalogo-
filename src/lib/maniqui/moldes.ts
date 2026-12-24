/** Moldes en blanco, sacados de fotos ya editadas de la tienda (sin logos ni etiquetas). */

export type Punto = [number, number]

export interface Puntos {
  cuelloI: Punto
  cuelloD: Punto
  axilaI: Punto
  axilaD: Punto
  bajoI: Punto
  bajoD: Punto
  /** Punta de arriba de la manga corta: sirve para llevar los logos de la manga. */
  punoI?: Punto
  punoD?: Punto
}

export type Prenda = 'camiseta' | 'cerrado' | 'cierre' | 'recorte'
export type Lado = 'frente' | 'espalda'

export interface Molde {
  archivo: string
  clara: boolean
  /** Claridad de la tela del molde (0–100). */
  L: number
  /** Altura del borde del cuello de adelante, donde se apoya la etiqueta. */
  bordeCuello?: number
  puntos: Puntos
}

export const ANCHO = 1050
export const ALTO = 1400

const blancaFrente: Molde = {
  archivo: 'blanca_f',
  clara: true,
  L: 82.36,
  bordeCuello: 236,
  puntos: {
    cuelloI: [427, 136],
    cuelloD: [614, 136],
    axilaI: [259, 735],
    axilaD: [781, 740],
    bajoI: [233, 1212],
    bajoD: [800, 1218],
    punoI: [46, 604],
    punoD: [999, 607],
  },
}
const blancaEspalda: Molde = {
  archivo: 'blanca_e',
  clara: true,
  L: 81.87,
  puntos: {
    cuelloI: [427, 138],
    cuelloD: [618, 138],
    axilaI: [254, 734],
    axilaD: [782, 733],
    bajoI: [234, 1214],
    bajoD: [804, 1209],
    punoI: [51, 602],
    punoD: [984, 601],
  },
}
const negraFrente: Molde = {
  archivo: 'negra_f',
  clara: false,
  L: 6.93,
  bordeCuello: 294,
  puntos: {
    cuelloI: [437, 209],
    cuelloD: [617, 206],
    axilaI: [270, 732],
    axilaD: [773, 731],
    bajoI: [270, 1170],
    bajoD: [776, 1170],
    punoI: [99, 609],
    punoD: [949, 603],
  },
}
const negraEspalda: Molde = {
  archivo: 'negra_e',
  clara: false,
  L: 6.43,
  puntos: {
    cuelloI: [437, 231],
    cuelloD: [609, 231],
    axilaI: [275, 724],
    axilaD: [779, 724],
    bajoI: [273, 1181],
    bajoD: [778, 1182],
    punoI: [90, 605],
    punoD: [964, 606],
  },
}
const cerradoFrente: Molde = {
  archivo: 'cerrado_f',
  clara: false,
  L: 5.99,
  puntos: {
    cuelloI: [341, 345],
    cuelloD: [709, 345],
    axilaI: [262, 880],
    axilaD: [790, 880],
    bajoI: [268, 1155],
    bajoD: [770, 1155],
  },
}
const cierreFrente: Molde = {
  archivo: 'cierre_f',
  clara: false,
  L: 8.29,
  puntos: {
    cuelloI: [320, 250],
    cuelloD: [725, 250],
    axilaI: [268, 700],
    axilaD: [775, 700],
    bajoI: [290, 1175],
    bajoD: [748, 1175],
  },
}
const buzoEspalda: Molde = {
  archivo: 'buzo_e',
  clara: false,
  L: 5.99,
  puntos: {
    cuelloI: [388, 340],
    cuelloD: [670, 340],
    axilaI: [268, 870],
    axilaD: [794, 870],
    bajoI: [280, 1168],
    bajoD: [778, 1168],
  },
}

/** Escoge el molde según la prenda, el lado y qué tan oscura es la tela. */
export function moldePara(prenda: Exclude<Prenda, 'recorte'>, lado: Lado, telaOscura: boolean): Molde {
  if (prenda === 'camiseta') {
    if (lado === 'frente') return telaOscura ? negraFrente : blancaFrente
    return telaOscura ? negraEspalda : blancaEspalda
  }
  if (lado === 'espalda') return buzoEspalda
  return prenda === 'cierre' ? cierreFrente : cerradoFrente
}

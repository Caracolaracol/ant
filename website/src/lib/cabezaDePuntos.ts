// La cabeza de la hormiga del icono de Ant (`marca/ant-icono.svg`) dibujada con puntos de texto,
// como arte ASCII: cada celda de una grilla es un «•» si la cabeza la cubre entera, un «·» si la
// cubre a medias (el borde) o un espacio. Las formas son las del icono (las antenas acodadas, la
// cabeza, los ojos y las mandíbulas) en sus mismas coordenadas, calculadas a mano con geometría
// simple para que sirvan igual al compilar el sitio (el cuadro quieto, sin JavaScript) y en el
// navegador, donde `Portada.astro` las anima: la cabeza se inclina y respira, las antenas se
// mueven cada una a su ritmo, los ojos parpadean y las mandíbulas se abren un poco.

type Punto = [number, number];

/** Cómo está la cabeza en un momento: ángulos en grados (positivo, en el sentido del reloj) y desplazamientos en unidades del icono. */
export interface PosturaDeLaCabeza {
  inclinacion: number;
  subida: number;
  antenaIzquierda: number;
  antenaDerecha: number;
  /** 0 con los ojos abiertos, 1 cerrados. */
  parpado: number;
  mandibulas: number;
}

/** La grilla cubre esta parte del icono (en sus unidades), con margen para que la cabeza se mueva sin salirse. */
const ORIGEN_DE_LA_GRILLA: Punto = [15, 1.5];
const LADO_DE_LA_CELDA = 1.0;
export const COLUMNAS_DE_LA_CABEZA = 34;
export const FILAS_DE_LA_CABEZA = 30;
/** Muestras por lado dentro de cada celda, para saber cuánto la cubre la cabeza. */
const MUESTRAS_POR_LADO = 3;

// ── Las formas del icono ──

/** Puntos de una curva cuadrática de Bézier, sin el primero. */
function muestrearCuadratica(desde: Punto, control: Punto, hasta: Punto, cantidad: number): Punto[] {
  const puntos: Punto[] = [];
  for (let i = 1; i <= cantidad; i++) {
    const t = i / cantidad, resto = 1 - t;
    puntos.push([
      resto * resto * desde[0] + 2 * resto * t * control[0] + t * t * hasta[0],
      resto * resto * desde[1] + 2 * resto * t * control[1] + t * t * hasta[1],
    ]);
  }
  return puntos;
}

/** Contorno de la cabeza: `M21 16Q32 11 43 16Q44 22 38.5 25Q32 28 25.5 25Q20 22 21 16Z`. */
const CONTORNO_DE_LA_CABEZA: Punto[] = [
  [21, 16],
  ...muestrearCuadratica([21, 16], [32, 11], [43, 16], 16),
  ...muestrearCuadratica([43, 16], [44, 22], [38.5, 25], 12),
  ...muestrearCuadratica([38.5, 25], [32, 28], [25.5, 25], 12),
  ...muestrearCuadratica([25.5, 25], [20, 22], [21, 16], 12),
];
/** Antenas (trazo de 3.5): `M28.5 15L26 8L20.5 6` y su reflejo. Giran desde su base. */
const ANTENA_IZQUIERDA: Punto[] = [[28.5, 15], [26, 8], [20.5, 6]];
const ANTENA_DERECHA: Punto[] = [[35.5, 15], [38, 8], [43.5, 6]];
const MEDIO_GROSOR_DE_LAS_ANTENAS = 1.75;
/** Mandíbulas (trazo de 2.4): `M28 24.5Q27.5 28.5 30.6 29` y su reflejo. Giran desde donde salen de la cabeza. */
const MANDIBULA_IZQUIERDA: Punto[] = [[28, 24.5], ...muestrearCuadratica([28, 24.5], [27.5, 28.5], [30.6, 29], 10)];
const MANDIBULA_DERECHA: Punto[] = [[36, 24.5], ...muestrearCuadratica([36, 24.5], [36.5, 28.5], [33.4, 29], 10)];
const MEDIO_GROSOR_DE_LAS_MANDIBULAS = 1.2;
/** Ojos: huecos redondos en la cabeza (un poco más grandes que en el icono, para que se vean con puntos). */
const OJOS: Punto[] = [[26, 18.5], [38, 18.5]];
const RADIO_DE_LOS_OJOS = 1.7;
/** Punto sobre el que se inclina la cabeza: abajo al centro, como si girara sobre el cuello. */
const CUELLO: Punto = [32, 26];

/** `punto` girado `grados` alrededor de `centro`. */
function girar([x, y]: Punto, grados: number, [centroX, centroY]: Punto): Punto {
  const radianes = (grados * Math.PI) / 180;
  const coseno = Math.cos(radianes), seno = Math.sin(radianes);
  const dx = x - centroX, dy = y - centroY;
  return [centroX + dx * coseno - dy * seno, centroY + dx * seno + dy * coseno];
}

/** Si `punto` está dentro del polígono (regla par-impar). */
function estaDentroDelPoligono([x, y]: Punto, poligono: Punto[]): boolean {
  let estaDentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const [xi, yi] = poligono[i], [xj, yj] = poligono[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) estaDentro = !estaDentro;
  }
  return estaDentro;
}

/** Si `punto` está a menos de `distanciaMaxima` de la línea quebrada (un trazo con puntas redondas). */
function estaCercaDeLaLinea([x, y]: Punto, linea: Punto[], distanciaMaxima: number): boolean {
  for (let i = 1; i < linea.length; i++) {
    const [ax, ay] = linea[i - 1], [bx, by] = linea[i];
    const largoAlCuadrado = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / largoAlCuadrado));
    if ((x - ax - t * (bx - ax)) ** 2 + (y - ay - t * (by - ay)) ** 2 <= distanciaMaxima ** 2) return true;
  }
  return false;
}

/** Si la cabeza, en esa postura, cubre `punto` (en unidades del icono). */
function cubreLaCabeza(punto: Punto, postura: PosturaDeLaCabeza): boolean {
  // Se lleva el punto al lugar que tendría con la cabeza quieta (la transformación al revés).
  const enLaCabeza = girar([punto[0], punto[1] - postura.subida], -postura.inclinacion, CUELLO);
  if (estaDentroDelPoligono(enLaCabeza, CONTORNO_DE_LA_CABEZA)) {
    const ojoAbierto = 1 - postura.parpado;
    const estaEnUnOjo = OJOS.some(([ojoX, ojoY]) => {
      if (ojoAbierto < 0.05) return false;
      const altoDelOjo = RADIO_DE_LOS_OJOS * ojoAbierto;
      return ((enLaCabeza[0] - ojoX) / RADIO_DE_LOS_OJOS) ** 2 + ((enLaCabeza[1] - ojoY) / altoDelOjo) ** 2 <= 1;
    });
    if (!estaEnUnOjo) return true;
  }
  if (estaCercaDeLaLinea(girar(enLaCabeza, -postura.antenaIzquierda, ANTENA_IZQUIERDA[0]), ANTENA_IZQUIERDA, MEDIO_GROSOR_DE_LAS_ANTENAS)) return true;
  if (estaCercaDeLaLinea(girar(enLaCabeza, -postura.antenaDerecha, ANTENA_DERECHA[0]), ANTENA_DERECHA, MEDIO_GROSOR_DE_LAS_ANTENAS)) return true;
  // Las mandíbulas se abren hacia afuera: la izquierda gira contra el reloj y la derecha a favor.
  if (estaCercaDeLaLinea(girar(enLaCabeza, postura.mandibulas, MANDIBULA_IZQUIERDA[0]), MANDIBULA_IZQUIERDA, MEDIO_GROSOR_DE_LAS_MANDIBULAS)) return true;
  return estaCercaDeLaLinea(girar(enLaCabeza, -postura.mandibulas, MANDIBULA_DERECHA[0]), MANDIBULA_DERECHA, MEDIO_GROSOR_DE_LAS_MANDIBULAS);
}

/** La cabeza en esa postura como texto: una línea por fila de la grilla, todas del mismo largo. */
export function dibujarCabezaConPuntos(postura: PosturaDeLaCabeza): string {
  const filas: string[] = [];
  for (let fila = 0; fila < FILAS_DE_LA_CABEZA; fila++) {
    let texto = '';
    for (let columna = 0; columna < COLUMNAS_DE_LA_CABEZA; columna++) {
      let muestrasCubiertas = 0;
      for (let i = 0; i < MUESTRAS_POR_LADO; i++) {
        for (let j = 0; j < MUESTRAS_POR_LADO; j++) {
          const x = ORIGEN_DE_LA_GRILLA[0] + (columna + (i + 0.5) / MUESTRAS_POR_LADO) * LADO_DE_LA_CELDA;
          const y = ORIGEN_DE_LA_GRILLA[1] + (fila + (j + 0.5) / MUESTRAS_POR_LADO) * LADO_DE_LA_CELDA;
          if (cubreLaCabeza([x, y], postura)) muestrasCubiertas++;
        }
      }
      const cobertura = muestrasCubiertas / (MUESTRAS_POR_LADO * MUESTRAS_POR_LADO);
      texto += cobertura >= 0.55 ? '•' : cobertura >= 0.2 ? '·' : ' ';
    }
    filas.push(texto);
  }
  return filas.join('\n');
}

/** La cabeza quieta, como en el icono: el cuadro que se ve sin JavaScript o sin animaciones. */
export const POSTURA_DEL_ICONO: PosturaDeLaCabeza = { inclinacion: 0, subida: 0, antenaIzquierda: 0, antenaDerecha: 0, parpado: 0, mandibulas: 0 };

/** Cuánto dura un parpadeo y cada cuánto parpadea, en segundos. */
const DURACION_DEL_PARPADEO = 0.22;
const SEGUNDOS_ENTRE_PARPADEOS = 4.3;

/**
 * La postura de la cabeza a los `segundos` de empezar: movimientos lentos y periódicos con ritmos
 * distintos (así nunca se repite igual), y un parpadeo de vez en cuando. En 0 es la del icono.
 */
export function posturaEn(segundos: number): PosturaDeLaCabeza {
  const onda = (periodo: number, desfase = 0) => Math.sin((2 * Math.PI * segundos) / periodo + desfase);
  const enElCiclo = segundos % SEGUNDOS_ENTRE_PARPADEOS;
  const inicioDelParpadeo = SEGUNDOS_ENTRE_PARPADEOS - DURACION_DEL_PARPADEO;
  const parpado = enElCiclo < inicioDelParpadeo ? 0 : Math.sin(((enElCiclo - inicioDelParpadeo) / DURACION_DEL_PARPADEO) * Math.PI);
  return {
    inclinacion: 6 * onda(5.2),
    subida: 0.5 * onda(2.6, Math.PI),
    // Las antenas tantean: un vaivén lento con un temblor encima, distinto en cada una.
    antenaIzquierda: 9 * onda(2.1) + 3 * onda(0.7, 1),
    antenaDerecha: -9 * onda(2.4, 0.8) - 3 * onda(0.8, 2),
    parpado,
    mandibulas: 7 * Math.max(0, onda(3.4, -Math.PI / 2)),
  };
}

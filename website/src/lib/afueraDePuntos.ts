// La superficie de afuera del hormiguero (la entrada de la portada, `components/Exterior.astro`)
// dibujada con puntos de distintos tamaños, como viñetas «•», repartidos sin grilla: se acomodan
// unos junto a otros según su tamaño (`sembrarPuntos`, un muestreo de Poisson de radio variable),
// más chicos en lo lejano y más grandes en lo cercano, con algunos grandes sueltos.
//
// Cada punto es parte de una cosa y se mueve con ella: el cielo, la cordillera, el prado y el
// montículo tienen sus puntos quietos; el sol, la luna y cada nube tienen los suyos, que viajan
// con ellos (y se esconden detrás de la cordillera, `uSilueta`); cada brizna de pasto es una
// columna de puntos que el viento inclina. Los puntos del cielo que quedan detrás del sol, la
// luna o una nube se esconden. Las estrellas son puntos del cielo que brillan de noche.
//
// Son decenas de miles de puntos, así que su lugar y su color en cada momento los calcula la
// tarjeta gráfica (WebGL, `SOMBREADOR_DE_LOS_PUNTOS`). Primero se pinta un fondo suave con los
// mismos puntos quietos muy agrandados y difusos (para que entre punto y punto se vea un tono
// más oscuro de lo que hay ahí, sin bordes), y encima los puntos, de adelante hacia atrás en el
// orden del búfer: cielo, sol, luna, nubes, cordillera / prado / montículo y pasto.
//
// Pasa un día entero en `SEGUNDOS_DEL_CICLO`: el sol sale detrás de la cordillera, cruza el cielo
// y se pone; después una noche corta con estrellas y luna. Los colores del cielo y la luz sobre
// todo (rosada al alba y al atardecer, azulada de noche) siguen a la altura del sol. El ciclo
// empieza en el momento del día que es para quien visita (`faseSegunLaHora`).

type Color = [number, number, number];

/** Segundos que dura un día completo, con su noche. */
export const SEGUNDOS_DEL_CICLO = 120;
/** Parte del ciclo con el sol arriba; el resto es noche. */
const PARTE_CON_SOL = 0.8;
/** Altura del horizonte (la base de la cordillera lejana), de 0 (arriba) a 1 (el suelo): ahí sale y se pone el sol. */
const HORIZONTE = 0.8;
/** Lo que se aparta un punto de otro, por encima de la suma de sus radios: el aire entre viñeta y viñeta. */
const SEPARACION = 1.22;
/** Muestras de la silueta de la cordillera que recibe el sombreador (de a cuatro por `vec4`). */
const MUESTRAS_DE_LA_SILUETA = 256;

/** Qué es cada punto (los mismos números en el sombreador). */
const TIPO = { quieto: 0, sol: 1, luna: 2, nube: 3, pasto: 4 } as const;
/** De qué es cada punto quieto. */
const CAPA = { cielo: 0, cordilleraLejana: 1, cordilleraCercana: 2, prado: 3, monticulo: 4 } as const;
/** Radio de los puntos quietos de cada capa, en píxeles (antes de variar cada uno): lo lejano más chico. */
const RADIO_DE_LA_CAPA = [1.6, 1.9, 2.4, 2.7, 3.0];
const RADIO_DEL_SOL = 2.5;
const RADIO_DE_LA_LUNA = 2.1;
const RADIO_DEL_PASTO = 1.7;
/** Cuánto varía el tamaño de un punto: casi todos cerca del suyo, y algunos bastante más grandes. */
const variarRadio = (radio: number, azar: () => number) => radio * (0.72 + azar() ** 2 * 1.0);

/** Colores del cielo y de la luz en un momento del día. */
interface Paleta {
  cielo: Color;
  horizonte: Color;
  luz: Color;
  /** Cuánta luz hay: 1 a mediodía, poca de noche. */
  ambiente: number;
}
const PALETA_DEL_DIA: Paleta = { cielo: [64, 146, 214], horizonte: [192, 229, 246], luz: [255, 251, 240], ambiente: 1 };
const PALETA_DEL_ALBA: Paleta = { cielo: [78, 88, 160], horizonte: [247, 168, 122], luz: [255, 186, 140], ambiente: 0.78 };
const PALETA_DE_LA_NOCHE: Paleta = { cielo: [9, 13, 36], horizonte: [32, 42, 86], luz: [130, 150, 210], ambiente: 0.34 };
const COLOR_DEL_SOL: Color = [229, 234, 21];
const COLOR_DEL_SOL_BAJO: Color = [255, 142, 52];

const mezclar = (desde: Color, hasta: Color, cuanto: number): Color => [
  desde[0] + (hasta[0] - desde[0]) * cuanto,
  desde[1] + (hasta[1] - desde[1]) * cuanto,
  desde[2] + (hasta[2] - desde[2]) * cuanto,
];
const mezclarPaletas = (desde: Paleta, hasta: Paleta, cuanto: number): Paleta => ({
  cielo: mezclar(desde.cielo, hasta.cielo, cuanto),
  horizonte: mezclar(desde.horizonte, hasta.horizonte, cuanto),
  luz: mezclar(desde.luz, hasta.luz, cuanto),
  ambiente: desde.ambiente + (hasta.ambiente - desde.ambiente) * cuanto,
});
const limitar = (valor: number, minimo: number, maximo: number) => Math.min(maximo, Math.max(minimo, valor));

/** Números al azar con semilla fija (mulberry32): la cordillera y los puntos salen siempre iguales. */
function crearAzar(semilla: number) {
  return () => {
    semilla = (semilla + 0x6d2b79f5) | 0;
    let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Momento del ciclo (de 0 a 1) que corresponde a la hora de quien visita: el sol sale a las 6 y
 * se pone a las 18; la noche (de 18 a 6) ocupa la parte final del ciclo.
 */
export function faseSegunLaHora(fecha: Date): number {
  const horas = fecha.getHours() + fecha.getMinutes() / 60;
  if (horas >= 6 && horas < 18) return ((horas - 6) / 12) * PARTE_CON_SOL;
  const horasDeNoche = (horas - 18 + 24) % 24;
  return PARTE_CON_SOL + (horasDeNoche / 12) * (1 - PARTE_CON_SOL);
}

/** Dónde están el sol y la luna, y los colores del cielo, en un momento del ciclo. */
function momentoDelDia(fase: number) {
  const enElCiclo = ((fase % 1) + 1) % 1;
  let alturaDelSol: number, avanceDelSol: number, alturaDeLaLuna = -1, avanceDeLaLuna = 0;
  if (enElCiclo < PARTE_CON_SOL) {
    avanceDelSol = enElCiclo / PARTE_CON_SOL;
    alturaDelSol = Math.sin(Math.PI * avanceDelSol);
  } else {
    avanceDeLaLuna = (enElCiclo - PARTE_CON_SOL) / (1 - PARTE_CON_SOL);
    alturaDeLaLuna = Math.sin(Math.PI * avanceDeLaLuna);
    avanceDelSol = avanceDeLaLuna < 0.5 ? 1 : 0;
    alturaDelSol = -alturaDeLaLuna;
  }
  // Los colores siguen a la altura del sol: noche, alba (o atardecer) y día.
  const paleta = alturaDelSol >= 0.35 ? PALETA_DEL_DIA
    : alturaDelSol >= 0 ? mezclarPaletas(PALETA_DEL_ALBA, PALETA_DEL_DIA, alturaDelSol / 0.35)
      : alturaDelSol >= -0.3 ? mezclarPaletas(PALETA_DE_LA_NOCHE, PALETA_DEL_ALBA, (alturaDelSol + 0.3) / 0.3)
        : PALETA_DE_LA_NOCHE;
  const cuantoEsDeNoche = limitar(-alturaDelSol / 0.3, 0, 1);
  return { alturaDelSol, avanceDelSol, alturaDeLaLuna, avanceDeLaLuna, paleta, cuantoEsDeNoche };
}

/**
 * Una cordillera: picos triangulares con bordes mellados, que se juntan unos con otros. Se mide
 * en altos del cielo (no en anchos de la pantalla), así en una pantalla angosta los cerros tienen
 * la misma forma y solo se ven menos; `extension` es el ancho del dibujo en esa unidad.
 */
function crearCordillera(azar: () => number, extension: number, picosPorUnidad: number, alturaMinima: number, alturaMaxima: number, anchoMinimo: number, anchoMaximo: number) {
  const cantidadDePicos = Math.max(3, Math.round((extension + 0.3) * picosPorUnidad));
  const picos = Array.from({ length: cantidadDePicos }, (_, i) => ({
    centro: -0.15 + ((extension + 0.3) * (i + azar() * 0.8)) / cantidadDePicos,
    altura: alturaMinima + azar() * (alturaMaxima - alturaMinima),
    ancho: anchoMinimo + azar() * (anchoMaximo - anchoMinimo),
  }));
  const desfase = azar() * 100;
  /**
   * Altura de la cordillera a `distancia` del borde izquierdo (en altos del cielo), en fracciones
   * del alto del cielo. Sin `conMellado`, la forma general de los cerros (para saber hacia dónde
   * mira cada ladera sin que los mellados del borde la den vuelta a cada rato).
   */
  return (distancia: number, conMellado = true) => {
    let altura = 0;
    for (const pico of picos) altura = Math.max(altura, pico.altura * (1 - Math.abs(distancia - pico.centro) / pico.ancho));
    if (!conMellado) return altura;
    return altura + 0.012 * Math.sin(distancia * 46 + desfase) + 0.007 * Math.sin(distancia * 106 + desfase * 2);
  };
}

/** Nubes: cada una con su altura, tamaño y velocidad; las lejanas son más chicas, lentas, brumosas y de puntos más finos. */
const NUBES = [
  { inicio: 0.08, altura: 0.2, tamano: 1.15, velocidad: 9, lejania: 0.1 },
  { inicio: 0.62, altura: 0.13, tamano: 0.9, velocidad: 7, lejania: 0.2 },
  { inicio: 0.36, altura: 0.36, tamano: 0.6, velocidad: 4.5, lejania: 0.45 },
  { inicio: 0.86, altura: 0.42, tamano: 0.5, velocidad: 3.5, lejania: 0.55 },
  { inicio: 0.22, altura: 0.5, tamano: 0.42, velocidad: 2.5, lejania: 0.65 },
];
/** La forma de una nube (igual que `enLaNube` del sombreador): una base ancha y bultos encima, en unidades de su tamaño. */
const FORMA_DE_LAS_NUBES: [number, number, number, number][] = [
  [0, 0.05, 1.75, 0.38], [-1.0, -0.08, 0.5, 0.42], [-0.45, -0.32, 0.62, 0.6], [0.25, -0.42, 0.85, 0.62], [0.95, -0.22, 0.6, 0.56], [1.45, 0, 0.42, 0.34],
];
const estaEnLaNube = (x: number, y: number, tamano: number) => y <= 0.3 * tamano && FORMA_DE_LAS_NUBES.some(([centroX, centroY, radioX, radioY]) => {
  const dx = (x - centroX * tamano) / (radioX * tamano), dy = (y - centroY * tamano) / (radioY * tamano);
  return dx * dx + dy * dy <= 1;
});
const tamanoDeLaNube = (nube: (typeof NUBES)[number], alto: number) => nube.tamano * alto * 0.085;
const radioDelDiscoDelSol = (alto: number) => Math.max(16, alto * 0.06);

/** El montículo: medio ancho y alto en píxeles para un cielo de `ancho` × `alto` (el CSS del agujero y del título usa las mismas medidas). */
const medidasDelMonticulo = (ancho: number, alto: number) => ({ medioAncho: Math.min(170, ancho * 0.24), alto: Math.min(84, alto * 0.11) });

/** Lo que el dibujo sabe del cielo de un tamaño: qué hay en cada lugar y la silueta de la cordillera. */
function crearMapaDeAfuera(ancho: number, alto: number) {
  const azar = crearAzar(1907);
  const extension = ancho / alto;
  const lejana = crearCordillera(azar, extension, 7, 0.17, 0.33, 0.14, 0.27);
  const cercana = crearCordillera(azar, extension, 5.5, 0.08, 0.17, 0.11, 0.21);
  const columnas = Math.ceil(ancho) + 2;
  const crestaLejana = new Float32Array(columnas), crestaCercana = new Float32Array(columnas);
  const pendienteLejana = new Float32Array(columnas), pendienteCercana = new Float32Array(columnas);
  const lineaDelPrado = new Float32Array(columnas);
  for (let x = 0; x < columnas; x++) {
    const u = x / ancho, distancia = u * extension, paso = 0.007;
    crestaLejana[x] = HORIZONTE - lejana(distancia);
    crestaCercana[x] = 0.84 - cercana(distancia);
    pendienteLejana[x] = lejana(distancia + paso, false) - lejana(distancia - paso, false);
    pendienteCercana[x] = cercana(distancia + paso, false) - cercana(distancia - paso, false);
    lineaDelPrado[x] = 0.86 + 0.022 * Math.sin(u * 6.3 + 0.5) + 0.014 * Math.sin(u * 15 + 2);
  }
  const monticulo = medidasDelMonticulo(ancho, alto);

  /** Qué hay en (x, y) y los datos que necesita su color: pendiente (hacia dónde mira la ladera), si es nieve y cuán cerca está (en el prado). */
  const queHayEn = (x: number, y: number): { capa: number; pendiente: number; nieve: number; cercania: number } => {
    const columna = limitar(Math.round(x), 0, columnas - 1);
    const v = y / alto, u = x / ancho;
    const alturaSobreElSuelo = alto - y;
    const distanciaAlCentro = Math.abs(x - ancho / 2);
    if (distanciaAlCentro < monticulo.medioAncho
      && alturaSobreElSuelo < monticulo.alto * Math.pow(1 - (distanciaAlCentro / monticulo.medioAncho) ** 2, 0.9)) {
      return { capa: CAPA.monticulo, pendiente: 0, nieve: 0, cercania: 1 };
    }
    if (v > lineaDelPrado[columna]) return { capa: CAPA.prado, pendiente: 0, nieve: 0, cercania: (v - lineaDelPrado[columna]) / (1 - lineaDelPrado[columna]) };
    if (v > crestaCercana[columna]) {
      const nieve = v < 0.715 + 0.012 * Math.sin(u * 73 + 1) ? 1 : 0;
      return { capa: CAPA.cordilleraCercana, pendiente: Math.sign(pendienteCercana[columna]), nieve, cercania: 0 };
    }
    if (v > crestaLejana[columna]) {
      const nieve = v < 0.6 + 0.018 * Math.sin(u * 61) + 0.01 * Math.sin(u * 147) ? 1 : 0;
      return { capa: CAPA.cordilleraLejana, pendiente: Math.sign(pendienteLejana[columna]), nieve, cercania: 0 };
    }
    return { capa: CAPA.cielo, pendiente: 0, nieve: 0, cercania: 0 };
  };

  /** La silueta de la cordillera (lo más alto de las dos), en fracciones del alto, en `MUESTRAS_DE_LA_SILUETA` puntos a lo ancho. */
  const silueta = new Float32Array(MUESTRAS_DE_LA_SILUETA);
  for (let i = 0; i < MUESTRAS_DE_LA_SILUETA; i++) {
    const columna = Math.round((i / (MUESTRAS_DE_LA_SILUETA - 1)) * (columnas - 3));
    silueta[i] = Math.min(crestaLejana[columna], crestaCercana[columna]);
  }
  return { queHayEn, silueta };
}

/**
 * Reparte puntos sin que se pisen (muestreo de Poisson de radio variable, como el de Bridson) en
 * el rectángulo dado, solo donde `estaDentro`: cada punto nuevo se busca alrededor de uno que ya
 * está, a una distancia de entre una y dos veces la suma de sus radios, y se acepta si no toca a
 * ninguno; cuando un punto no tiene más lugar alrededor, se deja de buscar ahí. Empieza en
 * `semilla`. Devuelve x, y y radio de cada punto, seguidos.
 */
function sembrarPuntos(
  rectangulo: { izquierda: number; arriba: number; ancho: number; alto: number },
  radioEn: (x: number, y: number) => number,
  radios: { minimo: number; maximo: number },
  azar: () => number,
  semilla: [number, number],
  estaDentro: (x: number, y: number) => boolean = () => true,
): Float32Array {
  const { izquierda, arriba, ancho, alto } = rectangulo;
  // Celdas de un tamaño en que no caben dos puntos: así cada celda guarda a lo más uno.
  const lado = (2 * radios.minimo * SEPARACION) / Math.SQRT2;
  const columnas = Math.ceil(ancho / lado), filas = Math.ceil(alto / lado);
  const grilla = new Int32Array(columnas * filas).fill(-1);
  const capacidad = Math.ceil((ancho * alto) / (Math.PI * radios.minimo * radios.minimo)) + 16;
  const equis = new Float32Array(capacidad), yes = new Float32Array(capacidad), radiosDeLosPuntos = new Float32Array(capacidad);
  const activos = new Int32Array(capacidad);
  let cantidad = 0, cantidadDeActivos = 0;

  const agregar = (x: number, y: number, radio: number) => {
    equis[cantidad] = x; yes[cantidad] = y; radiosDeLosPuntos[cantidad] = radio;
    grilla[Math.floor((y - arriba) / lado) * columnas + Math.floor((x - izquierda) / lado)] = cantidad;
    activos[cantidadDeActivos++] = cantidad;
    cantidad++;
  };
  const tieneLugar = (x: number, y: number, radio: number) => {
    const alcance = (radio + radios.maximo) * SEPARACION;
    const desdeColumna = Math.max(0, Math.floor((x - izquierda - alcance) / lado)), hastaColumna = Math.min(columnas - 1, Math.floor((x - izquierda + alcance) / lado));
    const desdeFila = Math.max(0, Math.floor((y - arriba - alcance) / lado)), hastaFila = Math.min(filas - 1, Math.floor((y - arriba + alcance) / lado));
    for (let fila = desdeFila; fila <= hastaFila; fila++) {
      for (let columna = desdeColumna; columna <= hastaColumna; columna++) {
        const otro = grilla[fila * columnas + columna];
        if (otro < 0) continue;
        const dx = equis[otro] - x, dy = yes[otro] - y, minima = (radio + radiosDeLosPuntos[otro]) * SEPARACION;
        if (dx * dx + dy * dy < minima * minima) return false;
      }
    }
    return true;
  };

  agregar(semilla[0], semilla[1], radioEn(semilla[0], semilla[1]));
  const INTENTOS = 14;
  while (cantidadDeActivos > 0 && cantidad < capacidad) {
    const posicion = Math.floor(azar() * cantidadDeActivos);
    const punto = activos[posicion];
    let encontro = false;
    for (let intento = 0; intento < INTENTOS; intento++) {
      const angulo = azar() * Math.PI * 2;
      const distancia = (radiosDeLosPuntos[punto] + radios.minimo) * SEPARACION * (1.01 + azar() * 1.1);
      const x = equis[punto] + Math.cos(angulo) * distancia, y = yes[punto] + Math.sin(angulo) * distancia;
      if (x < izquierda || y < arriba || x >= izquierda + ancho || y >= arriba + alto || !estaDentro(x, y)) continue;
      const radio = radioEn(x, y);
      if (!tieneLugar(x, y, radio)) continue;
      agregar(x, y, radio);
      encontro = true;
      break;
    }
    if (!encontro) activos[posicion] = activos[--cantidadDeActivos];
  }
  const puntos = new Float32Array(cantidad * 3);
  for (let i = 0; i < cantidad; i++) {
    puntos[i * 3] = equis[i]; puntos[i * 3 + 1] = yes[i]; puntos[i * 3 + 2] = radiosDeLosPuntos[i];
  }
  return puntos;
}

/**
 * El sombreador de vértices: dónde va cada punto en este momento (los del sol, la luna, las nubes
 * y el pasto se mueven), de qué color es y si se ve. Los colores van de 0 a 1.
 */
const SOMBREADOR_DE_LOS_PUNTOS = `
precision highp float;
attribute vec2 aPosicion;
attribute float aRadio;
attribute float aTipo;
attribute float aCapa;
attribute vec4 aDatos;
uniform vec2 uTamano;
uniform mediump float uDensidad;
uniform float uSegundos;
uniform mediump float uEsElFondo;
uniform vec3 uCielo;
uniform vec3 uHorizonte;
uniform vec3 uLuz;
uniform float uAmbiente;
uniform vec2 uSol;
uniform float uRadioDelSol;
uniform vec3 uColorDelSol;
uniform float uAlturaDelSol;
uniform float uSolBajo;
uniform float uSolALaDerecha;
uniform vec2 uLuna;
uniform float uAlturaDeLaLuna;
uniform float uNoche;
uniform vec4 uNubes[5];
uniform vec4 uSilueta[${MUESTRAS_DE_LA_SILUETA / 4}];
varying vec3 vColor;
varying float vDiametro;

vec3 iluminar(vec3 color, float intensidad) { return color * uLuz * uAmbiente * intensidad; }

float muestraDeLaSilueta(int indice) {
  vec4 grupo = uSilueta[indice / 4];
  int resto = indice - (indice / 4) * 4;
  return resto == 0 ? grupo.x : (resto == 1 ? grupo.y : (resto == 2 ? grupo.z : grupo.w));
}
// Si p está detrás de la cordillera (más abajo que su silueta).
bool detrasDeLaCordillera(vec2 p) {
  float lugar = clamp(p.x / uTamano.x, 0.0, 1.0) * ${(MUESTRAS_DE_LA_SILUETA - 1).toFixed(1)};
  int indice = int(floor(lugar));
  float siguiente = muestraDeLaSilueta(int(min(float(indice + 1), ${(MUESTRAS_DE_LA_SILUETA - 1).toFixed(1)})));
  float silueta = mix(muestraDeLaSilueta(indice), siguiente, fract(lugar));
  return p.y / uTamano.y > silueta;
}

vec3 cieloEn(vec2 p) {
  vec3 color = mix(uCielo, uHorizonte, pow(clamp(p.y / uTamano.y / ${HORIZONTE.toFixed(2)}, 0.0, 1.0), 1.4));
  if (uAlturaDelSol > -0.25) {
    float distancia = length(p - uSol) / (uTamano.y * (0.32 + 0.2 * uSolBajo));
    float resplandor = exp(-distancia * distancia) * (0.25 + 0.45 * uSolBajo) * clamp((uAlturaDelSol + 0.25) / 0.3, 0.0, 1.0);
    color = mix(color, uColorDelSol, resplandor);
  }
  return color;
}

bool enLaElipse(vec2 p, vec2 centro, vec2 radio) { vec2 d = (p - centro) / radio; return dot(d, d) <= 1.0; }
// Una nube (la misma forma que FORMA_DE_LAS_NUBES): una base ancha y bultos encima, con el fondo plano.
bool enLaNube(vec2 p, vec4 nube) {
  vec2 c = nube.xy; float s = nube.z;
  if (p.y > c.y + 0.3 * s) return false;
  return enLaElipse(p, c + vec2(0.0, 0.05) * s, vec2(1.75, 0.38) * s)
    || enLaElipse(p, c + vec2(-1.0, -0.08) * s, vec2(0.5, 0.42) * s)
    || enLaElipse(p, c + vec2(-0.45, -0.32) * s, vec2(0.62, 0.6) * s)
    || enLaElipse(p, c + vec2(0.25, -0.42) * s, vec2(0.85, 0.62) * s)
    || enLaElipse(p, c + vec2(0.95, -0.22) * s, vec2(0.6, 0.56) * s)
    || enLaElipse(p, c + vec2(1.45, 0.0) * s, vec2(0.42, 0.34) * s);
}
// El color de una nube en p: más oscura abajo, como las de verdad; las lejanas se pierden en el cielo.
vec3 colorDeLaNube(vec2 p, vec4 nube) {
  float sombra = 0.82 + 0.18 * clamp((nube.y - p.y) / nube.z + 0.5, 0.0, 1.0);
  return mix(iluminar(vec3(1.0), sombra * 1.04), cieloEn(p), nube.w * 0.6);
}

void main() {
  vec2 p = aPosicion;
  float azar = aDatos.x;
  vec3 color = vec3(0.0);
  bool seVe = true;

  if (aTipo > 3.5) {
    // Una brizna de pasto: el viento la inclina más cuanto más arriba.
    float base = aPosicion.x, alturaSobreElSuelo = aPosicion.y, t = aDatos.y, tono = aDatos.z;
    float viento = sin(uSegundos * 1.7 - base * 0.017) + 0.45 * sin(uSegundos * 2.9 - base * 0.043);
    p = vec2(base + viento * 7.0 * t * t, uTamano.y - alturaSobreElSuelo);
    vec3 verde = t > 0.8 ? vec3(134.0, 196.0, 82.0) : (tono > 0.5 ? vec3(86.0, 152.0, 58.0) : vec3(64.0, 124.0, 44.0));
    color = iluminar(verde / 255.0, 1.0);
  } else if (aTipo > 2.5) {
    vec4 nube = uNubes[int(aDatos.y)];
    p = nube.xy + aPosicion;
    seVe = !detrasDeLaCordillera(p);
    color = colorDeLaNube(p, nube);
  } else if (aTipo > 1.5) {
    p = uLuna + aPosicion;
    seVe = uAlturaDeLaLuna > -0.2 && !detrasDeLaCordillera(p);
    color = azar < 0.22 ? vec3(0.75, 0.76, 0.82) : vec3(0.93, 0.93, 0.97);
  } else if (aTipo > 0.5) {
    p = uSol + aPosicion;
    seVe = uAlturaDelSol > -0.2 && !detrasDeLaCordillera(p);
    color = uColorDelSol * (0.94 + azar * 0.1);
  } else if (aCapa > 3.5) {
    vec3 tierra = azar < 0.18 ? vec3(84.0, 60.0, 44.0) : (azar > 0.85 ? vec3(146.0, 110.0, 82.0) : vec3(118.0, 87.0, 64.0));
    color = iluminar(tierra / 255.0, 1.0);
  } else if (aCapa > 2.5) {
    float cercania = aDatos.w;
    vec3 pasto = mix(vec3(96.0, 148.0, 74.0), vec3(62.0, 114.0, 46.0), cercania) / 255.0;
    color = mix(iluminar(pasto, 1.0), uHorizonte, 0.08 * (1.0 - cercania));
  } else if (aCapa > 0.5) {
    // La cordillera: la ladera que mira al sol, más iluminada; la lejana, más perdida en la bruma.
    bool esLaCercana = aCapa > 1.5;
    bool miraAlSol = (aDatos.y > 0.0) == (uSolALaDerecha < 0.5);
    vec3 roca = aDatos.z > 0.5 ? vec3(238.0, 241.0, 249.0) : (esLaCercana ? vec3(82.0, 94.0, 112.0) : vec3(110.0, 124.0, 152.0));
    color = mix(iluminar(roca / 255.0, miraAlSol ? 1.05 : 0.79), uHorizonte, esLaCercana ? 0.16 : 0.34);
  } else {
    // El cielo. Detrás del sol, la luna o una nube, el punto se esconde (en el fondo suave toma
    // su color, para que entre los puntos de la nube no se vea el cielo).
    color = cieloEn(p);
    for (int i = 0; i < 5; i++) {
      if (seVe && enLaNube(p, uNubes[i])) { seVe = false; color = colorDeLaNube(p, uNubes[i]); }
    }
    if (seVe && uAlturaDelSol > -0.2 && length(p - uSol) < uRadioDelSol) { seVe = false; color = uColorDelSol; }
    if (seVe && uAlturaDeLaLuna > -0.2 && length(p - uLuna) < uRadioDelSol * 0.75) { seVe = false; color = vec3(0.9, 0.9, 0.95); }
    if (seVe && uNoche > 0.0 && azar < 0.015 && p.y / uTamano.y < 0.72 && uEsElFondo < 0.5) {
      float brillo = uNoche * (0.55 + 0.45 * sin(uSegundos * 2.4 + azar * 9000.0));
      color = mix(color, vec3(1.0, 1.0, 0.96), brillo);
    }
    if (uEsElFondo > 0.5) seVe = true;
  }

  if (!seVe) {
    gl_PointSize = 0.0;
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    vColor = vec3(0.0);
    vDiametro = 0.0;
    return;
  }
  // El fondo: el mismo punto agrandado (cubre el aire entre los puntos), un poco más oscuro.
  vColor = uEsElFondo > 0.5 ? color * 0.74 : color;
  vDiametro = (uEsElFondo > 0.5 ? aRadio * 2.0 * 2.6 : aRadio * 2.0) * uDensidad;
  gl_PointSize = vDiametro;
  gl_Position = vec4(p.x / uTamano.x * 2.0 - 1.0, 1.0 - p.y / uTamano.y * 2.0, 0.0, 1.0);
}
`;

/** El sombreador de fragmentos: cada punto redondo y nítido (sin borde), o una mancha casi opaca de borde suave para el fondo. */
const SOMBREADOR_DEL_PUNTO_REDONDO = `
precision mediump float;
varying vec3 vColor;
varying float vDiametro;
uniform mediump float uEsElFondo;
void main() {
  float distancia = length(gl_PointCoord - 0.5) * 2.0;
  float opacidad = uEsElFondo > 0.5
    ? 1.0 - smoothstep(0.7, 1.0, distancia)
    : 1.0 - smoothstep(1.0 - 2.0 / max(vDiametro, 2.0), 1.0, distancia);
  if (opacidad <= 0.0) discard;
  gl_FragColor = vec4(vColor * opacidad, opacidad);
}
`;

/**
 * Arma el dibujo de afuera en `lienzo`, o devuelve `null` si el navegador no tiene WebGL o no
 * puede con los sombreadores (entonces queda el cielo liso del CSS). `redimensionar` vuelve a
 * repartir los puntos (al cambiar el tamaño de la ventana) y `dibujar` pinta el momento `fase`
 * del ciclo (de 0 a 1), con el viento y las nubes en `segundos`; devuelve si el cielo está
 * oscuro (para poner el título en claro).
 */
export function crearAfueraDePuntos(lienzo: HTMLCanvasElement) {
  try {
    return armarAfueraDePuntos(lienzo);
  } catch (error) {
    // Una tarjeta gráfica que no compila los sombreadores no debe romper la entrada al nido.
    console.warn('Ant: no se pudo dibujar afuera con WebGL', error);
    return null;
  }
}

function armarAfueraDePuntos(lienzo: HTMLCanvasElement) {
  const gl = lienzo.getContext('webgl', { antialias: false, premultipliedAlpha: true });
  if (!gl) return null;

  const compilar = (tipo: number, codigo: string) => {
    const sombreador = gl.createShader(tipo)!;
    gl.shaderSource(sombreador, codigo);
    gl.compileShader(sombreador);
    if (!gl.getShaderParameter(sombreador, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sombreador) ?? 'sombreador');
    return sombreador;
  };
  const programa = gl.createProgram()!;
  gl.attachShader(programa, compilar(gl.VERTEX_SHADER, SOMBREADOR_DE_LOS_PUNTOS));
  gl.attachShader(programa, compilar(gl.FRAGMENT_SHADER, SOMBREADOR_DEL_PUNTO_REDONDO));
  gl.linkProgram(programa);
  if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(programa) ?? 'programa');
  gl.useProgram(programa);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const uniformes = Object.fromEntries([
    'uTamano', 'uDensidad', 'uSegundos', 'uEsElFondo', 'uCielo', 'uHorizonte', 'uLuz', 'uAmbiente', 'uSol', 'uRadioDelSol',
    'uColorDelSol', 'uAlturaDelSol', 'uSolBajo', 'uSolALaDerecha', 'uLuna', 'uAlturaDeLaLuna', 'uNoche', 'uNubes', 'uSilueta',
  ].map((nombre) => [nombre, gl.getUniformLocation(programa, nombre)]));
  const bufer = gl.createBuffer();
  const atributos = { aPosicion: 2, aRadio: 1, aTipo: 1, aCapa: 1, aDatos: 4 };
  const FLOTANTES_POR_PUNTO = 9;
  let ancho = 0, alto = 0;
  /** Dónde empieza y cuántos son los puntos de cada grupo en el búfer (en el orden en que se pintan). */
  let tramos = { cielo: [0, 0], cosasDelCielo: [0, 0], suelo: [0, 0], pasto: [0, 0] };

  const redimensionar = () => {
    const densidad = window.devicePixelRatio || 1;
    ancho = lienzo.clientWidth;
    alto = lienzo.clientHeight;
    if (ancho === 0 || alto === 0) return;
    lienzo.width = Math.round(ancho * densidad);
    lienzo.height = Math.round(alto * densidad);
    gl.viewport(0, 0, lienzo.width, lienzo.height);

    const mapa = crearMapaDeAfuera(ancho, alto);
    const azar = crearAzar(4242);
    const filas: number[] = [];
    const sumar = (x: number, y: number, radio: number, tipo: number, capa: number, datos: [number, number, number, number]) => {
      filas.push(x, y, radio, tipo, capa, ...datos);
    };

    // Lo quieto: cielo, cordillera, prado y montículo, repartidos todos juntos (así se acomodan
    // también en los bordes entre una cosa y otra), y después separados en cielo y suelo.
    const radiosQuietos = { minimo: Math.min(...RADIO_DE_LA_CAPA) * 0.72, maximo: (Math.max(...RADIO_DE_LA_CAPA) + 0.6) * 1.72 };
    const quietos = sembrarPuntos({ izquierda: 0, arriba: 0, ancho, alto },
      (x, y) => {
        const lugar = mapa.queHayEn(x, y);
        return variarRadio(RADIO_DE_LA_CAPA[lugar.capa] + (lugar.capa === CAPA.prado ? lugar.cercania * 0.6 : 0), azar);
      }, radiosQuietos, azar, [ancho / 2, alto / 2]);
    const delSuelo: number[] = [];
    for (let i = 0; i < quietos.length; i += 3) {
      const lugar = mapa.queHayEn(quietos[i], quietos[i + 1]);
      const datos: [number, number, number, number] = [azar(), lugar.pendiente, lugar.nieve, lugar.cercania];
      if (lugar.capa === CAPA.cielo) sumar(quietos[i], quietos[i + 1], quietos[i + 2], TIPO.quieto, lugar.capa, datos);
      else delSuelo.push(quietos[i], quietos[i + 1], quietos[i + 2], TIPO.quieto, lugar.capa, ...datos);
    }
    const finDelCielo = filas.length / FLOTANTES_POR_PUNTO;

    // El sol y la luna: un disco de puntos alrededor de su centro.
    const radioDelSol = radioDelDiscoDelSol(alto);
    const sembrarDisco = (radioDelDisco: number, radioDeLosPuntos: number, tipo: number) => {
      const disco = sembrarPuntos({ izquierda: -radioDelDisco, arriba: -radioDelDisco, ancho: radioDelDisco * 2, alto: radioDelDisco * 2 },
        () => variarRadio(radioDeLosPuntos, azar), { minimo: radioDeLosPuntos * 0.72, maximo: radioDeLosPuntos * 1.72 }, azar, [0, 0],
        (x, y) => x * x + y * y <= radioDelDisco * radioDelDisco);
      for (let i = 0; i < disco.length; i += 3) sumar(disco[i], disco[i + 1], disco[i + 2], tipo, 0, [azar(), 0, 0, 0]);
    };
    sembrarDisco(radioDelSol, RADIO_DEL_SOL, TIPO.sol);
    sembrarDisco(radioDelSol * 0.75, RADIO_DE_LA_LUNA, TIPO.luna);

    // Cada nube: sus puntos alrededor de su centro (más finos en las lejanas).
    NUBES.forEach((nube, indice) => {
      const tamano = tamanoDeLaNube(nube, alto);
      const radioDeLosPuntos = 2.8 - nube.lejania * 1.6;
      const puntos = sembrarPuntos({ izquierda: -1.9 * tamano, arriba: -1.0 * tamano, ancho: 3.8 * tamano, alto: 1.35 * tamano },
        () => variarRadio(radioDeLosPuntos, azar), { minimo: radioDeLosPuntos * 0.72, maximo: radioDeLosPuntos * 1.72 }, azar, [0, 0],
        (x, y) => estaEnLaNube(x, y, tamano));
      for (let i = 0; i < puntos.length; i += 3) sumar(puntos[i], puntos[i + 1], puntos[i + 2], TIPO.nube, 0, [azar(), indice, 0, 0]);
    });
    const finDeLasCosasDelCielo = filas.length / FLOTANTES_POR_PUNTO;

    // Uno por uno: con `push(...delSuelo)` una lista tan larga desborda la pila en algunos navegadores.
    for (const valor of delSuelo) filas.push(valor);
    const finDelSuelo = filas.length / FLOTANTES_POR_PUNTO;

    // El pasto: briznas cada pocos píxeles, cada una una columna de puntos desde el suelo.
    for (let base = 2; base < ancho; base += 5.5 + azar() * 2) {
      const altoDeLaBrizna = 9 + azar() * 17;
      const tono = azar();
      for (let alturaSobreElSuelo = 2; alturaSobreElSuelo < altoDeLaBrizna; alturaSobreElSuelo += RADIO_DEL_PASTO * 2 * SEPARACION) {
        sumar(base, alturaSobreElSuelo, variarRadio(RADIO_DEL_PASTO, azar), TIPO.pasto, 0, [azar(), alturaSobreElSuelo / altoDeLaBrizna, tono, 0]);
      }
    }
    const finDelPasto = filas.length / FLOTANTES_POR_PUNTO;
    tramos = {
      cielo: [0, finDelCielo],
      cosasDelCielo: [finDelCielo, finDeLasCosasDelCielo - finDelCielo],
      suelo: [finDeLasCosasDelCielo, finDelSuelo - finDeLasCosasDelCielo],
      pasto: [finDelSuelo, finDelPasto - finDelSuelo],
    };

    gl.bindBuffer(gl.ARRAY_BUFFER, bufer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(filas), gl.STATIC_DRAW);
    let desplazamiento = 0;
    for (const [nombre, tamano] of Object.entries(atributos)) {
      const indice = gl.getAttribLocation(programa, nombre);
      gl.enableVertexAttribArray(indice);
      gl.vertexAttribPointer(indice, tamano, gl.FLOAT, false, FLOTANTES_POR_PUNTO * 4, desplazamiento * 4);
      desplazamiento += tamano;
    }
    gl.uniform2f(uniformes.uTamano, ancho, alto);
    gl.uniform1f(uniformes.uDensidad, densidad);
    gl.uniform1f(uniformes.uRadioDelSol, radioDelSol);
    gl.uniform4fv(uniformes.uSilueta, mapa.silueta);
  };

  const dibujar = (fase: number, segundos: number): boolean => {
    if (ancho === 0) return false;
    const { alturaDelSol, avanceDelSol, alturaDeLaLuna, avanceDeLaLuna, paleta, cuantoEsDeNoche } = momentoDelDia(fase);
    const solBajo = 1 - limitar(alturaDelSol / 0.35, 0, 1);
    const enUnidades = (color: Color): [number, number, number] => [color[0] / 255, color[1] / 255, color[2] / 255];
    gl.uniform1f(uniformes.uSegundos, segundos);
    gl.uniform3f(uniformes.uCielo, ...enUnidades(paleta.cielo));
    gl.uniform3f(uniformes.uHorizonte, ...enUnidades(paleta.horizonte));
    gl.uniform3f(uniformes.uLuz, ...enUnidades(paleta.luz));
    gl.uniform1f(uniformes.uAmbiente, paleta.ambiente);
    // El sol (o la luna) recorre un arco: sale y se pone detrás de la cordillera.
    const solX = ancho * (0.08 + 0.84 * avanceDelSol);
    gl.uniform2f(uniformes.uSol, solX, alto * (HORIZONTE - alturaDelSol * 0.7));
    gl.uniform3f(uniformes.uColorDelSol, ...enUnidades(mezclar(COLOR_DEL_SOL, COLOR_DEL_SOL_BAJO, solBajo)));
    gl.uniform1f(uniformes.uAlturaDelSol, alturaDelSol);
    gl.uniform1f(uniformes.uSolBajo, solBajo);
    gl.uniform1f(uniformes.uSolALaDerecha, solX > ancho / 2 ? 1 : 0);
    gl.uniform2f(uniformes.uLuna, ancho * (0.08 + 0.84 * avanceDeLaLuna), alto * (HORIZONTE - alturaDeLaLuna * 0.7));
    gl.uniform1f(uniformes.uAlturaDeLaLuna, alturaDeLaLuna);
    gl.uniform1f(uniformes.uNoche, cuantoEsDeNoche);
    // Dónde está cada nube ahora (avanzan con el viento y vuelven a entrar por la izquierda).
    const margen = alto * 0.4, recorrido = ancho + 2 * margen;
    const nubes = new Float32Array(NUBES.length * 4);
    NUBES.forEach((nube, i) => {
      const x = ((((nube.inicio * recorrido + nube.velocidad * segundos * (ancho / 1000)) % recorrido) + recorrido) % recorrido) - margen;
      nubes.set([x, nube.altura * alto, tamanoDeLaNube(nube, alto), nube.lejania], i * 4);
    });
    gl.uniform4fv(uniformes.uNubes, nubes);

    const [rojo, verde, azul] = enUnidades(paleta.horizonte);
    // Lo que asome entre los puntos (donde el fondo suave no alcanza) se ve como una sombra.
    gl.clearColor(rojo * 0.32, verde * 0.32, azul * 0.32, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    // El fondo suave, con lo quieto (que cubre toda la pantalla).
    gl.uniform1f(uniformes.uEsElFondo, 1);
    gl.drawArrays(gl.POINTS, tramos.cielo[0], tramos.cielo[1]);
    gl.drawArrays(gl.POINTS, tramos.suelo[0], tramos.suelo[1]);
    // Los puntos, de atrás hacia adelante.
    gl.uniform1f(uniformes.uEsElFondo, 0);
    gl.drawArrays(gl.POINTS, 0, tramos.pasto[0] + tramos.pasto[1]);
    return alturaDelSol < 0.12;
  };

  redimensionar();
  return { redimensionar, dibujar };
}

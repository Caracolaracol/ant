// La superficie de afuera del hormiguero (la entrada de la portada, `components/Exterior.astro`)
// dibujada como una pantalla de puntos: una grilla pareja de puntos redondos, todos del mismo
// tamaño y quietos, sobre fondo oscuro. Lo único que cambia es el color de cada punto: así se
// dibujan el cielo, el sol o la luna, las nubes que pasan, las estrellas, una cordillera nevada,
// el prado, el pasto que se mece con el viento y el montículo con el agujero del hormiguero.
// Cada punto tiene un borde muy sutil, un poco más oscuro, del mismo color del punto.
//
// Son decenas de miles de puntos y cambian en cada cuadro, así que el color de cada uno lo
// calcula la tarjeta gráfica (WebGL, `SOMBREADOR_DE_LOS_PUNTOS`). Lo que no cambia con el tiempo
// (qué hay en cada lugar: cielo, cordillera lejana o cercana y su nieve, prado, pasto o
// montículo) se calcula una vez por punto al armar la grilla (`crearMapaDeAfuera`).
//
// La profundidad sale de la bruma (lo lejano se mezcla con el color del horizonte) y de la luz:
// la ladera de los cerros que mira al sol está más iluminada. Las nubes y el sol pasan por detrás
// de la cordillera, porque los puntos de la cordillera nunca muestran el cielo.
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
/** Distancia entre un punto y el siguiente de la grilla, en píxeles. */
const PASO_DE_LA_GRILLA = 7;
/** Diámetro de cada punto, en fracciones del paso: casi se tocan, y entre ellos se ve oscuro. */
const DIAMETRO_DEL_PUNTO = 0.92;
/** Alto de la franja del pasto, sobre el suelo, en píxeles. */
const ALTO_DEL_PASTO = 24;
/** Lo que se ve entre punto y punto (de 0 a 1): casi negro, el mismo tono de las cámaras. */
const COLOR_ENTRE_LOS_PUNTOS = [0.07, 0.07, 0.08] as const;

/** Qué hay en cada punto (los mismos números en el sombreador). */
const CAPA = { cielo: 0, cordilleraLejana: 1, cordilleraCercana: 2, prado: 3, pasto: 4, monticulo: 5 } as const;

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

/** Nubes: cada una con su altura, tamaño y velocidad; las lejanas son más chicas, lentas y brumosas. */
const NUBES = [
  { inicio: 0.08, altura: 0.2, tamano: 1.15, velocidad: 9, lejania: 0.1 },
  { inicio: 0.62, altura: 0.13, tamano: 0.9, velocidad: 7, lejania: 0.2 },
  { inicio: 0.36, altura: 0.36, tamano: 0.6, velocidad: 4.5, lejania: 0.45 },
  { inicio: 0.86, altura: 0.42, tamano: 0.5, velocidad: 3.5, lejania: 0.55 },
  { inicio: 0.22, altura: 0.5, tamano: 0.42, velocidad: 2.5, lejania: 0.65 },
];

/** El montículo: medio ancho y alto en píxeles para un cielo de `ancho` × `alto` (el CSS del agujero y del título usa las mismas medidas). */
const medidasDelMonticulo = (ancho: number, alto: number) => ({ medioAncho: Math.min(170, ancho * 0.24), alto: Math.min(84, alto * 0.11) });

/** Lo que el dibujo sabe del cielo de un tamaño: qué hay en cada lugar. */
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
    if (alturaSobreElSuelo < ALTO_DEL_PASTO) return { capa: CAPA.pasto, pendiente: 0, nieve: 0, cercania: 1 };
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
  return { queHayEn };
}

/**
 * El sombreador de vértices: el color de cada punto en este momento (lo que se describe arriba
 * del archivo) y su tamaño, que es el mismo para todos. Los colores van de 0 a 1.
 */
const SOMBREADOR_DE_LOS_PUNTOS = `
precision highp float;
attribute vec2 aPosicion;
attribute float aCapa;
attribute vec4 aDatos; // azar, pendiente, nieve, cercania
uniform vec2 uTamano;
uniform mediump float uDiametro;
uniform float uSegundos;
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
varying vec3 vColor;

vec3 iluminar(vec3 color, float intensidad) { return color * uLuz * uAmbiente * intensidad; }
float azarDe(float valor) { return fract(sin(valor * 127.1) * 43758.5453); }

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
// Una nube: una base ancha y bultos encima, con el fondo plano.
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

// El pasto: briznas cada pocos píxeles, de alturas distintas, que el viento inclina más arriba.
// Devuelve la altura relativa en la brizna (0 abajo, 1 en la punta) y su tono, o -1 si no hay brizna.
vec2 briznaEn(vec2 p) {
  float alturaSobreElSuelo = uTamano.y - p.y;
  float separacion = 7.0;
  float columna = floor(p.x / separacion);
  for (int i = -3; i <= 3; i++) {
    float c = columna + float(i);
    float altoDeLaBrizna = 8.0 + azarDe(c) * ${(ALTO_DEL_PASTO - 8).toFixed(1)};
    if (alturaSobreElSuelo > altoDeLaBrizna) continue;
    float viento = sin(uSegundos * 1.7 - c * 0.12) + 0.45 * sin(uSegundos * 2.9 - c * 0.3);
    float t = alturaSobreElSuelo / altoDeLaBrizna;
    float xDeLaBrizna = (c + 0.5) * separacion + viento * 8.0 * t * t;
    if (abs(p.x - xDeLaBrizna) < 3.2) return vec2(t, azarDe(c + 31.0));
  }
  return vec2(-1.0, 0.0);
}

vec3 colorDelPrado(float cercania) {
  vec3 pasto = mix(vec3(96.0, 148.0, 74.0), vec3(62.0, 114.0, 46.0), cercania) / 255.0;
  return mix(iluminar(pasto, 1.0), uHorizonte, 0.08 * (1.0 - cercania));
}

void main() {
  vec2 p = aPosicion;
  float azar = aDatos.x, pendiente = aDatos.y, nieve = aDatos.z, cercania = aDatos.w;
  bool miraAlSol = (pendiente > 0.0) == (uSolALaDerecha < 0.5);
  vec3 color;

  if (aCapa > 4.5) {
    vec3 tierra = azar < 0.18 ? vec3(120.0, 86.0, 60.0) : (azar > 0.85 ? vec3(196.0, 150.0, 108.0) : vec3(164.0, 120.0, 84.0));
    color = iluminar(tierra / 255.0, 1.0);
  } else if (aCapa > 3.5) {
    vec2 brizna = briznaEn(p);
    if (brizna.x < 0.0) color = colorDelPrado(1.0);
    else {
      vec3 verde = brizna.x > 0.75 ? vec3(134.0, 196.0, 82.0) : (brizna.y > 0.5 ? vec3(86.0, 152.0, 58.0) : vec3(64.0, 124.0, 44.0));
      color = iluminar(verde / 255.0, 1.0);
    }
  } else if (aCapa > 2.5) {
    color = colorDelPrado(cercania);
  } else if (aCapa > 1.5) {
    vec3 roca = nieve > 0.5 ? vec3(236.0, 240.0, 248.0) : vec3(82.0, 94.0, 112.0);
    color = mix(iluminar(roca / 255.0, miraAlSol ? 1.05 : 0.78), uHorizonte, 0.16);
  } else if (aCapa > 0.5) {
    vec3 roca = nieve > 0.5 ? vec3(240.0, 243.0, 250.0) : vec3(110.0, 124.0, 152.0);
    color = mix(iluminar(roca / 255.0, miraAlSol ? 1.05 : 0.8), uHorizonte, 0.34);
  } else {
    // El cielo: lo que pase por delante (una nube, el sol, la luna) cambia el color del punto.
    vec3 cielo = cieloEn(p);
    color = cielo;
    bool hayNube = false;
    for (int i = 0; i < 5; i++) {
      if (!hayNube && enLaNube(p, uNubes[i])) {
        hayNube = true;
        float s = uNubes[i].z;
        // Más oscura abajo, como las nubes de verdad; las lejanas se pierden en el cielo.
        float sombra = 0.82 + 0.18 * clamp((uNubes[i].y - p.y) / s + 0.5, 0.0, 1.0);
        color = mix(iluminar(vec3(1.0), sombra * 1.04), cielo, uNubes[i].w * 0.6);
      }
    }
    if (!hayNube) {
      if (uAlturaDelSol > -0.2 && length(p - uSol) < uRadioDelSol) {
        color = uColorDelSol;
      } else if (uAlturaDeLaLuna > -0.2 && length(p - uLuna) < uRadioDelSol * 0.75) {
        // Luna llena, con algunos cráteres un poco más oscuros.
        color = azar < 0.22 ? vec3(0.75, 0.76, 0.82) : vec3(0.93, 0.93, 0.97);
      } else if (uNoche > 0.0 && azar < 0.015 && p.y / uTamano.y < 0.72) {
        float brillo = uNoche * (0.55 + 0.45 * sin(uSegundos * 2.4 + azar * 9000.0));
        color = mix(cielo, vec3(1.0, 1.0, 0.96), brillo);
      }
    }
  }

  vColor = color;
  gl_PointSize = uDiametro;
  gl_Position = vec4(p.x / uTamano.x * 2.0 - 1.0, 1.0 - p.y / uTamano.y * 2.0, 0.0, 1.0);
}
`;

/**
 * El sombreador de fragmentos: cada punto redondo, con un borde muy fino apenas más oscuro, del
 * mismo color del punto, y el canto suavizado para que no se vea dentado.
 */
const SOMBREADOR_DEL_PUNTO_REDONDO = `
precision mediump float;
varying vec3 vColor;
uniform mediump float uDiametro;
void main() {
  float distancia = length(gl_PointCoord - 0.5) * 2.0;
  float anchoDeUnPixel = 2.0 / uDiametro;
  float opacidad = 1.0 - smoothstep(1.0 - anchoDeUnPixel, 1.0, distancia);
  if (opacidad <= 0.0) discard;
  float borde = smoothstep(1.0 - anchoDeUnPixel * 2.5, 1.0 - anchoDeUnPixel * 0.5, distancia);
  vec3 color = vColor * mix(1.0, 0.85, borde);
  gl_FragColor = vec4(color * opacidad, opacidad);
}
`;

/**
 * Arma el dibujo de afuera en `lienzo`, o devuelve `null` si el navegador no tiene WebGL o no
 * puede con los sombreadores (entonces queda el cielo liso del CSS). `redimensionar` vuelve a
 * armar la grilla (al cambiar el tamaño de la ventana) y `dibujar` pinta el momento `fase` del
 * ciclo (de 0 a 1), con el viento y las nubes en `segundos`.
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
    'uTamano', 'uDiametro', 'uSegundos', 'uCielo', 'uHorizonte', 'uLuz', 'uAmbiente', 'uSol', 'uRadioDelSol',
    'uColorDelSol', 'uAlturaDelSol', 'uSolBajo', 'uSolALaDerecha', 'uLuna', 'uAlturaDeLaLuna', 'uNoche', 'uNubes',
  ].map((nombre) => [nombre, gl.getUniformLocation(programa, nombre)]));
  const bufer = gl.createBuffer();
  const atributos = { aPosicion: 2, aCapa: 1, aDatos: 4 };
  const FLOTANTES_POR_PUNTO = 7;
  let cantidadDePuntos = 0, ancho = 0, alto = 0;

  const redimensionar = () => {
    const densidad = window.devicePixelRatio || 1;
    ancho = lienzo.clientWidth;
    alto = lienzo.clientHeight;
    if (ancho === 0 || alto === 0) return;
    lienzo.width = Math.round(ancho * densidad);
    lienzo.height = Math.round(alto * densidad);
    gl.viewport(0, 0, lienzo.width, lienzo.height);

    // La grilla: una columna centrada en el medio (sobre el agujero) y la última fila junto al suelo.
    const mapa = crearMapaDeAfuera(ancho, alto);
    const azar = crearAzar(4242);
    const columnas = 2 * Math.ceil(ancho / 2 / PASO_DE_LA_GRILLA) + 1;
    const filas = Math.ceil(alto / PASO_DE_LA_GRILLA);
    const origenX = ancho / 2 - ((columnas - 1) / 2) * PASO_DE_LA_GRILLA;
    const origenY = alto - PASO_DE_LA_GRILLA / 2 - (filas - 1) * PASO_DE_LA_GRILLA;
    cantidadDePuntos = columnas * filas;
    const datos = new Float32Array(cantidadDePuntos * FLOTANTES_POR_PUNTO);
    let indice = 0;
    for (let fila = 0; fila < filas; fila++) {
      for (let columna = 0; columna < columnas; columna++) {
        const x = origenX + columna * PASO_DE_LA_GRILLA, y = origenY + fila * PASO_DE_LA_GRILLA;
        const lugar = mapa.queHayEn(x, y);
        datos[indice++] = x; datos[indice++] = y; datos[indice++] = lugar.capa;
        datos[indice++] = azar(); datos[indice++] = lugar.pendiente; datos[indice++] = lugar.nieve; datos[indice++] = lugar.cercania;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, bufer);
    gl.bufferData(gl.ARRAY_BUFFER, datos, gl.STATIC_DRAW);
    let desplazamiento = 0;
    for (const [nombre, tamano] of Object.entries(atributos)) {
      const ubicacion = gl.getAttribLocation(programa, nombre);
      gl.enableVertexAttribArray(ubicacion);
      gl.vertexAttribPointer(ubicacion, tamano, gl.FLOAT, false, FLOTANTES_POR_PUNTO * 4, desplazamiento * 4);
      desplazamiento += tamano;
    }
    gl.uniform2f(uniformes.uTamano, ancho, alto);
    gl.uniform1f(uniformes.uDiametro, PASO_DE_LA_GRILLA * DIAMETRO_DEL_PUNTO * densidad);
    gl.uniform1f(uniformes.uRadioDelSol, Math.max(16, alto * 0.06));
  };

  const dibujar = (fase: number, segundos: number) => {
    if (cantidadDePuntos === 0) return;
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
      nubes.set([x, nube.altura * alto, nube.tamano * alto * 0.085, nube.lejania], i * 4);
    });
    gl.uniform4fv(uniformes.uNubes, nubes);

    // Sin fondo de color: entre los puntos queda oscuro, como una pantalla de luces apagadas.
    gl.clearColor(COLOR_ENTRE_LOS_PUNTOS[0], COLOR_ENTRE_LOS_PUNTOS[1], COLOR_ENTRE_LOS_PUNTOS[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, cantidadDePuntos);
  };

  redimensionar();
  return { redimensionar, dibujar };
}

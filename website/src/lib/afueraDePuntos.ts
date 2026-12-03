// La superficie de afuera del hormiguero (la entrada de la portada, `components/Exterior.astro`)
// dibujada como una pantalla de puntos: una grilla pareja de puntos redondos, todos del mismo
// tamaño y quietos, sobre fondo oscuro. Lo único que cambia es el color de cada punto. Cada punto
// tiene un borde muy sutil, un poco más oscuro, del mismo color del punto.
//
// La vista está a ras del suelo, junto a la entrada del hormiguero: adelante, pasto gigante que el
// viento mece (más bajo frente al montículo, para que se vea el agujero) y detrás otra capa de
// pasto más chico; el montículo; un prado que se aleja hasta el horizonte; y muy a lo lejos, dos
// cordilleras nevadas perdidas en la bruma, con un cumulonimbo enorme creciendo detrás. Arriba, el
// cielo con el sol o la luna (que también alumbra, con un halo tenue y blanquecino), nubes que
// pasan (y sus sombras recorriendo el prado), estrellas de noche y, de vez en cuando, un cóndor
// que cruza de repente.
//
// Ninguna zona es de un solo color: cada una lleva ruido suave de luz y de matiz (`ruido`,
// `ruidoEnCapas`), la luz del sol ilumina un lado de las briznas, de los cerros y del montículo, la
// nieve en sombra es azulada, los valles tienen bruma y cada punto varía un poco su tono.
//
// Son decenas de miles de puntos y cambian en cada cuadro, así que el color de cada uno lo
// calcula la tarjeta gráfica (WebGL, `SOMBREADOR_DE_LOS_PUNTOS`). Lo que no cambia con el tiempo
// (qué hay en cada lugar: cielo, cordillera lejana o cercana y su nieve, prado o montículo) se
// calcula una vez por punto al armar la grilla (`crearMapaDeAfuera`); el pasto, que se mueve, lo
// decide el sombreador para cualquier punto.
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
const HORIZONTE = 0.62;
/** Distancia entre un punto y el siguiente de la grilla, en píxeles. */
const PASO_DE_LA_GRILLA = 7;
/** Diámetro de cada punto, en fracciones del paso: casi se tocan, y entre ellos se ve oscuro. */
const DIAMETRO_DEL_PUNTO = 0.92;
/** Lo que se ve entre punto y punto (de 0 a 1): casi negro, el mismo tono de las cámaras. */
const COLOR_ENTRE_LOS_PUNTOS = [0.07, 0.07, 0.08] as const;

/** Qué hay en cada punto (los mismos números en el sombreador). El pasto lo decide el sombreador. */
const CAPA = { cielo: 0, cordilleraLejana: 1, cordilleraCercana: 2, prado: 3, monticulo: 5 } as const;

/** Colores del cielo y de la luz en un momento del día. */
interface Paleta {
  cielo: Color;
  horizonte: Color;
  luz: Color;
  /** Cuánta luz hay: 1 a mediodía, poca de noche. */
  ambiente: number;
}
const PALETA_DEL_DIA: Paleta = { cielo: [52, 128, 204], horizonte: [196, 228, 244], luz: [255, 250, 236], ambiente: 1 };
const PALETA_DEL_ALBA: Paleta = { cielo: [70, 80, 152], horizonte: [247, 168, 122], luz: [255, 184, 136], ambiente: 0.78 };
const PALETA_DE_LA_NOCHE: Paleta = { cielo: [8, 12, 34], horizonte: [30, 40, 82], luz: [130, 150, 210], ambiente: 0.34 };
/** El color del sol en el borde de su disco (el centro es casi blanco) y en el halo: dorado arriba, naranjo rojizo al salir y ponerse. */
const COLOR_DEL_SOL: Color = [255, 208, 96];
const COLOR_DEL_SOL_BAJO: Color = [255, 112, 38];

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
    return altura + 0.004 * Math.sin(distancia * 90 + desfase) + 0.0025 * Math.sin(distancia * 210 + desfase * 2);
  };
}

/** Nubes: cada una con su altura, tamaño y velocidad; las lejanas son más chicas, lentas y brumosas. */
const NUBES = [
  { inicio: 0.08, altura: 0.16, tamano: 1.15, velocidad: 9, lejania: 0.1 },
  { inicio: 0.62, altura: 0.1, tamano: 0.9, velocidad: 7, lejania: 0.2 },
  { inicio: 0.36, altura: 0.3, tamano: 0.6, velocidad: 4.5, lejania: 0.45 },
  { inicio: 0.86, altura: 0.38, tamano: 0.45, velocidad: 3.5, lejania: 0.55 },
  { inicio: 0.22, altura: 0.46, tamano: 0.36, velocidad: 2.5, lejania: 0.65 },
];

/**
 * El cumulonimbo: una nube de tormenta enorme y lejana que crece detrás de la cordillera, con su
 * yunque arriba. Se corre muy despacio. `centro` es su lugar al empezar (en anchos del cielo),
 * `alto` su altura (en altos del cielo) y `velocidad`, en píxeles por segundo por cada 1000 de ancho.
 */
const CUMULONIMBO = { centro: 0.2, alto: 0.44, ancho: 0.26, velocidad: 0.6 };

/**
 * El cóndor: pasa de repente cada `cadaCuantos` segundos, cruzando el cielo en `duracion`
 * segundos, cada vez en el sentido contrario. La primera vez, a los `primeraVez` segundos.
 */
const CONDOR = { cadaCuantos: 40, duracion: 9, primeraVez: 7 };

/**
 * El montículo: centro, medio ancho y alto en píxeles para un cielo de `ancho` × `alto` (el CSS del
 * agujero y del título usa las mismas medidas). En pantallas grandes crece con la escala del sitio
 * (`--escala`), como el túnel que baja de él.
 */
const medidasDelMonticulo = (ancho: number, alto: number) => {
  const escala = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--escala')) || 1;
  return { centro: ancho / 2, medioAncho: Math.min(170 * escala, ancho * 0.24), alto: Math.min(84 * escala, alto * 0.11) };
};

/** Lo que el dibujo sabe del cielo de un tamaño: qué hay en cada lugar que no se mueve. */
function crearMapaDeAfuera(ancho: number, alto: number) {
  const azar = crearAzar(1907);
  const extension = ancho / alto;
  // Muy a lo lejos: cerros bajos (están lejos) y anchos, junto al horizonte.
  const lejana = crearCordillera(azar, extension, 9, 0.05, 0.13, 0.08, 0.17);
  const cercana = crearCordillera(azar, extension, 7, 0.02, 0.065, 0.07, 0.14);
  const columnas = Math.ceil(ancho) + 2;
  const crestaLejana = new Float32Array(columnas), crestaCercana = new Float32Array(columnas);
  const pendienteLejana = new Float32Array(columnas), pendienteCercana = new Float32Array(columnas);
  const lineaDelPrado = new Float32Array(columnas);
  const BASE_DE_LA_CERCANA = HORIZONTE + 0.022;
  for (let x = 0; x < columnas; x++) {
    const u = x / ancho, distancia = u * extension, paso = 0.005;
    crestaLejana[x] = HORIZONTE - lejana(distancia);
    crestaCercana[x] = BASE_DE_LA_CERCANA - cercana(distancia);
    pendienteLejana[x] = lejana(distancia + paso, false) - lejana(distancia - paso, false);
    pendienteCercana[x] = cercana(distancia + paso, false) - cercana(distancia - paso, false);
    lineaDelPrado[x] = BASE_DE_LA_CERCANA + 0.006 + 0.004 * Math.sin(u * 7 + 0.5);
  }
  const monticulo = medidasDelMonticulo(ancho, alto);

  /**
   * Qué hay en (x, y) y los datos que necesita su color: pendiente (hacia dónde mira la ladera),
   * si es nieve, y cuán cerca está (en el prado, de 0 en el horizonte a 1 al pie; en la
   * cordillera, de 0 en la cresta a 1 en la base, para la bruma de los valles).
   */
  const queHayEn = (x: number, y: number): { capa: number; pendiente: number; nieve: number; cercania: number } => {
    const columna = limitar(Math.round(x), 0, columnas - 1);
    const v = y / alto, u = x / ancho;
    const alturaSobreElSuelo = alto - y;
    const distanciaAlCentro = Math.abs(x - monticulo.centro);
    if (distanciaAlCentro < monticulo.medioAncho
      && alturaSobreElSuelo < monticulo.alto * Math.pow(1 - (distanciaAlCentro / monticulo.medioAncho) ** 2, 0.9)) {
      return { capa: CAPA.monticulo, pendiente: 0, nieve: 0, cercania: 1 };
    }
    if (v > lineaDelPrado[columna]) return { capa: CAPA.prado, pendiente: 0, nieve: 0, cercania: (v - lineaDelPrado[columna]) / (1 - lineaDelPrado[columna]) };
    if (v > crestaCercana[columna]) {
      const nieve = v < BASE_DE_LA_CERCANA - 0.05 + 0.006 * Math.sin(u * 90 + 1) ? 1 : 0;
      const hondura = (v - crestaCercana[columna]) / Math.max(0.001, BASE_DE_LA_CERCANA - crestaCercana[columna]);
      return { capa: CAPA.cordilleraCercana, pendiente: Math.sign(pendienteCercana[columna]), nieve, cercania: hondura };
    }
    if (v > crestaLejana[columna]) {
      const nieve = v < HORIZONTE - 0.085 + 0.008 * Math.sin(u * 70) + 0.005 * Math.sin(u * 170) ? 1 : 0;
      const hondura = (v - crestaLejana[columna]) / Math.max(0.001, HORIZONTE - crestaLejana[columna]);
      return { capa: CAPA.cordilleraLejana, pendiente: Math.sign(pendienteLejana[columna]), nieve, cercania: hondura };
    }
    return { capa: CAPA.cielo, pendiente: 0, nieve: 0, cercania: 0 };
  };
  return { queHayEn, monticulo };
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
uniform float uLadoDelSol;
uniform vec2 uLuna;
uniform float uAlturaDeLaLuna;
uniform float uNoche;
uniform vec4 uNubes[5];
uniform vec3 uMonticulo; // centro, medio ancho, alto
uniform vec4 uCumulonimbo; // centro x, base (y del horizonte), alto, medio ancho
uniform vec4 uCondor; // x, y, medio largo de las alas, sentido (-1 o 1; 0 si no está)
varying vec3 vColor;

vec3 iluminar(vec3 color, float intensidad) { return color * uLuz * uAmbiente * intensidad; }
float azarDe(float valor) { return fract(sin(valor * 127.1) * 43758.5453); }
float azarDe2(vec2 valor) { return fract(sin(dot(valor, vec2(127.1, 311.7))) * 43758.5453); }
// Ruido suave (de valor): manchas de 0 a 1 que cambian de a poco.
float ruido(vec2 p) {
  vec2 celda = floor(p), dentro = fract(p);
  vec2 curva = dentro * dentro * (3.0 - 2.0 * dentro);
  return mix(mix(azarDe2(celda), azarDe2(celda + vec2(1.0, 0.0)), curva.x),
             mix(azarDe2(celda + vec2(0.0, 1.0)), azarDe2(celda + vec2(1.0, 1.0)), curva.x), curva.y);
}
// Tres capas de ruido, de manchas grandes a chicas.
float ruidoEnCapas(vec2 p) { return 0.55 * ruido(p) + 0.3 * ruido(p * 2.1 + 7.3) + 0.15 * ruido(p * 4.3 + 1.7); }
// Del verde amarillento al verde azulado, para que el pasto no sea de un solo verde.
vec3 verdeVariado(vec3 verde, float matiz) { return mix(verde * vec3(1.12, 1.04, 0.72), verde * vec3(0.82, 1.0, 1.12), matiz); }

vec3 cieloEn(vec2 p) {
  vec3 color = mix(uCielo, uHorizonte, pow(clamp(p.y / uTamano.y / ${HORIZONTE.toFixed(2)}, 0.0, 1.0), 1.5));
  // Un velo apenas visible, para que el cielo no sea un degradado liso.
  color *= 0.97 + 0.06 * ruidoEnCapas(p / vec2(320.0, 110.0) + vec2(uSegundos * 0.01, 0.0));
  if (uAlturaDelSol > -0.25) {
    float distancia = length(p - uSol) / (uTamano.y * (0.32 + 0.2 * uSolBajo));
    float resplandor = exp(-distancia * distancia) * (0.25 + 0.45 * uSolBajo) * clamp((uAlturaDelSol + 0.25) / 0.3, 0.0, 1.0);
    color = mix(color, uColorDelSol, resplandor);
  }
  // La luna también alumbra: un halo blanquecino, mucho más chico y tenue que el del sol.
  if (uAlturaDeLaLuna > -0.2) {
    float distancia = length(p - uLuna) / (uTamano.y * 0.16);
    float halo = exp(-distancia * distancia) * 0.32 * clamp((uAlturaDeLaLuna + 0.2) / 0.3, 0.0, 1.0);
    color = mix(color, vec3(0.86, 0.89, 0.96), halo);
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

// El cumulonimbo: una torre de bultos redondos (como coliflor) que sube desde el horizonte y se
// abre arriba en un yunque de techo plano que el viento estira hacia un lado. Se mide en medios
// anchos de la nube (así los bultos son redondos en cualquier pantalla). Devuelve (altura relativa
// de 0 a 1, cuánta luz recibe ese bulto del lado del sol, 1 si está en la nube).
vec3 enElCumulonimbo(vec2 p) {
  float medioAncho = uCumulonimbo.w;
  vec2 q = vec2(p.x - uCumulonimbo.x, uCumulonimbo.y - p.y) / medioAncho;
  float techo = uCumulonimbo.z / medioAncho;
  if (q.y < -0.2 || q.y > techo || q.x < -1.3 || q.x > 2.4) return vec3(0.0);
  // De dónde viene la luz: del lado del sol, de arriba y un poco de frente.
  vec3 haciaLaLuz = normalize(vec3(uLadoDelSol * 0.9, 0.9, 0.6));
  float luz = -1.0;
  // El yunque: techo casi plano, más grueso sobre la torre y afinándose en cuña hacia donde lo
  // lleva el viento, con el borde de abajo ondulado.
  float largoDelYunque = 2.2 - 1.6 * (techo - q.y);
  float baseDelYunque = techo - (0.05 + 0.24 * (1.0 - smoothstep(-0.7, 2.2, q.x))) - 0.03 * sin(q.x * 7.0 + 1.3);
  float puntaIzquierda = -0.9 + 0.5 * (techo - q.y);
  if (q.y > baseDelYunque && q.x > puntaIzquierda && q.x < largoDelYunque) {
    // Más claro arriba (le da el sol de lleno) y más gris en su panza.
    luz = 0.5 + 0.5 * smoothstep(baseDelYunque, techo, q.y);
  }
  // La torre: bultos que se apilan, cada vez un poco más anchos, unos al centro y otros a los costados.
  float topeDeLaTorre = techo * 0.86;
  for (int i = 0; i < 14; i++) {
    float k = float(i);
    float t = k / 13.0;
    float costado = mod(k, 3.0) - 1.0;
    vec2 centro = vec2(costado * (0.3 + 0.12 * t) + 0.08 * sin(k * 2.1), t * topeDeLaTorre);
    float radio = (0.3 + 0.12 * azarDe(k * 3.7 + 1.0)) * (0.85 + 0.45 * t);
    vec2 desde = q - centro;
    if (dot(desde, desde) < radio * radio) {
      // El bulto de más arriba que cubre el punto es el que se ve, iluminado como una esfera: su
      // lado hacia la luz, claro; el otro, en sombra; y su borde de abajo, oscuro sobre el bulto
      // de abajo (eso dibuja la coliflor).
      vec2 plano = desde / radio;
      vec3 normal = vec3(plano, sqrt(max(0.0, 1.0 - dot(plano, plano))));
      luz = clamp(dot(normal, haciaLaLuz) * 0.8 + 0.4, 0.0, 1.0);
      luz *= mix(1.0, 0.7, smoothstep(0.55, 1.0, -plano.y) * (k > 0.0 ? 1.0 : 0.0));
    }
  }
  if (luz < 0.0) return vec3(0.0);
  return vec3(clamp(q.y / techo, 0.0, 1.0), luz, 1.0);
}

// El cóndor planeando, visto de frente y un poco de abajo: alas largas y anchas un poco levantadas
// en V, con las plumas de la punta abiertas como dedos, el cuerpo y la cola cortos al centro y el
// collar blanco bajo la cabeza. Casi no aletea: se mece, y se ladea hacia donde va.
// Devuelve 0 si no hay cóndor ahí, 1 si es negro y 2 si es el collar.
float enElCondor(vec2 p) {
  if (uCondor.w == 0.0) return 0.0;
  vec2 d = (p - uCondor.xy) / uCondor.z;
  // Ladeado hacia donde va.
  float ladeo = 0.05 * uCondor.w;
  d = vec2(d.x * cos(ladeo) + d.y * sin(ladeo), -d.x * sin(ladeo) + d.y * cos(ladeo));
  if (abs(d.x) > 1.1 || abs(d.y) > 0.5) return 0.0;
  float vaiven = 0.05 * sin(uSegundos * 2.2);
  // La cabeza con su collar blanco, el cuerpo y la cola en abanico, al centro.
  if (length((d - vec2(0.0, -0.07)) / vec2(0.06, 0.05)) < 1.0) return 1.0;
  if (length((d - vec2(0.0, -0.02)) / vec2(0.09, 0.035)) < 1.0) return 2.0;
  if (length((d - vec2(0.0, 0.06)) / vec2(0.1, 0.12)) < 1.0) return 1.0;
  if (d.y > 0.1 && d.y < 0.26 && abs(d.x) < 0.05 + (d.y - 0.1) * 0.35) return 1.0;
  // Las alas: largas y anchas, levantadas en V suave hacia la punta, y abiertas en dedos al final.
  float a = abs(d.x);
  float centroDelAla = -(0.16 + vaiven) * a * a - 0.04 * a + 0.02;
  // Ancha junto al cuerpo (las plumas del borde de atrás forman una panza) y angostándose afuera.
  float grosor = 0.15 * (1.0 - 0.3 * a) + 0.05 * smoothstep(0.75, 0.2, a);
  float atras = d.y - centroDelAla;
  if (a < 0.06 || a > 1.0 || abs(atras) > grosor) return 0.0;
  // Los dedos: plumas separadas en la punta, que se abren como una mano.
  if (a > 0.78 && fract((atras / grosor + 1.0) * 2.5 + (a - 0.78) * 4.0) < 0.38) return 0.0;
  return 1.0;
}

// Briznas de pasto paradas en el suelo, una cada \`separacion\` píxeles (corridas un poco al azar),
// de alturas, anchos e inclinaciones distintas, que el viento mece más cuanto más arriba. Las de
// adelante son más bajas frente al montículo. Devuelve (altura relativa en la brizna, tono, de qué
// lado de la brizna está el punto de -1 a 1, 1 si hay brizna).
vec4 briznaEn(vec2 p, float separacion, float altoMinimo, float altoMaximo, float anchoDeLaBase, float semilla, float bajaFrenteAlMonticulo) {
  float alturaSobreElSuelo = uTamano.y - p.y;
  if (alturaSobreElSuelo > altoMaximo * 1.05) return vec4(0.0);
  float columna = floor(p.x / separacion);
  for (int i = -7; i <= 7; i++) {
    float c = columna + float(i);
    float base = (c + 0.5 + (azarDe(c * 1.31 + semilla + 9.1) - 0.5) * 0.9) * separacion;
    float altura = mix(altoMinimo, altoMaximo, pow(azarDe(c + semilla), 1.6));
    float distanciaAlMonticulo = abs(base - uMonticulo.x) / uMonticulo.y;
    altura *= mix(1.0, mix(0.06, 1.0, smoothstep(0.7, 2.0, distanciaAlMonticulo)), bajaFrenteAlMonticulo);
    if (alturaSobreElSuelo > altura) continue;
    float t = alturaSobreElSuelo / altura;
    float inclinacion = (azarDe(c * 1.7 + semilla) - 0.5) * 0.55 * altura;
    float viento = (sin(uSegundos * 1.3 - base * 0.006) + 0.4 * sin(uSegundos * 2.3 - base * 0.017 + c)) * 0.09 * altura;
    float x = base + (inclinacion + viento) * t * t;
    float medioAncho = 0.5 * anchoDeLaBase * (0.6 + 0.8 * azarDe(c * 3.3 + semilla)) * (1.0 - 0.88 * t);
    float lado = (p.x - x) / medioAncho;
    if (abs(lado) < 1.0) return vec4(t, azarDe(c * 5.7 + semilla), lado, 1.0);
  }
  return vec4(0.0);
}

// El color de una brizna: oscura en la base y clara en la punta, del verde de su tono, con el
// lado que mira al sol más iluminado; las de atrás, más oscuras y apagadas.
vec3 colorDeLaBrizna(vec4 brizna, bool esDeAdelante) {
  float t = brizna.x;
  vec3 verde = t < 0.45 ? mix(vec3(26.0, 66.0, 22.0), vec3(78.0, 150.0, 46.0), t / 0.45)
                        : mix(vec3(78.0, 150.0, 46.0), vec3(186.0, 220.0, 100.0), (t - 0.45) / 0.55);
  verde = verdeVariado(verde / 255.0, brizna.y);
  // El lado que mira al sol, bastante más claro; la vena del centro, un poco más clara.
  float luzDelLado = 0.68 + 0.55 * clamp(brizna.z * uLadoDelSol * 0.5 + 0.5, 0.0, 1.0);
  luzDelLado += 0.08 * (1.0 - abs(brizna.z));
  vec3 color = iluminar(verde, luzDelLado);
  return esDeAdelante ? color : mix(color * 0.85, uHorizonte * uAmbiente, 0.18);
}

void main() {
  vec2 p = aPosicion;
  float azar = aDatos.x, pendiente = aDatos.y, nieve = aDatos.z, cercania = aDatos.w;
  bool miraAlSol = pendiente * uLadoDelSol < 0.0;
  vec3 color;

  vec4 pastoDeAdelante = briznaEn(p, 18.0, uTamano.y * 0.1, uTamano.y * 0.38, 30.0, 3.0, 1.0);
  if (pastoDeAdelante.w > 0.5) {
    color = colorDeLaBrizna(pastoDeAdelante, true);
  } else if (aCapa > 4.5) {
    // El montículo: más claro del lado del sol y arriba, más oscuro hacia el agujero y al pie, con granos.
    float lado = (p.x - uMonticulo.x) / uMonticulo.y;
    float arriba = clamp((uTamano.y - p.y) / uMonticulo.z, 0.0, 1.0);
    float luz = 0.78 + 0.3 * clamp(lado * uLadoDelSol * 0.5 + 0.5, 0.0, 1.0) + 0.12 * arriba;
    luz *= mix(0.7, 1.0, smoothstep(0.08, 0.35, abs(lado)));
    vec3 tierra = mix(vec3(118.0, 84.0, 58.0), vec3(176.0, 130.0, 90.0), ruidoEnCapas(p / 9.0));
    if (azar < 0.12) tierra *= 0.7;
    if (azar > 0.9) tierra *= 1.2;
    color = iluminar(tierra / 255.0, luz);
  } else {
    vec4 pastoDeAtras = briznaEn(p, 8.0, 18.0, uTamano.y * 0.13, 11.0, 11.0, 0.4);
    if (pastoDeAtras.w > 0.5 && aCapa > 2.5) {
      color = colorDeLaBrizna(pastoDeAtras, false);
    } else if (aCapa > 2.5) {
      // El prado: brumoso y claro a lo lejos, verde intenso cerca, con manchas de luz y sombras de
      // nubes que pasan.
      vec2 lugar = vec2(p.x / mix(60.0, 140.0, cercania), cercania * mix(14.0, 5.0, cercania));
      float manchas = ruidoEnCapas(lugar);
      vec3 pasto = mix(vec3(150.0, 184.0, 116.0), vec3(104.0, 148.0, 64.0), pow(cercania, 0.8)) / 255.0;
      pasto = verdeVariado(pasto, ruido(lugar * 0.6 + 4.0)) * (0.8 + 0.4 * manchas);
      float sombraDeNube = smoothstep(0.55, 0.72, ruidoEnCapas(vec2(p.x / 260.0 - uSegundos * 0.035, cercania * 2.5 + 3.0)));
      color = iluminar(pasto, 1.0 - 0.32 * sombraDeNube);
      color = mix(color, uHorizonte * uAmbiente, 0.45 * pow(1.0 - cercania, 3.0));
    } else if (aCapa > 0.5) {
      // La cordillera, a lo lejos: roca con textura, la ladera que mira al sol más clara, nieve
      // azulada en la sombra, y bruma (más en la lejana y en los valles).
      bool esLaCercana = aCapa > 1.5;
      float textura = ruidoEnCapas(p / vec2(18.0, 12.0));
      vec3 roca = (esLaCercana ? vec3(78.0, 92.0, 104.0) : vec3(104.0, 120.0, 150.0)) / 255.0 * (0.82 + 0.36 * textura);
      vec3 nieveEnSombra = vec3(0.66, 0.74, 0.88), nieveAlSol = vec3(1.0, 0.98, 0.95);
      vec3 material = nieve > 0.5 ? (miraAlSol ? nieveAlSol : nieveEnSombra) * (0.94 + 0.08 * textura) : roca;
      color = iluminar(material, miraAlSol ? 1.06 : 0.76);
      float bruma = (esLaCercana ? 0.34 : 0.55) + 0.25 * cercania;
      color = mix(color, uHorizonte * mix(1.0, uAmbiente, 0.5), clamp(bruma, 0.0, 0.9));
    } else {
      // El cielo: lo que pase por delante (el cóndor, una nube, el cumulonimbo, el sol, la luna)
      // cambia el color del punto.
      vec3 cielo = cieloEn(p);
      color = cielo;
      bool hayNube = false;
      float condor = enElCondor(p);
      if (condor > 0.5) {
        hayNube = true;
        vec3 plumas = condor > 1.5 ? vec3(0.8, 0.8, 0.82) : vec3(0.09, 0.08, 0.1);
        color = mix(iluminar(plumas, 0.9 + 0.2 * azar), cielo, 0.12);
      }
      for (int i = 0; i < 5; i++) {
        if (!hayNube && enLaNube(p, uNubes[i])) {
          hayNube = true;
          vec4 nube = uNubes[i];
          // Clara arriba y gris abajo, con bultos más claros y oscuros; las lejanas se pierden en el cielo.
          float arriba = clamp((nube.y - p.y) / nube.z + 0.5, 0.0, 1.0);
          float bultos = ruidoEnCapas((p - nube.xy) / (nube.z * 0.35));
          float luz = 0.7 + 0.22 * arriba + 0.16 * bultos;
          vec3 blanco = mix(vec3(0.86, 0.88, 0.94), vec3(1.0, 0.99, 0.96), arriba);
          color = mix(iluminar(blanco, luz * 1.04), cielo, nube.w * 0.6);
        }
      }
      if (!hayNube) {
        vec3 tormenta = enElCumulonimbo(p);
        if (tormenta.z > 0.5) {
          hayNube = true;
          // Cada bulto, claro del lado del sol y gris azulado en su sombra; la base, gris oscura de
          // lluvia; con una textura suave que hierve despacio. Lejana: algo de bruma.
          float y = tormenta.x, luzDelBulto = tormenta.y;
          float textura = ruidoEnCapas((p - uCumulonimbo.xy) / (uCumulonimbo.w * 0.12) + vec2(0.0, uSegundos * 0.01));
          vec3 sombra = vec3(0.56, 0.6, 0.7), alSol = vec3(1.0, 0.98, 0.94);
          vec3 blanco = mix(sombra, alSol, luzDelBulto) * (0.92 + 0.14 * textura);
          blanco = mix(vec3(0.42, 0.44, 0.5), blanco, smoothstep(0.0, 0.25, y));
          color = iluminar(blanco, 1.0);
          color = mix(color, cielo, 0.22 + 0.15 * (1.0 - y));
        }
      }
      if (!hayNube) {
        float alBordeDelSol = length(p - uSol) / uRadioDelSol;
        if (uAlturaDelSol > -0.2 && alBordeDelSol < 1.0) {
          // El disco: casi blanco y encandilante al centro, amarillo cálido hacia afuera y más
          // oscuro y anaranjado en el borde (como el sol de verdad), con una granulación apenas
          // visible que hierve despacio. Al salir y ponerse, todo más naranjo.
          vec3 centro = mix(vec3(1.0, 0.99, 0.9), vec3(1.0, 0.86, 0.6), uSolBajo);
          vec3 borde = uColorDelSol * vec3(1.0, 0.82, 0.62);
          color = mix(centro, uColorDelSol, smoothstep(0.15, 0.75, alBordeDelSol));
          color = mix(color, borde, smoothstep(0.7, 1.0, alBordeDelSol));
          color *= 0.97 + 0.06 * ruido((p - uSol) / 5.0 + uSegundos * 0.6);
        } else if (uAlturaDelSol > -0.2 && alBordeDelSol < 2.6) {
          // La corona: un brillo cálido junto al disco que se apaga rápido, con rayos suaves que giran.
          float angulo = atan(p.y - uSol.y, p.x - uSol.x);
          float rayos = 0.75 + 0.25 * sin(angulo * 9.0 + uSegundos * 0.15) * sin(angulo * 5.0 - uSegundos * 0.1);
          float corona = exp(-(alBordeDelSol - 1.0) * 2.6) * 0.75 * rayos * clamp((uAlturaDelSol + 0.2) / 0.25, 0.0, 1.0);
          color = mix(color, mix(vec3(1.0, 0.97, 0.86), uColorDelSol, 0.45), clamp(corona, 0.0, 1.0));
        }
        // Donde está el disco del sol no se ven la luna ni las estrellas.
        bool enElDiscoDelSol = uAlturaDelSol > -0.2 && alBordeDelSol < 1.0;
        if (enElDiscoDelSol) {
          // (ya pintado arriba)
        } else if (uAlturaDeLaLuna > -0.2 && length(p - uLuna) < uRadioDelSol * 0.75) {
          float crateres = ruidoEnCapas((p - uLuna) / 9.0);
          color = mix(vec3(0.95, 0.95, 0.98), vec3(0.7, 0.72, 0.8), smoothstep(0.45, 0.7, crateres));
        } else if (uNoche > 0.0 && azar < 0.015 && p.y / uTamano.y < 0.58) {
          float brillo = uNoche * (0.55 + 0.45 * sin(uSegundos * 2.4 + azar * 9000.0));
          color = mix(cielo, vec3(1.0, 1.0, 0.96), brillo);
        }
      }
    }
  }

  // Cada punto, apenas más claro u oscuro que sus vecinos: textura.
  vColor = color * (0.95 + 0.1 * azar);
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
    'uColorDelSol', 'uAlturaDelSol', 'uSolBajo', 'uLadoDelSol', 'uLuna', 'uAlturaDeLaLuna', 'uNoche', 'uNubes', 'uMonticulo',
    'uCumulonimbo', 'uCondor',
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
    gl.uniform1f(uniformes.uRadioDelSol, Math.max(16, alto * 0.055));
    gl.uniform3f(uniformes.uMonticulo, mapa.monticulo.centro, mapa.monticulo.medioAncho, mapa.monticulo.alto);
  };

  const dibujar = (fase: number, segundos: number) => {
    if (cantidadDePuntos === 0) return;
    const { alturaDelSol, avanceDelSol, alturaDeLaLuna, avanceDeLaLuna, paleta, cuantoEsDeNoche } = momentoDelDia(fase);
    const solBajo = 1 - limitar(alturaDelSol / 0.35, 0, 1);
    const enUnidades = (color: Color): [number, number, number] => [color[0] / 255, color[1] / 255, color[2] / 255];
    gl.uniform1f(uniformes.uSegundos, segundos);
    gl.uniform3f(uniformes.uCielo, ...enUnidades(paleta.cielo));
    gl.uniform3f(uniformes.uHorizonte, ...enUnidades(paleta.horizonte));
    // De noche, con la luna arriba, la luz es un poco más blanca y más fuerte: la luna alumbra.
    const luzDeLaLuna = cuantoEsDeNoche * limitar(alturaDeLaLuna / 0.3, 0, 1);
    gl.uniform3f(uniformes.uLuz, ...enUnidades(mezclar(paleta.luz, [215, 222, 238], 0.45 * luzDeLaLuna)));
    gl.uniform1f(uniformes.uAmbiente, paleta.ambiente + 0.12 * luzDeLaLuna);
    // El sol (o la luna) recorre un arco: sale y se pone detrás de la cordillera.
    const solX = ancho * (0.08 + 0.84 * avanceDelSol);
    gl.uniform2f(uniformes.uSol, solX, alto * (HORIZONTE - alturaDelSol * 0.52));
    gl.uniform3f(uniformes.uColorDelSol, ...enUnidades(mezclar(COLOR_DEL_SOL, COLOR_DEL_SOL_BAJO, solBajo)));
    gl.uniform1f(uniformes.uAlturaDelSol, alturaDelSol);
    gl.uniform1f(uniformes.uSolBajo, solBajo);
    // De qué lado viene la luz (-1 izquierda, 1 derecha), según dónde está el sol (o la luna, de noche).
    const xDeLaLuz = cuantoEsDeNoche > 0.5 ? ancho * (0.08 + 0.84 * avanceDeLaLuna) : solX;
    gl.uniform1f(uniformes.uLadoDelSol, limitar((xDeLaLuz - ancho / 2) / (ancho * 0.3), -1, 1));
    gl.uniform2f(uniformes.uLuna, ancho * (0.08 + 0.84 * avanceDeLaLuna), alto * (HORIZONTE - alturaDeLaLuna * 0.52));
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
    // El cumulonimbo se corre muy despacio y da la vuelta como las nubes.
    const medioAnchoDelCumulonimbo = CUMULONIMBO.ancho * ancho * 0.5;
    const recorridoDelCumulonimbo = ancho + 4 * medioAnchoDelCumulonimbo;
    const xDelCumulonimbo = ((CUMULONIMBO.centro * ancho + medioAnchoDelCumulonimbo * 2 + CUMULONIMBO.velocidad * segundos * (ancho / 1000)) % recorridoDelCumulonimbo) - medioAnchoDelCumulonimbo * 2;
    gl.uniform4f(uniformes.uCumulonimbo, xDelCumulonimbo, alto * HORIZONTE, alto * CUMULONIMBO.alto, medioAnchoDelCumulonimbo);
    // El cóndor: cruza el cielo de repente, una vez de izquierda a derecha y la siguiente al revés.
    const tiempoDelCondor = segundos - CONDOR.primeraVez;
    const vuelta = Math.floor(tiempoDelCondor / CONDOR.cadaCuantos);
    const enLaVuelta = tiempoDelCondor - vuelta * CONDOR.cadaCuantos;
    if (tiempoDelCondor >= 0 && enLaVuelta < CONDOR.duracion) {
      const sentido = vuelta % 2 === 0 ? 1 : -1;
      const medioLargo = Math.max(42, alto * 0.11);
      const avance = enLaVuelta / CONDOR.duracion;
      const x = sentido > 0 ? -medioLargo + avance * (ancho + 2 * medioLargo) : ancho + medioLargo - avance * (ancho + 2 * medioLargo);
      // Baja un poco al cruzar, con ondulaciones suaves, y cada vuelta a otra altura.
      const y = alto * (0.14 + 0.08 * ((vuelta * 0.37) % 1) + 0.05 * avance + 0.012 * Math.sin(enLaVuelta * 1.3));
      gl.uniform4f(uniformes.uCondor, x, y, medioLargo, sentido);
    } else {
      gl.uniform4f(uniformes.uCondor, 0, 0, 1, 0);
    }

    // Sin fondo de color: entre los puntos queda oscuro, como una pantalla de luces apagadas.
    gl.clearColor(COLOR_ENTRE_LOS_PUNTOS[0], COLOR_ENTRE_LOS_PUNTOS[1], COLOR_ENTRE_LOS_PUNTOS[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, cantidadDePuntos);
  };

  redimensionar();
  return { redimensionar, dibujar };
}

// La superficie de afuera del hormiguero (la entrada de la portada, `components/Exterior.astro`)
// dibujada como una pantalla de puntos: una grilla pareja de puntos redondos, todos del mismo
// tamaño y quietos, sobre fondo oscuro. Lo único que cambia es el color de cada punto. Cada punto
// tiene un borde muy sutil, un poco más oscuro, del mismo color del punto.
//
// La vista está a ras del suelo, junto a la entrada del hormiguero: adelante, pasto gigante que el
// viento mece (más bajo frente al montículo, para que se vea el agujero) y detrás otra capa de
// pasto más chico; el montículo con la boca del hormiguero al pie (oscura hacia adentro, con
// el borde de tierra removida) y hormigas chiquitas que entran y salen; un prado que se aleja hasta el horizonte; y muy a lo lejos, dos
// cordilleras nevadas perdidas en la bruma, con algunas nubes bajas pegadas a los cerros. Arriba, el
// cielo con el sol o la luna (que también alumbra, con un halo tenue y blanquecino), nubes que
// pasan (y sus sombras recorriendo el prado) y estrellas de noche. Una sola vez, poco después de
// llegar, una mantis verde cruza caminando de un lado al otro detrás del pasto de adelante.
//
// Ninguna zona es de un solo color: cada una lleva ruido suave de luz y de matiz (`ruido`,
// `ruidoEnCapas`), la nieve en sombra es azulada, los valles tienen bruma y cada punto varía un
// poco su tono.
//
// La luz viene de donde está el sol (de día) o la luna (de noche, más tenue y plateada): cada cosa
// se ilumina del lado que mira hacia ella (las briznas, las laderas, el montículo, las nubes) y
// queda en sombra del otro, según dónde esté la fuente respecto de ese punto (`ladoDeLaLuz`). Bajo
// la fuente, el prado y las puntas del pasto brillan en un rastro de luz (el de la luna es la luz de
// luna sobre el campo).
//
// Son decenas de miles de puntos y cambian en cada cuadro, así que el color de cada uno lo
// calcula la tarjeta gráfica (WebGL, `SOMBREADOR_DE_LOS_PUNTOS`). Lo que no cambia con el tiempo
// (qué hay en cada lugar: cielo, cordillera lejana o cercana y su nieve, prado o montículo) se
// calcula una vez por punto al armar la grilla (`crearMapaDeAfuera`); el pasto, que se mueve, lo
// decide el sombreador para cualquier punto.
//
// Se ve como por un lente gran angular (`alLente`): el centro del lente está en el suelo, junto al
// montículo, y cuanto más lejos de ahí, más se junta lo que se ve. Así el horizonte se curva como
// una cúpula, las briznas de los costados se abren hacia afuera y entra más paisaje. El montículo
// casi no cambia, así que el agujero, el título y el túnel (que son HTML) siguen calzando.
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

/**
 * Cuánto curva el lente gran angular: en un lugar a `r` altos del cielo del centro del lente (el
 * suelo, al medio), se ve lo que hay a `r · (1 + GRAN_ANGULAR · r²)`. 0 sería una vista sin lente.
 */
const GRAN_ANGULAR = 0.34;
/** Lo que se ve en (x, y) de la pantalla a través del lente: el lugar del paisaje que cae ahí. */
const alLente = (x: number, y: number, ancho: number, alto: number): [number, number] => {
  const dx = x - ancho / 2, dy = y - alto;
  const cuanto = 1 + GRAN_ANGULAR * ((dx * dx + dy * dy) / (alto * alto));
  return [ancho / 2 + dx * cuanto, alto + dy * cuanto];
};

/**
 * Al revés de `alLente`: dónde se ve en la pantalla un lugar (x, y) del paisaje, y cuánto se
 * achica ahí lo que se ve (para dibujar el sol y la luna casi redondos, sin estirarlos con el
 * lente). Se busca por aproximaciones sucesivas, que convergen rápido con este lente.
 */
const desdeElLente = (x: number, y: number, ancho: number, alto: number): [number, number, number] => {
  const centroX = ancho / 2, centroY = alto;
  let enPantallaX = x, enPantallaY = y, cuanto = 1;
  for (let i = 0; i < 16; i++) {
    const dx = enPantallaX - centroX, dy = enPantallaY - centroY;
    cuanto = 1 + GRAN_ANGULAR * ((dx * dx + dy * dy) / (alto * alto));
    enPantallaX = centroX + (x - centroX) / cuanto;
    enPantallaY = centroY + (y - centroY) / cuanto;
  }
  return [enPantallaX, enPantallaY, cuanto];
};
/**
 * Cuánto deforma el lente los discos del sol y de la luna: 0 los deja redondos y 1 los estira
 * como a todo lo demás. Un poco, para que se note el lente sin que queden ovalados.
 */
const DEFORMACION_DE_LOS_DISCOS = 0.3;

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
const PALETA_DEL_DIA: Paleta = { cielo: [56, 134, 210], horizonte: [204, 234, 248], luz: [255, 250, 236], ambiente: 1.1 };
const PALETA_DEL_ALBA: Paleta = { cielo: [70, 80, 152], horizonte: [247, 168, 122], luz: [255, 184, 136], ambiente: 0.86 };
const PALETA_DE_LA_NOCHE: Paleta = { cielo: [8, 12, 34], horizonte: [30, 40, 82], luz: [130, 150, 210], ambiente: 0.34 };
/** El color del sol en el borde de su disco (el centro es casi blanco) y en el halo: dorado arriba, naranjo rojizo al salir y ponerse. */
const COLOR_DEL_SOL: Color = [255, 208, 96];
const COLOR_DEL_SOL_BAJO: Color = [255, 112, 38];
/** El color de la luz directa: la del sol, blanca cálida arriba y anaranjada al salir y ponerse; la de la luna, plateada. */
const LUZ_DEL_SOL: Color = [255, 242, 214];
const LUZ_DEL_SOL_BAJO: Color = [255, 150, 82];
const LUZ_DE_LA_LUNA: Color = [196, 212, 255];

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
 * Nubes bajas en la cordillera: jirones alargados que se quedan pegados a los cerros y se corren
 * muy despacio. `altura` es su centro (en altos del cielo, desde arriba), `tamano` en altos del
 * cielo; las de `entreLasCordilleras` quedan detrás de la cordillera cercana.
 */
const NUBES_DE_LA_CORDILLERA = [
  { inicio: 0.12, altura: 0.55, tamano: 0.06, velocidad: 0.9, entreLasCordilleras: true },
  { inicio: 0.47, altura: 0.585, tamano: 0.045, velocidad: 0.7, entreLasCordilleras: false },
  { inicio: 0.72, altura: 0.545, tamano: 0.065, velocidad: 1.1, entreLasCordilleras: true },
  { inicio: 0.95, altura: 0.59, tamano: 0.04, velocidad: 0.6, entreLasCordilleras: false },
];

/**
 * La mantis: cruza una sola vez, de izquierda a derecha, a los `aparece` segundos de llegar, y
 * tarda `duracion` segundos. Camina a tirones (avanza y se detiene, `pasos` veces), como las de
 * verdad. Su tamaño lo da `tamanoDeLaMantis`.
 */
const MANTIS = { aparece: 4, duracion: 24, pasos: 9 };

/**
 * El montículo: centro, medio ancho y alto en píxeles para un cielo de `ancho` × `alto` (el CSS del
 * agujero y del título usa las mismas medidas). En pantallas grandes crece con la escala del sitio
 * (`--escala`), como el túnel que baja de él.
 */
const medidasDelMonticulo = (ancho: number, alto: number) => {
  const escala = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--escala')) || 1;
  return {
    centro: ancho / 2, medioAncho: Math.min(170 * escala, ancho * 0.24), alto: Math.min(84 * escala, alto * 0.11),
    // La boca del hormiguero: del ancho del túnel que sigue bajo tierra (`--ancho-del-agujero`, 84 px).
    medioAnchoDeLaBoca: 42 * escala,
  };
};

/**
 * El tamaño de la mantis (su unidad: de la punta del abdomen a las patas de adelante mide un poco
 * más) para un cielo de `alto`: grande, porque la vemos desde el suelo, pero con la cabeza y las
 * antenas por debajo del título y del botón de entrar (`.exterior-entrada` en `Exterior.astro`:
 * 16 px sobre el montículo, y el botón de 64 px con 14 de separación, que crecen con `--escala`),
 * así el texto no la tapa al pasar por el medio.
 */
const tamanoDeLaMantis = (alto: number, altoDelMonticulo: number) => {
  const escala = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--escala')) || 1;
  const bajoElTitulo = altoDelMonticulo + 10 + 78 * escala;
  // Las antenas llegan a 0,78 de su tamaño sobre el suelo.
  return Math.min(alto * 0.42, bajoElTitulo / 0.78);
};

/** Lo que el dibujo sabe del cielo de un tamaño: qué hay en cada lugar que no se mueve. */
function crearMapaDeAfuera(ancho: number, alto: number) {
  const azar = crearAzar(1907);
  // Por el lente se ve más paisaje que el ancho de la pantalla: el mapa se extiende a los lados
  // hasta lo que cae en las esquinas de arriba.
  const margen = Math.ceil(alLente(0, 0, ancho, alto)[0] * -1) + 4;
  const extension = (ancho + 2 * margen) / alto;
  // Muy a lo lejos: cerros bajos (están lejos) y anchos, junto al horizonte.
  const lejana = crearCordillera(azar, extension, 9, 0.05, 0.13, 0.08, 0.17);
  const cercana = crearCordillera(azar, extension, 7, 0.02, 0.065, 0.07, 0.14);
  const columnas = Math.ceil(ancho) + 2 * margen + 2;
  const crestaLejana = new Float32Array(columnas), crestaCercana = new Float32Array(columnas);
  const pendienteLejana = new Float32Array(columnas), pendienteCercana = new Float32Array(columnas);
  const lineaDelPrado = new Float32Array(columnas);
  const BASE_DE_LA_CERCANA = HORIZONTE + 0.022;
  for (let x = 0; x < columnas; x++) {
    const u = (x - margen) / ancho, distancia = x / alto, paso = 0.005;
    crestaLejana[x] = HORIZONTE - lejana(distancia);
    crestaCercana[x] = BASE_DE_LA_CERCANA - cercana(distancia);
    pendienteLejana[x] = lejana(distancia + paso, false) - lejana(distancia - paso, false);
    pendienteCercana[x] = cercana(distancia + paso, false) - cercana(distancia - paso, false);
    lineaDelPrado[x] = BASE_DE_LA_CERCANA + 0.006 + 0.004 * Math.sin(u * 7 + 0.5);
  }
  const monticulo = medidasDelMonticulo(ancho, alto);

  /**
   * Qué hay en (x, y) del paisaje (que puede quedar fuera de la pantalla, ver `alLente`) y los
   * datos que necesita su color: pendiente (hacia dónde mira la ladera), si es nieve, y cuán
   * cerca está (en el prado, de 0 en el horizonte a 1 al pie; en la
   * cordillera, de 0 en la cresta a 1 en la base, para la bruma de los valles).
   */
  const queHayEn = (x: number, y: number): { capa: number; pendiente: number; nieve: number; cercania: number } => {
    const columna = limitar(Math.round(x + margen), 0, columnas - 1);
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
#define GRAN_ANGULAR ${GRAN_ANGULAR.toFixed(3)}
#define DEFORMACION_DE_LOS_DISCOS ${DEFORMACION_DE_LOS_DISCOS.toFixed(3)}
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
uniform vec2 uFuenteDeLuz; // dónde está lo que alumbra: el sol de día, la luna de noche
uniform vec3 uColorDeLaFuente; // el color de su luz directa
uniform float uFuerzaDeLaLuz; // cuánto alumbra de lado (0 sin sol ni luna, 1 a pleno sol)
uniform vec2 uLuna;
uniform vec3 uSolEnPantalla; // dónde se ve el sol en la pantalla y cuánto se achica ahí (\`desdeElLente\`)
uniform vec3 uLunaEnPantalla; // lo mismo para la luna
uniform float uAlturaDeLaLuna;
uniform float uNoche;
uniform vec4 uNubes[5];
uniform vec3 uMonticulo; // centro, medio ancho, alto
uniform float uMedioAnchoDeLaBoca; // la boca del hormiguero, en el montículo
uniform vec4 uNubesDeLaCordillera[4]; // x, y, tamaño, 1 si queda detrás de la cordillera cercana
uniform vec4 uMantis; // x del medio, y del suelo, tamaño, sentido (-1 o 1; 0 si no está)
uniform float uPasoDeLaMantis; // en qué parte del paso van sus patas, en radianes
varying vec3 vColor;

vec3 iluminar(vec3 color, float intensidad) { return color * uLuz * uAmbiente * intensidad; }
// Hacia qué lado está la luz vista desde \`p\`: -1 a la izquierda, 1 a la derecha y 0 justo debajo.
float ladoDeLaLuz(vec2 p) { return clamp((uFuenteDeLuz.x - p.x) / (uTamano.y * 0.4), -1.0, 1.0); }
// Cuánto mira hacia la luz algo que mira hacia \`lado\` (-1 izquierda, 1 derecha): 0 de espaldas, 1 de frente.
float deFrenteALaLuz(float lado, vec2 p) { return clamp(lado * ladoDeLaLuz(p) * 0.5 + 0.5, 0.0, 1.0); }
// Un color con la luz de siempre (\`iluminar\`) más la directa del sol o la luna: lo que le da de
// frente se aclara y toma el tono de la fuente, y lo de espaldas queda en sombra.
vec3 iluminarDesde(vec3 color, float intensidad, float deFrente) {
  vec3 base = iluminar(color, intensidad) * (1.0 - 0.28 * uFuerzaDeLaLuz);
  return base + color * uColorDeLaFuente * uFuerzaDeLaLuz * intensidad * (0.7 * deFrente - 0.05);
}
// El rastro de luz bajo el sol o la luna: una franja que brilla en el prado y en las puntas del
// pasto, más fuerte a lo lejos (como el brillo del sol en el pasto, o la luz de luna en el campo).
vec3 rastroDeLuz(vec2 p, float lejania) {
  float franja = exp(-pow((p.x - uFuenteDeLuz.x) / (uTamano.y * (0.22 + 0.25 * lejania)), 2.0));
  // De noche se nota más: sobre el campo oscuro, el rastro plateado de la luna es lo que más brilla.
  return uColorDeLaFuente * uFuerzaDeLaLuz * franja * (0.1 + 0.32 * lejania) * (1.0 + 0.9 * uNoche);
}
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
    float distancia = length(p - uSol) / (uTamano.y * (0.4 + 0.2 * uSolBajo));
    float alto = clamp((uAlturaDelSol + 0.25) / 0.3, 0.0, 1.0);
    float resplandor = exp(-distancia * distancia) * (0.42 + 0.4 * uSolBajo) * alto;
    color = mix(color, mix(vec3(1.0, 0.98, 0.9), uColorDelSol, 0.4 + 0.5 * uSolBajo), resplandor);
    // Y un brillo más amplio que aclara todo el cielo de ese lado.
    color += vec3(0.1, 0.09, 0.06) * exp(-distancia * 0.9) * alto;
  }
  // La luna también alumbra: un halo blanquecino, mucho más chico y tenue que el del sol.
  if (uAlturaDeLaLuna > -0.2) {
    float distancia = length(p - uLuna) / (uTamano.y * 0.16);
    float halo = exp(-distancia * distancia) * 0.32 * clamp((uAlturaDeLaLuna + 0.2) / 0.3, 0.0, 1.0);
    color = mix(color, vec3(0.86, 0.89, 0.96), halo);
  }
  return color;
}

// Desde el centro del disco del sol o de la luna hasta este punto, en píxeles del paisaje, pero
// medido casi en la pantalla: así el lente casi no estira el disco (\`DEFORMACION_DE_LOS_DISCOS\`).
vec2 desdeElDisco(vec3 enPantalla, vec2 centroEnElPaisaje, vec2 p) {
  return mix((aPosicion - enPantalla.xy) * enPantalla.z, p - centroEnElPaisaje, DEFORMACION_DE_LOS_DISCOS);
}

// La boca del hormiguero, al pie del montículo: un arco (media elipse sobre el suelo) del ancho del
// túnel que sigue bajo tierra. Devuelve cuán lejos de su centro está \`p\`: menos de 1 es adentro.
float enLaBoca(vec2 p) {
  return length(vec2((p.x - uMonticulo.x) / uMedioAnchoDeLaBoca, (uTamano.y - p.y) / (uMonticulo.z * 0.82)));
}

// Hormigas chiquitas que van y vienen al pie del montículo: unas entran a la boca y otras salen.
// Cada una es un cuerpo alargado con la cabeza adelante, y camina con un leve vaivén.
bool hayUnaHormiga(vec2 p) {
  if (uTamano.y - p.y > 22.0) return false;
  for (int i = 0; i < 6; i++) {
    float numero = float(i);
    float lado = mod(numero, 2.0) < 0.5 ? -1.0 : 1.0;
    float avance = fract(uSegundos / (6.0 + numero * 0.7) + numero * 0.29);
    // Las primeras entran (de afuera hacia la boca); las otras salen.
    bool entra = numero < 2.5;
    if (!entra) avance = 1.0 - avance;
    float desde = uMonticulo.y * 1.2, hasta = uMedioAnchoDeLaBoca * 0.85;
    float x = uMonticulo.x + lado * mix(desde, hasta, avance);
    float hacia = (entra ? -lado : lado);
    vec2 cuerpo = vec2(x, uTamano.y - 9.0 - 1.5 * sin(uSegundos * 9.0 + numero * 2.0));
    vec2 d = p - cuerpo;
    if (dot(d / vec2(9.0, 5.0), d / vec2(9.0, 5.0)) <= 1.0) return true;
    vec2 cabeza = d - vec2(hacia * 12.0, -1.0);
    if (dot(cabeza / vec2(4.5, 4.2), cabeza / vec2(4.5, 4.2)) <= 1.0) return true;
  }
  return false;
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

// Una nube baja de la cordillera: un jirón largo y plano, con el borde deshilachado por el ruido.
// Devuelve cuánto la cubre (0 afuera, hasta 1 en el centro) para que se vea un poco de lo de atrás
// en sus bordes.
float enLaNubeDeLaCordillera(vec2 p, vec4 nube) {
  vec2 d = (p - nube.xy) / nube.z;
  if (abs(d.x) > 5.0 || abs(d.y) > 1.2) return 0.0;
  float forma = max(1.0 - length(d / vec2(4.2, 0.55)), 0.0);
  forma = max(forma, 1.0 - length((d - vec2(-1.6, -0.25)) / vec2(1.7, 0.6)));
  forma = max(forma, 1.0 - length((d - vec2(1.3, -0.2)) / vec2(2.0, 0.55)));
  float deshilachado = ruidoEnCapas(d * vec2(0.9, 2.2) + nube.x * 0.01 + uSegundos * 0.02);
  return smoothstep(0.0, 0.35, forma - 0.28 * (deshilachado - 0.4));
}

float distanciaAlTramo(vec2 p, vec2 desde, vec2 hasta) {
  vec2 tramo = hasta - desde;
  return length(p - desde - tramo * clamp(dot(p - desde, tramo) / dot(tramo, tramo), 0.0, 1.0));
}
// Si \`p\` está en una elipse inclinada \`angulo\` radianes (positivo, la punta de adelante sube).
bool enLaElipseInclinada(vec2 p, vec2 centro, vec2 radio, float angulo) {
  vec2 d = p - centro;
  vec2 girado = vec2(d.x * cos(angulo) + d.y * sin(angulo), -d.x * sin(angulo) + d.y * cos(angulo));
  return dot(girado / radio, girado / radio) <= 1.0;
}

// Una pata de la mantis: de la cadera a la rodilla (arriba) y de ahí al pie, en el suelo o
// levantado mientras la adelanta. \`fase\` es la del paso de esa pata.
bool enLaPata(vec2 m, vec2 cadera, float rodillaX, float pieX, float fase, float grosor) {
  float vaiven = cos(fase);
  vec2 pie = vec2(pieX + 0.06 * vaiven, 0.035 * max(0.0, -sin(fase)));
  vec2 rodilla = vec2(rodillaX + 0.03 * vaiven, 0.43);
  return distanciaAlTramo(m, cadera, rodilla) < grosor || distanciaAlTramo(m, rodilla, pie) < grosor * 0.85;
}

// La mantis religiosa de perfil, mirando hacia donde camina: el abdomen largo con las alas
// plegadas encima, el tórax largo que sube hasta la cabeza triangular con su ojo grande y las
// antenas, las patas de adelante dobladas como si rezara y cuatro patas para caminar (las del otro
// lado, más oscuras). \`ensanche\` agranda todo un poco, para dibujarle un borde oscuro alrededor.
// Devuelve 0 si no está ahí; 1 el cuerpo, 2 las alas, 3 el ojo, 4 su pupila, 5 una pata de este
// lado y 6 una del otro.
float enLaMantis(vec2 p, float ensanche) {
  if (uMantis.w == 0.0) return 0.0;
  // En unidades de la mantis: hacia adelante y hacia arriba desde el suelo.
  vec2 m = vec2((p.x - uMantis.x) * uMantis.w, uMantis.y - p.y) / uMantis.z;
  if (m.x < -0.8 || m.x > 0.65 || m.y < -0.05 || m.y > 0.85) return 0.0;
  // Nada más fino que unos píxeles: con puntos, una línea más fina se cortaría.
  float fino = 4.5 / uMantis.z;
  float borde = ensanche / uMantis.z;
  // El cuerpo se mece adelante y atrás, como una hoja con el viento (las mantis lo hacen al caminar).
  vec2 c = m - vec2(0.012 * sin(uSegundos * 2.7), 0.006 * sin(uPasoDeLaMantis * 2.0));
  vec2 cabeza = vec2(0.31, 0.64);
  float paso = uPasoDeLaMantis;

  if (borde == 0.0) {
    vec2 ojo = (c - cabeza - vec2(0.018, 0.012)) / vec2(0.03, 0.032);
    if (length(ojo) < 0.4) return 4.0;
    if (length(ojo) < 1.0) return 3.0;
  }
  // La cabeza: triangular, ancha arriba (donde van los ojos) y con la boca en punta hacia abajo.
  if (length((c - cabeza) / vec2(0.06 + borde, 0.045 + borde)) < 1.0) return 1.0;
  if (distanciaAlTramo(c, cabeza, cabeza + vec2(0.015, -0.07)) < max(0.022, fino) + borde) return 1.0;
  // Las antenas, finas y largas, hacia adelante.
  if (distanciaAlTramo(c, cabeza + vec2(0.02, 0.035), cabeza + vec2(0.17, 0.15)) < fino * 0.8 + borde) return 1.0;
  if (distanciaAlTramo(c, cabeza + vec2(0.17, 0.15), cabeza + vec2(0.3, 0.14)) < fino * 0.8 + borde) return 1.0;
  // El tórax: largo y angosto, sube del abdomen a la cabeza.
  if (distanciaAlTramo(c, vec2(0.02, 0.34), cabeza - vec2(0.02, 0.03)) < 0.03 + borde) return 1.0;
  // Las patas de adelante, plegadas: la coxa baja, el fémur grueso sube y la tibia vuelve doblada.
  vec2 hombro = vec2(0.22, 0.53), codo = vec2(0.27, 0.39), muneca = vec2(0.41, 0.5), garra = vec2(0.33, 0.41);
  if (distanciaAlTramo(c, hombro, codo) < 0.024 + borde || distanciaAlTramo(c, codo, muneca) < 0.028 + borde) return 5.0;
  if (distanciaAlTramo(c, muneca, garra) < max(0.016, fino) + borde) return 5.0;
  // Las alas plegadas sobre el abdomen, de un verde más claro.
  if (enLaElipseInclinada(c, vec2(-0.27, 0.345), vec2(0.36 + borde, 0.05 + borde), 0.1)) return 2.0;
  // El abdomen, largo, con la punta de atrás un poco levantada.
  if (enLaElipseInclinada(c, vec2(-0.28, 0.3), vec2(0.34 + borde, 0.075 + borde), 0.1)) return 1.0;
  // Las patas para caminar, de a pares que se alternan (la del medio con la de atrás del otro lado).
  float grosor = max(0.013, fino) + borde;
  if (enLaPata(c, vec2(0.04, 0.33), 0.15, 0.22, paso, grosor)) return 5.0;
  if (enLaPata(c, vec2(-0.03, 0.31), -0.2, -0.36, paso + 3.14159, grosor)) return 5.0;
  if (enLaPata(c, vec2(0.06, 0.33), 0.18, 0.27, paso + 3.14159, grosor)) return 6.0;
  if (enLaPata(c, vec2(-0.01, 0.31), -0.15, -0.3, paso, grosor)) return 6.0;
  return 0.0;
}

// El color de cada parte de la mantis: verde lima, que resalte sobre el verde del prado, más claro
// arriba; el ojo amarillento con su pupila; las patas del otro lado, en sombra.
vec3 colorDeLaMantis(float parte, float azar) {
  vec3 verde = parte > 5.5 ? vec3(0.24, 0.42, 0.12)
    : parte > 4.5 ? vec3(0.5, 0.74, 0.2)
    : parte > 3.5 ? vec3(0.12, 0.16, 0.06)
    : parte > 2.5 ? vec3(0.86, 0.88, 0.5)
    : parte > 1.5 ? vec3(0.7, 0.88, 0.34)
    : vec3(0.56, 0.82, 0.22);
  return iluminar(verde, 1.12 + 0.12 * azar);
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
// lado que mira a la luz más iluminado y la punta brillando en el rastro de luz; las de atrás, más
// oscuras y apagadas.
vec3 colorDeLaBrizna(vec4 brizna, bool esDeAdelante, vec2 p) {
  float t = brizna.x;
  vec3 verde = t < 0.45 ? mix(vec3(26.0, 66.0, 22.0), vec3(78.0, 150.0, 46.0), t / 0.45)
                        : mix(vec3(78.0, 150.0, 46.0), vec3(186.0, 220.0, 100.0), (t - 0.45) / 0.55);
  verde = verdeVariado(verde / 255.0, brizna.y);
  // El lado que mira a la luz, bastante más claro; la vena del centro, un poco más clara.
  float luz = 0.95 + 0.08 * (1.0 - abs(brizna.z));
  vec3 color = iluminarDesde(verde, luz, deFrenteALaLuz(brizna.z, p));
  color += rastroDeLuz(p, 0.3) * smoothstep(0.4, 1.0, t);
  return esDeAdelante ? color : mix(color * 0.85, uHorizonte * uAmbiente, 0.18);
}

void main() {
  // El lugar del paisaje que se ve en este punto a través del lente (como \`alLente\`).
  vec2 desdeElCentro = aPosicion - vec2(uTamano.x * 0.5, uTamano.y);
  vec2 p = vec2(uTamano.x * 0.5, uTamano.y) + desdeElCentro * (1.0 + GRAN_ANGULAR * dot(desdeElCentro, desdeElCentro) / (uTamano.y * uTamano.y));
  float azar = aDatos.x, pendiente = aDatos.y, nieve = aDatos.z, cercania = aDatos.w;
  // Cuánto mira a la luz una ladera de la cordillera (\`pendiente\`: hacia dónde sube).
  float laderaDeFrente = clamp(0.5 - pendiente * ladoDeLaLuz(p), 0.0, 1.0);
  vec3 color;

  vec4 pastoDeAdelante = briznaEn(p, 18.0, uTamano.y * 0.1, uTamano.y * 0.38, 30.0, 3.0, 1.0);
  // Qué parte de la mantis hay en el punto (7 si es su borde oscuro, 0 si no está).
  float mantis = enLaMantis(p, 0.0);
  if (mantis < 0.5 && enLaMantis(p, 4.0) > 0.5) mantis = 7.0;
  // Una de cada tres briznas de adelante le queda por delante y las otras por detrás: pasa entre
  // el pasto, y se alcanza a ver qué es.
  bool laTapaElPasto = pastoDeAdelante.w > 0.5 && (mantis < 0.5 || pastoDeAdelante.y > 0.66);
  // Delante de la boca del hormiguero no crece pasto: así se ve entera y sigue en el túnel de abajo.
  if (aCapa > 4.5 && enLaBoca(p) < 1.2) pastoDeAdelante.w = 0.0;
  if (mantis > 0.5 && !laTapaElPasto) pastoDeAdelante.w = 0.0;
  if (pastoDeAdelante.w > 0.5) {
    color = colorDeLaBrizna(pastoDeAdelante, true, p);
  } else if (aCapa > 4.5) {
    // El montículo: más claro del lado de la luz y arriba, con granos.
    float lado = (p.x - uMonticulo.x) / uMonticulo.y;
    float arriba = clamp((uTamano.y - p.y) / uMonticulo.z, 0.0, 1.0);
    float luz = 0.92 + 0.12 * arriba;
    vec3 tierra = mix(vec3(118.0, 84.0, 58.0), vec3(176.0, 130.0, 90.0), ruidoEnCapas(p / 9.0));
    if (azar < 0.12) tierra *= 0.7;
    if (azar > 0.9) tierra *= 1.2;
    color = iluminarDesde(tierra / 255.0, luz, deFrenteALaLuz(clamp(lado, -1.0, 1.0), p));
    // La boca del hormiguero: adentro, oscuro hacia el fondo, pero junto al borde (más arriba, en
    // el techo) se alcanza a ver la pared de tierra en sombra, y algo más clara la que mira a la
    // luz que entra. Afuera, el borde levantado de tierra removida, claro arriba, con una raya de
    // sombra justo donde empieza el hoyo.
    float boca = enLaBoca(p);
    float alturaEnLaBoca = clamp((uTamano.y - p.y) / (uMonticulo.z * 0.82), 0.0, 1.0);
    if (boca < 1.0) {
      float pared = smoothstep(0.78, 1.0, boca) * smoothstep(0.2, 0.7, alturaEnLaBoca);
      float luzQueEntra = deFrenteALaLuz(-sign(p.x - uMonticulo.x), p);
      vec3 paredEnSombra = iluminar(tierra / 255.0, 0.3 + 0.2 * luzQueEntra);
      color = mix(vec3(0.02, 0.017, 0.015), paredEnSombra, pared);
    } else if (boca < 1.55) {
      // El borde: tierra recién sacada, más clara y anaranjada, levantada alrededor de la boca.
      vec3 removida = mix(vec3(196.0, 142.0, 92.0), vec3(226.0, 176.0, 118.0), ruidoEnCapas(p / 6.0)) / 255.0;
      float cuanto = smoothstep(1.55, 1.2, boca) * smoothstep(0.0, 0.25, alturaEnLaBoca);
      color = mix(color, iluminarDesde(removida, 1.05 + 0.1 * azar, deFrenteALaLuz(sign(p.x - uMonticulo.x), p)), cuanto);
    }
  } else if (mantis > 0.5) {
    // La mantis, detrás del pasto de adelante y del montículo pero delante de todo lo demás, con un
    // borde oscuro para que se distinga del prado.
    color = mantis > 6.5 ? iluminar(vec3(0.1, 0.18, 0.06), 1.0) : colorDeLaMantis(mantis, azar);
  } else {
    vec4 pastoDeAtras = briznaEn(p, 8.0, 18.0, uTamano.y * 0.13, 11.0, 11.0, 0.4);
    if (pastoDeAtras.w > 0.5 && aCapa > 2.5) {
      color = colorDeLaBrizna(pastoDeAtras, false, p);
    } else if (aCapa > 2.5) {
      // El prado: brumoso y claro a lo lejos, verde intenso cerca, con manchas de luz y sombras de
      // nubes que pasan.
      vec2 lugar = vec2(p.x / mix(60.0, 140.0, cercania), cercania * mix(14.0, 5.0, cercania));
      float manchas = ruidoEnCapas(lugar);
      vec3 pasto = mix(vec3(150.0, 184.0, 116.0), vec3(104.0, 148.0, 64.0), pow(cercania, 0.8)) / 255.0;
      pasto = verdeVariado(pasto, ruido(lugar * 0.6 + 4.0)) * (0.8 + 0.4 * manchas);
      float sombraDeNube = smoothstep(0.55, 0.72, ruidoEnCapas(vec2(p.x / 260.0 - uSegundos * 0.035, cercania * 2.5 + 3.0)));
      color = iluminarDesde(pasto, 1.0 - 0.32 * sombraDeNube, 0.6);
      color += rastroDeLuz(p, 1.0 - cercania) * (0.7 + 0.6 * manchas) * (1.0 - 0.6 * sombraDeNube);
      color = mix(color, uHorizonte * uAmbiente, 0.45 * pow(1.0 - cercania, 3.0));
    } else if (aCapa > 0.5) {
      // La cordillera, a lo lejos: roca con textura, la ladera que mira al sol más clara, nieve
      // azulada en la sombra, y bruma (más en la lejana y en los valles).
      bool esLaCercana = aCapa > 1.5;
      float textura = ruidoEnCapas(p / vec2(18.0, 12.0));
      vec3 roca = (esLaCercana ? vec3(78.0, 92.0, 104.0) : vec3(104.0, 120.0, 150.0)) / 255.0 * (0.82 + 0.36 * textura);
      vec3 nieveEnSombra = vec3(0.66, 0.74, 0.88), nieveAlSol = vec3(1.0, 0.98, 0.95);
      vec3 material = nieve > 0.5 ? mix(nieveEnSombra, nieveAlSol, laderaDeFrente) * (0.94 + 0.08 * textura) : roca;
      color = iluminarDesde(material, mix(0.8, 1.0, laderaDeFrente), laderaDeFrente);
      // De noche la bruma se ve oscura: con luna, se aclara para que la nieve alumbrada se vea.
      float bruma = ((esLaCercana ? 0.34 : 0.55) + 0.25 * cercania) * (1.0 - 0.4 * uNoche * uFuerzaDeLaLuz);
      color = mix(color, uHorizonte * mix(1.0, uAmbiente, 0.5), clamp(bruma, 0.0, 0.9));
    } else {
      // El cielo: lo que pase por delante (una nube, el sol, la luna) cambia el color del punto.
      vec3 cielo = cieloEn(p);
      color = cielo;
      bool hayNube = false;
      for (int i = 0; i < 5; i++) {
        if (!hayNube && enLaNube(p, uNubes[i])) {
          hayNube = true;
          vec4 nube = uNubes[i];
          // Clara arriba y gris abajo, con bultos más claros y oscuros, y más clara del lado de la
          // luz; las lejanas se pierden en el cielo.
          float arriba = clamp((nube.y - p.y) / nube.z + 0.5, 0.0, 1.0);
          float bultos = ruidoEnCapas((p - nube.xy) / (nube.z * 0.35));
          float luz = 0.72 + 0.22 * arriba + 0.16 * bultos;
          vec3 blanco = mix(vec3(0.86, 0.88, 0.94), vec3(1.0, 0.99, 0.96), arriba);
          float deFrente = deFrenteALaLuz(clamp((p.x - nube.x) / (nube.z * 1.6), -1.0, 1.0), nube.xy);
          color = mix(iluminarDesde(blanco, luz, deFrente), cielo, nube.w * 0.6);
        }
      }
      if (!hayNube) {
        vec2 alSol = desdeElDisco(uSolEnPantalla, uSol, p);
        float alBordeDelSol = length(alSol) / uRadioDelSol;
        if (uAlturaDelSol > -0.2 && alBordeDelSol < 1.0) {
          // El disco: casi blanco y encandilante al centro, amarillo cálido hacia afuera y más
          // oscuro y anaranjado en el borde (como el sol de verdad), con una granulación apenas
          // visible que hierve despacio. Al salir y ponerse, todo más naranjo.
          vec3 centro = mix(vec3(1.0, 1.0, 0.96), vec3(1.0, 0.9, 0.68), uSolBajo);
          vec3 borde = uColorDelSol * vec3(1.0, 0.9, 0.76);
          color = mix(centro, mix(uColorDelSol, vec3(1.0), 0.2), smoothstep(0.2, 0.65, alBordeDelSol));
          color = mix(color, borde, smoothstep(0.8, 1.0, alBordeDelSol));
          color *= 0.98 + 0.05 * ruido(alSol / 5.0 + uSegundos * 0.6);
        } else if (uAlturaDelSol > -0.2 && alBordeDelSol < 3.4) {
          // La corona: un brillo cálido junto al disco que se apaga rápido, con rayos suaves que giran.
          float angulo = atan(alSol.y, alSol.x);
          float rayos = 0.75 + 0.25 * sin(angulo * 9.0 + uSegundos * 0.15) * sin(angulo * 5.0 - uSegundos * 0.1);
          float corona = exp(-(alBordeDelSol - 1.0) * 1.8) * 0.85 * rayos * clamp((uAlturaDelSol + 0.2) / 0.25, 0.0, 1.0);
          color = mix(color, mix(vec3(1.0, 0.95, 0.8), uColorDelSol, 0.55), clamp(corona, 0.0, 1.0));
        }
        // Donde está el disco del sol no se ven la luna ni las estrellas.
        bool enElDiscoDelSol = uAlturaDelSol > -0.2 && alBordeDelSol < 1.0;
        if (enElDiscoDelSol) {
          // (ya pintado arriba)
        } else if (uAlturaDeLaLuna > -0.2 && length(desdeElDisco(uLunaEnPantalla, uLuna, p)) < uRadioDelSol * 0.75) {
          float crateres = ruidoEnCapas(desdeElDisco(uLunaEnPantalla, uLuna, p) / 9.0);
          color = mix(vec3(0.95, 0.95, 0.98), vec3(0.7, 0.72, 0.8), smoothstep(0.45, 0.7, crateres));
        } else if (uNoche > 0.0 && azar < 0.015 && p.y / uTamano.y < 0.58) {
          float brillo = uNoche * (0.55 + 0.45 * sin(uSegundos * 2.4 + azar * 9000.0));
          color = mix(cielo, vec3(1.0, 1.0, 0.96), brillo);
        }
      }
    }
  }

  // Las hormigas, al pie del montículo (fuera de la boca: adentro ya no se ven).
  if (pastoDeAdelante.w < 0.5 && mantis < 0.5 && hayUnaHormiga(p) && enLaBoca(p) > 1.0) {
    color = iluminar(vec3(0.08, 0.045, 0.03), 0.9 + 0.2 * azar);
  }

  // Las nubes bajas de la cordillera, por delante del cielo y de los cerros (las de entre las
  // cordilleras, detrás de la cercana), pero no del prado ni del pasto. Blancas del lado del sol,
  // grises abajo, con bruma; en sus bordes se ve un poco lo de atrás.
  if (aCapa < 2.5 && pastoDeAdelante.w < 0.5 && mantis < 0.5) {
    for (int i = 0; i < 4; i++) {
      vec4 nube = uNubesDeLaCordillera[i];
      if (nube.w > 0.5 && aCapa > 1.5) continue;
      float cubre = enLaNubeDeLaCordillera(p, nube);
      if (cubre > 0.0) {
        float arriba = clamp(0.5 - (p.y - nube.y) / nube.z, 0.0, 1.0);
        float luzDelLado = deFrenteALaLuz(clamp((p.x - nube.x) / (nube.z * 4.0), -1.0, 1.0), nube.xy);
        float bultos = ruidoEnCapas((p - nube.xy) / (nube.z * 0.5));
        vec3 blanco = mix(vec3(0.58, 0.62, 0.7), vec3(1.0, 0.99, 0.96), clamp(arriba * 0.75 + luzDelLado * 0.25 + 0.25 * (bultos - 0.5), 0.0, 1.0));
        vec3 deLaNube = mix(iluminar(blanco, 1.0 + 0.08 * azar), uHorizonte * mix(1.0, uAmbiente, 0.5), nube.w > 0.5 ? 0.18 : 0.1);
        color = mix(color, deLaNube, cubre * 0.92);
      }
    }
  }

  // Cada punto, apenas más claro u oscuro que sus vecinos: textura.
  // Como en un lente gran angular, las esquinas quedan un poco más oscuras.
  vec2 alBorde = (aPosicion - uTamano * 0.5) / (uTamano * 0.5);
  color *= 1.0 - 0.22 * smoothstep(0.55, 1.45, length(alBorde));
  vColor = color * (0.95 + 0.1 * azar);
  gl_PointSize = uDiametro;
  gl_Position = vec4(aPosicion.x / uTamano.x * 2.0 - 1.0, 1.0 - aPosicion.y / uTamano.y * 2.0, 0.0, 1.0);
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
    'uColorDelSol', 'uAlturaDelSol', 'uSolBajo', 'uFuenteDeLuz', 'uColorDeLaFuente', 'uFuerzaDeLaLuz', 'uLuna', 'uSolEnPantalla', 'uLunaEnPantalla', 'uAlturaDeLaLuna', 'uNoche', 'uNubes', 'uMonticulo', 'uMedioAnchoDeLaBoca',
    'uNubesDeLaCordillera', 'uMantis', 'uPasoDeLaMantis',
  ].map((nombre) => [nombre, gl.getUniformLocation(programa, nombre)]));
  const bufer = gl.createBuffer();
  const atributos = { aPosicion: 2, aCapa: 1, aDatos: 4 };
  const FLOTANTES_POR_PUNTO = 7;
  let cantidadDePuntos = 0, ancho = 0, alto = 0, tamanoDeLaMantisAhora = 0;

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
    tamanoDeLaMantisAhora = tamanoDeLaMantis(alto, mapa.monticulo.alto);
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
        const lugar = mapa.queHayEn(...alLente(x, y, ancho, alto));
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
    gl.uniform1f(uniformes.uRadioDelSol, Math.max(18, alto * 0.062));
    gl.uniform3f(uniformes.uMonticulo, mapa.monticulo.centro, mapa.monticulo.medioAncho, mapa.monticulo.alto);
    gl.uniform1f(uniformes.uMedioAnchoDeLaBoca, mapa.monticulo.medioAnchoDeLaBoca);
  };

  const dibujar = (fase: number, segundos: number) => {
    if (cantidadDePuntos === 0) return;
    const { alturaDelSol, avanceDelSol, alturaDeLaLuna, avanceDeLaLuna, paleta, cuantoEsDeNoche } = momentoDelDia(fase);
    const solBajo = 1 - limitar(alturaDelSol / 0.35, 0, 1);
    const enUnidades = (color: Color): [number, number, number] => [color[0] / 255, color[1] / 255, color[2] / 255];
    gl.uniform1f(uniformes.uSegundos, segundos);
    gl.uniform3f(uniformes.uCielo, ...enUnidades(paleta.cielo));
    gl.uniform3f(uniformes.uHorizonte, ...enUnidades(paleta.horizonte));
    // De noche, con la luna arriba, la luz es más blanca y más fuerte: la luna alumbra.
    const luzDeLaLuna = cuantoEsDeNoche * limitar(alturaDeLaLuna / 0.3, 0, 1);
    gl.uniform3f(uniformes.uLuz, ...enUnidades(mezclar(paleta.luz, [215, 222, 238], 0.55 * luzDeLaLuna)));
    gl.uniform1f(uniformes.uAmbiente, paleta.ambiente + 0.2 * luzDeLaLuna);
    // El sol (o la luna) recorre un arco: sale y se pone detrás de la cordillera.
    const solX = ancho * (0.08 + 0.84 * avanceDelSol);
    gl.uniform2f(uniformes.uSol, solX, alto * (HORIZONTE - alturaDelSol * 0.52));
    gl.uniform3f(uniformes.uColorDelSol, ...enUnidades(mezclar(COLOR_DEL_SOL, COLOR_DEL_SOL_BAJO, solBajo)));
    gl.uniform1f(uniformes.uAlturaDelSol, alturaDelSol);
    gl.uniform1f(uniformes.uSolBajo, solBajo);
    const lunaX = ancho * (0.08 + 0.84 * avanceDeLaLuna), lunaY = alto * (HORIZONTE - alturaDeLaLuna * 0.52);
    gl.uniform2f(uniformes.uLuna, lunaX, lunaY);
    gl.uniform3f(uniformes.uSolEnPantalla, ...desdeElLente(solX, alto * (HORIZONTE - alturaDelSol * 0.52), ancho, alto));
    gl.uniform3f(uniformes.uLunaEnPantalla, ...desdeElLente(lunaX, lunaY, ancho, alto));
    // La luz directa viene de la fuente que más alumbra: el sol (con todo apenas sale) o, de noche,
    // la luna, más tenue y plateada.
    const fuerzaDelSol = limitar((alturaDelSol + 0.04) / 0.2, 0, 1);
    const fuerzaDeLaLuna = 0.85 * luzDeLaLuna;
    const alumbraLaLuna = fuerzaDeLaLuna > fuerzaDelSol;
    gl.uniform2f(uniformes.uFuenteDeLuz, alumbraLaLuna ? lunaX : solX, alumbraLaLuna ? lunaY : alto * (HORIZONTE - alturaDelSol * 0.52));
    gl.uniform3f(uniformes.uColorDeLaFuente, ...enUnidades(alumbraLaLuna ? LUZ_DE_LA_LUNA : mezclar(LUZ_DEL_SOL, LUZ_DEL_SOL_BAJO, solBajo)));
    gl.uniform1f(uniformes.uFuerzaDeLaLuz, alumbraLaLuna ? fuerzaDeLaLuna : fuerzaDelSol);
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
    // Las nubes de la cordillera se corren muy despacio y dan la vuelta.
    const nubesDeLaCordillera = new Float32Array(NUBES_DE_LA_CORDILLERA.length * 4);
    NUBES_DE_LA_CORDILLERA.forEach((nube, i) => {
      const tamano = nube.tamano * alto;
      const recorridoDeLaNube = ancho + 10 * tamano;
      const x = ((((nube.inicio * recorridoDeLaNube + nube.velocidad * segundos * (ancho / 1000)) % recorridoDeLaNube) + recorridoDeLaNube) % recorridoDeLaNube) - 5 * tamano;
      nubesDeLaCordillera.set([x, nube.altura * alto, tamano, nube.entreLasCordilleras ? 1 : 0], i * 4);
    });
    gl.uniform4fv(uniformes.uNubesDeLaCordillera, nubesDeLaCordillera);
    // La mantis: cruza una sola vez, a tirones. El avance se detiene del todo entre paso y paso
    // (la derivada de t - sen(2πnt)/2πn es 1 - cos(2πnt), que llega a 0) y las patas se mueven solo
    // mientras avanza: su fase sale del camino recorrido.
    const tiempoDeLaMantis = (segundos - MANTIS.aparece) / MANTIS.duracion;
    if (tiempoDeLaMantis > 0 && tiempoDeLaMantis < 1) {
      const tamano = tamanoDeLaMantisAhora;
      const vueltaDelPaso = 2 * Math.PI * MANTIS.pasos;
      const avance = tiempoDeLaMantis - Math.sin(vueltaDelPaso * tiempoDeLaMantis) / vueltaDelPaso;
      const recorridoDeLaMantis = ancho + 1.6 * tamano;
      // Cada ciclo de las patas la lleva un cuarto de su tamaño.
      gl.uniform4f(uniformes.uMantis, -0.7 * tamano + avance * recorridoDeLaMantis, alto, tamano, 1);
      gl.uniform1f(uniformes.uPasoDeLaMantis, (2 * Math.PI * avance * recorridoDeLaMantis) / (0.25 * tamano));
    } else {
      gl.uniform4f(uniformes.uMantis, 0, 0, 1, 0);
    }

    // Sin fondo de color: entre los puntos queda oscuro, como una pantalla de luces apagadas.
    gl.clearColor(COLOR_ENTRE_LOS_PUNTOS[0], COLOR_ENTRE_LOS_PUNTOS[1], COLOR_ENTRE_LOS_PUNTOS[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, cantidadDePuntos);
  };

  redimensionar();
  return { redimensionar, dibujar };
}

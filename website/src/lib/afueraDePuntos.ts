// La superficie de afuera del hormiguero (la entrada de la portada, `components/Exterior.astro`)
// dibujada con puntos, como la cabeza de la hormiga de la primera cámara: una grilla de celdas,
// cada una con un punto del color de lo que hay ahí. Se dibuja en un `<canvas>` (son miles de
// puntos de colores distintos, muchas veces por segundo, y en texto sería lento).
//
// De atrás hacia adelante: el cielo (con estrellas de noche), el sol o la luna, las nubes, una
// cordillera nevada lejana y otra más cerca, el prado, el pasto que se mece con el viento y el
// montículo con el agujero del hormiguero. La profundidad sale de la bruma (lo lejano se mezcla
// con el color del horizonte), del tamaño de los puntos (más chicos y suaves lo lejano, más
// grandes y marcados lo cercano) y de la luz: la ladera de los cerros que mira al sol está más
// iluminada.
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
const COLOR_DE_LA_LUNA: Color = [236, 236, 246];
const COLOR_DEL_AGUJERO = '#1d1d20';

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
/** Un color iluminado por la luz del momento. */
const iluminar = (color: Color, paleta: Paleta, intensidad = 1): Color => [
  (color[0] * paleta.luz[0] * paleta.ambiente * intensidad) / 255,
  (color[1] * paleta.luz[1] * paleta.ambiente * intensidad) / 255,
  (color[2] * paleta.luz[2] * paleta.ambiente * intensidad) / 255,
];

/** Números al azar con semilla fija (mulberry32): la cordillera y el pasto salen siempre iguales. */
function crearAzar(semilla: number) {
  return () => {
    semilla = (semilla + 0x6d2b79f5) | 0;
    let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Un número de 0 a 1 fijo para cada celda (para estrellas y granos de tierra). */
const azarDeLaCelda = (columna: number, fila: number) => {
  const valor = Math.sin(columna * 127.1 + fila * 311.7) * 43758.5453;
  return valor - Math.floor(valor);
};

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
  /** Altura de la cordillera a `distancia` del borde izquierdo (en altos del cielo), en fracciones del alto del cielo. */
  return (distancia: number) => {
    let altura = 0;
    for (const pico of picos) altura = Math.max(altura, pico.altura * (1 - Math.abs(distancia - pico.centro) / pico.ancho));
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
/** La forma de una nube: una base ancha y bultos encima (centro x, centro y, radio x, radio y), en unidades de su tamaño. */
const FORMA_DE_LAS_NUBES: [number, number, number, number][] = [
  [0, 0.05, 1.75, 0.38], [-1.0, -0.08, 0.5, 0.42], [-0.45, -0.32, 0.62, 0.6], [0.25, -0.42, 0.85, 0.62], [0.95, -0.22, 0.6, 0.56], [1.45, 0, 0.42, 0.34],
];

/** Tipo de cada celda, para saber de qué tamaño va su punto y cuánto se nota sobre su fondo. */
const CAPAS = {
  cielo: { radio: 0.27, fondo: 0.8 },
  estrella: { radio: 0.3, fondo: 0.8 },
  astro: { radio: 0.44, fondo: 0.84 },
  nube: { radio: 0.38, fondo: 0.84 },
  cordilleraLejana: { radio: 0.32, fondo: 0.8 },
  cordilleraCercana: { radio: 0.37, fondo: 0.72 },
  prado: { radio: 0.4, fondo: 0.62 },
  pasto: { radio: 0.44, fondo: 0.55 },
  monticulo: { radio: 0.43, fondo: 0.6 },
} as const;

/**
 * Arma el dibujo de afuera en `lienzo`. `redimensionar` vuelve a medir (al cambiar el tamaño de la
 * ventana) y `dibujar` pinta el momento `fase` del ciclo (de 0 a 1), con el viento y las nubes en
 * `segundos`. Devuelve la luminosidad del cielo detrás del título (de 0 a 1), para elegir el color
 * de las letras.
 */
export function crearAfueraDePuntos(lienzo: HTMLCanvasElement) {
  const contexto = lienzo.getContext('2d')!;
  const fondo = document.createElement('canvas');
  const contextoDelFondo = fondo.getContext('2d')!;
  let ancho = 0, alto = 0, lado = 10, columnas = 0, filas = 0, origenX = 0, origenY = 0;
  let pixelesDelFondo: ImageData | null = null;
  // Lo que no cambia con el tiempo, por columna: cordilleras, nieve, prado y pasto.
  let crestaLejana: Float32Array, crestaCercana: Float32Array, pendienteLejana: Float32Array, pendienteCercana: Float32Array;
  let lineaDeNieveLejana: Float32Array, lineaDeNieveCercana: Float32Array, lineaDelPrado: Float32Array, altoDelPasto: Uint8Array;

  const redimensionar = () => {
    const densidad = window.devicePixelRatio || 1;
    ancho = lienzo.clientWidth;
    alto = lienzo.clientHeight;
    lienzo.width = Math.round(ancho * densidad);
    lienzo.height = Math.round(alto * densidad);
    contexto.setTransform(densidad, 0, 0, densidad, 0, 0);
    lado = limitar(Math.round(ancho / 140), 7, 11);
    // Una columna centrada en el medio (sobre el agujero) y la última fila apoyada en el suelo.
    columnas = 2 * Math.ceil(ancho / 2 / lado) + 1;
    origenX = ancho / 2 - (columnas * lado) / 2;
    filas = Math.ceil(alto / lado);
    origenY = alto - filas * lado;
    fondo.width = columnas;
    fondo.height = filas;
    pixelesDelFondo = contextoDelFondo.createImageData(columnas, filas);

    const azar = crearAzar(1907);
    const extension = ancho / alto;
    const lejana = crearCordillera(azar, extension, 7, 0.17, 0.33, 0.14, 0.27);
    const cercana = crearCordillera(azar, extension, 5.5, 0.08, 0.17, 0.11, 0.21);
    crestaLejana = new Float32Array(columnas);
    crestaCercana = new Float32Array(columnas);
    pendienteLejana = new Float32Array(columnas);
    pendienteCercana = new Float32Array(columnas);
    lineaDeNieveLejana = new Float32Array(columnas);
    lineaDeNieveCercana = new Float32Array(columnas);
    lineaDelPrado = new Float32Array(columnas);
    altoDelPasto = new Uint8Array(columnas);
    for (let columna = 0; columna < columnas; columna++) {
      const u = (origenX + (columna + 0.5) * lado) / ancho;
      const distancia = u * extension, paso = 0.007;
      crestaLejana[columna] = HORIZONTE - lejana(distancia);
      crestaCercana[columna] = 0.84 - cercana(distancia);
      pendienteLejana[columna] = lejana(distancia + paso) - lejana(distancia - paso);
      pendienteCercana[columna] = cercana(distancia + paso) - cercana(distancia - paso);
      lineaDeNieveLejana[columna] = 0.6 + 0.018 * Math.sin(u * 61) + 0.01 * Math.sin(u * 147);
      lineaDeNieveCercana[columna] = 0.715 + 0.012 * Math.sin(u * 73 + 1);
      lineaDelPrado[columna] = 0.86 + 0.022 * Math.sin(u * 6.3 + 0.5) + 0.014 * Math.sin(u * 15 + 2);
      altoDelPasto[columna] = 1 + Math.floor(azar() * 3.4);
    }
  };

  const dibujar = (fase: number, segundos: number): number => {
    if (!pixelesDelFondo || columnas === 0) return 1;
    const { alturaDelSol, avanceDelSol, alturaDeLaLuna, avanceDeLaLuna, paleta, cuantoEsDeNoche } = momentoDelDia(fase);

    // El sol (o la luna) recorre un arco: sale y se pone detrás de la cordillera.
    const radioDelSol = Math.max(16, alto * 0.06);
    const solX = ancho * (0.08 + 0.84 * avanceDelSol);
    const solY = alto * (HORIZONTE - alturaDelSol * 0.7);
    const solBajo = 1 - limitar(alturaDelSol / 0.35, 0, 1);
    const colorDelSol = mezclar(COLOR_DEL_SOL, COLOR_DEL_SOL_BAJO, solBajo);
    const lunaX = ancho * (0.08 + 0.84 * avanceDeLaLuna);
    const lunaY = alto * (HORIZONTE - alturaDeLaLuna * 0.7);
    const radioDeLaLuna = radioDelSol * 0.75;
    // Las laderas que miran al sol reciben más luz.
    const solALaDerecha = solX > ancho / 2;

    // Dónde está cada nube ahora (avanzan con el viento y vuelven a entrar por la izquierda).
    const margen = alto * 0.4;
    const nubes = NUBES.map((nube) => {
      const tamano = nube.tamano * alto * 0.085;
      const recorrido = ancho + 2 * margen;
      const x = ((((nube.inicio * recorrido + nube.velocidad * segundos * (ancho / 1000)) % recorrido) + recorrido) % recorrido) - margen;
      return { x, y: nube.altura * alto, tamano, lejania: nube.lejania };
    });

    const colorDelCieloEn = (v: number, x: number, y: number): Color => {
      let color = mezclar(paleta.cielo, paleta.horizonte, Math.pow(limitar(v / HORIZONTE, 0, 1), 1.4));
      // El resplandor del sol, más grande y más cálido cuando está bajo.
      if (alturaDelSol > -0.25) {
        const distancia = Math.hypot(x - solX, y - solY) / (alto * (0.32 + 0.2 * solBajo));
        const resplandor = Math.exp(-distancia * distancia) * (0.25 + 0.45 * solBajo) * limitar((alturaDelSol + 0.25) / 0.3, 0, 1);
        color = mezclar(color, colorDelSol, resplandor);
      }
      return color;
    };

    const pixeles = pixelesDelFondo.data;
    contexto.clearRect(0, 0, ancho, alto);
    for (let fila = 0; fila < filas; fila++) {
      const y = origenY + (fila + 0.5) * lado;
      const v = y / alto;
      const filasDesdeElSuelo = filas - 1 - fila;
      for (let columna = 0; columna < columnas; columna++) {
        const x = origenX + (columna + 0.5) * lado;
        let color: Color;
        let capa: { radio: number; fondo: number } = CAPAS.cielo;
        /** El color detrás del punto, si no es el mismo del punto (las estrellas y la luna brillan sobre el cielo). */
        let colorDetras: Color | null = null;

        // De adelante hacia atrás: lo primero que cubre la celda es lo que se ve.
        const distanciaAlCentro = Math.abs(x - ancho / 2);
        const medioAnchoDelMonticulo = Math.min(170, ancho * 0.24);
        const altoDelMonticulo = Math.min(84, alto * 0.11);
        const alturaDelMonticulo = distanciaAlCentro < medioAnchoDelMonticulo
          ? altoDelMonticulo * Math.pow(1 - (distanciaAlCentro / medioAnchoDelMonticulo) ** 2, 0.9)
          : 0;
        // El pasto se mece: cada brizna se inclina más arriba, con una ola de viento que avanza.
        const viento = Math.sin(segundos * 1.7 - columna * 0.17) + 0.45 * Math.sin(segundos * 2.9 - columna * 0.43);
        const columnaDeLaBrizna = columna - Math.round((viento * filasDesdeElSuelo) / 2.2);
        const hayPasto = filasDesdeElSuelo < 4 && columnaDeLaBrizna >= 0 && columnaDeLaBrizna < columnas
          && filasDesdeElSuelo < altoDelPasto[columnaDeLaBrizna];

        if (alto - y < alturaDelMonticulo) {
          const grano = azarDeLaCelda(columna, fila);
          color = iluminar(grano < 0.18 ? [84, 60, 44] : grano > 0.85 ? [146, 110, 82] : [118, 87, 64], paleta);
          capa = CAPAS.monticulo;
        } else if (hayPasto) {
          const tono = azarDeLaCelda(columnaDeLaBrizna, 7);
          const esLaPunta = filasDesdeElSuelo === altoDelPasto[columnaDeLaBrizna] - 1;
          color = iluminar(esLaPunta ? [134, 196, 82] : tono > 0.5 ? [86, 152, 58] : [64, 124, 44], paleta);
          capa = CAPAS.pasto;
        } else if (v > lineaDelPrado[columna]) {
          const cercania = (v - lineaDelPrado[columna]) / (1 - lineaDelPrado[columna]);
          color = mezclar(iluminar(mezclar([96, 148, 74], [62, 114, 46], cercania), paleta), paleta.horizonte, 0.08 * (1 - cercania));
          capa = CAPAS.prado;
        } else if (v > crestaCercana[columna]) {
          const miraAlSol = pendienteCercana[columna] > 0 === !solALaDerecha;
          const esNieve = v < lineaDeNieveCercana[columna];
          const roca: Color = esNieve ? [236, 240, 248] : [82, 94, 112];
          color = mezclar(iluminar(roca, paleta, miraAlSol ? 1.05 : 0.78), paleta.horizonte, 0.16);
          capa = CAPAS.cordilleraCercana;
        } else if (v > crestaLejana[columna]) {
          const miraAlSol = pendienteLejana[columna] > 0 === !solALaDerecha;
          const esNieve = v < lineaDeNieveLejana[columna];
          const roca: Color = esNieve ? [240, 243, 250] : [110, 124, 152];
          color = mezclar(iluminar(roca, paleta, miraAlSol ? 1.05 : 0.8), paleta.horizonte, 0.34);
          capa = CAPAS.cordilleraLejana;
        } else {
          const nube = nubes.find((nube) => FORMA_DE_LAS_NUBES.some(([centroX, centroY, radioX, radioY]) => {
            const dx = (x - nube.x - centroX * nube.tamano) / (radioX * nube.tamano);
            const dy = (y - nube.y - centroY * nube.tamano) / (radioY * nube.tamano);
            return dx * dx + dy * dy <= 1 && y <= nube.y + 0.3 * nube.tamano;
          }));
          if (nube) {
            // Más oscura abajo, como las nubes de verdad; las lejanas se pierden en el cielo.
            const sombra = 0.82 + 0.18 * limitar((nube.y - y) / nube.tamano + 0.5, 0, 1);
            color = mezclar(iluminar([255, 255, 255], paleta, sombra * 1.04), colorDelCieloEn(v, x, y), nube.lejania * 0.6);
            capa = CAPAS.nube;
          } else if (alturaDelSol > -0.2 && Math.hypot(x - solX, y - solY) < radioDelSol) {
            color = colorDelSol;
            capa = CAPAS.astro;
          } else if (alturaDeLaLuna > -0.2 && Math.hypot(x - lunaX, y - lunaY) < radioDeLaLuna) {
            // Luna llena, con algunos cráteres un poco más oscuros.
            color = azarDeLaCelda(columna, fila) < 0.22 ? mezclar(COLOR_DE_LA_LUNA, [150, 155, 175], 0.5) : COLOR_DE_LA_LUNA;
            colorDetras = colorDelCieloEn(v, x, y);
            capa = CAPAS.astro;
          } else {
            color = colorDelCieloEn(v, x, y);
            const estrella = azarDeLaCelda(columna, fila);
            if (cuantoEsDeNoche > 0 && estrella < 0.03 && v < 0.72) {
              const brillo = cuantoEsDeNoche * (0.55 + 0.45 * Math.sin(segundos * 2.4 + estrella * 900));
              colorDetras = color;
              color = mezclar(color, [255, 255, 245], brillo);
              capa = CAPAS.estrella;
            }
          }
        }

        // El fondo de la celda (más oscuro que el punto) va en una imagen chica que se estira.
        const indice = (fila * columnas + columna) * 4;
        const detras = colorDetras ?? color;
        pixeles[indice] = detras[0] * capa.fondo;
        pixeles[indice + 1] = detras[1] * capa.fondo;
        pixeles[indice + 2] = detras[2] * capa.fondo;
        pixeles[indice + 3] = 255;
        const colorDelPunto = `rgb(${color[0] | 0},${color[1] | 0},${color[2] | 0})`;
        // Los puntos se dibujan después del fondo: se guardan en un camino y se pintan juntos al cambiar de color.
        puntosPendientes.push(x, y, capa.radio * lado, colorDelPunto);
      }
    }
    contextoDelFondo.putImageData(pixelesDelFondo, 0, 0);
    contexto.imageSmoothingEnabled = false;
    contexto.drawImage(fondo, origenX, origenY, columnas * lado, filas * lado);
    pintarPuntosPendientes();

    // El agujero del montículo, liso y del ancho de la boca del túnel que sigue abajo.
    const altoDelMonticulo = Math.min(84, alto * 0.11);
    const centroX = ancho / 2;
    contexto.fillStyle = COLOR_DEL_AGUJERO;
    contexto.beginPath();
    contexto.moveTo(centroX - 26, alto - altoDelMonticulo * 0.8);
    contexto.quadraticCurveTo(centroX, alto - altoDelMonticulo * 0.98, centroX + 26, alto - altoDelMonticulo * 0.8);
    contexto.lineTo(centroX + 42, alto);
    contexto.lineTo(centroX - 42, alto);
    contexto.closePath();
    contexto.fill();

    // Luminosidad del cielo detrás del título (a un tercio del alto).
    const cieloDelTitulo = colorDelCieloEn(0.35, ancho / 2, alto * 0.35);
    return (0.2126 * cieloDelTitulo[0] + 0.7152 * cieloDelTitulo[1] + 0.0722 * cieloDelTitulo[2]) / 255;
  };

  // Puntos por pintar: x, y, radio y color, de corrido; se pintan en un solo camino por cada color seguido.
  const puntosPendientes: (number | string)[] = [];
  const pintarPuntosPendientes = () => {
    let colorDelCamino = '';
    contexto.beginPath();
    for (let i = 0; i < puntosPendientes.length; i += 4) {
      const color = puntosPendientes[i + 3] as string;
      if (color !== colorDelCamino) {
        if (colorDelCamino) contexto.fill();
        contexto.fillStyle = color;
        contexto.beginPath();
        colorDelCamino = color;
      }
      const x = puntosPendientes[i] as number, y = puntosPendientes[i + 1] as number, radio = puntosPendientes[i + 2] as number;
      contexto.moveTo(x + radio, y);
      contexto.arc(x, y, radio, 0, Math.PI * 2);
    }
    if (colorDelCamino) contexto.fill();
    puntosPendientes.length = 0;
  };

  redimensionar();
  return { redimensionar, dibujar };
}

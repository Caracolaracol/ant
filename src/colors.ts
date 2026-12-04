// Colores de la app. Todo lo que se ve (ventana principal, Ajustes y el editor) usa las variables
// CSS de `App.css`; aquí están sus nombres, los temas listos para elegir y la función que aplica
// los colores elegidos en los ajustes sobre esas variables. Se llama desde `main.tsx` al abrir la
// app y cada vez que cambian los ajustes.
//
// También está la lógica del fondo propio (la rueda de colores de Ajustes → Apariencia,
// `ColorWheel.tsx`): pasar un color de la rueda a `#rrggbb` y de vuelta, el degradado de la
// ventana y la paleta que acompaña a un fondo nuevo, con el texto, el acento y lo demás ajustados
// para que se lean bien sobre él (contraste según WCAG).

import type { ColorDeLaRueda, FondoPropio } from "./settings";

/** Variables de color que se pueden cambiar (sus nombres visibles están en `language.tsx`). */
export const VARIABLES_DE_COLOR = [
  "fondo",
  "fondo-bajo",
  "texto",
  "tenue",
  "titulo",
  "acento",
  "codigo",
  "seleccion",
  "coincidencia",
] as const;

export type ColoresPorVariable = Record<string, string>;

/**
 * Temas listos: cada uno define todas las variables. El primero, «Ant» (amarillo de la hormiga
 * sobre oscuro, como el icono), es el de por defecto: el de `App.css`. Sus nombres visibles están en `language.tsx` (`nombresTemas`).
 */
export const TEMAS: { id: string; colores: ColoresPorVariable }[] = [
  {
    id: "hormiga",
    colores: { fondo: "#1d1d20", "fondo-bajo": "#141415", texto: "#e6e6dc", tenue: "#7d7d70", titulo: "#ffffff", acento: "#e5ea15", codigo: "#c9d48a", seleccion: "#3d3e26", coincidencia: "#33341f" },
  },
  {
    id: "oscuro",
    colores: { fondo: "#1d1d20", "fondo-bajo": "#161617", texto: "#e8e8e6", tenue: "#7a7a78", titulo: "#ffffff", acento: "#f9a26c", codigo: "#a9c7f9", seleccion: "#3a3f5c", coincidencia: "#33384d" },
  },
  {
    id: "noche",
    colores: { fondo: "#15192b", "fondo-bajo": "#10131f", texto: "#d6dbf0", tenue: "#6b7290", titulo: "#ffffff", acento: "#7aa2f7", codigo: "#9ece6a", seleccion: "#2e3657", coincidencia: "#262c47" },
  },
  {
    id: "papel",
    colores: { fondo: "#f6f3ec", "fondo-bajo": "#ebe7dd", texto: "#2b2a27", tenue: "#8c877b", titulo: "#000000", acento: "#c4581f", codigo: "#2f5fa8", seleccion: "#d3d9ec", coincidencia: "#e1e5f1" },
  },
  {
    id: "sepia",
    colores: { fondo: "#f1e7d0", "fondo-bajo": "#e6d9bc", texto: "#433422", tenue: "#9a8566", titulo: "#2a1e10", acento: "#b5532a", codigo: "#5a6e2e", seleccion: "#d9c79f", coincidencia: "#e3d5b3" },
  },
];

/** Colores por defecto (los del tema «Ant»), para mostrar el valor actual de lo que no se cambió. */
export const COLORES_POR_DEFECTO: ColoresPorVariable = TEMAS[0].colores;

/**
 * Pone los colores guardados en las variables CSS de la ventana. Las variables que no vienen en
 * `colores` vuelven a su valor de `App.css`. Con un fondo propio de varios colores, el fondo de la
 * ventana (`--fondo-de-la-ventana`) es su degradado. También avisa al sistema si el fondo es claro
 * u oscuro (`color-scheme`), para que las barras de scroll y los controles nativos combinen.
 */
export function aplicarColores(coloresElegidos: ColoresPorVariable, fondoPropio: FondoPropio | null = null) {
  const estiloDelDocumento = document.documentElement.style;
  for (const nombreDeLaVariable of VARIABLES_DE_COLOR) {
    const colorElegido = coloresElegidos[nombreDeLaVariable];
    if (colorElegido) estiloDelDocumento.setProperty(`--${nombreDeLaVariable}`, colorElegido);
    else estiloDelDocumento.removeProperty(`--${nombreDeLaVariable}`);
  }
  const degradado = fondoPropio && fondoPropio.colores.length > 1 ? degradadoDelFondo(fondoPropio) : null;
  if (degradado) estiloDelDocumento.setProperty("--fondo-de-la-ventana", degradado);
  else estiloDelDocumento.removeProperty("--fondo-de-la-ventana");
  estiloDelDocumento.colorScheme = esColorClaro(coloresElegidos.fondo ?? COLORES_POR_DEFECTO.fondo) ? "light" : "dark";
}

/** Indica si un color `#rrggbb` es claro (luminancia percibida sobre la mitad). */
export function esColorClaro(colorHexadecimal: string): boolean {
  const valorNumerico = parseInt(colorHexadecimal.replace("#", "").slice(0, 6), 16);
  if (Number.isNaN(valorNumerico)) return false;
  const [rojo, verde, azul] = [(valorNumerico >> 16) & 255, (valorNumerico >> 8) & 255, valorNumerico & 255];
  return 0.299 * rojo + 0.587 * verde + 0.114 * azul > 140;
}

// ——— Fondo propio: la rueda de colores ———

type ColorRgb = [number, number, number];

/** `#rrggbb` → `[rojo, verde, azul]` (0–255). Un valor que no se entiende da negro. */
function rgbDe(colorHexadecimal: string): ColorRgb {
  const valorNumerico = parseInt(colorHexadecimal.replace("#", "").slice(0, 6), 16);
  if (Number.isNaN(valorNumerico)) return [0, 0, 0];
  return [(valorNumerico >> 16) & 255, (valorNumerico >> 8) & 255, valorNumerico & 255];
}

/** `[rojo, verde, azul]` → `#rrggbb`. */
function hexadecimalDe([rojo, verde, azul]: ColorRgb): string {
  const enDosCifras = (canal: number) => Math.round(Math.min(255, Math.max(0, canal))).toString(16).padStart(2, "0");
  return `#${enDosCifras(rojo)}${enDosCifras(verde)}${enDosCifras(azul)}`;
}

/** Mezcla dos colores: `proporcion` 0 es `desde`, 1 es `hasta`. */
export function mezclarColores(desde: string, hasta: string, proporcion: number): string {
  const [colorDesde, colorHasta] = [rgbDe(desde), rgbDe(hasta)];
  return hexadecimalDe(colorDesde.map((canal, i) => canal + (colorHasta[i] - canal) * proporcion) as ColorRgb);
}

/** El color puro de un matiz (en grados), con saturación y brillo al máximo. */
function colorPuroDelMatiz(matiz: number): ColorRgb {
  const sector = (((matiz % 360) + 360) % 360) / 60;
  const subida = sector - Math.floor(sector);
  const canales: ColorRgb[] = [[1, subida, 0], [1 - subida, 1, 0], [0, 1, subida], [0, 1 - subida, 1], [subida, 0, 1], [1, 0, 1 - subida]];
  return canales[Math.floor(sector) % 6].map((canal) => canal * 255) as ColorRgb;
}

/**
 * El color `#rrggbb` de un punto de la rueda: el matiz y la saturación dan el color (del blanco del
 * centro al color puro del borde) y la luz lo oscurece hasta el negro o lo aclara hasta el blanco.
 */
export function hexadecimalDeLaRueda({ matiz, saturacion, luz }: ColorDeLaRueda): string {
  const colorDeLaRueda = hexadecimalDe(colorPuroDelMatiz(matiz).map((canal) => 255 + (canal - 255) * saturacion) as ColorRgb);
  return luz <= 0.5 ? mezclarColores("#000000", colorDeLaRueda, luz * 2) : mezclarColores(colorDeLaRueda, "#ffffff", (luz - 0.5) * 2);
}

/** El punto de la rueda de un color `#rrggbb` (del lado oscuro de la luz: así se llega a todos). */
export function colorDeLaRuedaDe(colorHexadecimal: string): ColorDeLaRueda {
  const [rojo, verde, azul] = rgbDe(colorHexadecimal).map((canal) => canal / 255);
  const maximo = Math.max(rojo, verde, azul), minimo = Math.min(rojo, verde, azul), diferencia = maximo - minimo;
  let matiz = 0;
  if (diferencia > 0) {
    if (maximo === rojo) matiz = 60 * (((verde - azul) / diferencia) % 6);
    else if (maximo === verde) matiz = 60 * ((azul - rojo) / diferencia + 2);
    else matiz = 60 * ((rojo - verde) / diferencia + 4);
  }
  return { matiz: (matiz + 360) % 360, saturacion: maximo === 0 ? 0 : diferencia / maximo, luz: maximo / 2 };
}

/** Los colores `#rrggbb` de un fondo propio, en orden. */
export const coloresDelFondo = (fondoPropio: FondoPropio) => fondoPropio.colores.map(hexadecimalDeLaRueda);

/** El fondo de la ventana con varios colores: un degradado lineal en la dirección elegida. */
export const degradadoDelFondo = (fondoPropio: FondoPropio) =>
  `linear-gradient(${Math.round(fondoPropio.direccion)}deg, ${coloresDelFondo(fondoPropio).join(", ")})`;

/** Luminancia relativa de un color, según WCAG (0 negro, 1 blanco). */
function luminanciaDe(colorHexadecimal: string): number {
  const [rojo, verde, azul] = rgbDe(colorHexadecimal).map((canal) => {
    const lineal = canal / 255;
    return lineal <= 0.04045 ? lineal / 12.92 : ((lineal + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rojo + 0.7152 * verde + 0.0722 * azul;
}

/** Contraste entre dos colores, según WCAG: de 1 (iguales) a 21 (negro y blanco). */
export function contrasteEntre(colorA: string, colorB: string): number {
  const [masClara, masOscura] = [luminanciaDe(colorA), luminanciaDe(colorB)].sort((a, b) => b - a);
  return (masClara + 0.05) / (masOscura + 0.05);
}

/** El peor contraste de un color contra todos los del fondo (en un degradado se lee sobre todos). */
const peorContraste = (color: string, coloresDelFondo: string[]) => Math.min(...coloresDelFondo.map((fondo) => contrasteEntre(color, fondo)));

/**
 * Lleva un color hacia el blanco o el negro (lo que más contraste dé con el fondo) hasta que se
 * lea sobre todos los colores del fondo con al menos `contrasteMinimo`. Si ya se lee, no lo toca.
 */
export function colorQueSeLee(color: string, coloresDelFondo: string[], contrasteMinimo: number): string {
  if (peorContraste(color, coloresDelFondo) >= contrasteMinimo) return color;
  const haciaDonde = peorContraste("#ffffff", coloresDelFondo) >= peorContraste("#000000", coloresDelFondo) ? "#ffffff" : "#000000";
  for (let paso = 1; paso <= 20; paso++) {
    const colorAjustado = mezclarColores(color, haciaDonde, paso / 20);
    if (peorContraste(colorAjustado, coloresDelFondo) >= contrasteMinimo) return colorAjustado;
  }
  return haciaDonde;
}

/**
 * La paleta que acompaña a un fondo propio: el fondo (su primer color, para lo que va en un solo
 * color, como las ventanitas; el promedio de colores opuestos sería un café opaco), el de la barra
 * de estado y los menús, y el texto, lo
 * tenue y el título del color que más se lee sobre él, con un tinte del fondo. El acento y el
 * código siguen siendo los de ahora (`coloresDeAhora`), corregidos solo si no se leen.
 */
export function paletaParaElFondo(fondoPropio: FondoPropio, coloresDeAhora: ColoresPorVariable): ColoresPorVariable {
  const colores = coloresDelFondo(fondoPropio);
  const fondo = colores[0];
  const elTextoEsClaro = peorContraste("#ffffff", colores) >= peorContraste("#000000", colores);
  const extremo = elTextoEsClaro ? "#ffffff" : "#000000";
  const texto = colorQueSeLee(mezclarColores(extremo, fondo, 0.12), colores, 7);
  const actual = (nombreDeLaVariable: string) => coloresDeAhora[nombreDeLaVariable] ?? COLORES_POR_DEFECTO[nombreDeLaVariable];
  const acento = colorQueSeLee(actual("acento"), colores, 3);
  return {
    fondo,
    "fondo-bajo": mezclarColores(fondo, "#000000", elTextoEsClaro ? 0.3 : 0.07),
    texto,
    tenue: colorQueSeLee(mezclarColores(texto, fondo, 0.45), colores, 3),
    titulo: extremo,
    acento,
    // El código, como el acento, con 3:1: más le haría perder su color sobre fondos de tono medio.
    codigo: colorQueSeLee(actual("codigo"), colores, 3),
    seleccion: mezclarColores(fondo, acento, 0.28),
    coincidencia: mezclarColores(fondo, acento, 0.16),
  };
}

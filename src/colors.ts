// Colores de la app. Todo lo que se ve (ventana principal, Ajustes y el editor) usa las variables
// CSS de `App.css`; aquí están sus nombres, los temas listos para elegir y la función que aplica
// los colores elegidos en los ajustes sobre esas variables. Se llama desde `main.tsx` al abrir la
// app y cada vez que cambian los ajustes.
//
// También está la lógica del fondo propio (la rueda de colores de Ajustes → Apariencia,
// `ColorWheel.tsx`): pasar un color de la rueda a `#rrggbb` y de vuelta, el degradado de la
// ventana y la paleta que acompaña a un fondo nuevo, con el texto, el acento y lo demás ajustados
// para que se lean bien sobre él (contraste según WCAG).

import type { WheelColor, CustomBackground } from "./settings";

/** Variables de color que se pueden cambiar (sus nombres visibles están en `language.tsx`). */
export const COLOR_VARIABLES = [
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

export type ColorsByVariable = Record<string, string>;

/**
 * La variable CSS de cada color. Los colores se guardan con su nombre de siempre (en español, en
 * `colores_elegidos` y en los temas) y en la ventana van en variables con nombre en inglés.
 */
export const CSS_VARIABLE_OF_COLOR: Record<(typeof COLOR_VARIABLES)[number], string> = {
  fondo: "--background",
  "fondo-bajo": "--bar-background",
  texto: "--text",
  tenue: "--dim",
  titulo: "--heading",
  acento: "--accent",
  codigo: "--code",
  seleccion: "--selection",
  coincidencia: "--match",
};

/**
 * Temas listos: cada uno define todas las variables. El primero, «Ant» (amarillo de la hormiga
 * sobre oscuro, como el icono), es el de por defecto: el de `App.css`. Sus nombres visibles están en `language.tsx` (`nombresTemas`).
 */
export const THEMES: { id: string; colors: ColorsByVariable }[] = [
  {
    id: "hormiga",
    colors: { fondo: "#1d1d20", "fondo-bajo": "#141415", texto: "#e6e6dc", tenue: "#7d7d70", titulo: "#ffffff", acento: "#e5ea15", codigo: "#c9d48a", seleccion: "#3d3e26", coincidencia: "#33341f" },
  },
  {
    id: "oscuro",
    colors: { fondo: "#1d1d20", "fondo-bajo": "#161617", texto: "#e8e8e6", tenue: "#7a7a78", titulo: "#ffffff", acento: "#f9a26c", codigo: "#a9c7f9", seleccion: "#3a3f5c", coincidencia: "#33384d" },
  },
  {
    id: "noche",
    colors: { fondo: "#15192b", "fondo-bajo": "#10131f", texto: "#d6dbf0", tenue: "#6b7290", titulo: "#ffffff", acento: "#7aa2f7", codigo: "#9ece6a", seleccion: "#2e3657", coincidencia: "#262c47" },
  },
  {
    id: "papel",
    colors: { fondo: "#f6f3ec", "fondo-bajo": "#ebe7dd", texto: "#2b2a27", tenue: "#8c877b", titulo: "#000000", acento: "#c4581f", codigo: "#2f5fa8", seleccion: "#d3d9ec", coincidencia: "#e1e5f1" },
  },
  {
    id: "sepia",
    colors: { fondo: "#f1e7d0", "fondo-bajo": "#e6d9bc", texto: "#433422", tenue: "#9a8566", titulo: "#2a1e10", acento: "#b5532a", codigo: "#5a6e2e", seleccion: "#d9c79f", coincidencia: "#e3d5b3" },
  },
];

/** Colores por defecto (los del tema «Ant»), para mostrar el valor actual de lo que no se cambió. */
export const DEFAULT_COLORS: ColorsByVariable = THEMES[0].colors;

/**
 * Pone los colores guardados en las variables CSS de la ventana. Las variables que no vienen en
 * `colores` vuelven a su valor de `App.css`. Con un fondo propio de varios colores, el fondo de la
 * ventana (`--window-background`) es su degradado. También avisa al sistema si el fondo es claro
 * u oscuro (`color-scheme`), para que las barras de scroll y los controles nativos combinen.
 */
export function applyColors(chosenColors: ColorsByVariable, customBackground: CustomBackground | null = null) {
  const documentStyle = document.documentElement.style;
  for (const variableName of COLOR_VARIABLES) {
    const chosenColor = chosenColors[variableName];
    if (chosenColor) documentStyle.setProperty(CSS_VARIABLE_OF_COLOR[variableName], chosenColor);
    else documentStyle.removeProperty(CSS_VARIABLE_OF_COLOR[variableName]);
  }
  const gradient = customBackground && customBackground.colores.length > 1 ? backgroundGradient(customBackground) : null;
  if (gradient) documentStyle.setProperty("--window-background", gradient);
  else documentStyle.removeProperty("--window-background");
  documentStyle.colorScheme = isLightColor(chosenColors.fondo ?? DEFAULT_COLORS.fondo) ? "light" : "dark";
}

/** Indica si un color `#rrggbb` es claro (luminancia percibida sobre la mitad). */
export function isLightColor(hexColor: string): boolean {
  const numericValue = parseInt(hexColor.replace("#", "").slice(0, 6), 16);
  if (Number.isNaN(numericValue)) return false;
  const [red, green, blue] = [(numericValue >> 16) & 255, (numericValue >> 8) & 255, numericValue & 255];
  return 0.299 * red + 0.587 * green + 0.114 * blue > 140;
}

// ——— Fondo propio: la rueda de colores ———

type ColorRgb = [number, number, number];

/** `#rrggbb` → `[rojo, verde, azul]` (0–255). Un valor que no se entiende da negro. */
function rgbDe(hexColor: string): ColorRgb {
  const numericValue = parseInt(hexColor.replace("#", "").slice(0, 6), 16);
  if (Number.isNaN(numericValue)) return [0, 0, 0];
  return [(numericValue >> 16) & 255, (numericValue >> 8) & 255, numericValue & 255];
}

/** `[rojo, verde, azul]` → `#rrggbb`. */
function hexOf([red, green, blue]: ColorRgb): string {
  const twoDigits = (canal: number) => Math.round(Math.min(255, Math.max(0, canal))).toString(16).padStart(2, "0");
  return `#${twoDigits(red)}${twoDigits(green)}${twoDigits(blue)}`;
}

/** Mezcla dos colores: `proporcion` 0 es `desde`, 1 es `hasta`. */
export function mixColors(from: string, to: string, ratio: number): string {
  const [colorFrom, targetColor] = [rgbDe(from), rgbDe(to)];
  return hexOf(colorFrom.map((canal, i) => canal + (targetColor[i] - canal) * ratio) as ColorRgb);
}

/** El color puro de un matiz (en grados), con saturación y brillo al máximo. */
function pureHueColor(hue: number): ColorRgb {
  const sector = (((hue % 360) + 360) % 360) / 60;
  const rise = sector - Math.floor(sector);
  const channels: ColorRgb[] = [[1, rise, 0], [1 - rise, 1, 0], [0, 1, rise], [0, 1 - rise, 1], [rise, 0, 1], [1, 0, 1 - rise]];
  return channels[Math.floor(sector) % 6].map((canal) => canal * 255) as ColorRgb;
}

/**
 * El color `#rrggbb` de un punto de la rueda: el matiz y la saturación dan el color (del blanco del
 * centro al color puro del borde) y la luz lo oscurece hasta el negro o lo aclara hasta el blanco.
 */
export function wheelHex({ matiz: hue, saturacion: saturation, luz: lightness }: WheelColor): string {
  const wheelColor = hexOf(pureHueColor(hue).map((channel) => 255 + (channel - 255) * saturation) as ColorRgb);
  return lightness <= 0.5 ? mixColors("#000000", wheelColor, lightness * 2) : mixColors(wheelColor, "#ffffff", (lightness - 0.5) * 2);
}

/** El punto de la rueda de un color `#rrggbb` (del lado oscuro de la luz: así se llega a todos). */
export function wheelColorOf(hexColor: string): WheelColor {
  const [red, green, blue] = rgbDe(hexColor).map((canal) => canal / 255);
  const max = Math.max(red, green, blue), min = Math.min(red, green, blue), difference = max - min;
  let hue = 0;
  if (difference > 0) {
    if (max === red) hue = 60 * (((green - blue) / difference) % 6);
    else if (max === green) hue = 60 * ((blue - red) / difference + 2);
    else hue = 60 * ((red - green) / difference + 4);
  }
  return { matiz: (hue + 360) % 360, saturacion: max === 0 ? 0 : difference / max, luz: max / 2 };
}

/** Los colores `#rrggbb` de un fondo propio, en orden. */
export const backgroundColors = (customBackground: CustomBackground) => customBackground.colores.map(wheelHex);

/** El fondo de la ventana con varios colores: un degradado lineal en la dirección elegida. */
export const backgroundGradient = (customBackground: CustomBackground) =>
  `linear-gradient(${Math.round(customBackground.direccion)}deg, ${backgroundColors(customBackground).join(", ")})`;

/** Luminancia relativa de un color, según WCAG (0 negro, 1 blanco). */
function luminanceOf(hexColor: string): number {
  const [red, green, blue] = rgbDe(hexColor).map((canal) => {
    const lineal = canal / 255;
    return lineal <= 0.04045 ? lineal / 12.92 : ((lineal + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Contraste entre dos colores, según WCAG: de 1 (iguales) a 21 (negro y blanco). */
export function contrastBetween(colorA: string, colorB: string): number {
  const [lighter, darker] = [luminanceOf(colorA), luminanceOf(colorB)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

/** El peor contraste de un color contra todos los del fondo (en un degradado se lee sobre todos). */
const worstContrast = (color: string, colorsBehind: string[]) => Math.min(...colorsBehind.map((background) => contrastBetween(color, background)));

/**
 * Lleva un color hacia el blanco o el negro (lo que más contraste dé con el fondo) hasta que se
 * lea sobre todos los colores del fondo con al menos `contrasteMinimo`. Si ya se lee, no lo toca.
 */
export function readableColor(color: string, colorsBehind: string[], minimumContrast: number): string {
  if (worstContrast(color, colorsBehind) >= minimumContrast) return color;
  const towards = worstContrast("#ffffff", colorsBehind) >= worstContrast("#000000", colorsBehind) ? "#ffffff" : "#000000";
  for (let step = 1; step <= 20; step++) {
    const adjustedColor = mixColors(color, towards, step / 20);
    if (worstContrast(adjustedColor, colorsBehind) >= minimumContrast) return adjustedColor;
  }
  return towards;
}

/**
 * La paleta que acompaña a un fondo propio: el fondo (su primer color, para lo que va en un solo
 * color, como las ventanitas; el promedio de colores opuestos sería un café opaco), el de la barra
 * de estado y los menús, y el texto, lo
 * tenue y el título del color que más se lee sobre él, con un tinte del fondo. El acento y el
 * código siguen siendo los de ahora (`coloresDeAhora`), corregidos solo si no se leen.
 */
export function paletteForBackground(customBackground: CustomBackground, currentColors: ColorsByVariable): ColorsByVariable {
  const colors = backgroundColors(customBackground);
  const background = colors[0];
  const isTextLight = worstContrast("#ffffff", colors) >= worstContrast("#000000", colors);
  const extreme = isTextLight ? "#ffffff" : "#000000";
  const text = readableColor(mixColors(extreme, background, 0.12), colors, 7);
  const current = (variableName: string) => currentColors[variableName] ?? DEFAULT_COLORS[variableName];
  const acento = readableColor(current("acento"), colors, 3);
  return {
    fondo: background,
    "fondo-bajo": mixColors(background, "#000000", isTextLight ? 0.3 : 0.07),
    texto: text,
    tenue: readableColor(mixColors(text, background, 0.45), colors, 3),
    titulo: extreme,
    acento,
    // El código, como el acento, con 3:1: más le haría perder su color sobre fondos de tono medio.
    codigo: readableColor(current("codigo"), colors, 3),
    seleccion: mixColors(background, acento, 0.28),
    coincidencia: mixColors(background, acento, 0.16),
  };
}

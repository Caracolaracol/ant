// The app's colors. Everything visible (main window, Settings and the editor) uses the CSS
// variables in `App.css`; here are their names, the ready-made themes to pick from and the
// function that applies the colors chosen in the settings to those variables. It's called from
// `main.tsx` when the app opens and every time the settings change.
//
// Also here is the logic of the custom background (the color wheel in Settings → Appearance,
// `ColorWheel.tsx`): turning a wheel color into `#rrggbb` and back, the window gradient and the
// palette that goes with a new background, with the text, the accent and the rest adjusted to
// read well on it (contrast per WCAG).

import type { WheelColor, CustomBackground } from "./settings";

/** Color variables that can be changed (their visible names are in `language.tsx`). */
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
 * The CSS variable of each color. Colors are saved with their usual name (in Spanish, in
 * `colores_elegidos` and in the themes) and in the window they go in variables with English names.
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
 * Ready-made themes: each one defines all the variables. The first, «Ant» (the ant's yellow on
 * dark, like the icon), is the default: the one in `App.css`. Their visible names are in `language.tsx` (`themeNames`).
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

/** Default colors (the «Ant» theme's), to show the current value of what wasn't changed. */
export const DEFAULT_COLORS: ColorsByVariable = THEMES[0].colors;

/**
 * Puts the saved colors in the window's CSS variables. Variables not present in `colores` go back
 * to their value in `App.css`. With a custom background of several colors, the window background
 * (`--window-background`) is its gradient. It also tells the system whether the background is
 * light or dark (`color-scheme`), so scrollbars and native controls match.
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

/** Whether a `#rrggbb` color is light (perceived luminance above half). */
export function isLightColor(hexColor: string): boolean {
  const numericValue = parseInt(hexColor.replace("#", "").slice(0, 6), 16);
  if (Number.isNaN(numericValue)) return false;
  const [red, green, blue] = [(numericValue >> 16) & 255, (numericValue >> 8) & 255, numericValue & 255];
  return 0.299 * red + 0.587 * green + 0.114 * blue > 140;
}

// ——— Custom background: the color wheel ———

type ColorRgb = [number, number, number];

/** `#rrggbb` → `[red, green, blue]` (0–255). A value that can't be read gives black. */
function rgbOf(hexColor: string): ColorRgb {
  const numericValue = parseInt(hexColor.replace("#", "").slice(0, 6), 16);
  if (Number.isNaN(numericValue)) return [0, 0, 0];
  return [(numericValue >> 16) & 255, (numericValue >> 8) & 255, numericValue & 255];
}

/** `[red, green, blue]` → `#rrggbb`. */
function hexOf([red, green, blue]: ColorRgb): string {
  const twoDigits = (canal: number) => Math.round(Math.min(255, Math.max(0, canal))).toString(16).padStart(2, "0");
  return `#${twoDigits(red)}${twoDigits(green)}${twoDigits(blue)}`;
}

/** Mixes two colors: `ratio` 0 is `from`, 1 is `to`. */
export function mixColors(from: string, to: string, ratio: number): string {
  const [colorFrom, targetColor] = [rgbOf(from), rgbOf(to)];
  return hexOf(colorFrom.map((canal, i) => canal + (targetColor[i] - canal) * ratio) as ColorRgb);
}

/** The pure color of a hue (in degrees), with saturation and brightness at the maximum. */
function pureHueColor(hue: number): ColorRgb {
  const sector = (((hue % 360) + 360) % 360) / 60;
  const rise = sector - Math.floor(sector);
  const channels: ColorRgb[] = [[1, rise, 0], [1 - rise, 1, 0], [0, 1, rise], [0, 1 - rise, 1], [rise, 0, 1], [1, 0, 1 - rise]];
  return channels[Math.floor(sector) % 6].map((canal) => canal * 255) as ColorRgb;
}

/**
 * The `#rrggbb` color of a point on the wheel: hue and saturation give the color (from the white
 * of the center to the pure color at the edge) and lightness darkens it to black or lightens it to white.
 */
export function wheelHex({ matiz: hue, saturacion: saturation, luz: lightness }: WheelColor): string {
  const wheelColor = hexOf(pureHueColor(hue).map((channel) => 255 + (channel - 255) * saturation) as ColorRgb);
  return lightness <= 0.5 ? mixColors("#000000", wheelColor, lightness * 2) : mixColors(wheelColor, "#ffffff", (lightness - 0.5) * 2);
}

/** The wheel point of a `#rrggbb` color (on the dark side of lightness: that way all are reachable). */
export function wheelColorOf(hexColor: string): WheelColor {
  const [red, green, blue] = rgbOf(hexColor).map((canal) => canal / 255);
  const max = Math.max(red, green, blue), min = Math.min(red, green, blue), difference = max - min;
  let hue = 0;
  if (difference > 0) {
    if (max === red) hue = 60 * (((green - blue) / difference) % 6);
    else if (max === green) hue = 60 * ((blue - red) / difference + 2);
    else hue = 60 * ((red - green) / difference + 4);
  }
  return { matiz: (hue + 360) % 360, saturacion: max === 0 ? 0 : difference / max, luz: max / 2 };
}

/** The `#rrggbb` colors of a custom background, in order. */
export const backgroundColors = (customBackground: CustomBackground) => customBackground.colores.map(wheelHex);

/** The window background with several colors: a linear gradient in the chosen direction. */
export const backgroundGradient = (customBackground: CustomBackground) =>
  `linear-gradient(${Math.round(customBackground.direccion)}deg, ${backgroundColors(customBackground).join(", ")})`;

/** Relative luminance of a color, per WCAG (0 black, 1 white). */
function luminanceOf(hexColor: string): number {
  const [red, green, blue] = rgbOf(hexColor).map((canal) => {
    const lineal = canal / 255;
    return lineal <= 0.04045 ? lineal / 12.92 : ((lineal + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Contrast between two colors, per WCAG: from 1 (equal) to 21 (black and white). */
export function contrastBetween(colorA: string, colorB: string): number {
  const [lighter, darker] = [luminanceOf(colorA), luminanceOf(colorB)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

/** The worst contrast of a color against all the background's (on a gradient it's read over all of them). */
const worstContrast = (color: string, colorsBehind: string[]) => Math.min(...colorsBehind.map((background) => contrastBetween(color, background)));

/**
 * Moves a color towards white or black (whichever contrasts more with the background) until it
 * reads over all the background colors with at least `minimumContrast`. If it already reads, it's left alone.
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
 * The palette that goes with a custom background: the background (its first color, for what goes
 * in a single color, like dialogs; the average of opposite colors would be a dull brown), the one
 * for the status bar and menus, and the text, the dim text and the heading in whichever color
 * reads best on it, with a tint of the background. The accent and the code stay the current ones
 * (`currentColors`), corrected only if they don't read.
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
    // Code, like the accent, at 3:1: more would make it lose its color on mid-tone backgrounds.
    codigo: readableColor(current("codigo"), colors, 3),
    seleccion: mixColors(background, acento, 0.28),
    coincidencia: mixColors(background, acento, 0.16),
  };
}

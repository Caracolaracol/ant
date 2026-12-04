// Apariencia de la app (Ajustes → Apariencia): los colores, el fondo y la tipografía, juntos.
// Puede ser una para todo el hormiguero (en `ajustes.json`, de este computador) o, con
// «Cada cámara con su apariencia» (`Ajustes.apariencia_por_camara`), una propia de cada cámara
// (`apariencia` de sus datos en `.ant/`, que viaja con las notas); la cámara que no tiene una
// usa la del hormiguero. `App` aplica la que se ve (`aparienciaQueSeVe` → `aplicarApariencia`).
//
// El fondo es de un color (los colores `fondo` y `fondo-bajo`, elegidos con selectores simples) o
// un degradado (`fondo_propio`: la rueda, hasta tres colores). Nunca los dos: con degradado, las
// barras salen de su primer color. Los colores del texto siguen al fondo para que se lean
// (`paletaParaElFondo`), salvo los que el usuario fijó a mano (`colores_fijos`).
//
// La tipografía elige letra y tamaño para cada parte de la ventana; se aplica con variables CSS
// (`--fuente-del-editor`, `--tamano-de-la-barra`…) que leen `App.css`, `editor/tema.ts` y
// `editor/escritor.ts`. Sin elegir, cada parte usa lo de `App.css` (y el editor, la serif de
// «Letra de libro» si la cámara la tiene).

import type { Settings, CustomBackground } from "./settings";
import { DEFAULT_COLORS, THEMES, applyColors, wheelColorOf, backgroundGradient, paletteForBackground, type ColorsByVariable } from "./colors.ts";

/** Partes de la ventana con su propia letra y tamaño (sus nombres en `language.tsx`). */
export const TYPOGRAPHY_PARTS = ["editor", "titulos", "barra", "estado"] as const;
export type TypographyPart = (typeof TYPOGRAPHY_PARTS)[number];

/** Letra (`id` de `FUENTES`) y tamaño en píxeles de una parte; `null` es el de por defecto. */
export interface PartTypography {
  fuente: string | null;
  tamano: number | null;
}
export type AppTypography = Partial<Record<TypographyPart, PartTypography>>;

/** Letras que se ofrecen, todas del sistema (sin descargar nada). Sus nombres en `language.tsx`. */
export const FONTS: { id: string; css: string }[] = [
  { id: "mono", css: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace' },
  { id: "sans", css: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
  { id: "redondeada", css: 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif' },
  { id: "serif", css: 'ui-serif, "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif' },
  { id: "maquina", css: '"American Typewriter", "Courier New", Courier, monospace' },
];

/** Tamaños de cada parte cuando no se eligió otro (los de `App.css` y `editor/tema.ts`). */
export const DEFAULT_SIZES: Record<TypographyPart, number> = { editor: 15, titulos: 22, barra: 13, estado: 12 };
export const MIN_FONT_SIZE = 9;
export const MAX_FONT_SIZE = 40;

/** Variables CSS de la letra y el tamaño de cada parte. */
const VARIABLES_BY_PART: Record<TypographyPart, { fuente: string; tamano: string }> = {
  editor: { fuente: "--fuente-del-editor", tamano: "--tamano-del-editor" },
  titulos: { fuente: "--fuente-de-los-titulos", tamano: "--tamano-de-los-titulos" },
  barra: { fuente: "--fuente-de-la-barra", tamano: "--tamano-de-la-barra" },
  estado: { fuente: "--fuente-de-la-barra-de-estado", tamano: "--tamano-de-la-barra-de-estado" },
};

/** Colores que no son el fondo: siguen al fondo salvo que se fijen a mano. */
export const TEXT_VARIABLES = ["texto", "tenue", "titulo", "acento", "codigo", "seleccion", "coincidencia"] as const;

/** Todo lo que define cómo se ve la app. Igual en los ajustes y en los datos de una cámara. */
export interface Appearance {
  colores_elegidos: ColorsByVariable;
  /** El degradado (o un color de la rueda); `null` es un fondo de un color, el de `colores_elegidos`. */
  fondo_propio: CustomBackground | null;
  /** Colores del texto elegidos a mano, que no cambian con el fondo. */
  colores_fijos: string[];
  tipografia: AppTypography;
}

/** Completa una apariencia leída de un archivo (le pueden faltar campos). */
export const fullAppearance = (appearance: Partial<Appearance>): Appearance => ({
  colores_elegidos: appearance.colores_elegidos ?? {},
  fondo_propio: appearance.fondo_propio ?? null,
  colores_fijos: appearance.colores_fijos ?? [],
  tipografia: appearance.tipografia ?? {},
});

/** La apariencia de todo el hormiguero, la de los ajustes. */
export const settingsAppearance = (settings: Partial<Settings>): Appearance =>
  fullAppearance({ ...settings, tipografia: settings.tipografia ?? {} });

/** Los cambios de ajustes que guardan una apariencia como la de todo el hormiguero. */
export const settingsWithAppearance = (appearance: Appearance): Partial<Settings> => ({
  colores_elegidos: appearance.colores_elegidos,
  fondo_propio: appearance.fondo_propio,
  colores_fijos: appearance.colores_fijos,
  tipografia: appearance.tipografia,
});

/** La apariencia que se ve: la de la cámara abierta si tiene una (y se permite), si no la del hormiguero. */
export function visibleAppearance(settings: Partial<Settings>, chamberAppearance: Partial<Appearance> | null | undefined): Appearance {
  return settings.apariencia_por_camara && chamberAppearance ? fullAppearance(chamberAppearance) : settingsAppearance(settings);
}

/** El color de una variable en una apariencia: el elegido o el de por defecto. */
export const appearanceColor = (appearance: Appearance, variableName: string) =>
  appearance.colores_elegidos[variableName] ?? DEFAULT_COLORS[variableName];

/** Si el fondo es un degradado (o un color de la rueda) y no un color sólido. */
export const hasGradient = (appearance: Appearance) => appearance.fondo_propio !== null;

/** El fondo de la ventana como valor CSS: el degradado, o el color sólido. */
export const windowBackground = (appearance: Appearance) =>
  appearance.fondo_propio && appearance.fondo_propio.colores.length > 1 ? backgroundGradient(appearance.fondo_propio) : appearanceColor(appearance, "fondo");

/** Un fondo sólido visto como fondo de la rueda (de un color), para calcular su paleta. */
const singleColorBackground = (color: string): CustomBackground => ({ colores: [wheelColorOf(color)], direccion: 135 });

/** La paleta de un fondo sin los colores que el usuario fijó (esos se quedan como están). */
function paletteWithoutFixed(customBackground: CustomBackground, appearance: Appearance): ColorsByVariable {
  const palette = paletteForBackground(customBackground, appearance.colores_elegidos);
  for (const variableName of appearance.colores_fijos) delete palette[variableName];
  return palette;
}

/**
 * Fondo de un color: la ventana (`fondo`) y las barras (`fondo-bajo`). Si cambia la ventana, los
 * colores del texto que no se fijaron se recalculan para que se lean sobre ella.
 */
export function appearanceWithSolidBackground(appearance: Appearance, changes: { fondo?: string; "fondo-bajo"?: string }): Appearance {
  const palette = changes.fondo ? paletteWithoutFixed(singleColorBackground(changes.fondo), appearance) : {};
  delete palette.fondo;
  delete palette["fondo-bajo"];
  return {
    ...appearance,
    fondo_propio: null,
    colores_elegidos: { ...appearance.colores_elegidos, ...palette, ...changes },
  };
}

/** Fondo en degradado: las barras salen de su primer color y el texto que no se fijó lo sigue. */
export function appearanceWithGradient(appearance: Appearance, customBackground: CustomBackground): Appearance {
  const palette = paletteWithoutFixed(customBackground, appearance);
  const backgroundColor = paletteForBackground(customBackground, appearance.colores_elegidos);
  return {
    ...appearance,
    fondo_propio: customBackground,
    colores_elegidos: { ...appearance.colores_elegidos, ...palette, fondo: backgroundColor.fondo, "fondo-bajo": backgroundColor["fondo-bajo"] },
  };
}

/** El degradado con el que se empieza al pasar de un color a degradado: el fondo y otro, 45° de matiz más allá. */
export function startingGradient(appearance: Appearance): CustomBackground {
  const wheelColor = wheelColorOf(appearanceColor(appearance, "fondo"));
  // Un fondo gris (sin saturación) no cambiaría al girar el matiz: se le da un poco de color.
  const saturation = Math.max(wheelColor.saturacion, 0.35);
  return {
    colores: [{ ...wheelColor, saturacion: saturation }, { ...wheelColor, saturacion: saturation, matiz: (wheelColor.matiz + 45) % 360 }],
    direccion: 135,
  };
}

/** Un color del texto elegido a mano: queda fijo. */
export const appearanceWithFixedColor = (appearance: Appearance, variableName: string, color: string): Appearance => ({
  ...appearance,
  colores_elegidos: { ...appearance.colores_elegidos, [variableName]: color },
  colores_fijos: [...appearance.colores_fijos.filter((nombre) => nombre !== variableName), variableName],
});

/** Un color del texto vuelve a seguir al fondo: se recalcula ya con el fondo de ahora. */
export function appearanceWithAutomaticColor(appearance: Appearance, variableName: string): Appearance {
  const background = appearance.fondo_propio ?? singleColorBackground(appearanceColor(appearance, "fondo"));
  const palette = paletteForBackground(background, appearance.colores_elegidos);
  return {
    ...appearance,
    colores_elegidos: { ...appearance.colores_elegidos, [variableName]: palette[variableName] },
    colores_fijos: appearance.colores_fijos.filter((nombre) => nombre !== variableName),
  };
}

/** Un tema listo: todos sus colores, de un color sólido y sin colores fijos. La tipografía queda. */
export function appearanceWithTheme(appearance: Appearance, idDelTema: string): Appearance {
  const position = THEMES.findIndex((tema) => tema.id === idDelTema);
  // El primer tema es el de `App.css`: elegirlo deja los colores sin cambios guardados.
  const colors = position <= 0 ? {} : { ...THEMES[position].colors };
  return { ...appearance, colores_elegidos: colors, fondo_propio: null, colores_fijos: [] };
}

/** El tema que coincide con todos los colores que se ven, o `undefined` si se retocó o hay degradado. */
export function appearanceTheme(appearance: Appearance): string | undefined {
  if (appearance.fondo_propio) return undefined;
  return THEMES.find((tema) => Object.entries(tema.colors).every(([nombre, color]) => appearanceColor(appearance, nombre) === color))?.id;
}

/** Cambia la letra o el tamaño de una parte. */
export const appearanceWithTypography = (appearance: Appearance, part: TypographyPart, changes: Partial<PartTypography>): Appearance => ({
  ...appearance,
  tipografia: {
    ...appearance.tipografia,
    [part]: { fuente: null, tamano: null, ...appearance.tipografia[part], ...changes },
  },
});

/** La letra CSS de un `id` de `FUENTES`, o `null` si no es ninguna. */
export const cssFont = (fontId: string | null | undefined) => FONTS.find((font) => font.id === fontId)?.css ?? null;

/**
 * Las variables CSS de una tipografía: valor de cada una, o `null` para quitarla (y que se use el
 * de por defecto). El tamaño del editor tiene dos: el normal y el de «Letra de libro», que sin un
 * tamaño elegido agranda la letra (`1.2em`) y con uno elegido usa ese tal cual.
 */
export function typographyVariables(typography: AppTypography): Record<string, string | null> {
  const variables: Record<string, string | null> = {};
  for (const part of TYPOGRAPHY_PARTS) {
    const { fuente: font, tamano: size } = typography[part] ?? { fuente: null, tamano: null };
    variables[VARIABLES_BY_PART[part].fuente] = cssFont(font);
    variables[VARIABLES_BY_PART[part].tamano] = size ? `${size}px` : null;
  }
  variables["--tamano-del-editor-con-libro"] = typography.editor?.tamano ? "1em" : null;
  return variables;
}

/** Pone la apariencia en la ventana: colores, fondo y tipografía. */
export function applyAppearance(appearance: Appearance) {
  applyColors(appearance.colores_elegidos, appearance.fondo_propio);
  const documentStyle = document.documentElement.style;
  for (const [variable, valor] of Object.entries(typographyVariables(appearance.tipografia))) {
    if (valor) documentStyle.setProperty(variable, valor);
    else documentStyle.removeProperty(variable);
  }
}

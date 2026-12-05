// The app's appearance (Settings → Appearance): colors, background and typography, together.
// It can be one for the whole anthill (in `ajustes.json`, of this computer) or, with
// «Each chamber with its appearance» (`Settings.apariencia_por_camara`), one of each chamber's own
// (`apariencia` in its `.ant/` data, which travels with the notes); a chamber without one uses
// the anthill's. `App` applies the visible one (`visibleAppearance` → `applyAppearance`).
//
// The background is a single color (the `fondo` and `fondo-bajo` colors, chosen with simple
// pickers) or a gradient (`fondo_propio`: the wheel, up to three colors). Never both: with a
// gradient, the bars take its first color. Text colors follow the background so they stay
// readable (`paletteForBackground`), except those the user fixed by hand (`colores_fijos`).
//
// Typography picks font and size for each part of the window; it's applied with CSS variables
// (`--editor-font`, `--sidebar-size`…) read by `App.css`, `editor/theme.ts` and
// `editor/writer.ts`. With nothing chosen, each part uses what's in `App.css` (and the editor, the
// «Book font» serif if the chamber has it).

import type { Settings, CustomBackground } from "./settings";
import { DEFAULT_COLORS, THEMES, applyColors, wheelColorOf, backgroundGradient, paletteForBackground, type ColorsByVariable } from "./colors.ts";

/** Parts of the window with their own font and size (their names in `language.tsx`). */
export const TYPOGRAPHY_PARTS = ["editor", "titulos", "barra", "estado"] as const;
export type TypographyPart = (typeof TYPOGRAPHY_PARTS)[number];

/** Font (`id` from `FONTS`) and size in pixels of a part; `null` is the default. */
export interface PartTypography {
  fuente: string | null;
  tamano: number | null;
}
export type AppTypography = Partial<Record<TypographyPart, PartTypography>>;

/** Fonts on offer, all from the system (nothing is downloaded). Their names in `language.tsx`. */
export const FONTS: { id: string; css: string }[] = [
  { id: "mono", css: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace' },
  { id: "sans", css: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
  { id: "redondeada", css: 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif' },
  { id: "serif", css: 'ui-serif, "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif' },
  { id: "maquina", css: '"American Typewriter", "Courier New", Courier, monospace' },
];

/** Size of each part when no other was chosen (the ones in `App.css` and `editor/theme.ts`). */
export const DEFAULT_SIZES: Record<TypographyPart, number> = { editor: 15, titulos: 22, barra: 13, estado: 12 };
export const MIN_FONT_SIZE = 9;
export const MAX_FONT_SIZE = 40;

/** CSS variables for the font and size of each part. */
const VARIABLES_BY_PART: Record<TypographyPart, { fuente: string; tamano: string }> = {
  editor: { fuente: "--editor-font", tamano: "--editor-size" },
  titulos: { fuente: "--headings-font", tamano: "--headings-size" },
  barra: { fuente: "--sidebar-font", tamano: "--sidebar-size" },
  estado: { fuente: "--status-bar-font", tamano: "--status-bar-size" },
};

/** Colors other than the background: they follow the background unless fixed by hand. */
export const TEXT_VARIABLES = ["texto", "tenue", "titulo", "acento", "codigo", "seleccion", "coincidencia"] as const;

/** Everything that defines how the app looks. The same in the settings and in a chamber's data. */
export interface Appearance {
  colores_elegidos: ColorsByVariable;
  /** The gradient (or a wheel color); `null` is a single-color background, the one in `colores_elegidos`. */
  fondo_propio: CustomBackground | null;
  /** Text colors chosen by hand, which don't change with the background. */
  colores_fijos: string[];
  tipografia: AppTypography;
}

/** Completes an appearance read from a file (it may be missing fields). */
export const fullAppearance = (appearance: Partial<Appearance>): Appearance => ({
  colores_elegidos: appearance.colores_elegidos ?? {},
  fondo_propio: appearance.fondo_propio ?? null,
  colores_fijos: appearance.colores_fijos ?? [],
  tipografia: appearance.tipografia ?? {},
});

/** The whole anthill's appearance, the one in the settings. */
export const settingsAppearance = (settings: Partial<Settings>): Appearance =>
  fullAppearance({ ...settings, tipografia: settings.tipografia ?? {} });

/** The settings changes that save an appearance as the whole anthill's. */
export const settingsWithAppearance = (appearance: Appearance): Partial<Settings> => ({
  colores_elegidos: appearance.colores_elegidos,
  fondo_propio: appearance.fondo_propio,
  colores_fijos: appearance.colores_fijos,
  tipografia: appearance.tipografia,
});

/** The visible appearance: the open chamber's if it has one (and it's allowed), otherwise the anthill's. */
export function visibleAppearance(settings: Partial<Settings>, chamberAppearance: Partial<Appearance> | null | undefined): Appearance {
  return settings.apariencia_por_camara && chamberAppearance ? fullAppearance(chamberAppearance) : settingsAppearance(settings);
}

/** A variable's color in an appearance: the chosen one or the default. */
export const appearanceColor = (appearance: Appearance, variableName: string) =>
  appearance.colores_elegidos[variableName] ?? DEFAULT_COLORS[variableName];

/** Whether the background is a gradient (or a wheel color) and not a solid color. */
export const hasGradient = (appearance: Appearance) => appearance.fondo_propio !== null;

/** The window background as a CSS value: the gradient, or the solid color. */
export const windowBackground = (appearance: Appearance) =>
  appearance.fondo_propio && appearance.fondo_propio.colores.length > 1 ? backgroundGradient(appearance.fondo_propio) : appearanceColor(appearance, "fondo");

/** A solid background seen as a wheel background (of one color), to compute its palette. */
const singleColorBackground = (color: string): CustomBackground => ({ colores: [wheelColorOf(color)], direccion: 135 });

/** A background's palette without the colors the user fixed (those stay as they are). */
function paletteWithoutFixed(customBackground: CustomBackground, appearance: Appearance): ColorsByVariable {
  const palette = paletteForBackground(customBackground, appearance.colores_elegidos);
  for (const variableName of appearance.colores_fijos) delete palette[variableName];
  return palette;
}

/**
 * Single-color background: the window (`fondo`) and the bars (`fondo-bajo`). If the window
 * changes, the text colors that weren't fixed are recomputed so they read well on it.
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

/** Gradient background: the bars take its first color and the text that wasn't fixed follows it. */
export function appearanceWithGradient(appearance: Appearance, customBackground: CustomBackground): Appearance {
  const palette = paletteWithoutFixed(customBackground, appearance);
  const backgroundColor = paletteForBackground(customBackground, appearance.colores_elegidos);
  return {
    ...appearance,
    fondo_propio: customBackground,
    colores_elegidos: { ...appearance.colores_elegidos, ...palette, fondo: backgroundColor.fondo, "fondo-bajo": backgroundColor["fondo-bajo"] },
  };
}

/** The gradient used when switching from one color to gradient: the background and another, 45° of hue further. */
export function startingGradient(appearance: Appearance): CustomBackground {
  const wheelColor = wheelColorOf(appearanceColor(appearance, "fondo"));
  // A grey background (no saturation) wouldn't change when turning the hue: it gets a bit of color.
  const saturation = Math.max(wheelColor.saturacion, 0.35);
  return {
    colores: [{ ...wheelColor, saturacion: saturation }, { ...wheelColor, saturacion: saturation, matiz: (wheelColor.matiz + 45) % 360 }],
    direccion: 135,
  };
}

/** A text color chosen by hand: it stays fixed. */
export const appearanceWithFixedColor = (appearance: Appearance, variableName: string, color: string): Appearance => ({
  ...appearance,
  colores_elegidos: { ...appearance.colores_elegidos, [variableName]: color },
  colores_fijos: [...appearance.colores_fijos.filter((name) => name !== variableName), variableName],
});

/** A text color goes back to following the background: it's recomputed with the current background. */
export function appearanceWithAutomaticColor(appearance: Appearance, variableName: string): Appearance {
  const background = appearance.fondo_propio ?? singleColorBackground(appearanceColor(appearance, "fondo"));
  const palette = paletteForBackground(background, appearance.colores_elegidos);
  return {
    ...appearance,
    colores_elegidos: { ...appearance.colores_elegidos, [variableName]: palette[variableName] },
    colores_fijos: appearance.colores_fijos.filter((name) => name !== variableName),
  };
}

/** A ready-made theme: all its colors, solid and without fixed colors. Typography stays. */
export function appearanceWithTheme(appearance: Appearance, themeId: string): Appearance {
  const position = THEMES.findIndex((theme) => theme.id === themeId);
  // The first theme is the one in `App.css`: choosing it leaves the colors without saved changes.
  const colors = position <= 0 ? {} : { ...THEMES[position].colors };
  return { ...appearance, colores_elegidos: colors, fondo_propio: null, colores_fijos: [] };
}

/** The theme matching all the visible colors, or `undefined` if retouched or with a gradient. */
export function appearanceTheme(appearance: Appearance): string | undefined {
  if (appearance.fondo_propio) return undefined;
  return THEMES.find((theme) => Object.entries(theme.colors).every(([name, color]) => appearanceColor(appearance, name) === color))?.id;
}

/** Changes a part's font or size. */
export const appearanceWithTypography = (appearance: Appearance, part: TypographyPart, changes: Partial<PartTypography>): Appearance => ({
  ...appearance,
  tipografia: {
    ...appearance.tipografia,
    [part]: { fuente: null, tamano: null, ...appearance.tipografia[part], ...changes },
  },
});

/** The CSS font for an `id` from `FONTS`, or `null` if it's none. */
export const cssFont = (fontId: string | null | undefined) => FONTS.find((font) => font.id === fontId)?.css ?? null;

/**
 * The CSS variables of a typography: the value of each, or `null` to remove it (so the default is
 * used). The editor size has two: the normal one and the «Book font» one, which without a chosen
 * size makes the font bigger (`1.2em`) and with one chosen uses it as is.
 */
export function typographyVariables(typography: AppTypography): Record<string, string | null> {
  const variables: Record<string, string | null> = {};
  for (const part of TYPOGRAPHY_PARTS) {
    const { fuente: font, tamano: size } = typography[part] ?? { fuente: null, tamano: null };
    variables[VARIABLES_BY_PART[part].fuente] = cssFont(font);
    variables[VARIABLES_BY_PART[part].tamano] = size ? `${size}px` : null;
  }
  variables["--editor-size-with-book-font"] = typography.editor?.tamano ? "1em" : null;
  return variables;
}

/** Puts the appearance on the window: colors, background and typography. */
export function applyAppearance(appearance: Appearance) {
  applyColors(appearance.colores_elegidos, appearance.fondo_propio);
  const documentStyle = document.documentElement.style;
  for (const [variable, value] of Object.entries(typographyVariables(appearance.tipografia))) {
    if (value) documentStyle.setProperty(variable, value);
    else documentStyle.removeProperty(variable);
  }
}

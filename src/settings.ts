// Format of the app settings (what belongs to this computer; what belongs to each chamber goes in
// the anthill's `.ant/`, see `anthill/chamberData.ts`) and how to read them, save them and hear when
// they change. Rust (`src-tauri/src/settings.rs`) saves and reads them in `ajustes.json`, and tells
// the interface with the `settings-changed` event. Field names are the file's: if one changes, Rust
// has to keep reading the previous name (`#[serde(alias = …)]`).

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { Language } from "./language";
import type { BookStyle, PageSize } from "./compile/format.ts";
import type { ChapterTitleSource } from "./compile/model.ts";
import type { AppTypography } from "./appearance.ts";

/** User preferences. Must match the Rust struct `Settings`. */
/**
 * A color chosen on the wheel: hue in degrees (0–360), saturation from 0 (white, the center of the
 * wheel) to 1 (the edge) and lightness from 0 (black) to 1 (white), with the color as is at 0.5.
 */
export interface WheelColor {
  matiz: number;
  saturacion: number;
  luz: number;
}

/** Custom background: its colors (one to three) and, if several, the gradient direction in degrees. */
export interface CustomBackground {
  colores: WheelColor[];
  direccion: number;
}

export interface Settings {
  /** The anthill: the folder with all the user's notes, or `null` if not chosen yet. */
  hormiguero: string | null;
  /**
   * Open chamber: the name of a top-level folder of the anthill (a context: personal notes, a
   * novel, work), or `null`. The sidebar shows its contents.
   */
  camara_abierta: string | null;
  /** Path of the last open note: it opens again on the next start (`null`: starts without notes). */
  ultima_nota_abierta: string | null;
  /**
   * Legacy: pins with full paths. Now they go in each chamber's `.ant/`
   * (`anthill/chamberData.ts`); when a chamber opens its pins move there and are removed from here.
   */
  fijados: string[];
  /** Legacy (now in `.ant/`): icon chosen for each pin, by its key in `fijados`. */
  iconos_de_fijados: Record<string, string>;
  /**
   * Legacy, from when diary mode was one for all chambers: now each chamber has its own in
   * `.ant/` (`modo_diario` in its data), and this one only applies to those that never chose.
   */
  modo_diario: boolean;
  /**
   * Diary for the whole anthill: the calendar is always there, in every chamber, and the notes go
   * in `Daily` at the anthill's root, apart from the chambers. Otherwise each chamber decides
   * whether it has a diary (its own, in its `Daily`).
   */
  diario_para_todo_el_hormiguero: boolean;
  /**
   * One task list for the whole anthill (in its `Tasks` folder, visible in every chamber), or one
   * per chamber that each turns on (`modo_tareas` in its `.ant/` data).
   */
  tareas_para_todo_el_hormiguero: boolean;
  /** Turns off task lists without changing their scope, options, or files. */
  tareas_desactivadas: boolean;
  /** Colors the user chose, by saved color name (see `colors.ts`). */
  colores_elegidos: Record<string, string>;
  /**
   * Background chosen with the color wheel in Appearance (see `colors.ts`): one to three colors,
   * with more than one a gradient in that direction. `null` uses the theme's background.
   */
  fondo_propio: CustomBackground | null;
  /** Text colors fixed by hand: they don't follow the background when it changes (see `appearance.ts`). */
  colores_fijos: string[];
  /** Font and size of each part of the window, or `null` for the defaults. */
  tipografia: AppTypography | null;
  /** Whether each chamber can have its own appearance (`apariencia` in its `.ant/` data). */
  apariencia_por_camara: boolean;
  /** Width of the sidebar in pixels, or `null` for the default. */
  ancho_de_la_barra_lateral: number | null;
  /** Maximum width of the editor column in px; `null` follows the typography and `0` uses the full width. */
  ancho_del_texto: number | null;
  /** Whether notes open in tabs (above the editor) instead of closing the previous one when opening another. */
  notas_en_pestanas: boolean;
  /** Interface language: English (default) or Spanish. */
  idioma: Language;
  /**
   * Writer mode (on by default) and its options, for the chambers that haven't chosen their own
   * editor options yet (see `EditorOptions`).
   */
  modo_escritor: boolean;
  /** Writer mode options of those chambers (see `editor/writer.ts`). */
  opciones_del_modo_escritor: WriterModeOptions;
  /** Author name for the covers of «Compile and export». */
  nombre_del_autor: string;
  /** Legacy (now in `.ant/`): «Compile and export» options of each folder, by its path. */
  opciones_de_compilacion_por_carpeta: Record<string, CompileOptions>;
  /**
   * Keyboard shortcuts the user changed (Settings → Shortcuts), by action id (`shortcuts.ts`),
   * like `CmdOrCtrl+Shift+KeyN`. Actions not here use their default shortcut.
   */
  atajos_de_teclado: Record<string, string>;
}

/** What's remembered of each compiled folder, so it isn't put together again every time. */
export interface CompileOptions {
  /** Paths of the notes in the chosen order (included and excluded). */
  orden: string[];
  /** Paths of the notes that don't go in the book. */
  excluidas: string[];
  titulo: string;
  formato: "docx" | "pdf";
  estilo: BookStyle;
  pagina: PageSize;
  origenTitulo: ChapterTitleSource;
  tipografia: boolean;
}

/** Writer mode options. Must match `WriterModeOptions` in Rust. */
export interface WriterModeOptions {
  /** Straight quotes → typographic. */
  comillas_tipograficas: boolean;
  /** Which double quotes to use: by language, curly “ ” or angle « ». */
  estilo_de_comillas: "auto" | "curvas" | "latinas";
  /** `--` → dash `—`. */
  rayas_de_dialogo: boolean;
  /** `...` → `…`. */
  puntos_suspensivos: boolean;
  /** `<<` `>>` → `«` `»`. */
  comillas_angulares: boolean;
  /** `->` `<-` → `→` `←`. */
  flechas: boolean;
  /** Serif font, bigger and in a narrower column. */
  letra_de_libro: boolean;
  /** The system spellchecker. */
  corrector_ortografico: boolean;
}

/** Writer mode options of a new installation: everything on and quotes by language. */
export const DEFAULT_WRITER_MODE_OPTIONS: WriterModeOptions = {
  comillas_tipograficas: true,
  estilo_de_comillas: "auto",
  rayas_de_dialogo: true,
  puntos_suspensivos: true,
  comillas_angulares: true,
  flechas: true,
  letra_de_libro: true,
  corrector_ortografico: true,
};

/**
 * Editor options of a chamber (Settings → Editor): each chamber has its own, saved in its `.ant/`
 * data (`anthill/chamberData.ts`). They're independent: a chamber can have the writer's typography
 * and, at the same time, the programmer's code helpers. The presets (`EDITOR_PRESETS`) only check
 * them all at once.
 */
export interface EditorOptions extends WriterModeOptions {
  // Markdown view (`editor/markdownView.ts`): marks are hidden, except on the cursor's line.
  /** Headings without `#`. */
  titulos_sin_almohadillas: boolean;
  /** Bold, italic and strikethrough without `**`, `*`, `_` or `~~`. */
  enfasis_sin_marcas: boolean;
  /** Inline code without the backticks, with a background. */
  codigo_en_linea_sin_marcas: boolean;
  /** Links that show only their text. */
  enlaces_solo_texto: boolean;
  /** Quotes with a line on the left instead of the `>`. */
  citas_con_linea: boolean;
  /** `•` bullets in lists. */
  vinetas_en_listas: boolean;
  /** Checkboxes in tasks (`- [ ]`) that toggle with a click. */
  casillas_en_tareas: boolean;
  /** `---` as a full-width line. */
  separadores_como_linea: boolean;
  /** Show images below their line (`editor/images.ts`). */
  mostrar_imagenes: boolean;
  // Code (`editor/programmer.ts`).
  /** When typing ``` and Enter, close the code block by itself. */
  cerrar_bloques_de_codigo: boolean;
  /** Close parentheses, brackets, braces by themselves (and quotes, unless the typographic ones are on). */
  cerrar_parentesis: boolean;
  /** Highlight the bracket matching the one next to the cursor. */
  marcar_el_par: boolean;
  /** Background on the lines of code blocks. */
  fondo_en_bloques_de_codigo: boolean;
}

/** Editor presets, in the order they're offered (their names in `language.tsx`). */
export type EditorPreset = "writer" | "programmer" | "simple";

/** Everything off: Markdown as typed (the «Simple» preset), and the base of the others. */
const EDITOR_OPTIONS_OFF: EditorOptions = {
  comillas_tipograficas: false,
  estilo_de_comillas: "auto",
  rayas_de_dialogo: false,
  puntos_suspensivos: false,
  comillas_angulares: false,
  flechas: false,
  letra_de_libro: false,
  corrector_ortografico: false,
  titulos_sin_almohadillas: false,
  enfasis_sin_marcas: false,
  codigo_en_linea_sin_marcas: false,
  enlaces_solo_texto: false,
  citas_con_linea: false,
  vinetas_en_listas: false,
  casillas_en_tareas: false,
  separadores_como_linea: false,
  mostrar_imagenes: false,
  cerrar_bloques_de_codigo: false,
  cerrar_parentesis: false,
  marcar_el_par: false,
  fondo_en_bloques_de_codigo: false,
};

/** The whole Markdown view on: the text looks as it ends up, without marks. */
const FULL_MARKDOWN_VIEW: Partial<EditorOptions> = {
  titulos_sin_almohadillas: true,
  enfasis_sin_marcas: true,
  codigo_en_linea_sin_marcas: true,
  enlaces_solo_texto: true,
  citas_con_linea: true,
  vinetas_en_listas: true,
  casillas_en_tareas: true,
  separadores_como_linea: true,
  mostrar_imagenes: true,
};

/**
 * Quick presets: «Writer» (prose: typography, book font, spellchecker and Markdown seen as it ends
 * up), «Programmer» (code: blocks that close themselves, brackets, matched pair, background;
 * Markdown visible, except images and checkboxes) and «Simple» (nothing: Markdown as is). After
 * that each option can be changed separately.
 */
export const EDITOR_PRESETS: Record<EditorPreset, EditorOptions> = {
  writer: { ...EDITOR_OPTIONS_OFF, ...DEFAULT_WRITER_MODE_OPTIONS, ...FULL_MARKDOWN_VIEW },
  programmer: {
    ...EDITOR_OPTIONS_OFF,
    mostrar_imagenes: true,
    casillas_en_tareas: true,
    cerrar_bloques_de_codigo: true,
    cerrar_parentesis: true,
    marcar_el_par: true,
    fondo_en_bloques_de_codigo: true,
  },
  simple: EDITOR_OPTIONS_OFF,
};

/** The preset matching some options (ignoring the quote style), or `null` if they were customized. */
export function matchingPreset(options: EditorOptions): EditorPreset | null {
  const keys = (Object.keys(EDITOR_OPTIONS_OFF) as (keyof EditorOptions)[]).filter((key) => key !== "estilo_de_comillas");
  return (Object.keys(EDITOR_PRESETS) as EditorPreset[]).find((preset) => keys.every((key) => EDITOR_PRESETS[preset][key] === options[key])) ?? null;
}

/** Whether any typing typography option is on. */
export const hasActiveTypography = (options: EditorOptions) =>
  options.comillas_tipograficas || options.rayas_de_dialogo || options.puntos_suspensivos || options.comillas_angulares || options.flechas;

/**
 * A chamber's editor options from what's saved in its data: the options (with missing ones off),
 * or the old shape (`{ modo, opciones_del_modo_escritor }`), or, if nothing was saved, the general
 * settings' (`modo_escritor` and its options).
 */
export function chamberEditorOptions(
  saved: { opciones_del_editor?: Partial<EditorOptions> | null; editor?: { modo?: string; opciones_del_modo_escritor?: WriterModeOptions } | null },
  settings: Pick<Settings, "modo_escritor" | "opciones_del_modo_escritor">,
): EditorOptions {
  // What's missing in the saved options (options added later) stays off, except images, which
  // used to always show, and task checkboxes (`- [ ]` is expected to be usable; whoever doesn't
  // want them turns them off in Settings → Editor and it stays saved).
  if (saved.opciones_del_editor) return { ...EDITOR_OPTIONS_OFF, mostrar_imagenes: true, casillas_en_tareas: true, ...saved.opciones_del_editor };
  const previous = saved.editor;
  if (previous?.modo === "programador") return EDITOR_PRESETS.programmer;
  if (previous?.modo === "simple") return EDITOR_PRESETS.simple;
  if (previous?.modo === "escritor") return { ...EDITOR_PRESETS.writer, ...previous.opciones_del_modo_escritor };
  return settings.modo_escritor ? { ...EDITOR_PRESETS.writer, ...settings.opciones_del_modo_escritor } : EDITOR_PRESETS.simple;
}

/** Settings of a new installation, while the saved ones are read. */
export const DEFAULT_SETTINGS: Settings = {
  hormiguero: null,
  camara_abierta: null,
  ultima_nota_abierta: null,
  fijados: [],
  iconos_de_fijados: {},
  modo_diario: false,
  diario_para_todo_el_hormiguero: false,
  tareas_para_todo_el_hormiguero: false,
  tareas_desactivadas: false,
  colores_elegidos: {},
  fondo_propio: null,
  colores_fijos: [],
  tipografia: null,
  apariencia_por_camara: false,
  ancho_de_la_barra_lateral: null,
  ancho_del_texto: null,
  notas_en_pestanas: false,
  idioma: "en",
  modo_escritor: true,
  opciones_del_modo_escritor: DEFAULT_WRITER_MODE_OPTIONS,
  nombre_del_autor: "",
  opciones_de_compilacion_por_carpeta: {},
  atajos_de_teclado: {},
};

/** Reads the saved settings (or the defaults if there are none). */
export const readSavedSettings = () => invoke<Settings>("read_settings");

/** Saves the settings; Rust announces the change with the `settings-changed` event. */
export const saveSettingsToDisk = (settings: Settings) => invoke<void>("save_settings", { settings: settings });

/** Calls `onChange` every time the settings are saved. Returns the function to stop listening. */
export const listenToSettingsChanges = (onChange: (newSettings: Settings) => void): Promise<UnlistenFn> =>
  listen<Settings>("settings-changed", (event) => onChange(event.payload));

// Each chamber's data saved in the anthill, in its hidden `.ant/` folder (see
// `src-tauri/src/anthill_data.rs`): the pins, their icons, the «Compile and export» options, its
// editor options (typography, page and code; see `EditorOptions`), whether it has diary mode and
// whether it has a task list (and how it looks, see `src/tasks/`). That way they travel with the
// notes when the anthill is moved or synced.
//
// In the file paths are relative to the chamber and use `/` («Libro I/01.md#Inicio»; `.` is the
// chamber itself), so they work on another computer or system. In the app they're used in full,
// like in the rest of the code: here are the conversions both ways and the move of the data that
// used to live in `ajustes.json` (with full paths) to its chamber's file.

import { invoke } from "@tauri-apps/api/core";
import type { Settings, CompileOptions, EditorOptions, WriterModeOptions } from "../settings";
import type { Appearance } from "../appearance.ts";
import type { TaskOptions } from "../tasks/taskOptions.ts";
import { isInChamber } from "../folderTree.ts";
import { chapterKey, parsePinKey } from "../sidebar/pinKeys.ts";

/** What's saved for a chamber. Must match `ChamberData` in Rust. */
export interface ChamberData {
  /** Keys of what's pinned, in order: the path, or `path#heading` for a chapter. */
  fijados: string[];
  /** Icon chosen for each pin, by its key. */
  iconos_de_fijados: Record<string, string>;
  /** «Compile and export» options of each folder, by its path. */
  opciones_de_compilacion_por_carpeta: Record<string, CompileOptions>;
  /** This chamber's editor options, or nothing if it still uses the general settings'. */
  opciones_del_editor?: Partial<EditorOptions> | null;
  /** Old shape of the editor options (a mode); read with `chamberEditorOptions`. */
  editor?: { modo?: string; opciones_del_modo_escritor?: WriterModeOptions } | null;
  /** This chamber's diary mode, or nothing if it still uses the general settings' (see `chamberDiaryMode`). */
  modo_diario?: boolean | null;
  /** The chamber's own appearance, or nothing if it uses the settings' (see `appearance.ts`). */
  apariencia?: Appearance | null;
  /** Whether the chamber has a task list (the `todo.txt` at its root and the Tasks button in the sidebar). */
  modo_tareas?: boolean | null;
  /** How its task list looks (see `taskOptions.ts`); missing ones use the defaults. */
  opciones_de_tareas?: Partial<TaskOptions> | null;
}

/** Whether the chamber has a task list (the «Entrance» doesn't: its `todo.txt` would be one more loose note). */
export const chamberTasksMode = (data: ChamberData) => data.modo_tareas === true;

/** Whether the chamber has diary mode: its own, or the general settings' if it never chose. */
export const chamberDiaryMode = (data: ChamberData, settings: Pick<Settings, "modo_diario">) =>
  data.modo_diario ?? settings.modo_diario;

/** A chamber with no data yet. */
export const EMPTY_CHAMBER_DATA: ChamberData = { fijados: [], iconos_de_fijados: {}, opciones_de_compilacion_por_carpeta: {} };

/** Reads a chamber's data (with relative paths), or `null` if it doesn't have a file yet. */
export const readChamberData = (anthillFolder: string, chamberName: string) =>
  invoke<ChamberData | null>("read_chamber_data", { anthillFolder: anthillFolder, chamberName: chamberName });

/** Saves a chamber's data (with relative paths) in `.ant/camaras/`. */
export const saveChamberData = (anthillFolder: string, chamberName: string, data: ChamberData) =>
  invoke<void>("save_chamber_data", { anthillFolder: anthillFolder, chamberName: chamberName, data: data });

/** Removes trailing slashes from a folder path. */
const withoutTrailingSlash = (folderPath: string) => folderPath.replace(/[\\/]+$/, "");

/** Path relative to the chamber, with `/` (`.` is the chamber itself). Assumes the path is inside the chamber. */
export function relativePathInChamber(path: string, chamberFolder: string): string {
  const folder = withoutTrailingSlash(chamberFolder);
  if (path === folder) return ".";
  return path.slice(folder.length + 1).replace(/\\/g, "/");
}

/** Full path from one relative to the chamber, with the separator the chamber's folder uses. */
export function fullPathInChamber(relativePath: string, chamberFolder: string): string {
  const folder = withoutTrailingSlash(chamberFolder);
  if (relativePath === "." || relativePath === "") return folder;
  const separator = folder.includes("\\") && !folder.includes("/") ? "\\" : "/";
  return folder + separator + relativePath.split("/").join(separator);
}

/** Turns a pin's key relative (or full), without touching a chapter's heading. */
function convertPinKey(key: string, convertPath: (path: string) => string): string {
  const pinnedItem = parsePinKey(key);
  const convertedPath = convertPath(pinnedItem.path);
  return pinnedItem.chapterTitle === null ? convertedPath : chapterKey(convertedPath, pinnedItem.chapterTitle);
}

/** Converts all the paths in some data (pin keys, compile folders and notes). */
function convertDataPaths(data: ChamberData, convertPath: (path: string) => string): ChamberData {
  const convertKey = (key: string) => convertPinKey(key, convertPath);
  return {
    ...(data.opciones_del_editor ? { opciones_del_editor: data.opciones_del_editor } : {}),
    ...(data.editor ? { editor: data.editor } : {}),
    ...(typeof data.modo_diario === "boolean" ? { modo_diario: data.modo_diario } : {}),
    ...(data.apariencia ? { apariencia: data.apariencia } : {}),
    ...(typeof data.modo_tareas === "boolean" ? { modo_tareas: data.modo_tareas } : {}),
    ...(data.opciones_de_tareas ? { opciones_de_tareas: data.opciones_de_tareas } : {}),
    fijados: (data.fijados ?? []).map(convertKey),
    iconos_de_fijados: Object.fromEntries(Object.entries(data.iconos_de_fijados ?? {}).map(([key, icon]) => [convertKey(key), icon])),
    opciones_de_compilacion_por_carpeta: Object.fromEntries(
      Object.entries(data.opciones_de_compilacion_por_carpeta ?? {}).map(([folderPath, options]) => [
        convertPath(folderPath),
        { ...options, orden: (options.orden ?? []).map(convertPath), excluidas: (options.excluidas ?? []).map(convertPath) },
      ]),
    ),
  };
}

/** Data as saved in the file: paths relative to the chamber. */
export const dataToSave = (data: ChamberData, chamberFolder: string) =>
  convertDataPaths(data, (path) => relativePathInChamber(path, chamberFolder));

/** Data as used in the app: full paths. */
export const dataToUse = (fileData: ChamberData, chamberFolder: string) =>
  convertDataPaths(fileData, (relativePath) => fullPathInChamber(relativePath, chamberFolder));

/** Whether some data is empty (its file doesn't need to be created). */
export const isDataEmpty = (data: ChamberData) =>
  data.fijados.length === 0 && Object.keys(data.iconos_de_fijados).length === 0 && Object.keys(data.opciones_de_compilacion_por_carpeta).length === 0;

/**
 * What a chamber had in `ajustes.json` before `.ant/` existed (pins, icons and compile options
 * inside its folder), with full paths, and the settings changes that remove it from there once
 * it's saved in its file. What belongs to other chambers stays in the settings until they open.
 */
export function dataLeftInSettings(settings: Settings, chamberFolder: string, onlyLooseNotes: boolean) {
  const isFromChamber = (key: string) => isInChamber(parsePinKey(key).path, chamberFolder, onlyLooseNotes);
  const pinned = settings.fijados ?? [];
  const icons = Object.entries(settings.iconos_de_fijados ?? {});
  const compilations = Object.entries(settings.opciones_de_compilacion_por_carpeta ?? {});
  const chamberData: ChamberData = {
    fijados: pinned.filter(isFromChamber),
    iconos_de_fijados: Object.fromEntries(icons.filter(([key]) => isFromChamber(key))),
    opciones_de_compilacion_por_carpeta: Object.fromEntries(compilations.filter(([folderPath]) => isFromChamber(folderPath))),
  };
  const settingsWithoutThatData: Partial<Settings> = {
    fijados: pinned.filter((key) => !isFromChamber(key)),
    iconos_de_fijados: Object.fromEntries(icons.filter(([key]) => !isFromChamber(key))),
    opciones_de_compilacion_por_carpeta: Object.fromEntries(compilations.filter(([folderPath]) => !isFromChamber(folderPath))),
  };
  return { chamberData, settingsWithoutThatData };
}

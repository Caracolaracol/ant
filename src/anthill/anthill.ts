// The anthill and its chambers. The anthill is a single folder with all the user's notes (what in
// Obsidian is the vault), in `Settings.hormiguero`. Its top-level folders are the chambers: each
// one a context (personal notes, everything about a novel, work and its projects). The sidebar
// shows one chamber at a time (`Settings.camara_abierta`, saved by name and not by path). The
// chamber is changed in Settings → General and a new one is dug with File → New Chamber… The loose
// notes at the anthill's root are the «Entrance»: one more chamber (the first in the list) that
// only exists while there are loose notes.

import { invoke } from "@tauri-apps/api/core";
import { documentDir, homeDir } from "@tauri-apps/api/path";
import { open } from "@tauri-apps/plugin-dialog";
import type { Settings } from "../settings";
import { isInside } from "../folderTree.ts";
import { dayKey } from "../diary.ts";
import { saveChamberData, readChamberData, fullPathInChamber } from "./chamberData.ts";
import { exampleAnthill } from "./exampleAnthill.ts";

/**
 * Name the «Entrance» is saved and listed with: the chamber of the loose notes at the anthill's
 * root. It's «.» (the folder itself), which can't be the name of a real folder; it's shown as
 * «Entrance». Must match `ENTRANCE_CHAMBER` in `src-tauri/src/folders.rs`.
 */
export const ENTRANCE_CHAMBER = ".";

/** Whether the chamber `chamberName` is the «Entrance». */
export const isEntrance = (chamberName: string | null) => chamberName === ENTRANCE_CHAMBER;

/** A chamber's display name: its folder's, or `entranceName` for the «Entrance». */
export const chamberDisplayName = (chamberName: string, entranceName: string) =>
  isEntrance(chamberName) ? entranceName : chamberName;

/**
 * Creates the folder `folderName` inside `parentFolder` and returns its path: the anthill (in
 * Documents or elsewhere) or a chamber (inside the anthill). Fails if it already exists.
 */
export const createNewFolder = (parentFolder: string, folderName: string) =>
  invoke<string>("create_new_folder", { folderToCreateItIn: parentFolder, folderName: folderName });

/**
 * Names of the anthill's chambers: its top-level folders, even if empty, and before them, if
 * there are loose notes at the root, the «Entrance» (`ENTRANCE_CHAMBER`).
 */
export const listAnthillChambers = (anthillFolder: string) =>
  invoke<string[]>("list_chambers", { anthillFolder: anthillFolder });

/** Renames the folder and its data in `.ant/`; returns the new name. */
export const renameChamber = (anthillFolder: string, previousName: string, newName: string) =>
  invoke<string>("rename_chamber", { anthillFolder: anthillFolder, previousName: previousName, newName: newName });

/** Where creating the anthill is proposed: the Documents folder (or the user's). */
export const proposedAnthillParent = () => documentDir().catch(() => homeDir());

/** Shows the system dialog to choose a folder; returns its path or `null` if cancelled. */
export async function chooseFolderWithDialog(initialFolder?: string | null): Promise<string | null> {
  const chosenFolder = await open({ directory: true, multiple: false, defaultPath: initialFolder ?? undefined });
  return typeof chosenFolder === "string" ? chosenFolder : null;
}

/**
 * Path of chamber `chamberName` inside the anthill, with the separator the anthill's path uses.
 * The «Entrance»'s is the anthill's own.
 */
export function chamberPath(anthillFolder: string, chamberName: string): string {
  const anthillWithoutTrailingSlash = anthillFolder.replace(/[\\/]+$/, "");
  if (isEntrance(chamberName)) return anthillWithoutTrailingSlash;
  const separator = anthillFolder.includes("\\") && !anthillFolder.includes("/") ? "\\" : "/";
  return anthillWithoutTrailingSlash + separator + chamberName;
}

/**
 * Whether the open chamber exists in the anthill. While the chambers haven't been read yet
 * (`anthillChambers` is `null`, when the app opens) it's assumed fine, so the sidebar doesn't
 * wait for that read to show.
 */
export const openChamberExists = (settings: Settings, anthillChambers: string[] | null) =>
  settings.camara_abierta !== null && (anthillChambers === null || anthillChambers.includes(settings.camara_abierta));

/** Folder of the open chamber, or `null` if the anthill or the chamber is missing (or no longer exists). */
export const openChamberFolder = (settings: Settings, anthillChambers: string[] | null) =>
  settings.hormiguero && openChamberExists(settings, anthillChambers) ? chamberPath(settings.hormiguero, settings.camara_abierta!) : null;

/** Updates the absolute local references; the `.ant/` data keeps its relative paths. */
export function changesWhenRenamingChamber(settings: Settings, previousName: string, newName: string): Partial<Settings> {
  if (!settings.hormiguero) return {};
  const previousPath = chamberPath(settings.hormiguero, previousName);
  const newPath = chamberPath(settings.hormiguero, newName);
  /** Changes the root only if the path belongs to the renamed chamber. */
  const changeRoot = (path: string) => isInside(path, previousPath) ? newPath + path.slice(previousPath.length) : path;
  /** Old pins and compile options may still be in the settings until the chamber is opened. */
  const changeKeys = <Value,>(data: Record<string, Value>) =>
    Object.fromEntries(Object.entries(data).map(([path, value]) => [changeRoot(path), value]));
  return {
    camara_abierta: settings.camara_abierta === previousName ? newName : settings.camara_abierta,
    ultima_nota_abierta: settings.ultima_nota_abierta ? changeRoot(settings.ultima_nota_abierta) : null,
    fijados: settings.fijados.map(changeRoot),
    iconos_de_fijados: changeKeys(settings.iconos_de_fijados),
    opciones_de_compilacion_por_carpeta: changeKeys(settings.opciones_de_compilacion_por_carpeta),
  };
}

/** Settings changes to use another anthill: its chamber is chosen again (the previous one's aren't there). */
export const changesToChooseAnthill = (anthillFolder: string): Partial<Settings> => ({
  hormiguero: anthillFolder,
  camara_abierta: null,
});

/**
 * Writes the example anthill (`exampleAnthill.ts`) into `anthillFolder`, in the interface
 * language: its notes and each chamber's `.ant/` data (pins with their icon, diary, task list).
 * It never overwrites anything: an existing file or a chamber that already has data is left as
 * is. The welcome uses it right after digging a new anthill.
 */
export async function fillExampleAnthill(anthillFolder: string, language: "en" | "es") {
  const example = exampleAnthill(language, dayKey(new Date()));
  for (const file of example.files) {
    await invoke<boolean>("create_file_if_missing", { filePath: fullPathInChamber(file.path, anthillFolder), text: file.text });
  }
  for (const { chamberName, data } of example.chambersData) {
    if ((await readChamberData(anthillFolder, chamberName)) === null) {
      await saveChamberData(anthillFolder, chamberName, data);
    }
  }
}

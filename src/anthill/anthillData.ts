// What's saved for the whole anthill (not for a chamber) in `.ant/hormiguero.json`, so it travels
// with the notes: the top-level folders the user said aren't chambers (Settings → General →
// Chambers → crossed-out eye) and how the whole anthill's task list looks, if one was chosen for
// everything. Rust: `src-tauri/src/anthill_data.rs`.

import { invoke } from "@tauri-apps/api/core";
import type { TaskOptions } from "../tasks/taskOptions.ts";

/** The same as `AnthillData` in Rust. */
export interface AnthillData {
  version?: number;
  /** Top-level folders that aren't chambers: the app doesn't offer them. */
  carpetas_ignoradas: string[];
  /** How the whole anthill's task list looks (see `taskOptions.ts`). */
  opciones_de_tareas?: Partial<TaskOptions> | null;
}

export const EMPTY_ANTHILL_DATA: AnthillData = { carpetas_ignoradas: [] };

export const readAnthillData = (anthillFolder: string) =>
  invoke<AnthillData>("read_anthill_data", { anthillFolder: anthillFolder });

export const saveAnthillData = (anthillFolder: string, data: AnthillData) =>
  invoke<void>("save_anthill_data", { anthillFolder: anthillFolder, data: data });

/**
 * The chambers the app offers: all except the hidden ones, unless it's the open one (which stays
 * visible even if another computer hid it, so the user isn't left without a chamber).
 */
export function chambersWithoutHidden(chambers: string[], hiddenFolders: string[], openChamberName: string | null): string[] {
  return chambers.filter((name) => name === openChamberName || !hiddenFolders.includes(name));
}

/** Returns the hidden list with `folderName` added or removed, without repeats. */
export function changeHiddenFolder(hiddenFolders: string[], folderName: string, isHidden: boolean): string[] {
  const withoutIt = hiddenFolders.filter((name) => name !== folderName);
  return isHidden ? [...withoutIt, folderName] : withoutIt;
}

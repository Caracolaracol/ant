// Lo que se guarda de todo el hormiguero (no de una cámara) en `.ant/hormiguero.json`, así viaja
// con las notas: las carpetas de primer nivel que el usuario dijo que no son cámaras (Ajustes →
// General → Cámaras → ojo tachado) y cómo se ve la lista de tareas de todo el hormiguero, si se
// eligió una para todo. Rust: `src-tauri/src/anthill_data.rs`.

import { invoke } from "@tauri-apps/api/core";
import type { TaskOptions } from "../tasks/taskOptions.ts";

/** Igual a `DatosDelHormiguero` de Rust. */
export interface AnthillData {
  version?: number;
  /** Carpetas de primer nivel que no son cámaras: no se ofrecen en la app. */
  carpetas_ignoradas: string[];
  /** Cómo se ve la lista de tareas de todo el hormiguero (ver `taskOptions.ts`). */
  opciones_de_tareas?: Partial<TaskOptions> | null;
}

export const EMPTY_ANTHILL_DATA: AnthillData = { carpetas_ignoradas: [] };

export const readAnthillData = (anthillFolder: string) =>
  invoke<AnthillData>("leer_datos_del_hormiguero", { carpetaDelHormiguero: anthillFolder });

export const saveAnthillData = (anthillFolder: string, data: AnthillData) =>
  invoke<void>("guardar_datos_del_hormiguero", { carpetaDelHormiguero: anthillFolder, datos: data });

/**
 * Las cámaras que se ofrecen en la app: todas menos las ignoradas, salvo la abierta (que se sigue
 * viendo aunque otro computador la haya ignorado, para no dejar al usuario sin cámara).
 */
export function chambersWithoutHidden(chambers: string[], hiddenFolders: string[], openChamberName: string | null): string[] {
  return chambers.filter((nombre) => nombre === openChamberName || !hiddenFolders.includes(nombre));
}

/** Devuelve la lista de ignoradas con `nombreDeLaCarpeta` agregada o quitada, sin repetir. */
export function changeHiddenFolder(hiddenFolders: string[], folderName: string, isHidden: boolean): string[] {
  const sinElla = hiddenFolders.filter((nombre) => nombre !== folderName);
  return isHidden ? [...sinElla, folderName] : sinElla;
}

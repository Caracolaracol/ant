// Lo que se guarda de todo el hormiguero (no de una cámara) en `.ant/hormiguero.json`, así viaja
// con las notas: las carpetas de primer nivel que el usuario dijo que no son cámaras (Ajustes →
// General → Cámaras → ojo tachado) y cómo se ve la lista de tareas de todo el hormiguero, si se
// eligió una para todo. Rust: `src-tauri/src/datos_del_hormiguero.rs`.

import { invoke } from "@tauri-apps/api/core";
import type { OpcionesDeLasTareas } from "../tareas/opcionesDeLasTareas.ts";

/** Igual a `DatosDelHormiguero` de Rust. */
export interface DatosDelHormiguero {
  version?: number;
  /** Carpetas de primer nivel que no son cámaras: no se ofrecen en la app. */
  carpetas_ignoradas: string[];
  /** Cómo se ve la lista de tareas de todo el hormiguero (ver `opcionesDeLasTareas.ts`). */
  opciones_de_tareas?: Partial<OpcionesDeLasTareas> | null;
}

export const DATOS_VACIOS_DEL_HORMIGUERO: DatosDelHormiguero = { carpetas_ignoradas: [] };

export const leerDatosDelHormiguero = (carpetaDelHormiguero: string) =>
  invoke<DatosDelHormiguero>("leer_datos_del_hormiguero", { carpetaDelHormiguero });

export const guardarDatosDelHormiguero = (carpetaDelHormiguero: string, datos: DatosDelHormiguero) =>
  invoke<void>("guardar_datos_del_hormiguero", { carpetaDelHormiguero, datos });

/**
 * Las cámaras que se ofrecen en la app: todas menos las ignoradas, salvo la abierta (que se sigue
 * viendo aunque otro computador la haya ignorado, para no dejar al usuario sin cámara).
 */
export function camarasSinLasIgnoradas(camaras: string[], carpetasIgnoradas: string[], camaraAbierta: string | null): string[] {
  return camaras.filter((nombre) => nombre === camaraAbierta || !carpetasIgnoradas.includes(nombre));
}

/** Devuelve la lista de ignoradas con `nombreDeLaCarpeta` agregada o quitada, sin repetir. */
export function cambiarCarpetaIgnorada(carpetasIgnoradas: string[], nombreDeLaCarpeta: string, seIgnora: boolean): string[] {
  const sinElla = carpetasIgnoradas.filter((nombre) => nombre !== nombreDeLaCarpeta);
  return seIgnora ? [...sinElla, nombreDeLaCarpeta] : sinElla;
}

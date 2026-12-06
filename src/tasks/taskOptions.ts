// Task list scope and options. How a task list looks (a chamber's or the whole anthill's): the
// sort order, the chosen filters, whether done
// and future ones show, the panels, row density, line numbers, the day the week starts, saved
// searches and whether it adds the notes' checkboxes (`- [ ]`). It's saved in the chamber's data
// (`.ant/camaras/…`, `opciones_de_tareas`) or, with a list for the whole anthill, in
// `.ant/hormiguero.json`: that way it travels with the notes. What's missing takes the default value.

import type { Settings } from "../settings.ts";
import type { ListSort } from "./listView.ts";

export type TaskListScope = "off" | "chamber" | "anthill";
type TaskScopeSettings = Pick<Settings, "tareas_desactivadas" | "tareas_para_todo_el_hormiguero">;

/** Resolves the scope without changing a previously configured list. */
export function getTaskListScope(settings: TaskScopeSettings): TaskListScope {
  if (settings.tareas_desactivadas) return "off";
  return settings.tareas_para_todo_el_hormiguero ? "anthill" : "chamber";
}

/** Turns tasks off without overwriting the saved scope or settings of individual lists. */
export function getTaskListScopeChanges(scope: TaskListScope): Partial<TaskScopeSettings> {
  if (scope === "off") return { tareas_desactivadas: true };
  return { tareas_desactivadas: false, tareas_para_todo_el_hormiguero: scope === "anthill" };
}

export type RowDensity = "compacta" | "comoda" | "holgada";
export const DENSITIES: RowDensity[] = ["compacta", "comoda", "holgada"];

export interface TaskOptions {
  orden: ListSort;
  mostrar_hechas: boolean;
  mostrar_futuras: boolean;
  panel_de_filtros: boolean;
  panel_de_detalles: boolean;
  densidad: RowDensity;
  numeros_de_linea: boolean;
  semana_empieza_el_lunes: boolean;
  /** Chosen filters (remembered on close), or `null`. */
  proyecto: string | null;
  contexto: string | null;
  persona: string | null;
  /** Named searches: [name, what's searched]. */
  busquedas_guardadas: [string, string][];
  /** Whether the list adds the tasks written in notes with checkboxes (`- [ ]`, see `noteTasks.ts`). */
  tareas_de_las_notas: boolean;
}

export const DEFAULT_TASK_OPTIONS: TaskOptions = {
  orden: "prioridad",
  mostrar_hechas: false,
  mostrar_futuras: false,
  panel_de_filtros: true,
  panel_de_detalles: true,
  densidad: "comoda",
  numeros_de_linea: false,
  semana_empieza_el_lunes: true,
  proyecto: null,
  contexto: null,
  persona: null,
  busquedas_guardadas: [],
  tareas_de_las_notas: false,
};

/** The saved options, complete, with the defaults where missing. */
export function completeOptions(saved: Partial<TaskOptions> | null | undefined): TaskOptions {
  return { ...DEFAULT_TASK_OPTIONS, ...(saved ?? {}) };
}

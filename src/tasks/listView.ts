/*! Ant: filtros y órdenes portados de Tuxedo (https://github.com/webstonehq/tuxedo), licencia MIT,
 * © 2026 Webstone Technologies Inc. Texto completo en THIRD_PARTY_LICENSES.md. */
// Qué tareas se ven en la lista y en qué orden, como en Tuxedo Task: filtros por proyecto,
// contexto y persona, búsqueda, hechas y futuras a la vista o no, y cuatro órdenes (prioridad,
// vencimiento con grupos «Vencidas, Hoy, Esta semana…», el del archivo y por proyecto, con un
// grupo por proyecto). Las familias nunca se separan: la tarea de más arriba decide si la familia
// pasa los filtros de proyecto, contexto y búsqueda, y el orden mueve familias enteras.
// Lógica pura, probada en `test/unit/tasks.test.ts`.

import { matchesInOrder, bodyWithoutPrefixes, isFuture, parentIndex, familyIndices, parseDate, familyRoot, addDays, writeDate, type TagKind, type Task } from "./todoTxt.ts";

export type ListSort = "prioridad" | "vence" | "archivo" | "proyecto";
export const SORTS: ListSort[] = ["prioridad", "vence", "archivo", "proyecto"];

/** Los grupos del orden por vencimiento. */
export type DueGroup = "vencidas" | "hoy" | "esta_semana" | "proxima_semana" | "despues" | "sin_fecha";

/** Lo que decide qué se ve. */
export interface ListFilters {
  project: string | null;
  context: string | null;
  persona: string | null;
  search: string;
  showDone: boolean;
  showFuture: boolean;
}

/** Una fila de la lista: qué tarea (su índice en el archivo) y bajo qué grupo va, si el orden agrupa. */
export interface ListRow {
  index: number;
  group: { kind: "vencimiento"; which: DueGroup } | { kind: "proyecto"; which: string | null } | null;
}

/** Si una tarea pasa el filtro de proyecto, contexto y búsqueda (la búsqueda, letras en orden en su texto). */
function rootPassesFilters(task: Task, filters: ListFilters): boolean {
  if (filters.project && !task.projects.includes(filters.project)) return false;
  if (filters.context && !task.contexts.includes(filters.context)) return false;
  const search = filters.search.trim();
  return !search || matchesInOrder(bodyWithoutPrefixes(task.line), search) !== null;
}

/** Si la tarea se ve por sí misma (hecha o futura, según lo que se muestra). */
function isShownByState(task: Task, filters: ListFilters, today: string): boolean {
  if (task.done && !filters.showDone) return false;
  return filters.showFuture || !isFuture(task, today);
}

/**
 * Si la tarea `indice` se ve con estos filtros. La raíz de su familia decide proyecto, contexto y
 * búsqueda; con una persona elegida, basta que alguien de la familia (a la vista) la tenga
 * asignada, así se ve la subtarea de alguien junto a su padre.
 */
export function isTaskVisible(tasks: Task[], index: number, filters: ListFilters, today: string): boolean {
  if (!isShownByState(tasks[index], filters, today)) return false;
  const root = familyRoot(tasks, index);
  if (!rootPassesFilters(tasks[root], filters)) return false;
  if (!filters.persona) return true;
  return familyIndices(tasks, root).some((i) => isShownByState(tasks[i], filters, today) && tasks[i].personas.includes(filters.persona!));
}

/** La raíz visible de una tarea: su antepasado más alto que también se ve (o ella misma). */
function visibleRoot(tasks: Task[], index: number, visible: Set<number>): number {
  let root = index;
  for (let parent = parentIndex(tasks, root); parent !== null && visible.has(parent); parent = parentIndex(tasks, root)) root = parent;
  return root;
}

/** Agrupa los índices visibles por familia (raíz visible → miembros en el orden del archivo), en orden de aparición. */
function visibleFamilies(tasks: Task[], indices: number[]): Map<number, number[]> {
  const visible = new Set(indices);
  const families = new Map<number, number[]>();
  for (const index of indices) {
    const root = visibleRoot(tasks, index, visible);
    if (!families.has(root)) families.set(root, []);
    families.get(root)!.push(index);
  }
  return families;
}

/** Compara dos fechas como texto, con las que faltan al final. */
const compareDates = (a: string | null, b: string | null) => (a ?? "z").localeCompare(b ?? "z");

/** El último día de esta semana y de la próxima (la semana empieza el lunes o el domingo). */
function weekends(today: string, startsOnMonday: boolean): [string, string] | null {
  const day = parseDate(today);
  if (!day) return null;
  const daysSinceStart = startsOnMonday ? (day.getUTCDay() + 6) % 7 : day.getUTCDay();
  const endOfThisWeek = addDays(day, 6 - daysSinceStart);
  return [writeDate(endOfThisWeek), writeDate(addDays(endOfThisWeek, 7))];
}

/** En qué grupo del orden por vencimiento va una tarea. */
export function dueGroup(task: Task, today: string, startsOnMonday: boolean): DueGroup {
  if (!task.due) return "sin_fecha";
  const ends = weekends(today, startsOnMonday);
  if (!ends) return "despues";
  if (task.due < today) return "vencidas";
  if (task.due === today) return "hoy";
  if (task.due <= ends[0]) return "esta_semana";
  if (task.due <= ends[1]) return "proxima_semana";
  return "despues";
}

/** Las filas de la lista, con sus grupos si el orden agrupa. */
export function listRows(
  tasks: Task[],
  filters: ListFilters,
  sort: ListSort,
  today: string,
  weekStartsOnMonday: boolean,
): ListRow[] {
  const indices = tasks.map((_tarea, i) => i).filter((i) => isTaskVisible(tasks, i, filters, today));
  const families = visibleFamilies(tasks, indices);
  const roots = [...families.keys()];

  if (sort === "proyecto") {
    // Cada familia va bajo cada proyecto de su raíz (en orden alfabético), y al final las sin proyecto.
    const projects = [...new Set(roots.flatMap((root) => tasks[root].projects))].sort((a, b) => a.localeCompare(b));
    const rows: ListRow[] = [];
    for (const project of projects) {
      for (const root of roots) {
        if (tasks[root].projects.includes(project)) rows.push(...families.get(root)!.map((index) => ({ index, group: { kind: "proyecto" as const, which: project } })));
      }
    }
    for (const root of roots) {
      if (!tasks[root].projects.length) rows.push(...families.get(root)!.map((index) => ({ index, group: { kind: "proyecto" as const, which: null } })));
    }
    return rows;
  }

  if (sort === "prioridad") {
    roots.sort((a, b) => (tasks[a].priority ?? "Z{").localeCompare(tasks[b].priority ?? "Z{") || compareDates(tasks[a].due, tasks[b].due) || a - b);
  } else if (sort === "vence") {
    roots.sort((a, b) => compareDates(tasks[a].due, tasks[b].due) || a - b);
  }
  return roots.flatMap((root) => {
    const group = sort === "vence" ? { kind: "vencimiento" as const, which: dueGroup(tasks[root], today, weekStartsOnMonday) } : null;
    return families.get(root)!.map((index) => ({ index, group }));
  });
}

/**
 * Las etiquetas de la barra de filtros con cuántas tareas abiertas las tienen: de más a menos y
 * luego por nombre. No dependen de los filtros elegidos (como en Tuxedo).
 */
export function tagsWithCount(tasks: Task[], kind: TagKind): [string, number][] {
  const counts = new Map<string, number>();
  for (const task of tasks) {
    if (task.done) continue;
    const tags = kind === "proyecto" ? task.projects : kind === "contexto" ? task.contexts : task.personas;
    for (const name of new Set(tags)) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Cuántas tareas abiertas coinciden con una búsqueda guardada. */
export function searchCount(tasks: Task[], search: string): number {
  return tasks.filter((task) => !task.done && matchesInOrder(bodyWithoutPrefixes(task.line), search) !== null).length;
}

/** Cuántas tareas abiertas hay (para el botón de la barra lateral). */
export const countOpen = (tasks: Task[]) => tasks.filter((task) => !task.done).length;

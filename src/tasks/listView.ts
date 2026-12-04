/*! Ant: filtros y órdenes portados de Tuxedo (https://github.com/webstonehq/tuxedo), licencia MIT,
 * © 2026 Webstone Technologies Inc. Texto completo en THIRD_PARTY_LICENSES.md. */
// Qué tareas se ven en la lista y en qué orden, como en Tuxedo Task: filtros por proyecto,
// contexto y persona, búsqueda, hechas y futuras a la vista o no, y cuatro órdenes (prioridad,
// vencimiento con grupos «Vencidas, Hoy, Esta semana…», el del archivo y por proyecto, con un
// grupo por proyecto). Las familias nunca se separan: la tarea de más arriba decide si la familia
// pasa los filtros de proyecto, contexto y búsqueda, y el orden mueve familias enteras.
// Lógica pura, probada en `test/unit/tasks.test.ts`.

import { matchesInOrder, bodyWithoutPrefixes, isFuture, parentIndex, indicesDeLaFamilia, parseDate, familyRoot, addDays, writeDate, type TagKind, type Tarea } from "./todoTxt.ts";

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
function rootPassesFilters(tarea: Tarea, filters: ListFilters): boolean {
  if (filters.project && !tarea.projects.includes(filters.project)) return false;
  if (filters.context && !tarea.contexts.includes(filters.context)) return false;
  const search = filters.search.trim();
  return !search || matchesInOrder(bodyWithoutPrefixes(tarea.linea), search) !== null;
}

/** Si la tarea se ve por sí misma (hecha o futura, según lo que se muestra). */
function isShownByState(tarea: Tarea, filters: ListFilters, hoy: string): boolean {
  if (tarea.done && !filters.showDone) return false;
  return filters.showFuture || !isFuture(tarea, hoy);
}

/**
 * Si la tarea `indice` se ve con estos filtros. La raíz de su familia decide proyecto, contexto y
 * búsqueda; con una persona elegida, basta que alguien de la familia (a la vista) la tenga
 * asignada, así se ve la subtarea de alguien junto a su padre.
 */
export function isTaskVisible(tasks: Tarea[], index: number, filters: ListFilters, hoy: string): boolean {
  if (!isShownByState(tasks[index], filters, hoy)) return false;
  const root = familyRoot(tasks, index);
  if (!rootPassesFilters(tasks[root], filters)) return false;
  if (!filters.persona) return true;
  return indicesDeLaFamilia(tasks, root).some((i) => isShownByState(tasks[i], filters, hoy) && tasks[i].personas.includes(filters.persona!));
}

/** La raíz visible de una tarea: su antepasado más alto que también se ve (o ella misma). */
function visibleRoot(tasks: Tarea[], index: number, visible: Set<number>): number {
  let root = index;
  for (let padre = parentIndex(tasks, root); padre !== null && visible.has(padre); padre = parentIndex(tasks, root)) root = padre;
  return root;
}

/** Agrupa los índices visibles por familia (raíz visible → miembros en el orden del archivo), en orden de aparición. */
function visibleFamilies(tasks: Tarea[], indices: number[]): Map<number, number[]> {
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
function weekends(hoy: string, startsOnMonday: boolean): [string, string] | null {
  const day = parseDate(hoy);
  if (!day) return null;
  const daysSinceStart = startsOnMonday ? (day.getUTCDay() + 6) % 7 : day.getUTCDay();
  const endOfThisWeek = addDays(day, 6 - daysSinceStart);
  return [writeDate(endOfThisWeek), writeDate(addDays(endOfThisWeek, 7))];
}

/** En qué grupo del orden por vencimiento va una tarea. */
export function dueGroup(tarea: Tarea, hoy: string, startsOnMonday: boolean): DueGroup {
  if (!tarea.due) return "sin_fecha";
  const ends = weekends(hoy, startsOnMonday);
  if (!ends) return "despues";
  if (tarea.due < hoy) return "vencidas";
  if (tarea.due === hoy) return "hoy";
  if (tarea.due <= ends[0]) return "esta_semana";
  if (tarea.due <= ends[1]) return "proxima_semana";
  return "despues";
}

/** Las filas de la lista, con sus grupos si el orden agrupa. */
export function listRows(
  tasks: Tarea[],
  filters: ListFilters,
  sort: ListSort,
  hoy: string,
  weekStartsOnMonday: boolean,
): ListRow[] {
  const indices = tasks.map((_tarea, i) => i).filter((i) => isTaskVisible(tasks, i, filters, hoy));
  const families = visibleFamilies(tasks, indices);
  const roots = [...families.keys()];

  if (sort === "proyecto") {
    // Cada familia va bajo cada proyecto de su raíz (en orden alfabético), y al final las sin proyecto.
    const projects = [...new Set(roots.flatMap((root) => tasks[root].projects))].sort((a, b) => a.localeCompare(b));
    const rows: ListRow[] = [];
    for (const project of projects) {
      for (const root of roots) {
        if (tasks[root].projects.includes(project)) rows.push(...families.get(root)!.map((index) => ({ index: index, group: { kind: "proyecto" as const, which: project } })));
      }
    }
    for (const raiz of roots) {
      if (!tasks[raiz].projects.length) rows.push(...families.get(raiz)!.map((index) => ({ index: index, group: { kind: "proyecto" as const, which: null } })));
    }
    return rows;
  }

  if (sort === "prioridad") {
    roots.sort((a, b) => (tasks[a].priority ?? "Z{").localeCompare(tasks[b].priority ?? "Z{") || compareDates(tasks[a].due, tasks[b].due) || a - b);
  } else if (sort === "vence") {
    roots.sort((a, b) => compareDates(tasks[a].due, tasks[b].due) || a - b);
  }
  return roots.flatMap((root) => {
    const group = sort === "vence" ? { kind: "vencimiento" as const, which: dueGroup(tasks[root], hoy, weekStartsOnMonday) } : null;
    return families.get(root)!.map((index) => ({ index: index, group: group }));
  });
}

/**
 * Las etiquetas de la barra de filtros con cuántas tareas abiertas las tienen: de más a menos y
 * luego por nombre. No dependen de los filtros elegidos (como en Tuxedo).
 */
export function tagsWithCount(tasks: Tarea[], kind: TagKind): [string, number][] {
  const counts = new Map<string, number>();
  for (const tarea of tasks) {
    if (tarea.done) continue;
    const tags = kind === "proyecto" ? tarea.projects : kind === "contexto" ? tarea.contexts : tarea.personas;
    for (const nombre of new Set(tags)) counts.set(nombre, (counts.get(nombre) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Cuántas tareas abiertas coinciden con una búsqueda guardada. */
export function searchCount(tasks: Tarea[], search: string): number {
  return tasks.filter((tarea) => !tarea.done && matchesInOrder(bodyWithoutPrefixes(tarea.linea), search) !== null).length;
}

/** Cuántas tareas abiertas hay (para el botón de la barra lateral). */
export const countOpen = (tasks: Tarea[]) => tasks.filter((tarea) => !tarea.done).length;

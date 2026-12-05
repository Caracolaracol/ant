/*! Ant: filtros y órdenes portados de Tuxedo (https://github.com/webstonehq/tuxedo), licencia MIT,
 * © 2026 Webstone Technologies Inc. Texto completo en THIRD_PARTY_LICENSES.md. */
// Which tasks show in the list and in what order, as in Tuxedo Task: filters by project, context
// and persona, search, done and future ones shown or not, and four sort orders (priority, due date
// with groups «Overdue, Today, This week…», the file's order and by project, with a group per
// project). Families are never split: the topmost task decides whether the family passes the
// project, context and search filters, and sorting moves whole families.
// Pure logic, tested in `test/unit/tasks.test.ts`.

import { matchesInOrder, bodyWithoutPrefixes, isFuture, parentIndex, familyIndices, parseDate, familyRoot, addDays, writeDate, type TagKind, type Task } from "./todoTxt.ts";

export type ListSort = "prioridad" | "vence" | "archivo" | "proyecto";
export const SORTS: ListSort[] = ["prioridad", "vence", "archivo", "proyecto"];

/** The groups of the due-date order. */
export type DueGroup = "vencidas" | "hoy" | "esta_semana" | "proxima_semana" | "despues" | "sin_fecha";

/** What decides what shows. */
export interface ListFilters {
  project: string | null;
  context: string | null;
  persona: string | null;
  search: string;
  showDone: boolean;
  showFuture: boolean;
}

/** A row of the list: which task (its index in the file) and under which group it goes, if the order groups. */
export interface ListRow {
  index: number;
  group: { kind: "vencimiento"; which: DueGroup } | { kind: "proyecto"; which: string | null } | null;
}

/** Whether a task passes the project, context and search filter (the search, letters in order in its text). */
function rootPassesFilters(task: Task, filters: ListFilters): boolean {
  if (filters.project && !task.projects.includes(filters.project)) return false;
  if (filters.context && !task.contexts.includes(filters.context)) return false;
  const search = filters.search.trim();
  return !search || matchesInOrder(bodyWithoutPrefixes(task.line), search) !== null;
}

/** Whether the task shows by itself (done or future, according to what's shown). */
function isShownByState(task: Task, filters: ListFilters, today: string): boolean {
  if (task.done && !filters.showDone) return false;
  return filters.showFuture || !isFuture(task, today);
}

/**
 * Whether task `index` shows with these filters. The root of its family decides project, context
 * and search; with a persona chosen, it's enough that someone in the (visible) family has it
 * assigned, so someone's subtask shows next to its parent.
 */
export function isTaskVisible(tasks: Task[], index: number, filters: ListFilters, today: string): boolean {
  if (!isShownByState(tasks[index], filters, today)) return false;
  const root = familyRoot(tasks, index);
  if (!rootPassesFilters(tasks[root], filters)) return false;
  if (!filters.persona) return true;
  return familyIndices(tasks, root).some((i) => isShownByState(tasks[i], filters, today) && tasks[i].personas.includes(filters.persona!));
}

/** A task's visible root: its highest ancestor that also shows (or itself). */
function visibleRoot(tasks: Task[], index: number, visible: Set<number>): number {
  let root = index;
  for (let parent = parentIndex(tasks, root); parent !== null && visible.has(parent); parent = parentIndex(tasks, root)) root = parent;
  return root;
}

/** Groups the visible indices by family (visible root → members in file order), in order of appearance. */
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

/** Compares two dates as text, with the missing ones at the end. */
const compareDates = (a: string | null, b: string | null) => (a ?? "z").localeCompare(b ?? "z");

/** The last day of this week and of next week (the week starts on Monday or Sunday). */
function weekends(today: string, startsOnMonday: boolean): [string, string] | null {
  const day = parseDate(today);
  if (!day) return null;
  const daysSinceStart = startsOnMonday ? (day.getUTCDay() + 6) % 7 : day.getUTCDay();
  const endOfThisWeek = addDays(day, 6 - daysSinceStart);
  return [writeDate(endOfThisWeek), writeDate(addDays(endOfThisWeek, 7))];
}

/** Which group of the due-date order a task goes in. */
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

/** The rows of the list, with their groups if the order groups. */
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
    // Each family goes under each project of its root (alphabetically), and at the end those without a project.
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
 * The filter bar's tags with how many open tasks have them: from most to fewest and then by name.
 * They don't depend on the chosen filters (as in Tuxedo).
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

/** How many open tasks match a saved search. */
export function searchCount(tasks: Task[], search: string): number {
  return tasks.filter((task) => !task.done && matchesInOrder(bodyWithoutPrefixes(task.line), search) !== null).length;
}

/** How many open tasks there are (for the sidebar button). */
export const countOpen = (tasks: Task[]) => tasks.filter((task) => !task.done).length;

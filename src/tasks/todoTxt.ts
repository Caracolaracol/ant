/*! Ant: recurrencia y umbral portados de Tuxedo (https://github.com/webstonehq/tuxedo), licencia MIT,
 * © 2026 Webstone Technologies Inc. Texto completo en THIRD_PARTY_LICENSES.md. */
// A chamber's tasks in todo.txt format (http://todotxt.org), with Tuxedo Task's extensions
// (`~/Code/tuxedo`), so the same `todo.txt` can be opened with both apps:
//   (A) 2026-04-28 Call the dentist @phone +health ::ana due:2026-05-08 rec:+1m t:-3d
// · `(A)` priority, the creation date, `+project`, `@context`, `::persona` (whose turn it is),
//   `due:` due date, `rec:` recurrence, `t:` since when it shows (threshold) and `note:` a linked
//   note (a path) or `note:"…"` notes written on the same line.
// · Done: `x 2026-05-05 2026-05-01 …` (completion date and creation date).
// · Subtasks: two spaces of indent per level. A task and the ones below it with more indent are
//   a family: they're completed, deleted, moved and edited together.
// Everything here is pure logic (without the window or the disk) so it can be tested separately
// (`test/unit/tasks.test.ts`); that's why it imports with explicit `.ts`.

/** A parsed `todo.txt` line. `line` is the text without the indent. */
export interface Task {
  line: string;
  done: boolean;
  completionDate: string | null;
  priority: string | null;
  creationDate: string | null;
  projects: string[];
  contexts: string[];
  personas: string[];
  due: string | null;
  /** `rec:` value as is (for example `+1m`); it's parsed only when completing. */
  recurrence: string | null;
  /** `t:` value as is (`2026-08-01` or `-3d`). */
  threshold: string | null;
  /** What's written in `note:"…"`, split into sentences. */
  notesInLine: string[];
  /** Path of `note:path` (a note of the chamber), or `null`. */
  noteLink: string | null;
  /** Indent levels (two spaces each). */
  level: number;
}

// ── Dates: always as `YYYY-MM-DD` text, with arithmetic in UTC so the time zone doesn't move the day ──

const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

/** Today in the computer's time zone, as `YYYY-MM-DD`. */
export function todayDate(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Parses `YYYY-MM-DD` as a real day (2026-02-30 isn't one), or `null`. */
export function parseDate(text: string): Date | null {
  if (!DATE_FORMAT.test(text)) return null;
  const [year, month, day] = text.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}

/** A day (from `parseDate` or the arithmetic below) as `YYYY-MM-DD`. */
export function writeDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The day `amount` days later (or earlier, if negative). */
export function addDays(date: Date, amount: number): Date {
  return new Date(date.getTime() + amount * 86_400_000);
}

/** The day `amount` months later (or earlier); January 31 plus a month is the last day of February. */
export function addMonths(date: Date, amount: number): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + amount;
  const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), lastDayOfMonth)));
}

/** Whether the day is Saturday or Sunday. */
const isWeekend = (date: Date) => date.getUTCDay() === 0 || date.getUTCDay() === 6;

/** Moves forward (or back) `amount` business days, Monday to Friday. */
export function addBusinessDays(date: Date, amount: number): Date {
  const step = amount < 0 ? -1 : 1;
  let remaining = Math.abs(amount);
  let result = date;
  while (remaining > 0) {
    result = addDays(result, step);
    if (!isWeekend(result)) remaining--;
  }
  return result;
}

/** Days from `from` to `to` (negative if `to` is earlier); `null` if either isn't a date. */
export function daysBetween(from: string, to: string): number | null {
  const start = parseDate(from), end = parseDate(to);
  return start && end ? Math.round((end.getTime() - start.getTime()) / 86_400_000) : null;
}

// ── Reading a line ──

/** Indent levels of a line: two spaces per level (tabs don't count). */
export function indentLevel(rawLine: string): number {
  return Math.floor((rawLine.length - rawLine.replace(/^ +/, "").length) / 2);
}

/** If the line starts with `x ` (done): returns what follows, or `null`. */
function removeDoneMark(text: string): string | null {
  return /^x[ \t]/.test(text) ? text.slice(2).trimStart() : null;
}

/** If the text starts with a real `YYYY-MM-DD` date followed by a space (or nothing): [date, rest]. */
function takeLeadingDate(text: string): [string, string] | null {
  const candidate = text.slice(0, 10);
  if (!parseDate(candidate)) return null;
  if (text.length === 10) return [candidate, ""];
  return /[ \t]/.test(text[10]) ? [candidate, text.slice(11).trimStart()] : null;
}

/** If the text starts with a priority `(A) `: [letter, rest]. */
function takeLeadingPriority(text: string): [string, string] | null {
  const coincidencia = /^\(([A-Z])\)[ \t]/.exec(text);
  return coincidencia ? [coincidencia[1], text.slice(4).trimStart()] : null;
}

/**
 * The line's words that aren't inside quotes: only those can be tags (so a `::name` written
 * inside `note:"…"` doesn't assign anyone). Returns each word with its position.
 */
export function unquotedWords(text: string): { word: string; start: number }[] {
  const words: { word: string; start: number }[] = [];
  let isQuoted = false;
  for (const coincidencia of text.matchAll(/\S+/g)) {
    const word = coincidencia[0];
    const wasQuoted = isQuoted;
    if ((word.match(/"/g)?.length ?? 0) % 2 !== 0) isQuoted = !isQuoted;
    if (!wasQuoted && !word.includes('"')) words.push({ word, start: coincidencia.index });
  }
  return words;
}

/** Whether the name works for a `+project` or `@context`: without spaces nor `+`, `@` or `:`. */
export function isValidTagName(name: string): boolean {
  return name.length > 0 && !/[\s+@:]/.test(name);
}

/**
 * Whether the name works for a `::persona`: a word starting with a letter or `_`, without quotes
 * or slashes, and that with `::` in front isn't an IPv6 address (`::1`, `::abcd`): that's why
 * `ed` doesn't work and `_ed` does.
 */
export function isValidPersonaName(name: string): boolean {
  return isValidTagName(name)
    && /^[\p{L}_]/u.test(name)
    && !/["'/\\]/.test(name)
    && !/^[0-9a-f]{1,4}$/i.test(name);
}

/** The name of a valid `::persona` word, or `null`. */
export function personaName(word: string): string | null {
  return word.startsWith("::") && isValidPersonaName(word.slice(2)) ? word.slice(2) : null;
}

/** Whether a `key:value` key is valid: it starts with a letter and goes on with letters, digits, `_` or `-`. */
const isValidKey = (key: string) => /^[A-Za-z][A-Za-z0-9_-]*$/.test(key);

/** The first `key:value` value (without quotes) of the line, or `null`. */
function findValue(text: string, key: string): string | null {
  for (const word of text.split(/\s+/)) {
    const separator = word.indexOf(":");
    if (separator <= 0) continue;
    const value = word.slice(separator + 1);
    if (word.slice(0, separator) === key && value && !value.startsWith('"')) return value;
  }
  return null;
}

/** What's written in `note:"…"`, split into sentences (like Tuxedo), or an empty list. */
function findNotesInLine(text: string): string[] {
  const coincidencia = /(?:^|[ \t])note:"([^"]*)"/.exec(text);
  return coincidencia ? coincidencia[1].split(". ") : [];
}

/** Parses a `todo.txt` line (with its indent), or `null` if it's empty. */
export function parseLine(rawLine: string): Task | null {
  const level = indentLevel(rawLine);
  const line = rawLine.trim();
  if (!line) return null;
  let rest = line;
  let done = false;
  let completionDate: string | null = null;
  const unmarked = removeDoneMark(rest);
  if (unmarked !== null) {
    done = true;
    rest = unmarked;
    const withDate = takeLeadingDate(rest);
    if (withDate) [completionDate, rest] = withDate;
  }
  let priority: string | null = null;
  const withPriority = takeLeadingPriority(rest);
  if (withPriority) [priority, rest] = withPriority;
  let creationDate: string | null = null;
  const withCreation = takeLeadingDate(rest);
  if (withCreation) [creationDate, rest] = withCreation;

  const words = rest.split(/\s+/).filter(Boolean);
  const withSign = (sign: string) => words.filter((word) => word.startsWith(sign) && word.length > 1).map((word) => word.slice(1));
  const personas: string[] = [];
  for (const { word } of unquotedWords(rest)) {
    const name = personaName(word);
    if (name && !personas.includes(name)) personas.push(name);
  }
  const link = unquotedWords(rest).map(({ word }) => word).find((word) => word.startsWith("note:") && word.length > 5);
  return {
    line,
    done,
    completionDate,
    priority,
    creationDate,
    projects: withSign("+"),
    contexts: withSign("@"),
    personas,
    due: findValue(rest, "due"),
    recurrence: findValue(rest, "rec"),
    threshold: findValue(rest, "t"),
    notesInLine: findNotesInLine(rest),
    noteLink: link ? link.slice(5) : null,
    level,
  };
}

/** All the tasks of a `todo.txt` (empty lines are skipped). */
export function parseFile(text: string): Task[] {
  return text.split(/\r?\n/).map(parseLine).filter((task): task is Task => task !== null);
}

/** The file's text: each task with its indent, one per line. */
export function writeFile(tasks: Task[]): string {
  return tasks.map((task) => "  ".repeat(task.level) + task.line + "\n").join("");
}

/** The line without the leading `x`, dates or priority. */
export function bodyWithoutPrefixes(line: string): string {
  let rest = line;
  const unmarked = removeDoneMark(rest);
  if (unmarked !== null) {
    rest = unmarked;
    rest = takeLeadingDate(rest)?.[1] ?? rest;
  }
  rest = takeLeadingPriority(rest)?.[1] ?? rest;
  return takeLeadingDate(rest)?.[1] ?? rest;
}

/** Whether a word is a tag or a `key:value` (what isn't the task's text). */
function isMetadataWord(word: string): boolean {
  if (personaName(word)) return true;
  if (/^[+@]./.test(word)) return true;
  const separator = word.indexOf(":");
  return separator > 0 && isValidKey(word.slice(0, separator)) && separator < word.length - 1;
}

/** Only the task's text: without prefixes, tags, `key:value` or `note:"…"`. */
export function onlyText(line: string): string {
  const noNotes = line.replace(/(?:^|[ \t])[A-Za-z][A-Za-z0-9_-]*:"[^"]*"/g, " ");
  return bodyWithoutPrefixes(noNotes.trim()).split(/\s+/).filter((word) => word && !isMetadataWord(word)).join(" ");
}

// ── Changing a task: the new line is always built and parsed again, keeping the indent ──

/** The task with another line (the indent stays the same). */
export function withLine(task: Task, line: string): Task {
  const newItem = parseLine(line) ?? parseLine("tarea")!;
  return { ...newItem, level: task.level };
}

/** The task marked as done today: `x TODAY CREATION body` (without the priority, as todo.txt says). */
export function markDone(task: Task, today: string): Task {
  if (task.done) return task;
  return withLine(task, `x ${today} ${task.creationDate ?? today} ${bodyWithoutPrefixes(task.line)}`);
}

/** The task not completed: without the `x` or the completion date (the priority doesn't come back). */
export function markUndone(task: Task): Task {
  if (!task.done) return task;
  let rest = task.line.replace(/^x[ \t]+/, "");
  if (task.completionDate) rest = takeLeadingDate(rest)?.[1] ?? rest;
  return withLine(task, rest);
}

/** The task with another priority (or none). On a done one it goes after the `x` and its date. */
export function setPriority(task: Task, priority: string | null): Task {
  let prefix = "";
  let content = task.line;
  const unmarked = removeDoneMark(content);
  if (unmarked !== null) {
    const afterDate = takeLeadingDate(unmarked)?.[1] ?? unmarked;
    prefix = task.line.slice(0, task.line.length - afterDate.length);
    content = afterDate;
  }
  const body = takeLeadingPriority(content)?.[1] ?? content;
  const separator = prefix && !/\s$/.test(prefix) ? " " : "";
  return withLine(task, priority ? `${prefix}${separator}(${priority}) ${body}` : `${prefix}${body}`);
}

/** The next priority when pressing `p`: A → B → C → none → A. */
export function nextPriority(priority: string | null): string | null {
  if (priority === null) return "A";
  if (priority === "A") return "B";
  if (priority === "B") return "C";
  return null;
}

/** Which kind of tag: project `+`, context `@` or persona `::`. */
export type TagKind = "proyecto" | "contexto" | "persona";
export const TAG_SIGN: Record<TagKind, string> = { proyecto: "+", contexto: "@", persona: "::" };
/** The CSS class that colors each kind of tag (the `TagKind` values are keys saved in the options). */
export const TAG_CLASS: Record<TagKind, string> = { proyecto: "tag-project", contexto: "tag-context", persona: "tag-persona" };

/** The task's tags of that kind. */
export function taskTags(task: Task, kind: TagKind): string[] {
  return kind === "proyecto" ? task.projects : kind === "contexto" ? task.contexts : task.personas;
}

/** Whether the name works for that kind of tag. */
export function isValidNameFor(kind: TagKind, name: string): boolean {
  return kind === "persona" ? isValidPersonaName(name) : isValidTagName(name);
}

/** The task with the tag added at the end (if it already had it, the same). */
export function addTag(task: Task, kind: TagKind, name: string): Task {
  if (taskTags(task, kind).includes(name)) return task;
  return withLine(task, `${task.line.trimEnd()} ${TAG_SIGN[kind]}${name}`);
}

/** The task without that tag (every time it appears outside quotes). */
export function removeTag(task: Task, kind: TagKind, name: string): Task {
  const sought = `${TAG_SIGN[kind]}${name}`;
  let line = task.line;
  for (const { word, start } of unquotedWords(task.line).reverse()) {
    if (word !== sought) continue;
    const end = start + word.length;
    const withSpace = /\s/.test(line[end] ?? "") ? end + 1 : end;
    line = line.slice(0, start) + line.slice(withSpace);
  }
  return withLine(task, line.trimEnd());
}

/** Adds the tag if missing or removes it if present (the `c` and `m` keys). */
export function toggleTag(task: Task, kind: TagKind, name: string): Task {
  return taskTags(task, kind).includes(name) ? removeTag(task, kind, name) : addTag(task, kind, name);
}

/**
 * The line with `key:value` changed (the first; repeated ones are removed), added at the end if
 * it wasn't there, or removed if `value` is `null`. It doesn't touch text between quotes.
 */
export function changeValueInLine(line: string, key: string, value: string | null): string {
  const prefix = `${key}:`;
  const found = unquotedWords(line).filter(({ word }) => word.startsWith(prefix));
  let result = line;
  found.reverse().forEach(({ word, start }, positionFromEnd) => {
    const isFirst = positionFromEnd === found.length - 1;
    const end = start + word.length;
    if (isFirst && value !== null) {
      result = result.slice(0, start) + prefix + value + result.slice(end);
    } else {
      const from = start > 0 && /[ \t]/.test(result[start - 1]) ? start - 1 : start;
      result = result.slice(0, from) + result.slice(end);
    }
  });
  if (found.length === 0 && value !== null) result = `${result.trimEnd()} ${prefix}${value}`;
  return result;
}

/** The task with `due:`, `rec:`, `t:` or `note:` changed or removed. */
export function changeValue(task: Task, key: string, value: string | null): Task {
  return withLine(task, changeValueInLine(task.line, key, value));
}

// ── Families: a task and its subtasks ──

/** The index of a task's parent (the nearest one above with less indent), or `null`. */
export function parentIndex(tasks: Task[], index: number): number | null {
  const level = tasks[index]?.level ?? 0;
  for (let i = index - 1; i >= 0; i--) if (tasks[i].level < level) return i;
  return null;
}

/** The indices of a task's family: itself and the following ones with more indent. */
export function familyIndices(tasks: Task[], index: number): number[] {
  const indices = [index];
  for (let i = index + 1; i < tasks.length && tasks[i].level > tasks[index].level; i++) indices.push(i);
  return indices;
}

/** The topmost task of the family (the one deciding the filters for all). */
export function familyRoot(tasks: Task[], index: number): number {
  let root = index;
  for (let parent = parentIndex(tasks, root); parent !== null; parent = parentIndex(tasks, root)) root = parent;
  return root;
}

// ── Recurrence (`rec:`) and threshold (`t:`) ──

export type TimeUnit = "d" | "b" | "w" | "m" | "y";

/** `rec:[+]N unit`: every N days (d), business days (b), weeks, months or years; `+` is strict (counts from the previous due date). */
export interface Recurrence {
  strict: boolean;
  amount: number;
  unit: TimeUnit;
}

/** Parses the `rec:` value (`+1m`, `3b`…), or `null` if it can't be understood. */
export function parseRecurrence(value: string): Recurrence | null {
  const coincidencia = /^(\+?)(\d+)([dbwmy])$/.exec(value);
  if (!coincidencia || Number(coincidencia[2]) === 0) return null;
  return { strict: coincidencia[1] === "+", amount: Number(coincidencia[2]), unit: coincidencia[3] as TimeUnit };
}

/** The day `amount` units later (or earlier, if negative). */
export function advanceDate(date: Date, amount: number, unit: TimeUnit): Date {
  if (unit === "d") return addDays(date, amount);
  if (unit === "w") return addDays(date, amount * 7);
  if (unit === "m") return addMonths(date, amount);
  if (unit === "y") return addMonths(date, amount * 12);
  return addBusinessDays(date, amount);
}

/**
 * The line of the next occurrence of a recurring task, when completing it: with `due:` moved (from
 * its due date if strict, or from today) and created today, with its priority. `null` if it doesn't apply.
 */
export function nextOccurrenceLine(task: Task, today: string): string | null {
  const recurrence = task.recurrence ? parseRecurrence(task.recurrence) : null;
  const todayDate = parseDate(today);
  if (!recurrence || !todayDate) return null;
  const from = recurrence.strict ? (task.due && parseDate(task.due)) || todayDate : todayDate;
  const nextIsDue = writeDate(advanceDate(from, recurrence.amount, recurrence.unit));
  let alreadyHasDue = false;
  const words = bodyWithoutPrefixes(task.line).split(/\s+/).filter(Boolean).flatMap((word) => {
    if (!word.startsWith("due:") || word.length === 4) return [word];
    if (alreadyHasDue) return [];
    alreadyHasDue = true;
    return [`due:${nextIsDue}`];
  });
  if (!alreadyHasDue) words.push(`due:${nextIsDue}`);
  return `${task.priority ? `(${task.priority}) ` : ""}${today} ${words.join(" ")}`;
}

/** What identifies a recurring task without its due date (so the next one isn't created twice). */
function recurrenceIdentity(line: string): string {
  return bodyWithoutPrefixes(line).split(/\s+/).filter((word) => word && !word.startsWith("due:")).join(" ");
}

/** The day a task with `t:` shows from (a date, or relative to its due or creation date), or `null`. */
export function thresholdDay(task: Task): string | null {
  if (!task.threshold) return null;
  if (parseDate(task.threshold)) return task.threshold;
  const coincidencia = /^([+-]?)(\d+)([dbwm])$/.exec(task.threshold);
  const anchor = parseDate(task.due ?? "") ?? parseDate(task.creationDate ?? "");
  if (!coincidencia || !anchor) return null;
  const amount = Number(coincidencia[2]) * (coincidencia[1] === "-" ? -1 : 1);
  return writeDate(advanceDate(anchor, amount, coincidencia[3] as TimeUnit));
}

/** Whether the task doesn't show yet (its threshold is after today). A threshold that can't be understood doesn't hide it. */
export function isFuture(task: Task, today: string): boolean {
  const day = thresholdDay(task);
  return day !== null && day > today;
}

// ── Changes to the list: they return a new list (the previous one stays for undo) ──

/** Result of completing or reopening: the new list and, if created, where the next occurrence ended up. */
export interface CompletionResult {
  tasks: Task[];
  nextIndex: number | null;
}

/**
 * Completes the task and its whole family (or reopens it, if it was done). If it's recurring, adds
 * the next occurrence after the family, unless an equal open one already exists.
 */
export function toggleDone(tasks: Task[], index: number, today: string): CompletionResult {
  const task = tasks[index];
  const family = familyIndices(tasks, index);
  const newOnes = tasks.slice();
  for (const i of family) newOnes[i] = task.done ? markUndone(newOnes[i]) : markDone(newOnes[i], today);
  if (task.done) return { tasks: newOnes, nextIndex: null };
  const nextLine = nextOccurrenceLine(task, today);
  if (!nextLine) return { tasks: newOnes, nextIndex: null };
  const identity = recurrenceIdentity(nextLine);
  const alreadyExists = newOnes.some((other, i) => i !== index && !other.done && recurrenceIdentity(other.line) === identity);
  if (alreadyExists) return { tasks: newOnes, nextIndex: null };
  const nextIndex = index + family.length;
  newOnes.splice(nextIndex, 0, { ...parseLine(nextLine)!, level: task.level });
  return { tasks: newOnes, nextIndex };
}

/** Completes several (each with its family); only the chosen ones create their next occurrence. */
export function completeMany(tasks: Task[], indices: number[], today: string): Task[] {
  let result = tasks;
  // Bottom to top: that way inserting the next occurrence doesn't shift the remaining indices.
  for (const index of [...new Set(indices)].sort((a, b) => b - a)) {
    if (!result[index] || result[index].done) continue;
    result = toggleDone(result, index, today).tasks;
  }
  return result;
}

/** Deletes several tasks, each with its family. */
export function deleteMany(tasks: Task[], indices: number[]): Task[] {
  const removed = new Set(indices.flatMap((index) => (tasks[index] ? familyIndices(tasks, index) : [])));
  return tasks.filter((_tarea, i) => !removed.has(i));
}

/** Shifts the family one level right (makes it a subtask of the one above) or left. */
export function shiftIndent(tasks: Task[], index: number, step: 1 | -1): Task[] {
  const task = tasks[index];
  if (!task) return tasks;
  if (step < 0 && task.level === 0) return tasks;
  // It can only be a subtask of the one above if it ends up at most one level deeper than it.
  if (step > 0 && (index === 0 || tasks[index - 1].level < task.level)) return tasks;
  const family = new Set(familyIndices(tasks, index));
  return tasks.map((other, i) => (family.has(i) ? { ...other, level: other.level + step } : other));
}

/** Whether it can be shifted right (there's a task above that can be its parent). */
export const canIndentInto = (tasks: Task[], index: number) =>
  index > 0 && tasks[index - 1].level >= (tasks[index]?.level ?? 0);

/** A draft line (adding or editing a family): its level relative to the first and its text. */
export interface DraftLine {
  level: number;
  text: string;
}

/** A new task: with today's creation date if it has none (after the priority). */
export function newLine(text: string, today: string): string {
  const clean = text.trim();
  if (/^x[ \t]/.test(clean)) return clean;
  const withPriority = takeLeadingPriority(clean);
  const body = withPriority ? withPriority[1] : clean;
  if (takeLeadingDate(body)) return clean;
  return withPriority ? `(${withPriority[0]}) ${today} ${body}` : `${today} ${body}`;
}

/** The draft lines as tasks starting at `baseLevel` (empty ones are skipped). */
function draftTasks(lines: DraftLine[], baseLevel: number, prepareLine: (text: string) => string): Task[] {
  return lines
    .filter((line) => line.text.trim())
    .map((line) => ({ ...parseLine(prepareLine(line.text))!, level: baseLevel + line.level }));
}

/** Adds a new family at the end of the list; returns the list and where it ended up. */
export function addFamily(tasks: Task[], lines: DraftLine[], today: string): { tasks: Task[]; index: number } {
  const newOnes = draftTasks(lines, 0, (text) => newLine(text, today));
  return { tasks: [...tasks, ...newOnes], index: tasks.length };
}

/**
 * Replaces the family at `index` with the draft lines (the first is the task itself). New subtasks
 * get today's creation date; existing ones stay as they were written.
 */
export function replaceFamily(tasks: Task[], index: number, lines: DraftLine[], today: string): Task[] {
  const family = familyIndices(tasks, index);
  const previousLines = new Set(family.map((i) => tasks[i].line));
  const newOnes = draftTasks(lines, tasks[index].level, (text) => (previousLines.has(text.trim()) ? text.trim() : newLine(text, today)));
  const result = tasks.slice();
  result.splice(index, family.length, ...newOnes);
  return result;
}

/** A family's lines to edit it in the draft (levels relative to the first). */
export function familyLines(tasks: Task[], index: number): DraftLine[] {
  return familyIndices(tasks, index).map((i) => ({ level: tasks[i].level - tasks[index].level, text: tasks[i].line }));
}

/**
 * Archiving: done tasks move to `done.txt`. An open subtask of a done parent stays (and moves up to
 * the level it should have), so nothing pending is archived.
 */
export function splitDone(tasks: Task[]): { remaining: Task[]; archived: Task[] } {
  const remaining = tasks.filter((task) => !task.done);
  const archived = tasks.filter((task) => task.done).map((task) => ({ ...task, level: 0 }));
  return { remaining: normalizeIndents(remaining), archived };
}

/** Fixes the indents left jumping more than one level (when a parent in the middle is removed). */
export function normalizeIndents(tasks: Task[]): Task[] {
  const result: Task[] = [];
  for (const task of tasks) {
    const max = result.length ? result[result.length - 1].level + 1 : 0;
    result.push(task.level > max ? { ...task, level: max } : task);
  }
  return result;
}

// ── Linked notes ──

/**
 * The tasks folder: `Tasks`, with the `todo.txt`, the `done.txt` and the tasks' notes
 * (`note:Tasks/…`). It goes inside the chamber (with one list per chamber) or inside the «queen's
 * chamber» (with one for the whole anthill); Rust creates it (`prepare_tasks_folder`) when the list
 * is turned on, and it's never deleted when it's turned off.
 */
export const TASK_NOTES_FOLDER = "Tasks";

/** The anthill chamber where the whole anthill's task list goes, as in a colony. */
export const QUEENS_CHAMBER = "Queen's chamber";

/** The name of the queen's chamber: the existing one (ignoring case) or `Queen's chamber`. */
export function queensChamberName(anthillChambers: string[]): string {
  return anthillChambers.find((name) => name.toLowerCase() === QUEENS_CHAMBER.toLowerCase()) ?? QUEENS_CHAMBER;
}

/** A file name from the task's text: lowercase, without accents, with dashes. */
export function fileNameForTask(task: Task): string {
  const text = onlyText(task.line) || "task";
  const name = text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${(name || "task").slice(0, 60)}.md`;
}

/** The initial text of a task's note (like Tuxedo's template): its title and its data. */
export function initialNoteText(task: Task, dataNames: Record<"priority" | "created" | "due" | "projects" | "contexts" | "personas" | "data" | "notes", string>): string {
  const rows: string[] = [];
  if (task.priority) rows.push(`- ${dataNames.priority}: ${task.priority}`);
  if (task.creationDate) rows.push(`- ${dataNames.created}: ${task.creationDate}`);
  if (task.due) rows.push(`- ${dataNames.due}: ${task.due}`);
  if (task.projects.length) rows.push(`- ${dataNames.projects}: ${task.projects.map((name) => `+${name}`).join(" ")}`);
  if (task.contexts.length) rows.push(`- ${dataNames.contexts}: ${task.contexts.map((name) => `@${name}`).join(" ")}`);
  if (task.personas.length) rows.push(`- ${dataNames.personas}: ${task.personas.map((name) => `::${name}`).join(" ")}`);
  return `# ${onlyText(task.line) || "Task"}\n\n## ${dataNames.data}\n\n${rows.join("\n")}${rows.length ? "\n" : ""}\n## ${dataNames.notes}\n\n`;
}

// ── Search ──

/**
 * Whether the letters of `search` appear in `text` in order (with anything in between), ignoring
 * case: returns their positions (to highlight them), or `null`.
 */
export function matchesInOrder(text: string, search: string): number[] | null {
  if (!search) return null;
  const letters = [...search.toLowerCase()];
  const positions: number[] = [];
  let next = 0;
  [...text].forEach((letter, position) => {
    if (next < letters.length && letter.toLowerCase() === letters[next]) {
      positions.push(position);
      next++;
    }
  });
  return next === letters.length ? positions : null;
}

// ── Parts of the line to show it in colors (in Details) ──

export type PartKind = "text" | "priority" | "date" | "project" | "context" | "persona" | "value" | "link" | "done";

/** The line in parts: each with its kind, to draw it highlighted. */
export function lineParts(line: string): { text: string; kind: PartKind }[] {
  const parts: { text: string; kind: PartKind }[] = [];
  const done = /^x[ \t]/.test(line);
  for (const coincidencia of line.matchAll(/(\s+)|(\S+)/g)) {
    const word = coincidencia[0];
    let kind: PartKind = done ? "done" : "text";
    if (/^\s+$/.test(word)) kind = "text";
    else if (/^\([A-Z]\)$/.test(word)) kind = "priority";
    else if (parseDate(word)) kind = "date";
    else if (/^https?:\/\/\S+$/.test(word)) kind = "link";
    else if (personaName(word)) kind = "persona";
    else if (/^\+\S/.test(word)) kind = "project";
    else if (/^@\S/.test(word)) kind = "context";
    else if (isMetadataWord(word)) kind = "value";
    parts.push({ text: word, kind });
  }
  return parts;
}

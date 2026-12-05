/*! Ant: recurrencia y umbral portados de Tuxedo (https://github.com/webstonehq/tuxedo), licencia MIT,
 * © 2026 Webstone Technologies Inc. Texto completo en THIRD_PARTY_LICENSES.md. */
// Las tareas de una cámara en formato todo.txt (http://todotxt.org), con las extensiones de Tuxedo
// Task (`~/Code/tuxedo`), así el mismo `todo.txt` se puede abrir con las dos apps:
//   (A) 2026-04-28 Llamar al dentista @teléfono +salud ::ana due:2026-05-08 rec:+1m t:-3d
// · `(A)` prioridad, la fecha de creación, `+proyecto`, `@contexto`, `::persona` (a quién le toca),
//   `due:` vence, `rec:` recurrencia, `t:` desde cuándo se muestra (umbral) y `note:` una nota
//   enlazada (una ruta) o `note:"…"` notas escritas en la misma línea.
// · Hecha: `x 2026-05-05 2026-05-01 …` (fecha en que se terminó y la de creación).
// · Subtareas: dos espacios de sangría por nivel. Una tarea y las que tiene debajo con más
//   sangría son una familia: se completan, borran, mueven y editan juntas.
// Todo aquí es lógica pura (sin la ventana ni el disco) para probarla aparte
// (`test/unit/tasks.test.ts`); por eso importa con `.ts` explícito.

/** Una línea de `todo.txt` ya interpretada. `linea` es el texto sin la sangría. */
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
  /** Valor de `rec:` tal cual (por ejemplo `+1m`); se interpreta solo al completar. */
  recurrence: string | null;
  /** Valor de `t:` tal cual (`2026-08-01` o `-3d`). */
  threshold: string | null;
  /** Lo escrito en `note:"…"`, separado en oraciones. */
  notesInLine: string[];
  /** Ruta de `note:ruta` (una nota de la cámara), o `null`. */
  noteLink: string | null;
  /** Niveles de sangría (dos espacios cada uno). */
  level: number;
}

// ── Fechas: siempre como texto `AAAA-MM-DD`, con cuentas en UTC para que la zona horaria no mueva el día ──

const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

/** El día de hoy en la zona del computador, como `AAAA-MM-DD`. */
export function todayDate(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Interpreta `AAAA-MM-DD` como un día real (el 2026-02-30 no lo es), o `null`. */
export function parseDate(text: string): Date | null {
  if (!DATE_FORMAT.test(text)) return null;
  const [year, month, day] = text.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}

/** Un día (de `interpretarFecha` o las cuentas de abajo) como `AAAA-MM-DD`. */
export function writeDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** El día `cantidad` días después (o antes, si es negativa). */
export function addDays(date: Date, amount: number): Date {
  return new Date(date.getTime() + amount * 86_400_000);
}

/** El día `cantidad` meses después (o antes); el 31 de enero más un mes es el último de febrero. */
export function addMonths(date: Date, amount: number): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + amount;
  const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), lastDayOfMonth)));
}

/** Si el día es sábado o domingo. */
const isWeekend = (date: Date) => date.getUTCDay() === 0 || date.getUTCDay() === 6;

/** Avanza (o retrocede) `cantidad` días hábiles, de lunes a viernes. */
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

/** Días que van de `desde` a `hasta` (negativo si `hasta` es antes); `null` si alguna no es fecha. */
export function daysBetween(from: string, to: string): number | null {
  const start = parseDate(from), end = parseDate(to);
  return start && end ? Math.round((end.getTime() - start.getTime()) / 86_400_000) : null;
}

// ── Leer una línea ──

/** Niveles de sangría de una línea: dos espacios por nivel (los tabuladores no cuentan). */
export function indentLevel(rawLine: string): number {
  return Math.floor((rawLine.length - rawLine.replace(/^ +/, "").length) / 2);
}

/** Si la línea empieza con `x ` (hecha): devuelve lo que sigue, o `null`. */
function removeDoneMark(text: string): string | null {
  return /^x[ \t]/.test(text) ? text.slice(2).trimStart() : null;
}

/** Si el texto empieza con una fecha real `AAAA-MM-DD` seguida de un espacio (o nada): [fecha, resto]. */
function takeLeadingDate(text: string): [string, string] | null {
  const candidate = text.slice(0, 10);
  if (!parseDate(candidate)) return null;
  if (text.length === 10) return [candidate, ""];
  return /[ \t]/.test(text[10]) ? [candidate, text.slice(11).trimStart()] : null;
}

/** Si el texto empieza con una prioridad `(A) `: [letra, resto]. */
function takeLeadingPriority(text: string): [string, string] | null {
  const coincidencia = /^\(([A-Z])\)[ \t]/.exec(text);
  return coincidencia ? [coincidencia[1], text.slice(4).trimStart()] : null;
}

/**
 * Las palabras de la línea que no están dentro de comillas: solo esas pueden ser etiquetas (así un
 * `::nombre` escrito dentro de `note:"…"` no asigna a nadie). Devuelve cada palabra con su posición.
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

/** Si el nombre sirve para un `+proyecto` o `@contexto`: sin espacios ni `+`, `@` o `:`. */
export function isValidTagName(name: string): boolean {
  return name.length > 0 && !/[\s+@:]/.test(name);
}

/**
 * Si el nombre sirve para una `::persona`: una palabra que empieza con letra o `_`, sin comillas
 * ni barras, y que con `::` delante no sea una dirección IPv6 (`::1`, `::abcd`): por eso `ed` no
 * sirve y `_ed` sí.
 */
export function isValidPersonaName(name: string): boolean {
  return isValidTagName(name)
    && /^[\p{L}_]/u.test(name)
    && !/["'/\\]/.test(name)
    && !/^[0-9a-f]{1,4}$/i.test(name);
}

/** El nombre de una palabra `::persona` válida, o `null`. */
export function personaName(word: string): string | null {
  return word.startsWith("::") && isValidPersonaName(word.slice(2)) ? word.slice(2) : null;
}

/** Si una clave de `clave:valor` es válida: empieza con letra y sigue con letras, números, `_` o `-`. */
const isValidKey = (key: string) => /^[A-Za-z][A-Za-z0-9_-]*$/.test(key);

/** El primer valor de `clave:valor` (sin comillas) de la línea, o `null`. */
function findValue(text: string, key: string): string | null {
  for (const word of text.split(/\s+/)) {
    const separator = word.indexOf(":");
    if (separator <= 0) continue;
    const value = word.slice(separator + 1);
    if (word.slice(0, separator) === key && value && !value.startsWith('"')) return value;
  }
  return null;
}

/** Lo escrito en `note:"…"`, separado en oraciones (como Tuxedo), o una lista vacía. */
function findNotesInLine(text: string): string[] {
  const coincidencia = /(?:^|[ \t])note:"([^"]*)"/.exec(text);
  return coincidencia ? coincidencia[1].split(". ") : [];
}

/** Interpreta una línea de `todo.txt` (con su sangría), o `null` si está vacía. */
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

/** Todas las tareas de un `todo.txt` (las líneas vacías se saltan). */
export function parseFile(text: string): Task[] {
  return text.split(/\r?\n/).map(parseLine).filter((task): task is Task => task !== null);
}

/** El texto del archivo: cada tarea con su sangría, una por línea. */
export function writeFile(tasks: Task[]): string {
  return tasks.map((task) => "  ".repeat(task.level) + task.line + "\n").join("");
}

/** La línea sin `x`, fechas ni prioridad del principio. */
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

/** Si una palabra es una etiqueta o un `clave:valor` (lo que no es texto de la tarea). */
function isMetadataWord(word: string): boolean {
  if (personaName(word)) return true;
  if (/^[+@]./.test(word)) return true;
  const separator = word.indexOf(":");
  return separator > 0 && isValidKey(word.slice(0, separator)) && separator < word.length - 1;
}

/** Solo el texto de la tarea: sin prefijos, etiquetas, `clave:valor` ni `note:"…"`. */
export function onlyText(line: string): string {
  const noNotes = line.replace(/(?:^|[ \t])[A-Za-z][A-Za-z0-9_-]*:"[^"]*"/g, " ");
  return bodyWithoutPrefixes(noNotes.trim()).split(/\s+/).filter((word) => word && !isMetadataWord(word)).join(" ");
}

// ── Cambiar una tarea: siempre se arma la línea nueva y se vuelve a interpretar, conservando la sangría ──

/** La tarea con otra línea (la sangría queda igual). */
export function withLine(task: Task, line: string): Task {
  const newItem = parseLine(line) ?? parseLine("tarea")!;
  return { ...newItem, level: task.level };
}

/** La tarea marcada como hecha hoy: `x HOY CREACIÓN cuerpo` (sin la prioridad, como manda todo.txt). */
export function markDone(task: Task, today: string): Task {
  if (task.done) return task;
  return withLine(task, `x ${today} ${task.creationDate ?? today} ${bodyWithoutPrefixes(task.line)}`);
}

/** La tarea sin completar: sin la `x` ni la fecha en que se terminó (la prioridad no vuelve). */
export function markUndone(task: Task): Task {
  if (!task.done) return task;
  let rest = task.line.replace(/^x[ \t]+/, "");
  if (task.completionDate) rest = takeLeadingDate(rest)?.[1] ?? rest;
  return withLine(task, rest);
}

/** La tarea con otra prioridad (o sin ninguna). En una hecha va después de la `x` y su fecha. */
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

/** La prioridad que sigue al tocar `p`: A → B → C → ninguna → A. */
export function nextPriority(priority: string | null): string | null {
  if (priority === null) return "A";
  if (priority === "A") return "B";
  if (priority === "B") return "C";
  return null;
}

/** Qué clase de etiqueta: proyecto `+`, contexto `@` o persona `::`. */
export type TagKind = "proyecto" | "contexto" | "persona";
export const TAG_SIGN: Record<TagKind, string> = { proyecto: "+", contexto: "@", persona: "::" };
/** La clase CSS que da color a las etiquetas de cada clase (los valores de `TagKind` son claves guardadas en las opciones). */
export const TAG_CLASS: Record<TagKind, string> = { proyecto: "tag-project", contexto: "tag-context", persona: "tag-persona" };

/** Las etiquetas de esa clase que tiene la tarea. */
export function taskTags(task: Task, kind: TagKind): string[] {
  return kind === "proyecto" ? task.projects : kind === "contexto" ? task.contexts : task.personas;
}

/** Si el nombre sirve para esa clase de etiqueta. */
export function isValidNameFor(kind: TagKind, name: string): boolean {
  return kind === "persona" ? isValidPersonaName(name) : isValidTagName(name);
}

/** La tarea con la etiqueta agregada al final (si ya la tenía, igual). */
export function addTag(task: Task, kind: TagKind, name: string): Task {
  if (taskTags(task, kind).includes(name)) return task;
  return withLine(task, `${task.line.trimEnd()} ${TAG_SIGN[kind]}${name}`);
}

/** La tarea sin esa etiqueta (todas las veces que aparezca fuera de comillas). */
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

/** Agrega la etiqueta si no la tiene o la quita si la tiene (las teclas `c` y `m`). */
export function toggleTag(task: Task, kind: TagKind, name: string): Task {
  return taskTags(task, kind).includes(name) ? removeTag(task, kind, name) : addTag(task, kind, name);
}

/**
 * La línea con `clave:valor` cambiado (el primero; los repetidos se quitan), agregado al final si
 * no estaba, o quitado si `valor` es `null`. No toca el texto entre comillas.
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

/** La tarea con `due:`, `rec:`, `t:` o `note:` cambiado o quitado. */
export function changeValue(task: Task, key: string, value: string | null): Task {
  return withLine(task, changeValueInLine(task.line, key, value));
}

// ── Familias: una tarea y sus subtareas ──

/** El índice del padre de una tarea (la más cercana de arriba con menos sangría), o `null`. */
export function parentIndex(tasks: Task[], index: number): number | null {
  const level = tasks[index]?.level ?? 0;
  for (let i = index - 1; i >= 0; i--) if (tasks[i].level < level) return i;
  return null;
}

/** Los índices de la familia de una tarea: ella y las que siguen con más sangría. */
export function familyIndices(tasks: Task[], index: number): number[] {
  const indices = [index];
  for (let i = index + 1; i < tasks.length && tasks[i].level > tasks[index].level; i++) indices.push(i);
  return indices;
}

/** La tarea de más arriba de la familia (la que decide los filtros de todas). */
export function familyRoot(tasks: Task[], index: number): number {
  let root = index;
  for (let parent = parentIndex(tasks, root); parent !== null; parent = parentIndex(tasks, root)) root = parent;
  return root;
}

// ── Recurrencia (`rec:`) y umbral (`t:`) ──

export type TimeUnit = "d" | "b" | "w" | "m" | "y";

/** `rec:[+]N unidad`: cada N días (d), días hábiles (b), semanas, meses o años; `+` es estricta (cuenta desde el vencimiento anterior). */
export interface Recurrence {
  strict: boolean;
  amount: number;
  unit: TimeUnit;
}

/** Interpreta el valor de `rec:` (`+1m`, `3b`…), o `null` si no se entiende. */
export function parseRecurrence(value: string): Recurrence | null {
  const coincidencia = /^(\+?)(\d+)([dbwmy])$/.exec(value);
  if (!coincidencia || Number(coincidencia[2]) === 0) return null;
  return { strict: coincidencia[1] === "+", amount: Number(coincidencia[2]), unit: coincidencia[3] as TimeUnit };
}

/** El día `cantidad` unidades después (o antes, si es negativa). */
export function advanceDate(date: Date, amount: number, unit: TimeUnit): Date {
  if (unit === "d") return addDays(date, amount);
  if (unit === "w") return addDays(date, amount * 7);
  if (unit === "m") return addMonths(date, amount);
  if (unit === "y") return addMonths(date, amount * 12);
  return addBusinessDays(date, amount);
}

/**
 * La línea de la vez siguiente de una tarea recurrente, al completarla: con `due:` corrido (desde
 * su vencimiento si es estricta, o desde hoy) y creada hoy, con su prioridad. `null` si no aplica.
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

/** Lo que identifica a una tarea recurrente sin su vencimiento (para no crear dos veces la próxima). */
function recurrenceIdentity(line: string): string {
  return bodyWithoutPrefixes(line).split(/\s+/).filter((word) => word && !word.startsWith("due:")).join(" ");
}

/** El día desde el que se muestra una tarea con `t:` (fecha, o relativo a su vencimiento o creación), o `null`. */
export function thresholdDay(task: Task): string | null {
  if (!task.threshold) return null;
  if (parseDate(task.threshold)) return task.threshold;
  const coincidencia = /^([+-]?)(\d+)([dbwm])$/.exec(task.threshold);
  const anchor = parseDate(task.due ?? "") ?? parseDate(task.creationDate ?? "");
  if (!coincidencia || !anchor) return null;
  const amount = Number(coincidencia[2]) * (coincidencia[1] === "-" ? -1 : 1);
  return writeDate(advanceDate(anchor, amount, coincidencia[3] as TimeUnit));
}

/** Si la tarea todavía no se muestra (su umbral es después de hoy). Un umbral que no se entiende no la esconde. */
export function isFuture(task: Task, today: string): boolean {
  const day = thresholdDay(task);
  return day !== null && day > today;
}

// ── Cambios en la lista: devuelven una lista nueva (la de antes queda para deshacer) ──

/** Resultado de completar o reabrir: la lista nueva y, si se creó, dónde quedó la vez siguiente. */
export interface CompletionResult {
  tasks: Task[];
  nextIndex: number | null;
}

/**
 * Completa la tarea y toda su familia (o la reabre, si estaba hecha). Si es recurrente, agrega la
 * vez siguiente después de la familia, salvo que ya haya una abierta igual.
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

/** Completa varias (cada una con su familia); solo las elegidas crean su vez siguiente. */
export function completeMany(tasks: Task[], indices: number[], today: string): Task[] {
  let result = tasks;
  // De abajo hacia arriba: así insertar la vez siguiente no corre los índices que faltan.
  for (const index of [...new Set(indices)].sort((a, b) => b - a)) {
    if (!result[index] || result[index].done) continue;
    result = toggleDone(result, index, today).tasks;
  }
  return result;
}

/** Borra varias tareas, cada una con su familia. */
export function deleteMany(tasks: Task[], indices: number[]): Task[] {
  const removed = new Set(indices.flatMap((index) => (tasks[index] ? familyIndices(tasks, index) : [])));
  return tasks.filter((_tarea, i) => !removed.has(i));
}

/** Corre la familia un nivel a la derecha (la vuelve subtarea de la de arriba) o a la izquierda. */
export function shiftIndent(tasks: Task[], index: number, step: 1 | -1): Task[] {
  const task = tasks[index];
  if (!task) return tasks;
  if (step < 0 && task.level === 0) return tasks;
  // Solo puede ser subtarea de la de arriba si queda a lo sumo un nivel más adentro que ella.
  if (step > 0 && (index === 0 || tasks[index - 1].level < task.level)) return tasks;
  const family = new Set(familyIndices(tasks, index));
  return tasks.map((other, i) => (family.has(i) ? { ...other, level: other.level + step } : other));
}

/** Si se puede correr a la derecha (hay una tarea arriba que pueda ser su padre). */
export const canIndentInto = (tasks: Task[], index: number) =>
  index > 0 && tasks[index - 1].level >= (tasks[index]?.level ?? 0);

/** Una línea de un borrador (agregar o editar una familia): su nivel relativo a la primera y su texto. */
export interface DraftLine {
  level: number;
  text: string;
}

/** Una tarea nueva: con la fecha de creación de hoy si no trae una (después de la prioridad). */
export function newLine(text: string, today: string): string {
  const clean = text.trim();
  if (/^x[ \t]/.test(clean)) return clean;
  const withPriority = takeLeadingPriority(clean);
  const body = withPriority ? withPriority[1] : clean;
  if (takeLeadingDate(body)) return clean;
  return withPriority ? `(${withPriority[0]}) ${today} ${body}` : `${today} ${body}`;
}

/** Las líneas del borrador como tareas a partir de `nivelBase` (las vacías se saltan). */
function draftTasks(lines: DraftLine[], baseLevel: number, prepareLine: (text: string) => string): Task[] {
  return lines
    .filter((line) => line.text.trim())
    .map((line) => ({ ...parseLine(prepareLine(line.text))!, level: baseLevel + line.level }));
}

/** Agrega una familia nueva al final de la lista; devuelve la lista y dónde quedó. */
export function addFamily(tasks: Task[], lines: DraftLine[], today: string): { tasks: Task[]; index: number } {
  const newOnes = draftTasks(lines, 0, (text) => newLine(text, today));
  return { tasks: [...tasks, ...newOnes], index: tasks.length };
}

/**
 * Reemplaza la familia de `indice` por las líneas del borrador (la primera es la tarea misma). Las
 * subtareas nuevas llevan la fecha de creación de hoy; las que ya existían quedan como se escribieron.
 */
export function replaceFamily(tasks: Task[], index: number, lines: DraftLine[], today: string): Task[] {
  const family = familyIndices(tasks, index);
  const previousLines = new Set(family.map((i) => tasks[i].line));
  const newOnes = draftTasks(lines, tasks[index].level, (text) => (previousLines.has(text.trim()) ? text.trim() : newLine(text, today)));
  const result = tasks.slice();
  result.splice(index, family.length, ...newOnes);
  return result;
}

/** Las líneas de una familia para editarla en el borrador (niveles relativos a la primera). */
export function familyLines(tasks: Task[], index: number): DraftLine[] {
  return familyIndices(tasks, index).map((i) => ({ level: tasks[i].level - tasks[index].level, text: tasks[i].line }));
}

/**
 * Archivar: las tareas hechas pasan a `done.txt`. Una subtarea abierta de un padre hecho queda
 * (y sube al nivel que le corresponda), así nada pendiente se archiva.
 */
export function splitDone(tasks: Task[]): { remaining: Task[]; archived: Task[] } {
  const remaining = tasks.filter((task) => !task.done);
  const archived = tasks.filter((task) => task.done).map((task) => ({ ...task, level: 0 }));
  return { remaining: normalizeIndents(remaining), archived };
}

/** Corrige las sangrías que quedaron saltando más de un nivel (al sacar un padre del medio). */
export function normalizeIndents(tasks: Task[]): Task[] {
  const result: Task[] = [];
  for (const task of tasks) {
    const max = result.length ? result[result.length - 1].level + 1 : 0;
    result.push(task.level > max ? { ...task, level: max } : task);
  }
  return result;
}

// ── Notas enlazadas ──

/**
 * La carpeta de las tareas: `Tasks`, con el `todo.txt`, el `done.txt` y las notas de las tareas
 * (`note:Tasks/…`). Va dentro de la cámara (con una lista por cámara) o dentro de la «cámara de la
 * reina» (con una para todo el hormiguero); la crea Rust (`prepare_tasks_folder`) al
 * activar la lista, y nunca se borra al desactivarla.
 */
export const TASK_NOTES_FOLDER = "Tasks";

/** La cámara del hormiguero donde va la lista de tareas de todo el hormiguero, como en una colonia. */
export const QUEENS_CHAMBER = "Queen's chamber";

/** El nombre de la cámara de la reina: la que ya exista (sin importar mayúsculas) o `Queen's chamber`. */
export function queensChamberName(anthillChambers: string[]): string {
  return anthillChambers.find((name) => name.toLowerCase() === QUEENS_CHAMBER.toLowerCase()) ?? QUEENS_CHAMBER;
}

/** Un nombre de archivo a partir del texto de la tarea: minúsculas, sin tildes, con guiones. */
export function fileNameForTask(task: Task): string {
  const text = onlyText(task.line) || "task";
  const name = text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${(name || "task").slice(0, 60)}.md`;
}

/** El texto inicial de la nota de una tarea (como la plantilla de Tuxedo): su título y sus datos. */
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

// ── Búsqueda ──

/**
 * Si las letras de `busqueda` aparecen en `texto` en orden (con lo que sea en medio), sin que
 * importen mayúsculas: devuelve sus posiciones (para resaltarlas), o `null`.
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

// ── Partes de la línea para mostrarla con colores (en Detalles) ──

export type PartKind = "text" | "priority" | "date" | "project" | "context" | "persona" | "value" | "link" | "done";

/** La línea en partes: cada una con su clase, para dibujarla resaltada. */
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

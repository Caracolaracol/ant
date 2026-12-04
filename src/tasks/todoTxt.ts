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
export interface Tarea {
  linea: string;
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
  umbral: string | null;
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
  const mes = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${mes}-${day}`;
}

/** Interpreta `AAAA-MM-DD` como un día real (el 2026-02-30 no lo es), o `null`. */
export function parseDate(text: string): Date | null {
  if (!DATE_FORMAT.test(text)) return null;
  const [anio, mes, day] = text.split("-").map(Number);
  const date = new Date(Date.UTC(anio, mes - 1, day));
  return date.getUTCFullYear() === anio && date.getUTCMonth() === mes - 1 && date.getUTCDate() === day ? date : null;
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
  const anio = date.getUTCFullYear();
  const mes = date.getUTCMonth() + amount;
  const lastDayOfMonth = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anio, mes, Math.min(date.getUTCDate(), lastDayOfMonth)));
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
export function daysBetween(from: string, hasta: string): number | null {
  const start = parseDate(from), fin = parseDate(hasta);
  return start && fin ? Math.round((fin.getTime() - start.getTime()) / 86_400_000) : null;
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
    const palabra = coincidencia[0];
    const wasQuoted = isQuoted;
    if ((palabra.match(/"/g)?.length ?? 0) % 2 !== 0) isQuoted = !isQuoted;
    if (!wasQuoted && !palabra.includes('"')) words.push({ word: palabra, start: coincidencia.index });
  }
  return words;
}

/** Si el nombre sirve para un `+proyecto` o `@contexto`: sin espacios ni `+`, `@` o `:`. */
export function isValidTagName(nombre: string): boolean {
  return nombre.length > 0 && !/[\s+@:]/.test(nombre);
}

/**
 * Si el nombre sirve para una `::persona`: una palabra que empieza con letra o `_`, sin comillas
 * ni barras, y que con `::` delante no sea una dirección IPv6 (`::1`, `::abcd`): por eso `ed` no
 * sirve y `_ed` sí.
 */
export function isValidPersonaName(nombre: string): boolean {
  return isValidTagName(nombre)
    && /^[\p{L}_]/u.test(nombre)
    && !/["'/\\]/.test(nombre)
    && !/^[0-9a-f]{1,4}$/i.test(nombre);
}

/** El nombre de una palabra `::persona` válida, o `null`. */
export function personaName(word: string): string | null {
  return word.startsWith("::") && isValidPersonaName(word.slice(2)) ? word.slice(2) : null;
}

/** Si una clave de `clave:valor` es válida: empieza con letra y sigue con letras, números, `_` o `-`. */
const isValidKey = (clave: string) => /^[A-Za-z][A-Za-z0-9_-]*$/.test(clave);

/** El primer valor de `clave:valor` (sin comillas) de la línea, o `null`. */
function findValue(text: string, clave: string): string | null {
  for (const word of text.split(/\s+/)) {
    const separator = word.indexOf(":");
    if (separator <= 0) continue;
    const valor = word.slice(separator + 1);
    if (word.slice(0, separator) === clave && valor && !valor.startsWith('"')) return valor;
  }
  return null;
}

/** Lo escrito en `note:"…"`, separado en oraciones (como Tuxedo), o una lista vacía. */
function findNotesInLine(text: string): string[] {
  const coincidencia = /(?:^|[ \t])note:"([^"]*)"/.exec(text);
  return coincidencia ? coincidencia[1].split(". ") : [];
}

/** Interpreta una línea de `todo.txt` (con su sangría), o `null` si está vacía. */
export function parseLine(rawLine: string): Tarea | null {
  const nivel = indentLevel(rawLine);
  const linea = rawLine.trim();
  if (!linea) return null;
  let rest = linea;
  let hecha = false;
  let fechaDeTermino: string | null = null;
  const unmarked = removeDoneMark(rest);
  if (unmarked !== null) {
    hecha = true;
    rest = unmarked;
    const withDate = takeLeadingDate(rest);
    if (withDate) [fechaDeTermino, rest] = withDate;
  }
  let prioridad: string | null = null;
  const withPriority = takeLeadingPriority(rest);
  if (withPriority) [prioridad, rest] = withPriority;
  let fechaDeCreacion: string | null = null;
  const withCreation = takeLeadingDate(rest);
  if (withCreation) [fechaDeCreacion, rest] = withCreation;

  const words = rest.split(/\s+/).filter(Boolean);
  const withSign = (sign: string) => words.filter((word) => word.startsWith(sign) && word.length > 1).map((word) => word.slice(1));
  const personas: string[] = [];
  for (const { word: palabra } of unquotedWords(rest)) {
    const nombre = personaName(palabra);
    if (nombre && !personas.includes(nombre)) personas.push(nombre);
  }
  const enlace = unquotedWords(rest).map(({ word: palabra }) => palabra).find((word) => word.startsWith("note:") && word.length > 5);
  return {
    linea,
    done: hecha,
    completionDate: fechaDeTermino,
    priority: prioridad,
    creationDate: fechaDeCreacion,
    projects: withSign("+"),
    contexts: withSign("@"),
    personas,
    due: findValue(rest, "due"),
    recurrence: findValue(rest, "rec"),
    umbral: findValue(rest, "t"),
    notesInLine: findNotesInLine(rest),
    noteLink: enlace ? enlace.slice(5) : null,
    level: nivel,
  };
}

/** Todas las tareas de un `todo.txt` (las líneas vacías se saltan). */
export function parseFile(text: string): Tarea[] {
  return text.split(/\r?\n/).map(parseLine).filter((tarea): tarea is Tarea => tarea !== null);
}

/** El texto del archivo: cada tarea con su sangría, una por línea. */
export function writeFile(tasks: Tarea[]): string {
  return tasks.map((tarea) => "  ".repeat(tarea.level) + tarea.linea + "\n").join("");
}

/** La línea sin `x`, fechas ni prioridad del principio. */
export function bodyWithoutPrefixes(linea: string): string {
  let rest = linea;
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
export function onlyText(linea: string): string {
  const noNotes = linea.replace(/(?:^|[ \t])[A-Za-z][A-Za-z0-9_-]*:"[^"]*"/g, " ");
  return bodyWithoutPrefixes(noNotes.trim()).split(/\s+/).filter((word) => word && !isMetadataWord(word)).join(" ");
}

// ── Cambiar una tarea: siempre se arma la línea nueva y se vuelve a interpretar, conservando la sangría ──

/** La tarea con otra línea (la sangría queda igual). */
export function conLinea(tarea: Tarea, linea: string): Tarea {
  const newItem = parseLine(linea) ?? parseLine("tarea")!;
  return { ...newItem, level: tarea.level };
}

/** La tarea marcada como hecha hoy: `x HOY CREACIÓN cuerpo` (sin la prioridad, como manda todo.txt). */
export function markDone(tarea: Tarea, hoy: string): Tarea {
  if (tarea.done) return tarea;
  return conLinea(tarea, `x ${hoy} ${tarea.creationDate ?? hoy} ${bodyWithoutPrefixes(tarea.linea)}`);
}

/** La tarea sin completar: sin la `x` ni la fecha en que se terminó (la prioridad no vuelve). */
export function markUndone(tarea: Tarea): Tarea {
  if (!tarea.done) return tarea;
  let rest = tarea.linea.replace(/^x[ \t]+/, "");
  if (tarea.completionDate) rest = takeLeadingDate(rest)?.[1] ?? rest;
  return conLinea(tarea, rest);
}

/** La tarea con otra prioridad (o sin ninguna). En una hecha va después de la `x` y su fecha. */
export function setPriority(tarea: Tarea, priority: string | null): Tarea {
  let prefix = "";
  let content = tarea.linea;
  const unmarked = removeDoneMark(content);
  if (unmarked !== null) {
    const afterDate = takeLeadingDate(unmarked)?.[1] ?? unmarked;
    prefix = tarea.linea.slice(0, tarea.linea.length - afterDate.length);
    content = afterDate;
  }
  const body = takeLeadingPriority(content)?.[1] ?? content;
  const separator = prefix && !/\s$/.test(prefix) ? " " : "";
  return conLinea(tarea, priority ? `${prefix}${separator}(${priority}) ${body}` : `${prefix}${body}`);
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

/** Las etiquetas de esa clase que tiene la tarea. */
export function taskTags(tarea: Tarea, kind: TagKind): string[] {
  return kind === "proyecto" ? tarea.projects : kind === "contexto" ? tarea.contexts : tarea.personas;
}

/** Si el nombre sirve para esa clase de etiqueta. */
export function isValidNameFor(kind: TagKind, nombre: string): boolean {
  return kind === "persona" ? isValidPersonaName(nombre) : isValidTagName(nombre);
}

/** La tarea con la etiqueta agregada al final (si ya la tenía, igual). */
export function addTag(tarea: Tarea, kind: TagKind, nombre: string): Tarea {
  if (taskTags(tarea, kind).includes(nombre)) return tarea;
  return conLinea(tarea, `${tarea.linea.trimEnd()} ${TAG_SIGN[kind]}${nombre}`);
}

/** La tarea sin esa etiqueta (todas las veces que aparezca fuera de comillas). */
export function removeTag(tarea: Tarea, kind: TagKind, nombre: string): Tarea {
  const sought = `${TAG_SIGN[kind]}${nombre}`;
  let linea = tarea.linea;
  for (const { word: palabra, start: inicio } of unquotedWords(tarea.linea).reverse()) {
    if (palabra !== sought) continue;
    const fin = inicio + palabra.length;
    const withSpace = /\s/.test(linea[fin] ?? "") ? fin + 1 : fin;
    linea = linea.slice(0, inicio) + linea.slice(withSpace);
  }
  return conLinea(tarea, linea.trimEnd());
}

/** Agrega la etiqueta si no la tiene o la quita si la tiene (las teclas `c` y `m`). */
export function toggleTag(tarea: Tarea, kind: TagKind, nombre: string): Tarea {
  return taskTags(tarea, kind).includes(nombre) ? removeTag(tarea, kind, nombre) : addTag(tarea, kind, nombre);
}

/**
 * La línea con `clave:valor` cambiado (el primero; los repetidos se quitan), agregado al final si
 * no estaba, o quitado si `valor` es `null`. No toca el texto entre comillas.
 */
export function changeValueInLine(linea: string, clave: string, valor: string | null): string {
  const prefix = `${clave}:`;
  const found = unquotedWords(linea).filter(({ word: palabra }) => palabra.startsWith(prefix));
  let result = linea;
  found.reverse().forEach(({ word: palabra, start: inicio }, positionFromEnd) => {
    const isFirst = positionFromEnd === found.length - 1;
    const fin = inicio + palabra.length;
    if (isFirst && valor !== null) {
      result = result.slice(0, inicio) + prefix + valor + result.slice(fin);
    } else {
      const from = inicio > 0 && /[ \t]/.test(result[inicio - 1]) ? inicio - 1 : inicio;
      result = result.slice(0, from) + result.slice(fin);
    }
  });
  if (found.length === 0 && valor !== null) result = `${result.trimEnd()} ${prefix}${valor}`;
  return result;
}

/** La tarea con `due:`, `rec:`, `t:` o `note:` cambiado o quitado. */
export function changeValue(tarea: Tarea, clave: string, valor: string | null): Tarea {
  return conLinea(tarea, changeValueInLine(tarea.linea, clave, valor));
}

// ── Familias: una tarea y sus subtareas ──

/** El índice del padre de una tarea (la más cercana de arriba con menos sangría), o `null`. */
export function parentIndex(tasks: Tarea[], index: number): number | null {
  const level = tasks[index]?.level ?? 0;
  for (let i = index - 1; i >= 0; i--) if (tasks[i].level < level) return i;
  return null;
}

/** Los índices de la familia de una tarea: ella y las que siguen con más sangría. */
export function indicesDeLaFamilia(tasks: Tarea[], index: number): number[] {
  const indices = [index];
  for (let i = index + 1; i < tasks.length && tasks[i].level > tasks[index].level; i++) indices.push(i);
  return indices;
}

/** La tarea de más arriba de la familia (la que decide los filtros de todas). */
export function familyRoot(tasks: Tarea[], index: number): number {
  let root = index;
  for (let padre = parentIndex(tasks, root); padre !== null; padre = parentIndex(tasks, root)) root = padre;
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
export function parseRecurrence(valor: string): Recurrence | null {
  const coincidencia = /^(\+?)(\d+)([dbwmy])$/.exec(valor);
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
export function nextOccurrenceLine(tarea: Tarea, hoy: string): string | null {
  const recurrence = tarea.recurrence ? parseRecurrence(tarea.recurrence) : null;
  const today = parseDate(hoy);
  if (!recurrence || !today) return null;
  const from = recurrence.strict ? (tarea.due && parseDate(tarea.due)) || today : today;
  const nextIsDue = writeDate(advanceDate(from, recurrence.amount, recurrence.unit));
  let alreadyHasDue = false;
  const words = bodyWithoutPrefixes(tarea.linea).split(/\s+/).filter(Boolean).flatMap((word) => {
    if (!word.startsWith("due:") || word.length === 4) return [word];
    if (alreadyHasDue) return [];
    alreadyHasDue = true;
    return [`due:${nextIsDue}`];
  });
  if (!alreadyHasDue) words.push(`due:${nextIsDue}`);
  return `${tarea.priority ? `(${tarea.priority}) ` : ""}${hoy} ${words.join(" ")}`;
}

/** Lo que identifica a una tarea recurrente sin su vencimiento (para no crear dos veces la próxima). */
function recurrenceIdentity(linea: string): string {
  return bodyWithoutPrefixes(linea).split(/\s+/).filter((word) => word && !word.startsWith("due:")).join(" ");
}

/** El día desde el que se muestra una tarea con `t:` (fecha, o relativo a su vencimiento o creación), o `null`. */
export function thresholdDay(tarea: Tarea): string | null {
  if (!tarea.umbral) return null;
  if (parseDate(tarea.umbral)) return tarea.umbral;
  const coincidencia = /^([+-]?)(\d+)([dbwm])$/.exec(tarea.umbral);
  const anchor = parseDate(tarea.due ?? "") ?? parseDate(tarea.creationDate ?? "");
  if (!coincidencia || !anchor) return null;
  const amount = Number(coincidencia[2]) * (coincidencia[1] === "-" ? -1 : 1);
  return writeDate(advanceDate(anchor, amount, coincidencia[3] as TimeUnit));
}

/** Si la tarea todavía no se muestra (su umbral es después de hoy). Un umbral que no se entiende no la esconde. */
export function isFuture(tarea: Tarea, hoy: string): boolean {
  const day = thresholdDay(tarea);
  return day !== null && day > hoy;
}

// ── Cambios en la lista: devuelven una lista nueva (la de antes queda para deshacer) ──

/** Resultado de completar o reabrir: la lista nueva y, si se creó, dónde quedó la vez siguiente. */
export interface CompletionResult {
  tasks: Tarea[];
  nextIndex: number | null;
}

/**
 * Completa la tarea y toda su familia (o la reabre, si estaba hecha). Si es recurrente, agrega la
 * vez siguiente después de la familia, salvo que ya haya una abierta igual.
 */
export function toggleDone(tareas: Tarea[], index: number, hoy: string): CompletionResult {
  const tarea = tareas[index];
  const familia = indicesDeLaFamilia(tareas, index);
  const newOnes = tareas.slice();
  for (const i of familia) newOnes[i] = tarea.done ? markUndone(newOnes[i]) : markDone(newOnes[i], hoy);
  if (tarea.done) return { tasks: newOnes, nextIndex: null };
  const nextLine = nextOccurrenceLine(tarea, hoy);
  if (!nextLine) return { tasks: newOnes, nextIndex: null };
  const identity = recurrenceIdentity(nextLine);
  const yaHayUna = newOnes.some((other, i) => i !== index && !other.done && recurrenceIdentity(other.linea) === identity);
  if (yaHayUna) return { tasks: newOnes, nextIndex: null };
  const indiceDeLaSiguiente = index + familia.length;
  newOnes.splice(indiceDeLaSiguiente, 0, { ...parseLine(nextLine)!, level: tarea.level });
  return { tasks: newOnes, nextIndex: indiceDeLaSiguiente };
}

/** Completa varias (cada una con su familia); solo las elegidas crean su vez siguiente. */
export function completeMany(tasks: Tarea[], indices: number[], hoy: string): Tarea[] {
  let result = tasks;
  // De abajo hacia arriba: así insertar la vez siguiente no corre los índices que faltan.
  for (const index of [...new Set(indices)].sort((a, b) => b - a)) {
    if (!result[index] || result[index].done) continue;
    result = toggleDone(result, index, hoy).tasks;
  }
  return result;
}

/** Borra varias tareas, cada una con su familia. */
export function deleteMany(tasks: Tarea[], indices: number[]): Tarea[] {
  const removed = new Set(indices.flatMap((index) => (tasks[index] ? indicesDeLaFamilia(tasks, index) : [])));
  return tasks.filter((_tarea, i) => !removed.has(i));
}

/** Corre la familia un nivel a la derecha (la vuelve subtarea de la de arriba) o a la izquierda. */
export function shiftIndent(tasks: Tarea[], index: number, step: 1 | -1): Tarea[] {
  const tarea = tasks[index];
  if (!tarea) return tasks;
  if (step < 0 && tarea.level === 0) return tasks;
  // Solo puede ser subtarea de la de arriba si queda a lo sumo un nivel más adentro que ella.
  if (step > 0 && (index === 0 || tasks[index - 1].level < tarea.level)) return tasks;
  const familia = new Set(indicesDeLaFamilia(tasks, index));
  return tasks.map((other, i) => (familia.has(i) ? { ...other, level: other.level + step } : other));
}

/** Si se puede correr a la derecha (hay una tarea arriba que pueda ser su padre). */
export const canIndentInto = (tasks: Tarea[], index: number) =>
  index > 0 && tasks[index - 1].level >= (tasks[index]?.level ?? 0);

/** Una línea de un borrador (agregar o editar una familia): su nivel relativo a la primera y su texto. */
export interface DraftLine {
  level: number;
  text: string;
}

/** Una tarea nueva: con la fecha de creación de hoy si no trae una (después de la prioridad). */
export function newLine(text: string, hoy: string): string {
  const clean = text.trim();
  if (/^x[ \t]/.test(clean)) return clean;
  const withPriority = takeLeadingPriority(clean);
  const body = withPriority ? withPriority[1] : clean;
  if (takeLeadingDate(body)) return clean;
  return withPriority ? `(${withPriority[0]}) ${hoy} ${body}` : `${hoy} ${body}`;
}

/** Las líneas del borrador como tareas a partir de `nivelBase` (las vacías se saltan). */
function draftTasks(lines: DraftLine[], baseLevel: number, prepareLine: (text: string) => string): Tarea[] {
  return lines
    .filter((linea) => linea.text.trim())
    .map((linea) => ({ ...parseLine(prepareLine(linea.text))!, level: baseLevel + linea.level }));
}

/** Agrega una familia nueva al final de la lista; devuelve la lista y dónde quedó. */
export function addFamily(tasks: Tarea[], lines: DraftLine[], hoy: string): { tasks: Tarea[]; index: number } {
  const newOnes = draftTasks(lines, 0, (text) => newLine(text, hoy));
  return { tasks: [...tasks, ...newOnes], index: tasks.length };
}

/**
 * Reemplaza la familia de `indice` por las líneas del borrador (la primera es la tarea misma). Las
 * subtareas nuevas llevan la fecha de creación de hoy; las que ya existían quedan como se escribieron.
 */
export function replaceFamily(tasks: Tarea[], index: number, lines: DraftLine[], hoy: string): Tarea[] {
  const familia = indicesDeLaFamilia(tasks, index);
  const previousLines = new Set(familia.map((i) => tasks[i].linea));
  const newOnes = draftTasks(lines, tasks[index].level, (text) => (previousLines.has(text.trim()) ? text.trim() : newLine(text, hoy)));
  const result = tasks.slice();
  result.splice(index, familia.length, ...newOnes);
  return result;
}

/** Las líneas de una familia para editarla en el borrador (niveles relativos a la primera). */
export function familyLines(tasks: Tarea[], index: number): DraftLine[] {
  return indicesDeLaFamilia(tasks, index).map((i) => ({ level: tasks[i].level - tasks[index].level, text: tasks[i].linea }));
}

/**
 * Archivar: las tareas hechas pasan a `done.txt`. Una subtarea abierta de un padre hecho queda
 * (y sube al nivel que le corresponda), así nada pendiente se archiva.
 */
export function splitDone(tasks: Tarea[]): { remaining: Tarea[]; archived: Tarea[] } {
  const quedan = tasks.filter((tarea) => !tarea.done);
  const archivadas = tasks.filter((tarea) => tarea.done).map((tarea) => ({ ...tarea, level: 0 }));
  return { remaining: normalizeIndents(quedan), archived: archivadas };
}

/** Corrige las sangrías que quedaron saltando más de un nivel (al sacar un padre del medio). */
export function normalizeIndents(tasks: Tarea[]): Tarea[] {
  const result: Tarea[] = [];
  for (const tarea of tasks) {
    const max = result.length ? result[result.length - 1].level + 1 : 0;
    result.push(tarea.level > max ? { ...tarea, level: max } : tarea);
  }
  return result;
}

// ── Notas enlazadas ──

/**
 * La carpeta de las tareas: `Tasks`, con el `todo.txt`, el `done.txt` y las notas de las tareas
 * (`note:Tasks/…`). Va dentro de la cámara (con una lista por cámara) o dentro de la «cámara de la
 * reina» (con una para todo el hormiguero); la crea Rust (`preparar_carpeta_de_tareas`) al
 * activar la lista, y nunca se borra al desactivarla.
 */
export const TASK_NOTES_FOLDER = "Tasks";

/** La cámara del hormiguero donde va la lista de tareas de todo el hormiguero, como en una colonia. */
export const QUEENS_CHAMBER = "Queen's chamber";

/** El nombre de la cámara de la reina: la que ya exista (sin importar mayúsculas) o `Queen's chamber`. */
export function queensChamberName(anthillChambers: string[]): string {
  return anthillChambers.find((nombre) => nombre.toLowerCase() === QUEENS_CHAMBER.toLowerCase()) ?? QUEENS_CHAMBER;
}

/** Un nombre de archivo a partir del texto de la tarea: minúsculas, sin tildes, con guiones. */
export function fileNameForTask(tarea: Tarea): string {
  const text = onlyText(tarea.linea) || "task";
  const nombre = text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${(nombre || "task").slice(0, 60)}.md`;
}

/** El texto inicial de la nota de una tarea (como la plantilla de Tuxedo): su título y sus datos. */
export function initialNoteText(tarea: Tarea, dataNames: Record<"priority" | "created" | "due" | "projects" | "contexts" | "personas" | "data" | "notes", string>): string {
  const rows: string[] = [];
  if (tarea.priority) rows.push(`- ${dataNames.priority}: ${tarea.priority}`);
  if (tarea.creationDate) rows.push(`- ${dataNames.created}: ${tarea.creationDate}`);
  if (tarea.due) rows.push(`- ${dataNames.due}: ${tarea.due}`);
  if (tarea.projects.length) rows.push(`- ${dataNames.projects}: ${tarea.projects.map((nombre) => `+${nombre}`).join(" ")}`);
  if (tarea.contexts.length) rows.push(`- ${dataNames.contexts}: ${tarea.contexts.map((nombre) => `@${nombre}`).join(" ")}`);
  if (tarea.personas.length) rows.push(`- ${dataNames.personas}: ${tarea.personas.map((nombre) => `::${nombre}`).join(" ")}`);
  return `# ${onlyText(tarea.linea) || "Task"}\n\n## ${dataNames.data}\n\n${rows.join("\n")}${rows.length ? "\n" : ""}\n## ${dataNames.notes}\n\n`;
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

export type PartKind = "texto" | "prioridad" | "fecha" | "proyecto" | "contexto" | "persona" | "valor" | "enlace" | "hecha";

/** La línea en partes: cada una con su clase, para dibujarla resaltada. */
export function lineParts(linea: string): { text: string; kind: PartKind }[] {
  const parts: { text: string; kind: PartKind }[] = [];
  const done = /^x[ \t]/.test(linea);
  for (const coincidencia of linea.matchAll(/(\s+)|(\S+)/g)) {
    const word = coincidencia[0];
    let clase: PartKind = done ? "hecha" : "texto";
    if (/^\s+$/.test(word)) clase = "texto";
    else if (/^\([A-Z]\)$/.test(word)) clase = "prioridad";
    else if (parseDate(word)) clase = "fecha";
    else if (/^https?:\/\/\S+$/.test(word)) clase = "enlace";
    else if (personaName(word)) clase = "persona";
    else if (/^\+\S/.test(word)) clase = "proyecto";
    else if (/^@\S/.test(word)) clase = "contexto";
    else if (isMetadataWord(word)) clase = "valor";
    parts.push({ text: word, kind: clase });
  }
  return parts;
}

/*! Ant: lenguaje natural portado del `nl.rs` de Tuxedo (https://github.com/webstonehq/tuxedo), licencia MIT,
 * © 2026 Webstone Technologies Inc. Texto completo en THIRD_PARTY_LICENSES.md. */
// Agregar una tarea escribiendo como se habla, en inglés o en español (como el «natural-language
// add» de Tuxedo Task, al que se le sumó el español): «Pagar el arriendo cada mes el 5, mostrar 3
// días antes, proyecto casa» se vuelve `Pagar el arriendo +casa due:2026-01-05 rec:+1m t:-3d`.
// Se reconocen fechas (hoy, mañana, el viernes, en 3 días, 15 de abril, tomorrow, next friday…),
// recurrencias (cada semana, mensual, cada otro viernes, every business day…), el umbral (mostrar 3
// días antes / show 3 days before), `proyecto X` / `contexto X`, la prioridad (prioridad alta,
// high priority) y las etiquetas escritas con su signo (`+casa`, `@banco`, `::ana`).
// Es todo local y por reglas: sin red. Si la línea ya trae `due:`, `rec:` o `t:`, se deja tal cual.
// El borrador muestra la línea interpretada antes de guardarla, así nada cambia sin que se vea.

import { writeDate, parseDate, personaName, isValidTagName, addDays, addMonths } from "./todoTxt.ts";

/** Lo que se sacó de lo escrito: cada campo vacío si no se dijo nada de él. */
export interface ParsedLine {
  text: string;
  due: string | null;
  recurrence: string | null;
  threshold: string | null;
  projects: string[];
  contexts: string[];
  personas: string[];
  priority: string | null;
}

/** Una palabra de lo escrito: dónde está y cómo se compara (minúsculas, sin tildes ni puntuación al final). */
interface Word {
  original: string;
  normal: string;
  used: boolean;
}

/** Quita tildes y pasa a minúsculas, para comparar «Miércoles» con «miercoles». */
const normalize = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Quita la puntuación pegada a una palabra («viernes,» → «viernes»). */
const withoutPunctuation = (text: string) => text.replace(/^[¿¡(]+/, "").replace(/[,.;:!?)]+$/, "");

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6,
  domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6,
};
const MONTHS: Record<string, number> = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4, may: 5, june: 6, jun: 6,
  july: 7, jul: 7, august: 8, aug: 8, september: 9, sep: 9, sept: 9, october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12,
  enero: 1, ene: 1, febrero: 2, marzo: 3, abril: 4, abr: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, ago: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12, dic: 12,
};
const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
};
const ORDINALS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
  eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30, primero: 1,
};
/** Unidades de tiempo en los dos idiomas, con su letra de todo.txt. */
const UNITS: Record<string, "d" | "w" | "m" | "y"> = {
  day: "d", days: "d", week: "w", weeks: "w", month: "m", months: "m", year: "y", years: "y",
  dia: "d", dias: "d", semana: "w", semanas: "w", mes: "m", meses: "m", ano: "y", anos: "y",
};
const ONE_WORD_RECURRENCES: Record<string, string> = {
  daily: "+1d", weekly: "+1w", biweekly: "+2w", monthly: "+1m", yearly: "+1y", annually: "+1y",
  diario: "+1d", diaria: "+1d", diariamente: "+1d", semanal: "+1w", semanalmente: "+1w", quincenal: "+2w",
  mensual: "+1m", mensualmente: "+1m", anual: "+1y", anualmente: "+1y",
};
/** Palabras que hacen pensar que lo escrito tiene algo que interpretar. */
const TRIGGER_WORDS = new Set([
  "today", "tonight", "tomorrow", "yesterday", "every", "each", "project", "proj", "context", "ctx", "priority", "before", "starting", "due", "by",
  "hoy", "manana", "ayer", "cada", "todos", "todas", "proyecto", "contexto", "prioridad", "antes", "desde", "para", "el", "proximo", "proxima",
  ...Object.keys(WEEKDAYS), ...Object.keys(ONE_WORD_RECURRENCES),
]);

/** Un número escrito con cifras o con palabras («3», «tres», «three»). */
function readNumber(word: string | undefined): number | null {
  if (word === undefined) return null;
  if (/^\d+$/.test(word)) return Number(word);
  return NUMBER_WORDS[word] ?? null;
}

/** Un día del mes: «15», «15th», «1st», «first», «primero». */
function readDayOfMonth(word: string | undefined): number | null {
  if (word === undefined) return null;
  const value = /^(\d{1,2})(st|nd|rd|th|ro|o)?$/.exec(word);
  const day = value ? Number(value[1]) : ORDINALS[word] ?? null;
  return day !== null && day >= 1 && day <= 31 ? day : null;
}

/** Si lo escrito ya trae `due:`, `rec:` o `t:` (está en el formato de todo.txt). */
function alreadyHasValues(text: string): boolean {
  return /(^|\s)(due|rec|t):\S/.test(text);
}

/**
 * Si vale la pena interpretar lo escrito: no trae `due:`, `rec:` ni `t:` y tiene alguna palabra de
 * fechas, recurrencia, proyecto, prioridad… (es una primera mirada barata; puede no sacar nada).
 */
export function looksLikeNaturalLanguage(text: string): boolean {
  if (alreadyHasValues(text)) return false;
  const words = text.split(/\s+/).map((word) => normalize(withoutPunctuation(word)));
  return words.some((word, i) =>
    TRIGGER_WORDS.has(word) || MONTHS[word] !== undefined
    || ((word === "in" || word === "en") && readNumber(words[i + 1]) !== null && UNITS[words[i + 2]] !== undefined),
  );
}

/** El próximo día de la semana pedido; con `estricto`, si es hoy se pasa a la semana siguiente. */
function nextWeekday(today: Date, targetDay: number, strict: boolean): Date {
  let difference = (targetDay - today.getUTCDay() + 7) % 7;
  if (difference === 0 && strict) difference = 7;
  return addDays(today, difference);
}

/** `hoy` más `cantidad` unidades (d, w, m, y). */
function addUnits(today: Date, amount: number, unit: "d" | "w" | "m" | "y"): Date {
  if (unit === "d") return addDays(today, amount);
  if (unit === "w") return addDays(today, amount * 7);
  if (unit === "m") return addMonths(today, amount);
  return addMonths(today, amount * 12);
}

/** Un día de un mes de este año, o del próximo si ya pasó (cuando no se dijo el año). */
function dayOfNextMonth(today: Date, month: number, day: number, year: number | null): Date | null {
  const date = parseDate(`${year ?? today.getUTCFullYear()}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  if (!date) return null;
  if (year === null && date < today) return dayOfNextMonth(today, month, day, today.getUTCFullYear() + 1);
  return date;
}

/** Interpreta lo escrito. Paso a paso, cada parte reconocida se marca como usada y no vuelve a contar. */
class Parser {
  private readonly words: Word[];
  private readonly today: Date;
  readonly result: ParsedLine = { text: "", due: null, recurrence: null, threshold: null, projects: [], contexts: [], personas: [], priority: null };

  // Sin «propiedades en el constructor» de TypeScript: Node corre estas pruebas quitando solo los tipos.
  constructor(text: string, today: Date) {
    this.today = today;
    this.words = text.split(/\s+/).filter(Boolean).map((original) => ({ original, normal: normalize(withoutPunctuation(original)), used: false }));
  }

  /** La palabra normalizada en esa posición, si existe y no se usó. */
  private free(position: number): string | undefined {
    const word = this.words[position];
    return word && !word.used ? word.normal : undefined;
  }

  /** Marca como usadas `cantidad` palabras desde `desde`. */
  private consume(from: number, amount: number) {
    for (let i = from; i < from + amount; i++) this.words[i].used = true;
  }

  /** Corre todos los pasos, en el mismo orden que Tuxedo. */
  parse(): ParsedLine | null {
    this.leadingPriority();
    this.signedTags();
    this.threshold();
    const recurrenceDay = this.recurrence();
    this.date(recurrenceDay);
    this.projectsAndContexts();
    this.priorityInWords();
    this.result.text = this.remainingText();
    const result = this.result;
    const removedSomething = result.due || result.recurrence || result.threshold || result.projects.length
      || result.contexts.length || result.personas.length || result.priority;
    return removedSomething ? result : null;
  }

  /** `(A) ` escrito al principio. */
  private leadingPriority() {
    const first = this.words[0]?.original;
    if (first && /^\([A-Z]\)$/.test(first)) {
      this.result.priority = first[1];
      this.consume(0, 1);
    }
  }

  /** `+proyecto`, `@contexto` y `::persona` (fuera de comillas). */
  private signedTags() {
    let openQuotes = 0;
    this.words.forEach((word, i) => {
      const isQuoted = openQuotes % 2 === 1;
      openQuotes += word.original.match(/"/g)?.length ?? 0;
      if (isQuoted) return;
      const original = withoutPunctuation(word.original);
      const addTo = (list: string[], name: string) => {
        if (!isValidTagName(name)) return;
        if (!list.includes(name)) list.push(name);
        this.consume(i, 1);
      };
      const persona = personaName(original);
      if (persona) addTo(this.result.personas, persona);
      else if (/^\+\S/.test(original)) addTo(this.result.projects, original.slice(1));
      else if (/^@\S/.test(original)) addTo(this.result.contexts, original.slice(1));
    });
  }

  /** «show 3 days before [the due date]» o «mostrar 3 días antes [del vencimiento]». */
  private threshold() {
    for (let i = 0; i + 2 < this.words.length; i++) {
      const amount = readNumber(this.free(i));
      const unit = UNITS[this.free(i + 1) ?? ""];
      if (amount === null || !unit || unit === "y" || (this.free(i + 2) !== "before" && this.free(i + 2) !== "antes")) continue;
      let start = i;
      const PREAMBLE = ["show", "the", "todo", "task", "item", "me", "it", "mostrar", "mostrarla", "mostrarlo", "muestrala", "muestralo", "mostrandola", "la", "tarea"];
      while (start > 0 && PREAMBLE.includes(this.free(start - 1) ?? "")) start--;
      if (!this.words.slice(start, i).some((word) => word.normal.startsWith("show") || word.normal.startsWith("most") || word.normal.startsWith("muest"))) start = i;
      let end = i + 3;
      const ENDINGS = ["the", "due", "date", "del", "de", "la", "fecha", "vencimiento", "limite"];
      while (end < this.words.length && ENDINGS.includes(this.free(end) ?? "")) end++;
      this.consume(start, end - start);
      this.result.threshold = `-${amount}${unit}`;
      return;
    }
  }

  /** «daily», «every 2 weeks», «every other friday», «cada lunes», «todos los días», «mensual»… Devuelve el día de la semana si se dijo uno. */
  private recurrence(): number | null {
    for (let i = 0; i < this.words.length; i++) {
      const word = this.free(i);
      if (word === undefined) continue;
      if (ONE_WORD_RECURRENCES[word]) {
        this.result.recurrence = ONE_WORD_RECURRENCES[word];
        this.consume(i, 1);
        return null;
      }
      let from = i + 1;
      if (word === "todos" || word === "todas") {
        if (this.free(i + 1) !== "los" && this.free(i + 1) !== "las") continue;
        from = i + 2;
      } else if (word !== "every" && word !== "each" && word !== "cada") continue;
      const found = this.recurrenceRest(from);
      if (!found) continue;
      this.result.recurrence = found.value;
      this.consume(i, from - i + found.words);
      return found.weekday;
    }
    return null;
  }

  /** Lo que sigue a «every» / «cada» / «todos los»: cuántas palabras usa, el valor de `rec:` y el día de la semana, si hay. */
  private recurrenceRest(from: number): { value: string; words: number; weekday: number | null } | null {
    const first = this.free(from) ?? "";
    const second = this.free(from + 1) ?? "";
    if (first === "weekday") return { value: "+1b", words: 1, weekday: null };
    if (first === "business" && (second === "day" || second === "days")) return { value: "+1b", words: 2, weekday: null };
    if ((first === "dia" || first === "dias") && (second === "habil" || second === "habiles" || second === "laboral" || second === "laborales")) {
      return { value: "+1b", words: 2, weekday: null };
    }
    if (first === "other" || first === "otro" || first === "otra") {
      if (WEEKDAYS[second] !== undefined) return { value: "+2w", words: 2, weekday: WEEKDAYS[second] };
      if (UNITS[second]) return { value: `+2${UNITS[second]}`, words: 2, weekday: null };
      return null;
    }
    if (WEEKDAYS[first] !== undefined) return { value: "+1w", words: 1, weekday: WEEKDAYS[first] };
    const amount = readNumber(first);
    if (amount !== null && UNITS[second]) return { value: `+${amount}${UNITS[second]}`, words: 2, weekday: null };
    if (UNITS[first]) return { value: `+1${UNITS[first]}`, words: 1, weekday: null };
    return null;
  }

  /** La primera fecha que se reconozca; si no hay pero la recurrencia dijo un día de la semana, el próximo de ese día. */
  private date(recurrenceDay: number | null) {
    for (let i = 0; i < this.words.length; i++) {
      if (this.free(i) === undefined) continue;
      const found = this.dateIn(i, 0);
      if (found) {
        this.consume(i, found.words);
        this.result.due = writeDate(found.date);
        return;
      }
    }
    if (recurrenceDay !== null) this.result.due = writeDate(nextWeekday(this.today, recurrenceDay, true));
  }

  /** Una fecha que empieza en `i`: el día y cuántas palabras usa. `profundidad` limita los «para el …» encadenados. */
  private dateIn(i: number, depth: number): { date: Date; words: number } | null {
    const today = this.today;
    const word = this.free(i);
    if (word === undefined) return null;
    const next = this.free(i + 1);
    const iso = parseDate(word);
    if (iso) return { date: iso, words: 1 };
    if (word === "today" || word === "tonight" || word === "hoy") return { date: today, words: 1 };
    if (word === "esta" && next === "noche") return { date: today, words: 2 };
    if (word === "pasado" && next === "manana") return { date: addDays(today, 2), words: 2 };
    if (word === "tomorrow" || word === "manana") return { date: addDays(today, 1), words: 1 };
    if (word === "yesterday" || word === "ayer") return { date: addDays(today, -1), words: 1 };

    // Palabras que anuncian una fecha y se van con ella: «due April 15», «by Friday», «para el viernes».
    const DATE_INTRODUCERS = ["starting", "on", "due", "by", "before", "el", "para", "desde", "antes", "hasta", "del", "de"];
    if (DATE_INTRODUCERS.includes(word) && depth < 3) {
      const after = this.dateIn(i + 1, depth + 1);
      if (after) return { date: after.date, words: after.words + 1 };
    }
    // «el 20»: el día 20 de este mes, o del próximo si ya pasó (sin «el», un número suelto no es fecha).
    if (word === "el" && readDayOfMonth(next) !== null && UNITS[this.free(i + 2) ?? ""] === undefined) {
      return { date: this.dayOfMonth(readDayOfMonth(next)!, false), words: 2 };
    }

    // «this friday», «next friday», «este viernes», «próximo viernes», «viernes próximo».
    if ((word === "this" || word === "next" || word === "este" || word === "esta" || word === "proximo" || word === "proxima")
      && next !== undefined && WEEKDAYS[next] !== undefined) {
      const strict = word === "next" || word.startsWith("proxim");
      return { date: nextWeekday(today, WEEKDAYS[next], strict), words: 2 };
    }
    if (WEEKDAYS[word] !== undefined) {
      const withNext = next === "proximo" || next === "que" && this.free(i + 2) === "viene";
      return { date: nextWeekday(today, WEEKDAYS[word], withNext), words: next === "proximo" ? 2 : withNext ? 3 : 1 };
    }

    // «in 3 days», «en 3 días», «dentro de 2 semanas».
    const from = word === "dentro" && next === "de" ? i + 2 : word === "in" || word === "en" ? i + 1 : -1;
    if (from >= 0) {
      const amount = readNumber(this.free(from));
      const unit = UNITS[this.free(from + 1) ?? ""];
      if (amount !== null && unit) return { date: addUnits(today, amount, unit), words: from - i + 2 };
    }
    // «3 days from now».
    const amount = readNumber(word);
    const unit = UNITS[next ?? ""];
    if (amount !== null && unit && this.free(i + 2) === "from" && (this.free(i + 3) === "now" || this.free(i + 3) === "today")) {
      return { date: addUnits(today, amount, unit), words: 4 };
    }

    // «April 15», «April 15, 2027».
    if (MONTHS[word] !== undefined) {
      const day = readDayOfMonth(next);
      if (day !== null) {
        const year = this.readYear(i + 2);
        const date = dayOfNextMonth(today, MONTHS[word], day, year);
        if (date) return { date, words: year === null ? 2 : 3 };
      }
    }
    // «15 April», «15th of April», «15 de abril», «15 de abril de 2027».
    const dayOfMonth = readDayOfMonth(word);
    if (dayOfMonth !== null) {
      let j = i + 1;
      if (this.free(j) === "of" || this.free(j) === "de") j++;
      const month = MONTHS[this.free(j) ?? ""];
      if (month !== undefined) {
        let end = j + 1;
        if (this.free(end) === "de" && this.readYear(end + 1) !== null) end++;
        const year = this.readYear(end);
        const date = dayOfNextMonth(today, month, dayOfMonth, year);
        if (date) return { date, words: end - i + (year === null ? 0 : 1) };
      }
    }
    // «the 15th», «the first of the month», «the 1st of next month».
    if (word === "the" && readDayOfMonth(next) !== null) {
      const day = readDayOfMonth(next)!;
      let extra = 0;
      let ofNextMonth = false;
      if (this.free(i + 2) === "of") {
        const whichMonth = this.free(i + 3);
        if ((whichMonth === "the" || whichMonth === "next") && this.free(i + 4) === "month") {
          extra = 3;
          ofNextMonth = whichMonth === "next";
        } else if (whichMonth === "month") extra = 2;
      }
      return { date: this.dayOfMonth(day, ofNextMonth), words: 2 + extra };
    }
    if ((word === "first" || word === "1st") && this.free(i + 1) === "of" && this.free(i + 3) === "month"
      && (this.free(i + 2) === "the" || this.free(i + 2) === "next")) {
      return { date: this.dayOfMonth(1, this.free(i + 2) === "next"), words: 4 };
    }
    return null;
  }

  /** Ese día de este mes (del próximo si ya pasó) o del mes que viene. */
  private dayOfMonth(day: number, ofNextMonth: boolean): Date {
    const base = ofNextMonth ? addMonths(this.today, 1) : this.today;
    const date = dayOfNextMonth(base, base.getUTCMonth() + 1, day, base.getUTCFullYear());
    if (date && (ofNextMonth || date >= this.today)) return date;
    const nextMonthDate = addMonths(this.today, 1);
    return dayOfNextMonth(nextMonthDate, nextMonthDate.getUTCMonth() + 1, day, nextMonthDate.getUTCFullYear()) ?? this.today;
  }

  /** Un año de cuatro cifras en esa posición, o `null`. */
  private readYear(position: number): number | null {
    const word = this.free(position);
    return word && /^\d{4}$/.test(word) && Number(word) >= 1900 ? Number(word) : null;
  }

  /** «project casa», «proyecto casa», «context banco», «contexto banco» (con «y», «del», «part of»… antes). */
  private projectsAndContexts() {
    const JOINERS = ["and", "or", "part", "of", "for", "in", "the", "it's", "its", "a", "an", "y", "o", "del", "de", "la", "el", "parte", "en", "es"];
    for (let i = 0; i < this.words.length; i++) {
      const word = this.free(i);
      const isProject = word === "project" || word === "proj" || word === "proyecto";
      const isContext = word === "context" || word === "ctx" || word === "contexto";
      if (!isProject && !isContext) continue;
      let namePosition = i + 1;
      while (namePosition < this.words.length && this.words[namePosition].used) namePosition++;
      const name = this.words[namePosition] ? withoutPunctuation(this.words[namePosition].original) : "";
      if (!isValidTagName(name)) continue;
      let start = i;
      while (start > 0 && !this.words[start - 1].used && JOINERS.includes(this.words[start - 1].normal)) start--;
      this.consume(start, namePosition - start + 1);
      const list = isProject ? this.result.projects : this.result.contexts;
      if (!list.includes(name)) list.push(name);
      i = namePosition;
    }
  }

  /** «high priority», «priority A», «prioridad alta», «alta prioridad». */
  private priorityInWords() {
    if (this.result.priority) return;
    const LEVELS: Record<string, string> = { high: "A", highest: "A", medium: "B", med: "B", low: "C", alta: "A", maxima: "A", media: "B", baja: "C", a: "A", b: "B", c: "C" };
    for (let i = 0; i + 1 < this.words.length; i++) {
      const word = this.free(i), next = this.free(i + 1);
      if (word === undefined || next === undefined) continue;
      const isPriority = (text: string) => text === "priority" || text === "prioridad";
      const level = isPriority(word) ? LEVELS[next] : isPriority(next) && word.length > 1 ? LEVELS[word] : undefined;
      if (!level) continue;
      this.result.priority = level;
      this.consume(i, 2);
      return;
    }
  }

  /** Lo que quedó sin usar: el texto de la tarea, sin uniones sueltas al principio o al final. */
  private remainingText(): string {
    const LOOSE_JOINERS = new Set(["and", "or", "but", "it's", "its", "that", "which", "y", "o", "pero", "que", "el", "la", "para", "de", ""]);
    const remaining = this.words.filter((word) => !word.used).map((word) => word.original);
    const esUnion = (word: string) => LOOSE_JOINERS.has(normalize(word.replace(/^[,.;:!?]+|[,.;:!?]+$/g, "")));
    while (remaining.length && esUnion(remaining[0])) remaining.shift();
    while (remaining.length && esUnion(remaining[remaining.length - 1])) remaining.pop();
    return remaining.join(" ").replace(/^[,.;:\s]+|[,.;:\s]+$/g, "");
  }
}

/** Interpreta lo escrito el día `hoy` (`AAAA-MM-DD`); `null` si no se reconoce nada. */
export function parseNaturalLanguage(text: string, today: string): ParsedLine | null {
  const day = parseDate(today);
  if (!day || alreadyHasValues(text)) return null;
  return new Parser(text, day).parse();
}

/** La línea de todo.txt: `(P) texto +proyecto @contexto ::persona due: rec: t:` (con «tarea» si el texto quedó vacío). */
export function writeParsedLine(parsed: ParsedLine): string {
  const parts: string[] = [];
  if (parsed.priority) parts.push(`(${parsed.priority})`);
  parts.push(parsed.text || "todo");
  parts.push(...parsed.projects.map((name) => `+${name}`));
  parts.push(...parsed.contexts.map((name) => `@${name}`));
  parts.push(...parsed.personas.map((name) => `::${name}`));
  if (parsed.due) parts.push(`due:${parsed.due}`);
  if (parsed.recurrence) parts.push(`rec:${parsed.recurrence}`);
  if (parsed.threshold) parts.push(`t:${parsed.threshold}`);
  return parts.join(" ");
}

/** Lo escrito pasado a todo.txt si había algo que interpretar, o `null` si queda igual. */
export function rewriteAsTodoTxt(text: string, today: string): string | null {
  if (!looksLikeNaturalLanguage(text)) return null;
  const parsed = parseNaturalLanguage(text, today);
  if (!parsed) return null;
  const line = writeParsedLine(parsed);
  return line === text.trim() ? null : line;
}

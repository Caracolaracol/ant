// Las ventanitas de la lista de tareas, con el marco de las de Ant (`.modal-fondo`, `.modal`):
// elegir una fecha (con el calendario del modo diario y frases como «mañana» o «friday»), una
// recurrencia, una prioridad o una etiqueta; pedir un nombre; confirmar; elegir un filtro con j/k
// (se aplica mientras se mueve, como en Tuxedo); la paleta de comandos; la ayuda con todos los
// atajos y las opciones de la lista. Todas se manejan con el teclado y se cierran con Escape o con
// un clic fuera.

import { useEffect, useMemo, useRef, useState, type ReactNode, type KeyboardEvent as EventoDeTeclado } from "react";
import { Calendar } from "../sidebar/Calendar";
import { useUiText } from "../language";
import { parseNaturalLanguage } from "./naturalLanguage";
import { matchesInOrder, isValidNameFor, todayDate, parseDate, parseRecurrence, TAG_SIGN, type TagKind } from "./todoTxt";
import { DENSITIES, type TaskOptions } from "./taskOptions";

/** El marco de una ventanita: fondo oscurecido (un clic ahí la cierra) y la caja con su título. */
export function TaskDialog({ title, children, onClose, kind = "" }: { title: string; children: ReactNode; onClose(): void; kind?: string }) {
  return (
    <div className="modal-fondo tareas-ventanita-fondo" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        className={`modal tareas-ventanita ${kind}`}
        role="dialog"
        aria-label={title}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.defaultPrevented) {
            event.preventDefault();
            onClose();
          }
        }}
      >
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  );
}

/** Mueve un índice dentro de una lista de `largo` con ↑ ↓ (o j / k si `conLetras`); devuelve el nuevo o `null` si no era una flecha. */
function arrowStep(event: EventoDeTeclado, withLetters: boolean): 1 | -1 | null {
  if (event.key === "ArrowDown" || (withLetters && event.key === "j")) return 1;
  if (event.key === "ArrowUp" || (withLetters && event.key === "k")) return -1;
  return null;
}

/**
 * Elegir una fecha para `due:` o `t:`: se escribe (2026-05-15, mañana, viernes, en 3 días… y para
 * el umbral también -3d) o se toca en el calendario, que marca los días con tareas que vencen.
 */
export function ChooseDate(props: {
  title: string;
  initialValue: string | null;
  today: string;
  /** Si acepta un umbral relativo al vencimiento (`-3d`, `+1w`). */
  acceptsRelative: boolean;
  daysWithTasks: Set<string>;
  onChoose(value: string | null): void;
  onClose(): void;
}) {
  const texts = useUiText().tasks;
  const [text, setText] = useState(props.initialValue ?? "");
  const [error, setError] = useState(false);
  const today = parseDate(props.today)!;
  const inside = (days: number) => todayDate(new Date(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + days));
  const daysUntilMonday = ((8 - today.getUTCDay()) % 7) || 7;
  const quick: [string, string][] = [
    [texts.date.quick.today, props.today],
    [texts.date.quick.tomorrow, inside(1)],
    [texts.date.quick.monday, inside(daysUntilMonday)],
    [texts.date.quick.week, inside(7)],
    [texts.date.quick.month, todayDate(new Date(today.getUTCFullYear(), today.getUTCMonth() + 1, today.getUTCDate()))],
  ];

  /** Lo escrito como valor de todo.txt, o `null` si no se entiende. */
  const parse = (written: string): string | null => {
    const clean = written.trim();
    if (parseDate(clean)) return clean;
    if (props.acceptsRelative && /^[+-]?\d+[dbwm]$/.test(clean)) return clean;
    return parseNaturalLanguage(`x ${clean}`, props.today)?.due ?? null;
  };

  const apply = () => {
    if (!text.trim()) return props.onChoose(null);
    const value = parse(text);
    if (value) props.onChoose(value);
    else setError(true);
  };

  return (
    <TaskDialog title={props.title} onClose={props.onClose} kind="tareas-elegir-fecha">
      <input
        className="tareas-campo"
        autoFocus
        value={text}
        placeholder={texts.date.typeADate}
        onChange={(event) => {
          setText(event.target.value);
          setError(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            apply();
          }
        }}
      />
      {props.acceptsRelative && <p className="tareas-ayuda">{texts.date.thresholdHelp}</p>}
      {error && <p className="tareas-error">{texts.date.invalidDate}</p>}
      <div className="tareas-chips">
        {quick.map(([name, value]) => (
          <button key={name} type="button" className="tareas-chip" onClick={() => props.onChoose(value)}>{name}</button>
        ))}
      </div>
      <div className="tareas-calendario">
        <Calendar daysWithNote={props.daysWithTasks} visibleNoteDay={parse(text)} onChooseDay={(day) => props.onChoose(todayDate(day))} />
      </div>
      <div className="tareas-botones">
        <button type="button" className="tareas-boton" onClick={() => props.onChoose(null)}>{texts.date.noDate}</button>
        <button type="button" className="tareas-boton principal" onClick={apply}>{texts.date.apply}</button>
      </div>
    </TaskDialog>
  );
}

/** Elegir la recurrencia: cada N días, días hábiles, semanas, meses o años, y si cuenta desde el vencimiento. */
export function ChooseRecurrence(props: { initialValue: string | null; onChoose(value: string | null): void; onClose(): void }) {
  const texts = useUiText().tasks;
  const initial = props.initialValue ? parseRecurrence(props.initialValue) : null;
  const [amount, setAmount] = useState(String(initial?.amount ?? 1));
  const [unit, setUnit] = useState<string>(initial?.unit ?? "w");
  const [strict, setStrict] = useState(initial?.strict ?? true);
  const value = Number(amount);
  const isValid = Number.isInteger(value) && value > 0;
  const apply = () => isValid && props.onChoose(`${strict ? "+" : ""}${value}${unit}`);
  return (
    <TaskDialog title={texts.recurrence.title} onClose={props.onClose}>
      <div
        className="tareas-fila-de-campos"
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            apply();
          }
        }}
      >
        <span>{texts.recurrence.every}</span>
        <input className="tareas-campo tareas-campo-numero" type="number" min={1} autoFocus value={amount} onChange={(event) => setAmount(event.target.value)} />
        <select className="tareas-campo" value={unit} onChange={(event) => setUnit(event.target.value)}>
          {Object.entries(texts.recurrence.units).map(([letter, name]) => <option key={letter} value={letter}>{name}</option>)}
        </select>
      </div>
      <label className="tareas-casilla">
        <input type="checkbox" checked={strict} onChange={(event) => setStrict(event.target.checked)} />
        <span>
          {texts.recurrence.strict}
          <small>{texts.recurrence.strictHelp}</small>
        </span>
      </label>
      <code className="tareas-vista-previa">rec:{isValid ? `${strict ? "+" : ""}${value}${unit}` : "…"}</code>
      <div className="tareas-botones">
        <button type="button" className="tareas-boton" onClick={() => props.onChoose(null)}>{texts.recurrence.remove}</button>
        <button type="button" className="tareas-boton principal" disabled={!isValid} onClick={apply}>{texts.recurrence.apply}</button>
      </div>
    </TaskDialog>
  );
}

const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

/** Elegir la prioridad: una letra de la A a la Z (tocándola o con el teclado) o ninguna. */
export function ChoosePriority(props: { initialValue: string | null; onChoose(priority: string | null): void; onClose(): void }) {
  const texts = useUiText().tasks;
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => container.current?.focus(), []);
  return (
    <TaskDialog title={texts.priority.title} onClose={props.onClose}>
      <div
        ref={container}
        tabIndex={-1}
        className="tareas-prioridades"
        onKeyDown={(event) => {
          const letter = event.key.toUpperCase();
          if (event.key.length === 1 && LETTERS.includes(letter)) props.onChoose(letter);
          else if (event.key === "Backspace" || event.key === "Delete") props.onChoose(null);
          else return;
          event.preventDefault();
        }}
      >
        <button type="button" className={`tareas-prioridad-opcion ninguna${props.initialValue === null ? " elegida" : ""}`} onClick={() => props.onChoose(null)}>
          {texts.priority.none}
        </button>
        {LETTERS.map((letter) => (
          <button key={letter} type="button" className={`tareas-prioridad-opcion prioridad-${letter.toLowerCase()}${props.initialValue === letter ? " elegida" : ""}`} onClick={() => props.onChoose(letter)}>
            {letter}
          </button>
        ))}
      </div>
      <p className="tareas-ayuda">{texts.priority.help}</p>
    </TaskDialog>
  );
}

/**
 * Pedir una etiqueta (proyecto, contexto o persona): se escribe o se elige de las que ya existen
 * (las que tiene la tarea van marcadas). Enter elige la marcada con las flechas o lo escrito.
 */
export function AskTag(props: {
  kind: TagKind;
  existing: [string, number][];
  onTask: string[];
  onChoose(name: string): void;
  onClose(): void;
}) {
  const texts = useUiText().tasks;
  const [text, setText] = useState("");
  const [checked, setChecked] = useState(0);
  const [error, setError] = useState(false);
  const sign = TAG_SIGN[props.kind];
  const written = text.trim().replace(new RegExp(`^${sign.replace("+", "\\+")}`), "");
  const matching = useMemo(
    () => props.existing.filter(([name]) => !written || matchesInOrder(name, written) !== null).slice(0, 8),
    [props.existing, written],
  );
  const options: string[] = matching.map(([name]) => name);
  if (written && !options.includes(written)) options.push(written);

  const choose = (name: string) => {
    if (!isValidNameFor(props.kind, name)) return setError(true);
    props.onChoose(name);
  };

  return (
    <TaskDialog title={texts.label.headings[props.kind]} onClose={props.onClose}>
      <input
        className="tareas-campo"
        autoFocus
        value={text}
        placeholder={`${sign}…`}
        onChange={(event) => {
          setText(event.target.value);
          setChecked(0);
          setError(false);
        }}
        onKeyDown={(event) => {
          const step = arrowStep(event, false);
          if (step) {
            event.preventDefault();
            setChecked((current) => Math.max(0, Math.min(options.length - 1, current + step)));
          } else if (event.key === "Enter" && options[checked]) {
            event.preventDefault();
            choose(options[checked]);
          }
        }}
      />
      <p className="tareas-ayuda">{texts.label.helpers[props.kind]}</p>
      {error && <p className="tareas-error">{texts.invalidName}</p>}
      <ul className="tareas-opciones">
        {options.map((name, i) => {
          const count = matching.find(([existing]) => existing === name)?.[1];
          return (
            <li key={name}>
              <button type="button" className={`tareas-opcion${i === checked ? " marcada" : ""}`} onMouseEnter={() => setChecked(i)} onClick={() => choose(name)}>
                <span className={`etiqueta-${props.kind}`}>{count === undefined ? texts.label.new(`${sign}${name}`) : `${sign}${name}`}</span>
                {props.onTask.includes(name) && <span className="tareas-opcion-marca">✓</span>}
                {count !== undefined && <span className="tareas-opcion-cuenta">{count}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </TaskDialog>
  );
}

/** Pedir un texto corto (el nombre de una búsqueda guardada). */
export function AskText(props: { title: string; label: string; onAccept(text: string): void; onClose(): void }) {
  const texts = useUiText().tasks;
  const [text, setText] = useState("");
  return (
    <TaskDialog title={props.title} onClose={props.onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (text.trim()) props.onAccept(text.trim());
        }}
      >
        <label className="tareas-etiqueta-del-campo">
          {props.label}
          <input className="tareas-campo" autoFocus value={text} onChange={(event) => setText(event.target.value)} />
        </label>
        <div className="tareas-botones">
          <button type="button" className="tareas-boton" onClick={props.onClose}>{texts.cancel}</button>
          <button type="submit" className="tareas-boton principal" disabled={!text.trim()}>{texts.confirm}</button>
        </div>
      </form>
    </TaskDialog>
  );
}

/** Confirmar algo que no se deshace fácil (archivar, borrar para siempre, borrar varias). */
export function Confirm(props: { title: string; text?: string; dangerous?: boolean; onConfirm(): void; onClose(): void }) {
  const texts = useUiText().tasks;
  return (
    <TaskDialog title={props.title} onClose={props.onClose}>
      {props.text && <p className="tareas-ayuda">{props.text}</p>}
      <div className="tareas-botones">
        <button type="button" className="tareas-boton" onClick={props.onClose}>{texts.cancel}</button>
        <button type="button" autoFocus className={`tareas-boton principal${props.dangerous ? " peligroso" : ""}`} onClick={props.onConfirm}>{texts.confirm}</button>
      </div>
    </TaskDialog>
  );
}

/**
 * Elegir un filtro de una lista (fp, fc, fm, ff): j/k o las flechas se mueven y lo aplican al
 * instante, Enter lo deja y Escape lo quita (o vuelve a como estaba, en las búsquedas guardadas).
 */
export function FilterSelector(props: {
  title: string;
  help: string;
  options: { value: string; text: string; count?: number; kind?: string }[];
  selected: string | null;
  empty: string;
  onMove(value: string): void;
  onLeave(): void;
  onRemove(): void;
}) {
  const initial = Math.max(0, props.options.findIndex((option) => option.value === props.selected));
  const [checked, setChecked] = useState(initial);
  const container = useRef<HTMLUListElement>(null);
  useEffect(() => container.current?.focus(), []);
  useEffect(() => container.current?.querySelector(".marcada")?.scrollIntoView({ block: "nearest" }), [checked]);

  const move = (index: number) => {
    const option = props.options[index];
    if (!option) return;
    setChecked(index);
    props.onMove(option.value);
  };

  return (
    <TaskDialog title={props.title} onClose={props.onRemove}>
      {props.options.length ? (
        <ul
          ref={container}
          tabIndex={-1}
          className="tareas-opciones tareas-selector"
          onKeyDown={(event) => {
            const step = arrowStep(event, true);
            if (step) move(Math.max(0, Math.min(props.options.length - 1, checked + step)));
            else if (event.key === "Enter") props.onLeave();
            else return;
            event.preventDefault();
          }}
        >
          {props.options.map((option, i) => (
            <li key={option.value}>
              <button
                type="button"
                className={`tareas-opcion${i === checked ? " marcada" : ""}`}
                onClick={() => {
                  props.onMove(option.value);
                  props.onLeave();
                }}
              >
                <span className={option.kind}>{option.text}</span>
                {option.count !== undefined && <span className="tareas-opcion-cuenta">{option.count}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tareas-ayuda">{props.empty}</p>
      )}
      <p className="tareas-ayuda">{props.help}</p>
    </TaskDialog>
  );
}

/** Un comando de la paleta: su nombre, su tecla y qué hace. */
export interface PaletteCommand {
  name: string;
  key: string;
  perform(): void;
}

/** La paleta de comandos (`:` o Ctrl-P): se escribe parte del nombre y Enter lo corre. */
export function CommandPalette({ commands, onClose }: { commands: PaletteCommand[]; onClose(): void }) {
  const texts = useUiText().tasks;
  const [text, setText] = useState("");
  const [checked, setChecked] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const visible = commands.filter((command) => !text || matchesInOrder(command.name, text) !== null);
  useEffect(() => list.current?.querySelector(".marcada")?.scrollIntoView({ block: "nearest" }), [checked]);
  const run = (command: PaletteCommand | undefined) => {
    if (!command) return;
    onClose();
    command.perform();
  };
  return (
    <TaskDialog title={texts.palette} onClose={onClose} kind="tareas-paleta">
      <input
        className="tareas-campo"
        autoFocus
        value={text}
        placeholder={texts.searchCommand}
        onChange={(event) => {
          setText(event.target.value);
          setChecked(0);
        }}
        onKeyDown={(event) => {
          const step = arrowStep(event, false);
          if (step) setChecked((current) => Math.max(0, Math.min(visible.length - 1, current + step)));
          else if (event.key === "Enter") run(visible[checked]);
          else return;
          event.preventDefault();
        }}
      />
      <ul ref={list} className="tareas-opciones tareas-selector">
        {visible.map((command, i) => (
          <li key={command.name}>
            <button type="button" className={`tareas-opcion${i === checked ? " marcada" : ""}`} onMouseEnter={() => setChecked(i)} onClick={() => run(command)}>
              <span>{command.name}</span>
              {command.key && <kbd>{command.key}</kbd>}
            </button>
          </li>
        ))}
      </ul>
    </TaskDialog>
  );
}

/** La ayuda (`?`): todos los atajos de la lista, por grupos. */
export function TasksHelp({ onClose }: { onClose(): void }) {
  const texts = useUiText().tasks;
  return (
    <TaskDialog title={texts.help} onClose={onClose} kind="tareas-ayuda-ventanita">
      <p className="tareas-ayuda">{texts.helpIntro}</p>
      <div className="tareas-ayuda-grupos">
        {texts.helpGroups.map(([group, shortcuts]) => (
          <section key={group}>
            <h2>{group}</h2>
            <dl>
              {shortcuts.map(([key, whatItDoes]) => (
                <div key={key}>
                  <dt><kbd>{key}</kbd></dt>
                  <dd>{whatItDoes}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div className="tareas-botones">
        <button type="button" autoFocus className="tareas-boton principal" onClick={onClose}>{texts.close}</button>
      </div>
    </TaskDialog>
  );
}

/** Las opciones de la lista (`,`): hechas, futuras, las casillas de las notas, números de línea, paneles, alto de las filas y el día en que empieza la semana. */
export function ListOptions(props: { options: TaskOptions; change(changes: Partial<TaskOptions>): void; onClose(): void }) {
  const texts = useUiText().tasks;
  const { options, change } = props;
  const checkbox = (name: string, active: boolean, onChange: (isNowActive: boolean) => void) => (
    <label className="tareas-casilla">
      <input type="checkbox" checked={active} onChange={(event) => onChange(event.target.checked)} />
      <span>{name}</span>
    </label>
  );
  return (
    <TaskDialog title={texts.optionsTitle} onClose={props.onClose}>
      {checkbox(texts.showDone, options.mostrar_hechas, (active) => change({ mostrar_hechas: active }))}
      {checkbox(texts.showFuture, options.mostrar_futuras, (active) => change({ mostrar_futuras: active }))}
      {checkbox(texts.noteTasks, options.tareas_de_las_notas, (active) => change({ tareas_de_las_notas: active }))}
      {checkbox(texts.lineNumbers, options.numeros_de_linea, (active) => change({ numeros_de_linea: active }))}
      {checkbox(texts.filtersPanel, options.panel_de_filtros, (active) => change({ panel_de_filtros: active }))}
      {checkbox(texts.detailsPanel, options.panel_de_detalles, (active) => change({ panel_de_detalles: active }))}
      <label className="tareas-etiqueta-del-campo">
        {texts.density}
        <select className="tareas-campo" value={options.densidad} onChange={(event) => change({ densidad: event.target.value as TaskOptions["densidad"] })}>
          {DENSITIES.map((density) => <option key={density} value={density}>{texts.densities[density]}</option>)}
        </select>
      </label>
      <label className="tareas-etiqueta-del-campo">
        {texts.weekStarts}
        <select className="tareas-campo" value={options.semana_empieza_el_lunes ? "lunes" : "domingo"} onChange={(event) => change({ semana_empieza_el_lunes: event.target.value === "lunes" })}>
          <option value="lunes">{texts.monday}</option>
          <option value="domingo">{texts.sunday}</option>
        </select>
      </label>
      <div className="tareas-botones">
        <button type="button" autoFocus className="tareas-boton principal" onClick={props.onClose}>{texts.close}</button>
      </div>
    </TaskDialog>
  );
}

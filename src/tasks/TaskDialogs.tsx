// The task list's dialogs, with Ant's dialog frame (`.modal-backdrop`, `.modal`): choosing a date
// (with the diary mode calendar and phrases like «mañana» or «friday»), a recurrence, a priority
// or a tag; asking for a name; confirming; choosing a filter with j/k (applied while moving, as in
// Tuxedo); the command palette; the help with all the shortcuts and the list options. All are
// keyboard-driven and close with Escape or a click outside.

import { useEffect, useMemo, useRef, useState, type ReactNode, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Calendar } from "../sidebar/Calendar";
import { useUiText } from "../language";
import { parseNaturalLanguage } from "./naturalLanguage";
import { matchesInOrder, isValidNameFor, todayDate, parseDate, parseRecurrence, TAG_SIGN, TAG_CLASS, type TagKind } from "./todoTxt";
import { DENSITIES, type TaskOptions } from "./taskOptions";

/** A dialog's frame: a dimmed backdrop (a click there closes it) and the box with its title. */
export function TaskDialog({ title, children, onClose, kind = "" }: { title: string; children: ReactNode; onClose(): void; kind?: string }) {
  return (
    <div className="modal-backdrop tasks-dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        className={`modal tasks-dialog ${kind}`}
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

/** One step through a list with ↑ ↓ (or j / k if `withLetters`): 1, -1, or `null` if it wasn't an arrow. */
function arrowStep(event: ReactKeyboardEvent, withLetters: boolean): 1 | -1 | null {
  if (event.key === "ArrowDown" || (withLetters && event.key === "j")) return 1;
  if (event.key === "ArrowUp" || (withLetters && event.key === "k")) return -1;
  return null;
}

/**
 * Choosing a date for `due:` or `t:`: it's typed (2026-05-15, mañana, viernes, en 3 días… and for
 * the threshold also -3d) or touched on the calendar, which marks the days with tasks due.
 */
export function ChooseDate(props: {
  title: string;
  initialValue: string | null;
  today: string;
  /** Whether it accepts a threshold relative to the due date (`-3d`, `+1w`). */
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

  /** What was typed as a todo.txt value, or `null` if it can't be understood. */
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
    <TaskDialog title={props.title} onClose={props.onClose} kind="tasks-choose-date">
      <input
        className="tasks-field"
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
      {props.acceptsRelative && <p className="tasks-help">{texts.date.thresholdHelp}</p>}
      {error && <p className="tasks-error">{texts.date.invalidDate}</p>}
      <div className="tasks-chips">
        {quick.map(([name, value]) => (
          <button key={name} type="button" className="tasks-chip" onClick={() => props.onChoose(value)}>{name}</button>
        ))}
      </div>
      <div className="tasks-calendar">
        <Calendar daysWithNote={props.daysWithTasks} visibleNoteDay={parse(text)} onChooseDay={(day) => props.onChoose(todayDate(day))} />
      </div>
      <div className="tasks-buttons">
        <button type="button" className="tasks-button" onClick={() => props.onChoose(null)}>{texts.date.noDate}</button>
        <button type="button" className="tasks-button main" onClick={apply}>{texts.date.apply}</button>
      </div>
    </TaskDialog>
  );
}

/** Choosing the recurrence: every N days, business days, weeks, months or years, and whether it counts from the due date. */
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
        className="tasks-fields-row"
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            apply();
          }
        }}
      >
        <span>{texts.recurrence.every}</span>
        <input className="tasks-field tasks-number-field" type="number" min={1} autoFocus value={amount} onChange={(event) => setAmount(event.target.value)} />
        <select className="tasks-field" value={unit} onChange={(event) => setUnit(event.target.value)}>
          {Object.entries(texts.recurrence.units).map(([letter, name]) => <option key={letter} value={letter}>{name}</option>)}
        </select>
      </div>
      <label className="tasks-checkbox">
        <input type="checkbox" checked={strict} onChange={(event) => setStrict(event.target.checked)} />
        <span>
          {texts.recurrence.strict}
          <small>{texts.recurrence.strictHelp}</small>
        </span>
      </label>
      <code className="tasks-preview">rec:{isValid ? `${strict ? "+" : ""}${value}${unit}` : "…"}</code>
      <div className="tasks-buttons">
        <button type="button" className="tasks-button" onClick={() => props.onChoose(null)}>{texts.recurrence.remove}</button>
        <button type="button" className="tasks-button main" disabled={!isValid} onClick={apply}>{texts.recurrence.apply}</button>
      </div>
    </TaskDialog>
  );
}

const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

/** Choosing the priority: a letter from A to Z (touching it or with the keyboard) or none. */
export function ChoosePriority(props: { initialValue: string | null; onChoose(priority: string | null): void; onClose(): void }) {
  const texts = useUiText().tasks;
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => container.current?.focus(), []);
  return (
    <TaskDialog title={texts.priority.title} onClose={props.onClose}>
      <div
        ref={container}
        tabIndex={-1}
        className="tasks-priorities"
        onKeyDown={(event) => {
          const letter = event.key.toUpperCase();
          if (event.key.length === 1 && LETTERS.includes(letter)) props.onChoose(letter);
          else if (event.key === "Backspace" || event.key === "Delete") props.onChoose(null);
          else return;
          event.preventDefault();
        }}
      >
        <button type="button" className={`tasks-priority-option none${props.initialValue === null ? " chosen" : ""}`} onClick={() => props.onChoose(null)}>
          {texts.priority.none}
        </button>
        {LETTERS.map((letter) => (
          <button key={letter} type="button" className={`tasks-priority-option priority-${letter.toLowerCase()}${props.initialValue === letter ? " chosen" : ""}`} onClick={() => props.onChoose(letter)}>
            {letter}
          </button>
        ))}
      </div>
      <p className="tasks-help">{texts.priority.help}</p>
    </TaskDialog>
  );
}

/**
 * Asking for a tag (project, context or persona): typed or chosen from the existing ones (the ones
 * the task has are checked). Enter chooses the one highlighted with the arrows or what was typed.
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
        className="tasks-field"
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
      <p className="tasks-help">{texts.label.helpers[props.kind]}</p>
      {error && <p className="tasks-error">{texts.invalidName}</p>}
      <ul className="tasks-options">
        {options.map((name, i) => {
          const count = matching.find(([existing]) => existing === name)?.[1];
          return (
            <li key={name}>
              <button type="button" className={`tasks-option${i === checked ? " checked" : ""}`} onMouseEnter={() => setChecked(i)} onClick={() => choose(name)}>
                <span className={TAG_CLASS[props.kind]}>{count === undefined ? texts.label.new(`${sign}${name}`) : `${sign}${name}`}</span>
                {props.onTask.includes(name) && <span className="tasks-option-mark">✓</span>}
                {count !== undefined && <span className="tasks-option-count">{count}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </TaskDialog>
  );
}

/** Asking for a short text (the name of a saved search). */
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
        <label className="tasks-field-label">
          {props.label}
          <input className="tasks-field" autoFocus value={text} onChange={(event) => setText(event.target.value)} />
        </label>
        <div className="tasks-buttons">
          <button type="button" className="tasks-button" onClick={props.onClose}>{texts.cancel}</button>
          <button type="submit" className="tasks-button main" disabled={!text.trim()}>{texts.confirm}</button>
        </div>
      </form>
    </TaskDialog>
  );
}

/** Confirming something that isn't easily undone (archive, delete forever, delete several). */
export function Confirm(props: { title: string; text?: string; dangerous?: boolean; onConfirm(): void; onClose(): void }) {
  const texts = useUiText().tasks;
  return (
    <TaskDialog title={props.title} onClose={props.onClose}>
      {props.text && <p className="tasks-help">{props.text}</p>}
      <div className="tasks-buttons">
        <button type="button" className="tasks-button" onClick={props.onClose}>{texts.cancel}</button>
        <button type="button" autoFocus className={`tasks-button main${props.dangerous ? " dangerous" : ""}`} onClick={props.onConfirm}>{texts.confirm}</button>
      </div>
    </TaskDialog>
  );
}

/**
 * Choosing a filter from a list (fp, fc, fm, ff): j/k or the arrows move and apply it instantly,
 * Enter keeps it and Escape removes it (or goes back to how it was, in saved searches).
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
  useEffect(() => container.current?.querySelector(".checked")?.scrollIntoView({ block: "nearest" }), [checked]);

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
          className="tasks-options tareas-selector"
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
                className={`tasks-option${i === checked ? " checked" : ""}`}
                onClick={() => {
                  props.onMove(option.value);
                  props.onLeave();
                }}
              >
                <span className={option.kind}>{option.text}</span>
                {option.count !== undefined && <span className="tasks-option-count">{option.count}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tasks-help">{props.empty}</p>
      )}
      <p className="tasks-help">{props.help}</p>
    </TaskDialog>
  );
}

/** A palette command: its name, its key and what it does. */
export interface PaletteCommand {
  name: string;
  key: string;
  perform(): void;
}

/** The command palette (`:` or Ctrl-P): part of the name is typed and Enter runs it. */
export function CommandPalette({ commands, onClose }: { commands: PaletteCommand[]; onClose(): void }) {
  const texts = useUiText().tasks;
  const [text, setText] = useState("");
  const [checked, setChecked] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const visible = commands.filter((command) => !text || matchesInOrder(command.name, text) !== null);
  useEffect(() => list.current?.querySelector(".checked")?.scrollIntoView({ block: "nearest" }), [checked]);
  const run = (command: PaletteCommand | undefined) => {
    if (!command) return;
    onClose();
    command.perform();
  };
  return (
    <TaskDialog title={texts.palette} onClose={onClose} kind="tasks-palette">
      <input
        className="tasks-field"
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
      <ul ref={list} className="tasks-options tareas-selector">
        {visible.map((command, i) => (
          <li key={command.name}>
            <button type="button" className={`tasks-option${i === checked ? " checked" : ""}`} onMouseEnter={() => setChecked(i)} onClick={() => run(command)}>
              <span>{command.name}</span>
              {command.key && <kbd>{command.key}</kbd>}
            </button>
          </li>
        ))}
      </ul>
    </TaskDialog>
  );
}

/** The help (`?`): all the list's shortcuts, by groups. */
export function TasksHelp({ onClose }: { onClose(): void }) {
  const texts = useUiText().tasks;
  return (
    <TaskDialog title={texts.help} onClose={onClose} kind="tasks-help-dialog">
      <p className="tasks-help">{texts.helpIntro}</p>
      <div className="tasks-help-groups">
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
      <div className="tasks-buttons">
        <button type="button" autoFocus className="tasks-button main" onClick={onClose}>{texts.close}</button>
      </div>
    </TaskDialog>
  );
}

/** The list options (`,`): done, future, the notes' checkboxes, line numbers, panels, row height and the day the week starts. */
export function ListOptions(props: { options: TaskOptions; change(changes: Partial<TaskOptions>): void; onClose(): void }) {
  const texts = useUiText().tasks;
  const { options, change } = props;
  const checkbox = (name: string, active: boolean, onChange: (isNowActive: boolean) => void) => (
    <label className="tasks-checkbox">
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
      <label className="tasks-field-label">
        {texts.density}
        <select className="tasks-field" value={options.densidad} onChange={(event) => change({ densidad: event.target.value as TaskOptions["densidad"] })}>
          {DENSITIES.map((density) => <option key={density} value={density}>{texts.densities[density]}</option>)}
        </select>
      </label>
      <label className="tasks-field-label">
        {texts.weekStarts}
        <select className="tasks-field" value={options.semana_empieza_el_lunes ? "lunes" : "domingo"} onChange={(event) => change({ semana_empieza_el_lunes: event.target.value === "lunes" })}>
          <option value="lunes">{texts.monday}</option>
          <option value="domingo">{texts.sunday}</option>
        </select>
      </label>
      <div className="tasks-buttons">
        <button type="button" autoFocus className="tasks-button main" onClick={props.onClose}>{texts.close}</button>
      </div>
    </TaskDialog>
  );
}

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
export function TaskDialog({ title: title, children, onClose: onClose, kind: kind = "" }: { title: string; children: ReactNode; onClose(): void; kind?: string }) {
  return (
    <div className="modal-fondo tareas-ventanita-fondo" onMouseDown={(evento) => evento.target === evento.currentTarget && onClose()}>
      <div
        className={`modal tareas-ventanita ${kind}`}
        role="dialog"
        aria-label={title}
        onKeyDown={(evento) => {
          if (evento.key === "Escape" && !evento.defaultPrevented) {
            evento.preventDefault();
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
function arrowStep(evento: EventoDeTeclado, withLetters: boolean): 1 | -1 | null {
  if (evento.key === "ArrowDown" || (withLetters && evento.key === "j")) return 1;
  if (evento.key === "ArrowUp" || (withLetters && evento.key === "k")) return -1;
  return null;
}

/**
 * Elegir una fecha para `due:` o `t:`: se escribe (2026-05-15, mañana, viernes, en 3 días… y para
 * el umbral también -3d) o se toca en el calendario, que marca los días con tareas que vencen.
 */
export function ChooseDate(props: {
  title: string;
  initialValue: string | null;
  hoy: string;
  /** Si acepta un umbral relativo al vencimiento (`-3d`, `+1w`). */
  acceptsRelative: boolean;
  daysWithTasks: Set<string>;
  onChoose(valor: string | null): void;
  onClose(): void;
}) {
  const texts = useUiText().tasks;
  const [text, setText] = useState(props.initialValue ?? "");
  const [error, setError] = useState(false);
  const hoy = parseDate(props.hoy)!;
  const inside = (days: number) => todayDate(new Date(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() + days));
  const daysUntilMonday = ((8 - hoy.getUTCDay()) % 7) || 7;
  const quick: [string, string][] = [
    [texts.date.quick.hoy, props.hoy],
    [texts.date.quick.tomorrow, inside(1)],
    [texts.date.quick.lunes, inside(daysUntilMonday)],
    [texts.date.quick.week, inside(7)],
    [texts.date.quick.mes, todayDate(new Date(hoy.getUTCFullYear(), hoy.getUTCMonth() + 1, hoy.getUTCDate()))],
  ];

  /** Lo escrito como valor de todo.txt, o `null` si no se entiende. */
  const parse = (written: string): string | null => {
    const clean = written.trim();
    if (parseDate(clean)) return clean;
    if (props.acceptsRelative && /^[+-]?\d+[dbwm]$/.test(clean)) return clean;
    return parseNaturalLanguage(`x ${clean}`, props.hoy)?.due ?? null;
  };

  const apply = () => {
    if (!text.trim()) return props.onChoose(null);
    const valor = parse(text);
    if (valor) props.onChoose(valor);
    else setError(true);
  };

  return (
    <TaskDialog title={props.title} onClose={props.onClose} kind="tareas-elegir-fecha">
      <input
        className="tareas-campo"
        autoFocus
        value={text}
        placeholder={texts.date.typeADate}
        onChange={(evento) => {
          setText(evento.target.value);
          setError(false);
        }}
        onKeyDown={(evento) => {
          if (evento.key === "Enter") {
            evento.preventDefault();
            apply();
          }
        }}
      />
      {props.acceptsRelative && <p className="tareas-ayuda">{texts.date.thresholdHelp}</p>}
      {error && <p className="tareas-error">{texts.date.invalidDate}</p>}
      <div className="tareas-chips">
        {quick.map(([nombre, valor]) => (
          <button key={nombre} type="button" className="tareas-chip" onClick={() => props.onChoose(valor)}>{nombre}</button>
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
export function ChooseRecurrence(props: { initialValue: string | null; onChoose(valor: string | null): void; onClose(): void }) {
  const texts = useUiText().tasks;
  const initial = props.initialValue ? parseRecurrence(props.initialValue) : null;
  const [amount, setAmount] = useState(String(initial?.amount ?? 1));
  const [unit, setUnit] = useState<string>(initial?.unit ?? "w");
  const [strict, setStrict] = useState(initial?.strict ?? true);
  const numero = Number(amount);
  const isValid = Number.isInteger(numero) && numero > 0;
  const apply = () => isValid && props.onChoose(`${strict ? "+" : ""}${numero}${unit}`);
  return (
    <TaskDialog title={texts.recurrence.title} onClose={props.onClose}>
      <div
        className="tareas-fila-de-campos"
        onKeyDown={(evento) => {
          if (evento.key === "Enter") {
            evento.preventDefault();
            apply();
          }
        }}
      >
        <span>{texts.recurrence.every}</span>
        <input className="tareas-campo tareas-campo-numero" type="number" min={1} autoFocus value={amount} onChange={(evento) => setAmount(evento.target.value)} />
        <select className="tareas-campo" value={unit} onChange={(evento) => setUnit(evento.target.value)}>
          {Object.entries(texts.recurrence.units).map(([letter, nombre]) => <option key={letter} value={letter}>{nombre}</option>)}
        </select>
      </div>
      <label className="tareas-casilla">
        <input type="checkbox" checked={strict} onChange={(evento) => setStrict(evento.target.checked)} />
        <span>
          {texts.recurrence.strict}
          <small>{texts.recurrence.strictHelp}</small>
        </span>
      </label>
      <code className="tareas-vista-previa">rec:{isValid ? `${strict ? "+" : ""}${numero}${unit}` : "…"}</code>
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
        onKeyDown={(evento) => {
          const letter = evento.key.toUpperCase();
          if (evento.key.length === 1 && LETTERS.includes(letter)) props.onChoose(letter);
          else if (evento.key === "Backspace" || evento.key === "Delete") props.onChoose(null);
          else return;
          evento.preventDefault();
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
  deLaTarea: string[];
  onChoose(nombre: string): void;
  onClose(): void;
}) {
  const texts = useUiText().tasks;
  const [text, setText] = useState("");
  const [checked, setChecked] = useState(0);
  const [error, setError] = useState(false);
  const sign = TAG_SIGN[props.kind];
  const written = text.trim().replace(new RegExp(`^${sign.replace("+", "\\+")}`), "");
  const matching = useMemo(
    () => props.existing.filter(([nombre]) => !written || matchesInOrder(nombre, written) !== null).slice(0, 8),
    [props.existing, written],
  );
  const options: string[] = matching.map(([nombre]) => nombre);
  if (written && !options.includes(written)) options.push(written);

  const choose = (nombre: string) => {
    if (!isValidNameFor(props.kind, nombre)) return setError(true);
    props.onChoose(nombre);
  };

  return (
    <TaskDialog title={texts.label.headings[props.kind]} onClose={props.onClose}>
      <input
        className="tareas-campo"
        autoFocus
        value={text}
        placeholder={`${sign}…`}
        onChange={(evento) => {
          setText(evento.target.value);
          setChecked(0);
          setError(false);
        }}
        onKeyDown={(evento) => {
          const step = arrowStep(evento, false);
          if (step) {
            evento.preventDefault();
            setChecked((actual) => Math.max(0, Math.min(options.length - 1, actual + step)));
          } else if (evento.key === "Enter" && options[checked]) {
            evento.preventDefault();
            choose(options[checked]);
          }
        }}
      />
      <p className="tareas-ayuda">{texts.label.helpers[props.kind]}</p>
      {error && <p className="tareas-error">{texts.invalidName}</p>}
      <ul className="tareas-opciones">
        {options.map((nombre, i) => {
          const count = matching.find(([existing]) => existing === nombre)?.[1];
          return (
            <li key={nombre}>
              <button type="button" className={`tareas-opcion${i === checked ? " marcada" : ""}`} onMouseEnter={() => setChecked(i)} onClick={() => choose(nombre)}>
                <span className={`etiqueta-${props.kind}`}>{count === undefined ? texts.label.new(`${sign}${nombre}`) : `${sign}${nombre}`}</span>
                {props.deLaTarea.includes(nombre) && <span className="tareas-opcion-marca">✓</span>}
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
        onSubmit={(evento) => {
          evento.preventDefault();
          if (text.trim()) props.onAccept(text.trim());
        }}
      >
        <label className="tareas-etiqueta-del-campo">
          {props.label}
          <input className="tareas-campo" autoFocus value={text} onChange={(evento) => setText(evento.target.value)} />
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
  options: { valor: string; text: string; count?: number; kind?: string }[];
  selected: string | null;
  empty: string;
  alMover(valor: string): void;
  onLeave(): void;
  onRemove(): void;
}) {
  const initial = Math.max(0, props.options.findIndex((option) => option.valor === props.selected));
  const [checked, setChecked] = useState(initial);
  const container = useRef<HTMLUListElement>(null);
  useEffect(() => container.current?.focus(), []);
  useEffect(() => container.current?.querySelector(".marcada")?.scrollIntoView({ block: "nearest" }), [checked]);

  const mover = (index: number) => {
    const option = props.options[index];
    if (!option) return;
    setChecked(index);
    props.alMover(option.valor);
  };

  return (
    <TaskDialog title={props.title} onClose={props.onRemove}>
      {props.options.length ? (
        <ul
          ref={container}
          tabIndex={-1}
          className="tareas-opciones tareas-selector"
          onKeyDown={(evento) => {
            const step = arrowStep(evento, true);
            if (step) mover(Math.max(0, Math.min(props.options.length - 1, checked + step)));
            else if (evento.key === "Enter") props.onLeave();
            else return;
            evento.preventDefault();
          }}
        >
          {props.options.map((option, i) => (
            <li key={option.valor}>
              <button
                type="button"
                className={`tareas-opcion${i === checked ? " marcada" : ""}`}
                onClick={() => {
                  props.alMover(option.valor);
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
  tecla: string;
  perform(): void;
}

/** La paleta de comandos (`:` o Ctrl-P): se escribe parte del nombre y Enter lo corre. */
export function CommandPalette({ commands: comandos, onClose: alCerrar }: { commands: PaletteCommand[]; onClose(): void }) {
  const texts = useUiText().tasks;
  const [text, setText] = useState("");
  const [checked, setChecked] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const visible = comandos.filter((command) => !text || matchesInOrder(command.name, text) !== null);
  useEffect(() => list.current?.querySelector(".marcada")?.scrollIntoView({ block: "nearest" }), [checked]);
  const run = (command: PaletteCommand | undefined) => {
    if (!command) return;
    alCerrar();
    command.perform();
  };
  return (
    <TaskDialog title={texts.palette} onClose={alCerrar} kind="tareas-paleta">
      <input
        className="tareas-campo"
        autoFocus
        value={text}
        placeholder={texts.searchCommand}
        onChange={(evento) => {
          setText(evento.target.value);
          setChecked(0);
        }}
        onKeyDown={(evento) => {
          const step = arrowStep(evento, false);
          if (step) setChecked((actual) => Math.max(0, Math.min(visible.length - 1, actual + step)));
          else if (evento.key === "Enter") run(visible[checked]);
          else return;
          evento.preventDefault();
        }}
      />
      <ul ref={list} className="tareas-opciones tareas-selector">
        {visible.map((command, i) => (
          <li key={command.name}>
            <button type="button" className={`tareas-opcion${i === checked ? " marcada" : ""}`} onMouseEnter={() => setChecked(i)} onClick={() => run(command)}>
              <span>{command.name}</span>
              {command.tecla && <kbd>{command.tecla}</kbd>}
            </button>
          </li>
        ))}
      </ul>
    </TaskDialog>
  );
}

/** La ayuda (`?`): todos los atajos de la lista, por grupos. */
export function TasksHelp({ onClose: alCerrar }: { onClose(): void }) {
  const texts = useUiText().tasks;
  return (
    <TaskDialog title={texts.help} onClose={alCerrar} kind="tareas-ayuda-ventanita">
      <p className="tareas-ayuda">{texts.helpIntro}</p>
      <div className="tareas-ayuda-grupos">
        {texts.helpGroups.map(([group, shortcuts]) => (
          <section key={group}>
            <h2>{group}</h2>
            <dl>
              {shortcuts.map(([tecla, whatItDoes]) => (
                <div key={tecla}>
                  <dt><kbd>{tecla}</kbd></dt>
                  <dd>{whatItDoes}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div className="tareas-botones">
        <button type="button" autoFocus className="tareas-boton principal" onClick={alCerrar}>{texts.close}</button>
      </div>
    </TaskDialog>
  );
}

/** Las opciones de la lista (`,`): hechas, futuras, las casillas de las notas, números de línea, paneles, alto de las filas y el día en que empieza la semana. */
export function ListOptions(props: { options: TaskOptions; change(changes: Partial<TaskOptions>): void; onClose(): void }) {
  const texts = useUiText().tasks;
  const { options: opciones, change: cambiar } = props;
  const checkbox = (nombre: string, active: boolean, alCambiar: (activa: boolean) => void) => (
    <label className="tareas-casilla">
      <input type="checkbox" checked={active} onChange={(evento) => alCambiar(evento.target.checked)} />
      <span>{nombre}</span>
    </label>
  );
  return (
    <TaskDialog title={texts.optionsTitle} onClose={props.onClose}>
      {checkbox(texts.showDone, opciones.mostrar_hechas, (active) => cambiar({ mostrar_hechas: active }))}
      {checkbox(texts.showFuture, opciones.mostrar_futuras, (active) => cambiar({ mostrar_futuras: active }))}
      {checkbox(texts.noteTasks, opciones.tareas_de_las_notas, (active) => cambiar({ tareas_de_las_notas: active }))}
      {checkbox(texts.lineNumbers, opciones.numeros_de_linea, (active) => cambiar({ numeros_de_linea: active }))}
      {checkbox(texts.filtersPanel, opciones.panel_de_filtros, (active) => cambiar({ panel_de_filtros: active }))}
      {checkbox(texts.detailsPanel, opciones.panel_de_detalles, (active) => cambiar({ panel_de_detalles: active }))}
      <label className="tareas-etiqueta-del-campo">
        {texts.density}
        <select className="tareas-campo" value={opciones.densidad} onChange={(evento) => cambiar({ densidad: evento.target.value as TaskOptions["densidad"] })}>
          {DENSITIES.map((density) => <option key={density} value={density}>{texts.densities[density]}</option>)}
        </select>
      </label>
      <label className="tareas-etiqueta-del-campo">
        {texts.weekStarts}
        <select className="tareas-campo" value={opciones.semana_empieza_el_lunes ? "lunes" : "domingo"} onChange={(evento) => cambiar({ semana_empieza_el_lunes: evento.target.value === "lunes" })}>
          <option value="lunes">{texts.lunes}</option>
          <option value="domingo">{texts.sunday}</option>
        </select>
      </label>
      <div className="tareas-botones">
        <button type="button" autoFocus className="tareas-boton principal" onClick={props.onClose}>{texts.close}</button>
      </div>
    </TaskDialog>
  );
}

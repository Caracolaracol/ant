// El borrador para agregar o editar una tarea con sus subtareas, como el de Tuxedo Task: cada
// línea es una tarea y su sangría dice de quién es subtarea. Tiene dos modos, como vim:
//   · Insertar: se escribe. Enter guarda; Escape pasa a Normal; Tab / Shift+Tab mete o saca la
//     línea; ↑ ↓ cambian de línea. Al escribir `+`, `@` o `::` aparecen las etiquetas que ya
//     existen, y al escribir `/` al empezar una palabra, los datos que se pueden insertar (vence,
//     recurrencia, umbral, prioridad, proyecto, contexto), cada uno con su ventanita.
//   · Normal: h l w b e 0 $ mueven el cursor, x dw cw borran, i a A I vuelven a Insertar, o agrega
//     una subtarea, j k cambian de línea, > < meten o sacan, dd quita la línea, Enter guarda y
//     Escape cancela.
// Una tarea nueva de una sola línea se puede escribir como se habla («Pagar la luz cada mes el 5»):
// abajo se ve cómo quedará y el primer Enter la reescribe en todo.txt para revisarla; el segundo la
// guarda (como en Tuxedo). La barra de herramientas hace lo mismo con el mouse.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as EventoDeTeclado } from "react";
import { useUiText } from "../language";
import { rewriteAsTodoTxt } from "./naturalLanguage";
import { changeValueInLine, matchesInOrder, parseLine, setPriority, TAG_SIGN, type TagKind, type DraftLine } from "./todoTxt";
import { ChooseDate, ChoosePriority, ChooseRecurrence, AskTag } from "./TaskDialogs";

/** Herramientas del borrador: los comandos de `/` y la persona. */
export type DraftTool = "/due" | "/t" | "/rec" | "/prio" | "/proj" | "/ctx" | "persona";
const TOOLBAR_COMMANDS: DraftTool[] = ["/due", "/rec", "/t", "/prio", "/proj", "/ctx"];
/** Qué clase de etiqueta pide cada herramienta de etiquetas. */
const TOOL_CLASS: Partial<Record<DraftTool, TagKind>> = { "/proj": "proyecto", "/ctx": "contexto", persona: "persona" };

interface Props {
  isNew: boolean;
  initialLines: DraftLine[];
  initialMode: "insertar" | "normal";
  /** Una herramienta para abrir al empezar (la `r` abre «vence», el `+` abre «proyecto»). */
  initialTool?: DraftTool;
  today: string;
  existingTags: Record<TagKind, [string, number][]>;
  daysWithTasks: Set<string>;
  /** Guarda las líneas; si devuelve `false` (por ejemplo, la lista cambió fuera), el borrador queda abierto. */
  onSave(lines: DraftLine[]): Promise<boolean>;
  onClose(): void;
}

/** Una ventanita de lista sobre el borrador: los comandos de `/` o las etiquetas que coinciden. */
interface Suggestions {
  kind: "barra" | "etiqueta";
  from: number;
  to: number;
  options: { text: string; value: string }[];
  checked: number;
}

/** Dónde empieza y termina la palabra que contiene la posición `cursor`. */
function wordAt(text: string, cursor: number): [number, number] {
  let start = cursor;
  while (start > 0 && !/\s/.test(text[start - 1])) start--;
  let end = cursor;
  while (end < text.length && !/\s/.test(text[end])) end++;
  return [start, end];
}

/** La posición del principio de la palabra siguiente (`w`). */
function nextWord(text: string, position: number): number {
  let i = position;
  while (i < text.length && !/\s/.test(text[i])) i++;
  while (i < text.length && /\s/.test(text[i])) i++;
  return i;
}

/** La posición del principio de la palabra anterior (`b`). */
function previousWord(text: string, position: number): number {
  let i = position;
  while (i > 0 && /\s/.test(text[i - 1])) i--;
  while (i > 0 && !/\s/.test(text[i - 1])) i--;
  return i;
}

/** La posición de la última letra de la palabra (`e`). */
function wordEnd(text: string, position: number): number {
  let i = position + 1;
  while (i < text.length && /\s/.test(text[i])) i++;
  while (i + 1 < text.length && !/\s/.test(text[i + 1])) i++;
  return Math.min(i, Math.max(0, text.length - 1));
}

export function TaskDraft(props: Props) {
  const texts = useUiText().tasks;
  const [lines, setLines] = useState<DraftLine[]>(props.initialLines.length ? props.initialLines : [{ level: 0, text: "" }]);
  const [active, setActive] = useState(0);
  const [mode, setMode] = useState(props.initialMode);
  const [message, setMessage] = useState<{ text: string; esError: boolean } | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [tool, setTool] = useState<{ which: DraftTool; range: [number, number] | null } | null>(
    props.initialTool ? { which: props.initialTool, range: null } : null,
  );
  // El texto que ya se reescribió del lenguaje natural: el próximo Enter con este mismo texto guarda.
  const [rewrittenAlreadySeen, setRewrittenAlreadySeen] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // Primera tecla de `dd`, `dw` o `cw` en el modo Normal.
  const pendingKey = useRef<"d" | "c" | null>(null);
  const fields = useRef<(HTMLInputElement | null)[]>([]);
  // Dónde dejar el cursor después de que React dibuje el cambio.
  const pendingCursor = useRef<{ linea: number; position: number } | null>(null);

  const activeLine = lines[active];
  const isParsedAsNaturalLanguage = props.isNew && lines.length === 1;
  const rewritten = useMemo(
    () => (isParsedAsNaturalLanguage ? rewriteAsTodoTxt(lines[0].text, props.today) : null),
    [isParsedAsNaturalLanguage, lines, props.today],
  );

  // Lleva el foco y el cursor al campo que corresponde después de cada cambio.
  useEffect(() => {
    if (tool) return;
    const pending = pendingCursor.current;
    const field = fields.current[pending?.linea ?? active];
    if (!field) return;
    field.focus();
    if (pending) {
      field.setSelectionRange(pending.position, pending.position);
      pendingCursor.current = null;
    }
  }, [active, lines, tool, mode]);

  /** Cambia el texto de una línea y deja el cursor en `posicion`. */
  const changeText = (index: number, text: string, position?: number) => {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, text } : line)));
    if (position !== undefined) pendingCursor.current = { linea: index, position };
    setMessage(null);
  };

  /** Pasa a otra línea (dentro de las que hay). */
  const goToLine = (index: number) => {
    const target = Math.max(0, Math.min(lines.length - 1, index));
    const position = Math.min(fields.current[active]?.selectionStart ?? 0, lines[target].text.length);
    pendingCursor.current = { linea: target, position };
    setActive(target);
    setSuggestions(null);
  };

  /** Agrega una subtarea de la línea activa, después de las subtareas que ya tiene. */
  const addSubtask = () => {
    let after = active + 1;
    while (after < lines.length && lines[after].level > activeLine.level) after++;
    setLines([...lines.slice(0, after), { level: activeLine.level + 1, text: "" }, ...lines.slice(after)]);
    pendingCursor.current = { linea: after, position: 0 };
    setActive(after);
    setMode("insertar");
  };

  /** Mete o saca la línea activa (la primera siempre queda en su nivel; una subtarea no puede quedar dos niveles adentro de la anterior). */
  const changeLevel = (step: 1 | -1) => {
    if (active === 0) return;
    const level = activeLine.level + step;
    if (level < 1 || level > lines[active - 1].level + 1) return;
    setLines(lines.map((line, i) => (i === active ? { ...line, level } : line)));
  };

  /** Quita la línea activa (si queda una sola, solo la vacía). */
  const removeLine = () => {
    if (lines.length === 1) return changeText(0, "", 0);
    const remaining = lines.filter((_linea, i) => i !== active);
    if (active === 0) remaining[0] = { ...remaining[0], level: 0 };
    setLines(remaining);
    setActive(Math.min(active, remaining.length - 1));
  };

  /** Guarda (o, la primera vez, reescribe el lenguaje natural para revisarlo). */
  const save = async () => {
    if (isSaving) return;
    const withText = lines.filter((line) => line.text.trim());
    if (!lines[0].text.trim() || !withText.length) return setMessage({ text: texts.draft.emptyLine, esError: true });
    if (rewritten && rewritten !== rewrittenAlreadySeen) {
      changeText(0, rewritten, rewritten.length);
      setRewrittenAlreadySeen(rewritten);
      setMessage({ text: texts.draft.reviewAndSave, esError: false });
      return;
    }
    setIsSaving(true);
    const seGuardo = await props.onSave(lines);
    setIsSaving(false);
    if (seGuardo) props.onClose();
  };

  /** Busca qué ofrecer según la palabra donde está el cursor: comandos de `/` o etiquetas. */
  const updateSuggestions = (text: string, cursor: number) => {
    const [from, to] = wordAt(text, cursor);
    const word = text.slice(from, cursor);
    if (/^\/[a-z]*$/.test(word)) {
      const options = TOOLBAR_COMMANDS
        .filter((command) => command.startsWith(word) || texts.draft.commands[command].toLowerCase().includes(word.slice(1)))
        .map((command) => ({ text: `${command}  ${texts.draft.commands[command]}`, value: command }));
      return setSuggestions(options.length ? { kind: "barra", from, to, options, checked: 0 } : null);
    }
    const label = /^(\+|@|::)(\S*)$/.exec(word);
    if (label) {
      const kind: TagKind = label[1] === "+" ? "proyecto" : label[1] === "@" ? "contexto" : "persona";
      const options = props.existingTags[kind]
        .filter(([name]) => name !== label[2] && (!label[2] || matchesInOrder(name, label[2]) !== null))
        .slice(0, 8)
        .map(([name]) => ({ text: `${label[1]}${name}`, value: `${label[1]}${name}` }));
      return setSuggestions(options.length ? { kind: "etiqueta", from, to, options, checked: 0 } : null);
    }
    setSuggestions(null);
  };

  /** Usa la sugerencia marcada: abre la herramienta (comandos de `/`) o pone la etiqueta. */
  const chooseSuggestion = (index: number) => {
    if (!suggestions) return;
    const option = suggestions.options[index];
    const text = activeLine.text;
    if (suggestions.kind === "barra") {
      setTool({ which: option.value as DraftTool, range: [suggestions.from, suggestions.to] });
    } else {
      const newText = `${text.slice(0, suggestions.from)}${option.value} ${text.slice(suggestions.to).trimStart()}`;
      changeText(active, newText, suggestions.from + option.value.length + 1);
    }
    setSuggestions(null);
  };

  /** Aplica lo elegido en una herramienta a la línea activa (sacando el `/comando` escrito, si lo hubo). */
  const applyTool = (which: DraftTool, value: string | null) => {
    const range = tool?.range;
    let text = activeLine.text;
    let cursor = text.length;
    if (range) {
      text = `${text.slice(0, range[0])}${text.slice(range[1]).trimStart()}`.trimEnd();
      cursor = Math.min(range[0], text.length);
    }
    const kind = TOOL_CLASS[which];
    if (kind && value) {
      const label = `${TAG_SIGN[kind]}${value}`;
      const before = text.slice(0, cursor).trimEnd();
      const after = text.slice(cursor).trimStart();
      text = [before, label, after].filter(Boolean).join(" ");
      cursor = (before ? before.length + 1 : 0) + label.length;
    } else if (which === "/prio") {
      const task = parseLine(text || "·");
      text = task ? setPriority(task, value).line.replace(/ ·$/, " ").replace(/^·$/, "") : text;
      cursor = text.length;
    } else if (!kind) {
      const key = which === "/due" ? "due" : which === "/t" ? "t" : "rec";
      text = changeValueInLine(text, key, value);
      cursor = text.length;
    }
    changeText(active, text, cursor);
    setTool(null);
    setMode("insertar");
  };

  /** Teclas del modo Insertar. */
  const onInsertKey = (event: EventoDeTeclado<HTMLInputElement>) => {
    if (suggestions) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const step = event.key === "ArrowDown" ? 1 : -1;
        setSuggestions({ ...suggestions, checked: (suggestions.checked + step + suggestions.options.length) % suggestions.options.length });
      } else if (event.key === "Tab" || event.key === "Enter") chooseSuggestion(suggestions.checked);
      else if (event.key === "Escape") setSuggestions(null);
      else return;
      event.preventDefault();
      return;
    }
    if (event.key === "Enter") void save();
    else if (event.key === "Escape") {
      setMode("normal");
      const field = event.currentTarget;
      const position = Math.max(0, (field.selectionStart ?? 0) - 1);
      field.setSelectionRange(position, position);
    } else if (event.key === "Tab") changeLevel(event.shiftKey ? -1 : 1);
    else if (event.key === "ArrowDown") goToLine(active + 1);
    else if (event.key === "ArrowUp") goToLine(active - 1);
    else return;
    event.preventDefault();
  };

  /** Teclas del modo Normal (todas las letras sueltas se atienden aquí: no escriben). */
  const onNormalKey = (event: EventoDeTeclado<HTMLInputElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const field = event.currentTarget;
    const text = field.value;
    const cursor = field.selectionStart ?? 0;
    const moveTo = (position: number) => field.setSelectionRange(Math.max(0, Math.min(position, text.length)), Math.max(0, Math.min(position, text.length)));
    const insertAt = (position: number) => {
      setMode("insertar");
      pendingCursor.current = { linea: active, position };
    };
    const pending = pendingKey.current;
    pendingKey.current = null;
    const key = event.key;
    if (pending === "d" && key === "d") removeLine();
    else if (pending && key === "w") {
      const end = nextWord(text, cursor);
      changeText(active, text.slice(0, cursor) + text.slice(end), cursor);
      if (pending === "c") insertAt(cursor);
    } else if (key === "d" || key === "c") pendingKey.current = key;
    else if (key === "h" || key === "ArrowLeft") moveTo(cursor - 1);
    else if (key === "l" || key === "ArrowRight") moveTo(cursor + 1);
    else if (key === "w") moveTo(nextWord(text, cursor));
    else if (key === "b") moveTo(previousWord(text, cursor));
    else if (key === "e") moveTo(wordEnd(text, cursor));
    else if (key === "0") moveTo(0);
    else if (key === "$") moveTo(text.length - 1);
    else if (key === "x") changeText(active, text.slice(0, cursor) + text.slice(cursor + 1), Math.min(cursor, text.length - 2));
    else if (key === "i") insertAt(cursor);
    else if (key === "a") insertAt(Math.min(cursor + 1, text.length));
    else if (key === "A") insertAt(text.length);
    else if (key === "I") insertAt(0);
    else if (key === "o") addSubtask();
    else if (key === "j" || key === "ArrowDown") goToLine(active + 1);
    else if (key === "k" || key === "ArrowUp") goToLine(active - 1);
    else if (key === ">") changeLevel(1);
    else if (key === "<") changeLevel(-1);
    else if (key === "Enter") void save();
    else if (key === "Escape") props.onClose();
    else if (key.length !== 1) return;
    event.preventDefault();
    // El Escape del modo Normal cierra el borrador: que no lo vuelva a atender la ventanita.
    event.stopPropagation();
  };

  const kind = tool ? TOOL_CLASS[tool.which] : undefined;
  const activeTask = parseLine(activeLine.text);

  return (
    <>
      <div className="modal-fondo tareas-ventanita-fondo" onMouseDown={(event) => event.target === event.currentTarget && props.onClose()}>
        <div className="modal tareas-ventanita tareas-borrador" role="dialog" aria-label={props.isNew ? texts.draft.new : texts.draft.edit}>
          <header className="tareas-borrador-cabecera">
            <h1>{props.isNew ? texts.draft.new : texts.draft.edit}</h1>
            <span className={`tareas-modo ${mode}`}>{texts.draft.modes[mode]}</span>
          </header>
          <div className="tareas-borrador-lineas">
            {lines.map((line, i) => (
              <div key={i} className={`tareas-borrador-linea${i === active ? " activa" : ""}`} style={{ paddingLeft: line.level * 22 }}>
                {line.level > 0 && <span className="tareas-borrador-flecha">↳</span>}
                <input
                  ref={(field) => {
                    fields.current[i] = field;
                  }}
                  className={`tareas-campo tareas-borrador-campo${mode === "normal" && i === active ? " en-normal" : ""}`}
                  value={line.text}
                  spellCheck={false}
                  placeholder={i === 0 ? texts.draft.placeholder : texts.draft.subtaskPlaceholder}
                  onFocus={() => setActive(i)}
                  onChange={(event) => {
                    changeText(i, event.target.value);
                    updateSuggestions(event.target.value, event.target.selectionStart ?? event.target.value.length);
                  }}
                  onKeyDown={(event) => (mode === "insertar" ? onInsertKey(event) : onNormalKey(event))}
                  onKeyUp={(event) => {
                    if (mode === "insertar" && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
                      updateSuggestions(event.currentTarget.value, event.currentTarget.selectionStart ?? 0);
                    }
                  }}
                />
              </div>
            ))}
          </div>
          {suggestions && (
            <div className="tareas-sugerencias">
              <small>{suggestions.kind === "barra" ? texts.draft.insertData : texts.draft.navigateSuggestions}</small>
              <ul className="tareas-opciones">
                {suggestions.options.map((option, i) => (
                  <li key={option.value}>
                    <button
                      type="button"
                      className={`tareas-opcion${i === suggestions.checked ? " marcada" : ""}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => chooseSuggestion(i)}
                    >
                      {option.text}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {rewritten && (
            <p className="tareas-vista-previa-del-borrador">
              <small>{texts.draft.willBeSavedAs}</small>
              <code>{rewritten}</code>
            </p>
          )}
          {message && <p className={message.esError ? "tareas-error" : "tareas-ayuda"}>{message.text}</p>}
          <div className="tareas-herramientas" onMouseDown={(event) => event.preventDefault()}>
            {([
              ["/due", texts.draft.tools.due],
              ["/rec", texts.draft.tools.recurrence],
              ["/t", texts.draft.tools.threshold],
              ["/prio", texts.draft.tools.priority],
              ["/proj", texts.draft.tools.project],
              ["/ctx", texts.draft.tools.context],
              ["persona", texts.draft.tools.persona],
            ] as [DraftTool, string][]).map(([which, name]) => (
              <button key={which} type="button" className="tareas-chip" onClick={() => setTool({ which, range: null })}>{name}</button>
            ))}
            <span className="tareas-herramientas-separador" />
            <button type="button" className="tareas-chip" onClick={addSubtask}>{texts.draft.tools.subtask}</button>
            <button type="button" className="tareas-chip" title={texts.draft.tools.indent} aria-label={texts.draft.tools.indent} disabled={active === 0} onClick={() => changeLevel(1)}>&gt;</button>
            <button type="button" className="tareas-chip" title={texts.draft.tools.outdent} aria-label={texts.draft.tools.outdent} disabled={active === 0} onClick={() => changeLevel(-1)}>&lt;</button>
            <button type="button" className="tareas-chip" onClick={removeLine}>{texts.draft.tools.removeLine}</button>
          </div>
          <footer className="tareas-borrador-pie">
            <span className="tareas-ayuda">{texts.draft.footer}</span>
            <div className="tareas-botones">
              <button type="button" className="tareas-boton" onClick={props.onClose}>{texts.cancel}</button>
              <button type="button" className="tareas-boton principal" disabled={isSaving} onClick={() => void save()}>{texts.draft.save}</button>
            </div>
          </footer>
        </div>
      </div>

      {tool && (tool.which === "/due" || tool.which === "/t") && (
        <ChooseDate
          title={texts.date.headings[tool.which === "/due" ? "due" : "t"]}
          initialValue={tool.which === "/due" ? activeTask?.due ?? null : activeTask?.threshold ?? null}
          today={props.today}
          acceptsRelative={tool.which === "/t"}
          daysWithTasks={props.daysWithTasks}
          onChoose={(value) => applyTool(tool.which, value)}
          onClose={() => setTool(null)}
        />
      )}
      {tool?.which === "/rec" && (
        <ChooseRecurrence initialValue={activeTask?.recurrence ?? null} onChoose={(value) => applyTool("/rec", value)} onClose={() => setTool(null)} />
      )}
      {tool?.which === "/prio" && (
        <ChoosePriority initialValue={activeTask?.priority ?? null} onChoose={(value) => applyTool("/prio", value)} onClose={() => setTool(null)} />
      )}
      {tool && kind && (
        <AskTag
          kind={kind}
          existing={props.existingTags[kind]}
          onTask={activeTask ? (kind === "proyecto" ? activeTask.projects : kind === "contexto" ? activeTask.contexts : activeTask.personas) : []}
          onChoose={(name) => applyTool(tool.which, name)}
          onClose={() => setTool(null)}
        />
      )}
    </>
  );
}

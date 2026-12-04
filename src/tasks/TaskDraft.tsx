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
  hoy: string;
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
  hasta: number;
  options: { text: string; valor: string }[];
  checked: number;
}

/** Dónde empieza y termina la palabra que contiene la posición `cursor`. */
function wordAt(text: string, cursor: number): [number, number] {
  let start = cursor;
  while (start > 0 && !/\s/.test(text[start - 1])) start--;
  let fin = cursor;
  while (fin < text.length && !/\s/.test(text[fin])) fin++;
  return [start, fin];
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
    () => (isParsedAsNaturalLanguage ? rewriteAsTodoTxt(lines[0].text, props.hoy) : null),
    [isParsedAsNaturalLanguage, lines, props.hoy],
  );

  // Lleva el foco y el cursor al campo que corresponde después de cada cambio.
  useEffect(() => {
    if (tool) return;
    const pending = pendingCursor.current;
    const campo = fields.current[pending?.linea ?? active];
    if (!campo) return;
    campo.focus();
    if (pending) {
      campo.setSelectionRange(pending.position, pending.position);
      pendingCursor.current = null;
    }
  }, [active, lines, tool, mode]);

  /** Cambia el texto de una línea y deja el cursor en `posicion`. */
  const changeText = (index: number, text: string, posicion?: number) => {
    setLines((current) => current.map((linea, i) => (i === index ? { ...linea, text: text } : linea)));
    if (posicion !== undefined) pendingCursor.current = { linea: index, position: posicion };
    setMessage(null);
  };

  /** Pasa a otra línea (dentro de las que hay). */
  const goToLine = (index: number) => {
    const target = Math.max(0, Math.min(lines.length - 1, index));
    const posicion = Math.min(fields.current[active]?.selectionStart ?? 0, lines[target].text.length);
    pendingCursor.current = { linea: target, position: posicion };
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
    setLines(lines.map((linea, i) => (i === active ? { ...linea, level: level } : linea)));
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
    const withText = lines.filter((linea) => linea.text.trim());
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
    const [desde, hasta] = wordAt(text, cursor);
    const word = text.slice(desde, cursor);
    if (/^\/[a-z]*$/.test(word)) {
      const opciones = TOOLBAR_COMMANDS
        .filter((command) => command.startsWith(word) || texts.draft.commands[command].toLowerCase().includes(word.slice(1)))
        .map((command) => ({ text: `${command}  ${texts.draft.commands[command]}`, valor: command }));
      return setSuggestions(opciones.length ? { kind: "barra", from: desde, hasta, options: opciones, checked: 0 } : null);
    }
    const label = /^(\+|@|::)(\S*)$/.exec(word);
    if (label) {
      const clase: TagKind = label[1] === "+" ? "proyecto" : label[1] === "@" ? "contexto" : "persona";
      const opciones = props.existingTags[clase]
        .filter(([nombre]) => nombre !== label[2] && (!label[2] || matchesInOrder(nombre, label[2]) !== null))
        .slice(0, 8)
        .map(([nombre]) => ({ text: `${label[1]}${nombre}`, valor: `${label[1]}${nombre}` }));
      return setSuggestions(opciones.length ? { kind: "etiqueta", from: desde, hasta, options: opciones, checked: 0 } : null);
    }
    setSuggestions(null);
  };

  /** Usa la sugerencia marcada: abre la herramienta (comandos de `/`) o pone la etiqueta. */
  const chooseSuggestion = (index: number) => {
    if (!suggestions) return;
    const option = suggestions.options[index];
    const text = activeLine.text;
    if (suggestions.kind === "barra") {
      setTool({ which: option.valor as DraftTool, range: [suggestions.from, suggestions.hasta] });
    } else {
      const newText = `${text.slice(0, suggestions.from)}${option.valor} ${text.slice(suggestions.hasta).trimStart()}`;
      changeText(active, newText, suggestions.from + option.valor.length + 1);
    }
    setSuggestions(null);
  };

  /** Aplica lo elegido en una herramienta a la línea activa (sacando el `/comando` escrito, si lo hubo). */
  const applyTool = (which: DraftTool, valor: string | null) => {
    const range = tool?.range;
    let text = activeLine.text;
    let cursor = text.length;
    if (range) {
      text = `${text.slice(0, range[0])}${text.slice(range[1]).trimStart()}`.trimEnd();
      cursor = Math.min(range[0], text.length);
    }
    const kind = TOOL_CLASS[which];
    if (kind && valor) {
      const label = `${TAG_SIGN[kind]}${valor}`;
      const antes = text.slice(0, cursor).trimEnd();
      const after = text.slice(cursor).trimStart();
      text = [antes, label, after].filter(Boolean).join(" ");
      cursor = (antes ? antes.length + 1 : 0) + label.length;
    } else if (which === "/prio") {
      const tarea = parseLine(text || "·");
      text = tarea ? setPriority(tarea, valor).linea.replace(/ ·$/, " ").replace(/^·$/, "") : text;
      cursor = text.length;
    } else if (!kind) {
      const clave = which === "/due" ? "due" : which === "/t" ? "t" : "rec";
      text = changeValueInLine(text, clave, valor);
      cursor = text.length;
    }
    changeText(active, text, cursor);
    setTool(null);
    setMode("insertar");
  };

  /** Teclas del modo Insertar. */
  const onInsertKey = (evento: EventoDeTeclado<HTMLInputElement>) => {
    if (suggestions) {
      if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
        const step = evento.key === "ArrowDown" ? 1 : -1;
        setSuggestions({ ...suggestions, checked: (suggestions.checked + step + suggestions.options.length) % suggestions.options.length });
      } else if (evento.key === "Tab" || evento.key === "Enter") chooseSuggestion(suggestions.checked);
      else if (evento.key === "Escape") setSuggestions(null);
      else return;
      evento.preventDefault();
      return;
    }
    if (evento.key === "Enter") void save();
    else if (evento.key === "Escape") {
      setMode("normal");
      const campo = evento.currentTarget;
      const position = Math.max(0, (campo.selectionStart ?? 0) - 1);
      campo.setSelectionRange(position, position);
    } else if (evento.key === "Tab") changeLevel(evento.shiftKey ? -1 : 1);
    else if (evento.key === "ArrowDown") goToLine(active + 1);
    else if (evento.key === "ArrowUp") goToLine(active - 1);
    else return;
    evento.preventDefault();
  };

  /** Teclas del modo Normal (todas las letras sueltas se atienden aquí: no escriben). */
  const onNormalKey = (evento: EventoDeTeclado<HTMLInputElement>) => {
    if (evento.metaKey || evento.ctrlKey || evento.altKey) return;
    const campo = evento.currentTarget;
    const text = campo.value;
    const cursor = campo.selectionStart ?? 0;
    const llevarA = (position: number) => campo.setSelectionRange(Math.max(0, Math.min(position, text.length)), Math.max(0, Math.min(position, text.length)));
    const insertAt = (posicion: number) => {
      setMode("insertar");
      pendingCursor.current = { linea: active, position: posicion };
    };
    const pending = pendingKey.current;
    pendingKey.current = null;
    const tecla = evento.key;
    if (pending === "d" && tecla === "d") removeLine();
    else if (pending && tecla === "w") {
      const fin = nextWord(text, cursor);
      changeText(active, text.slice(0, cursor) + text.slice(fin), cursor);
      if (pending === "c") insertAt(cursor);
    } else if (tecla === "d" || tecla === "c") pendingKey.current = tecla;
    else if (tecla === "h" || tecla === "ArrowLeft") llevarA(cursor - 1);
    else if (tecla === "l" || tecla === "ArrowRight") llevarA(cursor + 1);
    else if (tecla === "w") llevarA(nextWord(text, cursor));
    else if (tecla === "b") llevarA(previousWord(text, cursor));
    else if (tecla === "e") llevarA(wordEnd(text, cursor));
    else if (tecla === "0") llevarA(0);
    else if (tecla === "$") llevarA(text.length - 1);
    else if (tecla === "x") changeText(active, text.slice(0, cursor) + text.slice(cursor + 1), Math.min(cursor, text.length - 2));
    else if (tecla === "i") insertAt(cursor);
    else if (tecla === "a") insertAt(Math.min(cursor + 1, text.length));
    else if (tecla === "A") insertAt(text.length);
    else if (tecla === "I") insertAt(0);
    else if (tecla === "o") addSubtask();
    else if (tecla === "j" || tecla === "ArrowDown") goToLine(active + 1);
    else if (tecla === "k" || tecla === "ArrowUp") goToLine(active - 1);
    else if (tecla === ">") changeLevel(1);
    else if (tecla === "<") changeLevel(-1);
    else if (tecla === "Enter") void save();
    else if (tecla === "Escape") props.onClose();
    else if (tecla.length !== 1) return;
    evento.preventDefault();
    // El Escape del modo Normal cierra el borrador: que no lo vuelva a atender la ventanita.
    evento.stopPropagation();
  };

  const clase = tool ? TOOL_CLASS[tool.which] : undefined;
  const activeTask = parseLine(activeLine.text);

  return (
    <>
      <div className="modal-fondo tareas-ventanita-fondo" onMouseDown={(evento) => evento.target === evento.currentTarget && props.onClose()}>
        <div className="modal tareas-ventanita tareas-borrador" role="dialog" aria-label={props.isNew ? texts.draft.new : texts.draft.edit}>
          <header className="tareas-borrador-cabecera">
            <h1>{props.isNew ? texts.draft.new : texts.draft.edit}</h1>
            <span className={`tareas-modo ${mode}`}>{texts.draft.modes[mode]}</span>
          </header>
          <div className="tareas-borrador-lineas">
            {lines.map((linea, i) => (
              <div key={i} className={`tareas-borrador-linea${i === active ? " activa" : ""}`} style={{ paddingLeft: linea.level * 22 }}>
                {linea.level > 0 && <span className="tareas-borrador-flecha">↳</span>}
                <input
                  ref={(campo) => {
                    fields.current[i] = campo;
                  }}
                  className={`tareas-campo tareas-borrador-campo${mode === "normal" && i === active ? " en-normal" : ""}`}
                  value={linea.text}
                  spellCheck={false}
                  placeholder={i === 0 ? texts.draft.placeholder : texts.draft.subtaskPlaceholder}
                  onFocus={() => setActive(i)}
                  onChange={(evento) => {
                    changeText(i, evento.target.value);
                    updateSuggestions(evento.target.value, evento.target.selectionStart ?? evento.target.value.length);
                  }}
                  onKeyDown={(evento) => (mode === "insertar" ? onInsertKey(evento) : onNormalKey(evento))}
                  onKeyUp={(evento) => {
                    if (mode === "insertar" && (evento.key === "ArrowLeft" || evento.key === "ArrowRight")) {
                      updateSuggestions(evento.currentTarget.value, evento.currentTarget.selectionStart ?? 0);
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
                  <li key={option.valor}>
                    <button
                      type="button"
                      className={`tareas-opcion${i === suggestions.checked ? " marcada" : ""}`}
                      onMouseDown={(evento) => evento.preventDefault()}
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
          <div className="tareas-herramientas" onMouseDown={(evento) => evento.preventDefault()}>
            {([
              ["/due", texts.draft.tools.due],
              ["/rec", texts.draft.tools.recurrence],
              ["/t", texts.draft.tools.umbral],
              ["/prio", texts.draft.tools.priority],
              ["/proj", texts.draft.tools.project],
              ["/ctx", texts.draft.tools.context],
              ["persona", texts.draft.tools.persona],
            ] as [DraftTool, string][]).map(([cual, nombre]) => (
              <button key={cual} type="button" className="tareas-chip" onClick={() => setTool({ which: cual, range: null })}>{nombre}</button>
            ))}
            <span className="tareas-herramientas-separador" />
            <button type="button" className="tareas-chip" onClick={addSubtask}>{texts.draft.tools.subtask}</button>
            <button type="button" className="tareas-chip" title={texts.draft.tools.meter} aria-label={texts.draft.tools.meter} disabled={active === 0} onClick={() => changeLevel(1)}>&gt;</button>
            <button type="button" className="tareas-chip" title={texts.draft.tools.outdent} aria-label={texts.draft.tools.outdent} disabled={active === 0} onClick={() => changeLevel(-1)}>&lt;</button>
            <button type="button" className="tareas-chip" onClick={removeLine}>{texts.draft.tools.removeLine}</button>
          </div>
          <footer className="tareas-borrador-pie">
            <span className="tareas-ayuda">{texts.draft.pie}</span>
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
          initialValue={tool.which === "/due" ? activeTask?.due ?? null : activeTask?.umbral ?? null}
          hoy={props.hoy}
          acceptsRelative={tool.which === "/t"}
          daysWithTasks={props.daysWithTasks}
          onChoose={(valor) => applyTool(tool.which, valor)}
          onClose={() => setTool(null)}
        />
      )}
      {tool?.which === "/rec" && (
        <ChooseRecurrence initialValue={activeTask?.recurrence ?? null} onChoose={(valor) => applyTool("/rec", valor)} onClose={() => setTool(null)} />
      )}
      {tool?.which === "/prio" && (
        <ChoosePriority initialValue={activeTask?.priority ?? null} onChoose={(valor) => applyTool("/prio", valor)} onClose={() => setTool(null)} />
      )}
      {tool && clase && (
        <AskTag
          kind={clase}
          existing={props.existingTags[clase]}
          deLaTarea={activeTask ? (clase === "proyecto" ? activeTask.projects : clase === "contexto" ? activeTask.contexts : activeTask.personas) : []}
          onChoose={(nombre) => applyTool(tool.which, nombre)}
          onClose={() => setTool(null)}
        />
      )}
    </>
  );
}

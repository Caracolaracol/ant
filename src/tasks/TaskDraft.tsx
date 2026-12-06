// The draft to add or edit a task with its subtasks, like Tuxedo Task's: each line is a task and
// its indent says whose subtask it is. It has two modes, like vim:
//   · Insert: you type. Enter saves; Escape switches to Normal; Tab / Shift+Tab indent or outdent
//     the line; ↑ ↓ change line. Typing `+`, `@` or `::` shows the existing tags, and typing `/` at
//     the start of a word, the data that can be inserted (due, recurrence, threshold, priority,
//     project, context), each with its dialog.
//   · Normal: the fields are read-only to native input. h l w b e 0 $ move the cursor, x dw cw
//     delete, i a A I go back to Insert, o adds a subtask, j k change line, > < indent or outdent,
//     dd removes the line, Enter saves and Escape cancels.
// A new single-line task can be written as you speak («Pagar la luz cada mes el 5»): below shows
// how it'll end up and the first Enter rewrites it in todo.txt to review it; the second saves it
// (as in Tuxedo). The toolbar does the same with the mouse.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useUiText } from "../language";
import { rewriteAsTodoTxt } from "./naturalLanguage";
import { changeValueInLine, matchesInOrder, parseLine, setPriority, TAG_SIGN, type TagKind, type DraftLine } from "./todoTxt";
import { ChooseDate, ChoosePriority, ChooseRecurrence, AskTag } from "./TaskDialogs";

/** Draft tools: the `/` commands and the persona. */
export type DraftTool = "/due" | "/t" | "/rec" | "/prio" | "/proj" | "/ctx" | "persona";
const TOOLBAR_COMMANDS: DraftTool[] = ["/due", "/rec", "/t", "/prio", "/proj", "/ctx"];
/** Which kind of tag each tag tool asks for. */
const TOOL_CLASS: Partial<Record<DraftTool, TagKind>> = { "/proj": "proyecto", "/ctx": "contexto", persona: "persona" };

interface Props {
  isNew: boolean;
  initialLines: DraftLine[];
  initialMode: "insert" | "normal";
  /** A tool to open at the start (`r` opens «due», `+` opens «project»). */
  initialTool?: DraftTool;
  today: string;
  existingTags: Record<TagKind, [string, number][]>;
  daysWithTasks: Set<string>;
  /** Saves the lines; if it returns `false` (for example, the list changed outside), the draft stays open. */
  onSave(lines: DraftLine[]): Promise<boolean>;
  onClose(): void;
}

/** A list dialog over the draft: the `/` commands or the matching tags. */
interface Suggestions {
  kind: "slash" | "tag";
  from: number;
  to: number;
  options: { text: string; value: string }[];
  checked: number;
}

/** Where the word containing position `cursor` starts and ends. */
function wordAt(text: string, cursor: number): [number, number] {
  let start = cursor;
  while (start > 0 && !/\s/.test(text[start - 1])) start--;
  let end = cursor;
  while (end < text.length && !/\s/.test(text[end])) end++;
  return [start, end];
}

/** The position of the start of the next word (`w`). */
function nextWord(text: string, position: number): number {
  let i = position;
  while (i < text.length && !/\s/.test(text[i])) i++;
  while (i < text.length && /\s/.test(text[i])) i++;
  return i;
}

/** The position of the start of the previous word (`b`). */
function previousWord(text: string, position: number): number {
  let i = position;
  while (i > 0 && /\s/.test(text[i - 1])) i--;
  while (i > 0 && !/\s/.test(text[i - 1])) i--;
  return i;
}

/** The position of the last letter of the word (`e`). */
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
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [tool, setTool] = useState<{ which: DraftTool; range: [number, number] | null } | null>(
    props.initialTool ? { which: props.initialTool, range: null } : null,
  );
  // The text already rewritten from natural language: the next Enter with this same text saves.
  const [rewrittenAlreadySeen, setRewrittenAlreadySeen] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // First key of `dd`, `dw` or `cw` in Normal mode.
  const pendingKey = useRef<"d" | "c" | null>(null);
  const fields = useRef<(HTMLInputElement | null)[]>([]);
  // Where to leave the cursor after React draws the change.
  const pendingCursor = useRef<{ line: number; position: number } | null>(null);

  const activeLine = lines[active];
  const isParsedAsNaturalLanguage = props.isNew && lines.length === 1;
  const rewritten = useMemo(
    () => (isParsedAsNaturalLanguage ? rewriteAsTodoTxt(lines[0].text, props.today) : null),
    [isParsedAsNaturalLanguage, lines, props.today],
  );

  // Takes the focus and the cursor to the right field after each change.
  useEffect(() => {
    if (tool) return;
    const pending = pendingCursor.current;
    const field = fields.current[pending?.line ?? active];
    if (!field) return;
    field.focus();
    if (pending) {
      field.setSelectionRange(pending.position, pending.position);
      pendingCursor.current = null;
    }
  }, [active, lines, tool, mode]);

  /** Changes a line's text and leaves the cursor at `position`. */
  const changeText = (index: number, text: string, position?: number) => {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, text } : line)));
    if (position !== undefined) pendingCursor.current = { line: index, position };
    setMessage(null);
  };

  /** Moves to another line (within the existing ones). */
  const goToLine = (index: number) => {
    const target = Math.max(0, Math.min(lines.length - 1, index));
    const position = Math.min(fields.current[active]?.selectionStart ?? 0, lines[target].text.length);
    pendingCursor.current = { line: target, position };
    setActive(target);
    setSuggestions(null);
  };

  /** Adds a subtask of the active line, after the subtasks it already has. */
  const addSubtask = () => {
    let after = active + 1;
    while (after < lines.length && lines[after].level > activeLine.level) after++;
    setLines([...lines.slice(0, after), { level: activeLine.level + 1, text: "" }, ...lines.slice(after)]);
    pendingCursor.current = { line: after, position: 0 };
    setActive(after);
    setMode("insert");
  };

  /** Indents or outdents the active line (the first always stays at its level; a subtask can't end up two levels inside the previous one). */
  const changeLevel = (step: 1 | -1) => {
    if (active === 0) return;
    const level = activeLine.level + step;
    if (level < 1 || level > lines[active - 1].level + 1) return;
    setLines(lines.map((line, i) => (i === active ? { ...line, level } : line)));
  };

  /** Removes the active line (if only one is left, it only empties it). */
  const removeLine = () => {
    if (lines.length === 1) return changeText(0, "", 0);
    const remaining = lines.filter((_line, i) => i !== active);
    if (active === 0) remaining[0] = { ...remaining[0], level: 0 };
    setLines(remaining);
    setActive(Math.min(active, remaining.length - 1));
  };

  /** Saves (or, the first time, rewrites the natural language to review it). */
  const save = async () => {
    if (isSaving) return;
    const withText = lines.filter((line) => line.text.trim());
    if (!lines[0].text.trim() || !withText.length) return setMessage({ text: texts.draft.emptyLine, isError: true });
    if (rewritten && rewritten !== rewrittenAlreadySeen) {
      changeText(0, rewritten, rewritten.length);
      setRewrittenAlreadySeen(rewritten);
      setMessage({ text: texts.draft.reviewAndSave, isError: false });
      return;
    }
    setIsSaving(true);
    const seGuardo = await props.onSave(lines);
    setIsSaving(false);
    if (seGuardo) props.onClose();
  };

  /** Looks for what to offer according to the word the cursor is in: `/` commands or tags. */
  const updateSuggestions = (text: string, cursor: number) => {
    const [from, to] = wordAt(text, cursor);
    const word = text.slice(from, cursor);
    if (/^\/[a-z]*$/.test(word)) {
      const options = TOOLBAR_COMMANDS
        .filter((command) => command.startsWith(word) || texts.draft.commands[command].toLowerCase().includes(word.slice(1)))
        .map((command) => ({ text: `${command}  ${texts.draft.commands[command]}`, value: command }));
      return setSuggestions(options.length ? { kind: "slash", from, to, options, checked: 0 } : null);
    }
    const label = /^(\+|@|::)(\S*)$/.exec(word);
    if (label) {
      const kind: TagKind = label[1] === "+" ? "proyecto" : label[1] === "@" ? "contexto" : "persona";
      const options = props.existingTags[kind]
        .filter(([name]) => name !== label[2] && (!label[2] || matchesInOrder(name, label[2]) !== null))
        .slice(0, 8)
        .map(([name]) => ({ text: `${label[1]}${name}`, value: `${label[1]}${name}` }));
      return setSuggestions(options.length ? { kind: "tag", from, to, options, checked: 0 } : null);
    }
    setSuggestions(null);
  };

  /** Uses the highlighted suggestion: opens the tool (`/` commands) or puts the tag. */
  const chooseSuggestion = (index: number) => {
    if (!suggestions) return;
    const option = suggestions.options[index];
    const text = activeLine.text;
    if (suggestions.kind === "slash") {
      setTool({ which: option.value as DraftTool, range: [suggestions.from, suggestions.to] });
    } else {
      const newText = `${text.slice(0, suggestions.from)}${option.value} ${text.slice(suggestions.to).trimStart()}`;
      changeText(active, newText, suggestions.from + option.value.length + 1);
    }
    setSuggestions(null);
  };

  /** Applies what was chosen in a tool to the active line (removing the typed `/command`, if any). */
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
    setMode("insert");
  };

  /** Insert mode keys. */
  const onInsertKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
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

  /** Normal mode keys (all single letters are handled here: they don't type). */
  const onNormalKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const field = event.currentTarget;
    const text = field.value;
    const cursor = field.selectionStart ?? 0;
    const moveTo = (position: number) => field.setSelectionRange(Math.max(0, Math.min(position, text.length)), Math.max(0, Math.min(position, text.length)));
    const insertAt = (position: number) => {
      setMode("insert");
      pendingCursor.current = { line: active, position };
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
    // Normal mode's Escape closes the draft: the dialog mustn't handle it again.
    event.stopPropagation();
  };

  const kind = tool ? TOOL_CLASS[tool.which] : undefined;
  const activeTask = parseLine(activeLine.text);

  return (
    <>
      <div className="modal-backdrop tasks-dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && props.onClose()}>
        <div className="modal tasks-dialog tasks-draft" role="dialog" aria-label={props.isNew ? texts.draft.new : texts.draft.edit}>
          <header className="tasks-draft-header">
            <h1>{props.isNew ? texts.draft.new : texts.draft.edit}</h1>
            <span className={`tasks-mode ${mode}`}>{texts.draft.modes[mode]}</span>
          </header>
          <div className="tasks-draft-lines">
            {lines.map((line, i) => (
              <div key={i} className={`tasks-draft-line${i === active ? " active" : ""}`} style={{ paddingLeft: line.level * 22 }}>
                {line.level > 0 && <span className="tasks-draft-arrow">↳</span>}
                <input
                  ref={(field) => {
                    fields.current[i] = field;
                  }}
                  className={`tasks-field tasks-draft-field${mode === "normal" && i === active ? " in-normal" : ""}`}
                  value={line.text}
                  // Block native edits such as paste and Backspace without disabling focus or shortcuts.
                  readOnly={mode === "normal"}
                  spellCheck={false}
                  placeholder={i === 0 ? texts.draft.placeholder : texts.draft.subtaskPlaceholder}
                  onFocus={() => setActive(i)}
                  onChange={(event) => {
                    if (mode !== "insert") return;
                    changeText(i, event.target.value);
                    updateSuggestions(event.target.value, event.target.selectionStart ?? event.target.value.length);
                  }}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    if (mode === "insert") onInsertKey(event);
                    else onNormalKey(event);
                  }}
                  onKeyUp={(event) => {
                    if (mode === "insert" && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
                      updateSuggestions(event.currentTarget.value, event.currentTarget.selectionStart ?? 0);
                    }
                  }}
                />
              </div>
            ))}
          </div>
          {suggestions && (
            <div className="tasks-suggestions">
              <small>{suggestions.kind === "slash" ? texts.draft.insertData : texts.draft.navigateSuggestions}</small>
              <ul className="tasks-options">
                {suggestions.options.map((option, i) => (
                  <li key={option.value}>
                    <button
                      type="button"
                      className={`tasks-option${i === suggestions.checked ? " checked" : ""}`}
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
            <p className="tasks-draft-preview">
              <small>{texts.draft.willBeSavedAs}</small>
              <code>{rewritten}</code>
            </p>
          )}
          {message && <p className={message.isError ? "tasks-error" : "tasks-help"}>{message.text}</p>}
          <div className="tasks-tools" onMouseDown={(event) => event.preventDefault()}>
            {([
              ["/due", texts.draft.tools.due],
              ["/rec", texts.draft.tools.recurrence],
              ["/t", texts.draft.tools.threshold],
              ["/prio", texts.draft.tools.priority],
              ["/proj", texts.draft.tools.project],
              ["/ctx", texts.draft.tools.context],
              ["persona", texts.draft.tools.persona],
            ] as [DraftTool, string][]).map(([which, name]) => (
              <button key={which} type="button" className="tasks-chip" onClick={() => setTool({ which, range: null })}>{name}</button>
            ))}
            <span className="tasks-tools-separator" />
            <button type="button" className="tasks-chip" onClick={addSubtask}>{texts.draft.tools.subtask}</button>
            <button type="button" className="tasks-chip" title={texts.draft.tools.indent} aria-label={texts.draft.tools.indent} disabled={active === 0} onClick={() => changeLevel(1)}>&gt;</button>
            <button type="button" className="tasks-chip" title={texts.draft.tools.outdent} aria-label={texts.draft.tools.outdent} disabled={active === 0} onClick={() => changeLevel(-1)}>&lt;</button>
            <button type="button" className="tasks-chip" onClick={removeLine}>{texts.draft.tools.removeLine}</button>
          </div>
          <footer className="tasks-draft-footer">
            <span className="tasks-help">{texts.draft.footer[mode]}</span>
            <div className="tasks-buttons">
              <button type="button" className="tasks-button" onClick={props.onClose}>{texts.cancel}</button>
              <button type="button" className="tasks-button main" disabled={isSaving} onClick={() => void save()}>{texts.draft.save}</button>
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

// Markdown view in the editor (Settings → Editor, per chamber, each part with its checkbox): the
// text looks as it ends up and not with its marks. A line's marks appear as soon as the cursor
// (or the selection) is on it, so they can be edited; on the others they don't show:
//   · Headings without `#`.
//   · Bold, italic and strikethrough without `**`, `*`, `_` or `~~`.
//   · Inline code without the backticks, with a background.
//   · Links that show only their text (without `[`, `](address)`).
//   · Quotes with a line on the left instead of the `>`.
//   · `•` bullets instead of `-`, `*` or `+` in lists.
//   · Checkboxes in tasks (`- [ ]`, `- [x]`) that toggle with a click (that one does change the
//     text); these also show on the cursor's line, unless the cursor touches `- [ ]`.
//   · `---` as a full-width line.
// Everything comes from the Markdown syntax tree (so none of this happens inside a code block)
// and only the visible lines are checked: it doesn't grow with the note's length.

import type { Extension, Range } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";
import type { EditorOptions } from "../settings";

/** The parts of the Markdown view that are on. */
type ViewOptions = Pick<
  EditorOptions,
  | "titulos_sin_almohadillas"
  | "enfasis_sin_marcas"
  | "codigo_en_linea_sin_marcas"
  | "enlaces_solo_texto"
  | "citas_con_linea"
  | "vinetas_en_listas"
  | "casillas_en_tareas"
  | "separadores_como_linea"
>;

/** Hides a stretch of text (a mark). */
const hiddenMark = Decoration.replace({});
/** Inline code background. */
const inlineCode = Decoration.mark({ class: "cm-inline-code" });
/** Line on the left of each line of a quote. */
const quoteLine = Decoration.line({ class: "cm-quote-line" });
/** A task's line, a bit taller so its checkbox is easy to hit. */
const taskLine = Decoration.line({ class: "cm-task-line" });

/** `•` bullet in place of a list's mark. */
class Bullet extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const bullet = document.createElement("span");
    bullet.className = "cm-bullet";
    bullet.textContent = "•";
    return bullet;
  }
}

/** Full-width line in place of `---`. */
class Separator extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const separator = document.createElement("span");
    separator.className = "cm-separator";
    return separator;
  }
}

/**
 * A task's checkbox; a click checks or unchecks it, changing `[ ]` ↔ `[x]` in the text. It's a
 * `span` drawn with CSS (`.cm-task-checkbox` in `theme.ts`) and not an `<input>`: the system
 * checkbox has a fixed size in pixels and gets misaligned with another font or size; this one is
 * measured in `em` and stays centered on the line with any of them.
 */
class TaskCheckbox extends WidgetType {
  constructor(readonly isDone: boolean, readonly markPosition: number) {
    super();
  }
  eq(other: TaskCheckbox) {
    return other.isDone === this.isDone && other.markPosition === this.markPosition;
  }
  toDOM(view: EditorView) {
    const checkbox = document.createElement("span");
    checkbox.className = this.isDone ? "cm-task-checkbox done" : "cm-task-checkbox";
    checkbox.setAttribute("role", "checkbox");
    checkbox.setAttribute("aria-checked", String(this.isDone));
    // On mousedown (before the editor moves the cursor to that line and shows the marks).
    checkbox.addEventListener("mousedown", (event) => {
      event.preventDefault();
      view.dispatch({ changes: { from: this.markPosition + 1, to: this.markPosition + 2, insert: this.isDone ? " " : "x" } });
    });
    return checkbox;
  }
  ignoreEvent() {
    return true;
  }
}

/** Markdown view decorations for the visible lines (except the cursor's). */
function viewDecorations(view: EditorView, options: ViewOptions): DecorationSet {
  const { state } = view;
  const doc = state.doc;
  const cursorLines = new Set<number>();
  for (const range of state.selection.ranges) {
    for (let lineNumber = doc.lineAt(range.from).number; lineNumber <= doc.lineAt(range.to).number; lineNumber++) {
      cursorLines.add(lineNumber);
    }
  }
  /** Whether the stretch is on a line with the cursor (the marks show there). */
  const touchesCursor = (from: number, to: number) => {
    for (let lineNumber = doc.lineAt(from).number; lineNumber <= doc.lineAt(to).number; lineNumber++) {
      if (cursorLines.has(lineNumber)) return true;
    }
    return false;
  };
  /** Whether the cursor or any selected range touches the stretch (edges included). */
  const touchesSelection = (from: number, to: number) => state.selection.ranges.some((range) => range.from <= to && range.to >= from);
  /** How many spaces follow `position` on its line (to hide the mark with its space). */
  const spacesEnd = (position: number) => {
    const lineEnd = doc.lineAt(position).to;
    let end = position;
    while (end < lineEnd && doc.sliceString(end, end + 1) === " ") end++;
    return end;
  };

  const decorationSet: Range<Decoration>[] = [];
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter(node) {
        const parent = node.node.parent?.name;
        switch (node.name) {
          case "HeaderMark": {
            // Only the leading `#`s (not the closing ones nor the `===` underline).
            if (!options.titulos_sin_almohadillas || touchesCursor(node.from, node.to)) return;
            const line = doc.lineAt(node.from);
            const isAtStart = doc.sliceString(line.from, node.from).trim() === "";
            if (isAtStart && /^#+$/.test(doc.sliceString(node.from, node.to))) {
              decorationSet.push(hiddenMark.range(node.from, spacesEnd(node.to)));
            }
            return;
          }
          case "EmphasisMark":
          case "StrikethroughMark":
            if (options.enfasis_sin_marcas && !touchesCursor(node.from, node.to)) decorationSet.push(hiddenMark.range(node.from, node.to));
            return;
          case "InlineCode": {
            if (!options.codigo_en_linea_sin_marcas || touchesCursor(node.from, node.to)) return;
            const marks = node.node.getChildren("CodeMark");
            if (marks.length < 2) return;
            const [opening, closing] = [marks[0], marks[marks.length - 1]];
            decorationSet.push(hiddenMark.range(opening.from, opening.to));
            if (opening.to < closing.from) decorationSet.push(inlineCode.range(opening.to, closing.from));
            decorationSet.push(hiddenMark.range(closing.from, closing.to));
            return false;
          }
          case "Link": {
            // `[text](address)`: only the text remains. `[[…]]` and images aren't `Link`.
            if (!options.enlaces_solo_texto || touchesCursor(node.from, node.to)) return;
            const marks = node.node.getChildren("LinkMark");
            if (marks.length < 2 || doc.sliceString(marks[0].from, marks[0].to) !== "[") return;
            const textClosing = marks.find((mark) => doc.sliceString(mark.from, mark.to) === "]");
            // Only links with an address: `[text]` alone (or Obsidian's `[[note]]`) stays as is.
            const hasUrl = marks.some((mark) => doc.sliceString(mark.from, mark.to) === "(");
            if (!textClosing || !hasUrl) return;
            decorationSet.push(hiddenMark.range(marks[0].from, marks[0].to));
            if (textClosing.from < node.to) decorationSet.push(hiddenMark.range(textClosing.from, node.to));
            return false;
          }
          case "Blockquote": {
            if (!options.citas_con_linea) return;
            for (let lineNumber = doc.lineAt(node.from).number; lineNumber <= doc.lineAt(node.to).number; lineNumber++) {
              decorationSet.push(quoteLine.range(doc.line(lineNumber).from));
            }
            return;
          }
          case "QuoteMark":
            if (options.citas_con_linea && !touchesCursor(node.from, node.to)) decorationSet.push(hiddenMark.range(node.from, spacesEnd(node.to)));
            return;
          case "ListMark": {
            // Only in bulleted lists (numbered ones keep their number), and not in tasks
            // (the checkbox goes there).
            const item = node.node.parent;
            const isTaskItem = Boolean(item?.getChild("Task"));
            if (!options.vinetas_en_listas || isTaskItem || item?.parent?.name !== "BulletList" || touchesCursor(node.from, node.to)) return;
            decorationSet.push(Decoration.replace({ widget: new Bullet() }).range(node.from, node.to));
            return;
          }
          case "TaskMarker": {
            if (!options.casillas_en_tareas || parent !== "Task") return;
            const isDone = /x/i.test(doc.sliceString(node.from, node.to));
            // The checkbox also replaces the list's `-` before it.
            const listMark = node.node.parent?.parent?.getChild("ListMark");
            const replaceFrom = listMark && listMark.to <= node.from ? listMark.from : node.from;
            // The line is taller even when `- [ ]` shows (so it doesn't jump as the cursor comes and goes).
            decorationSet.push(taskLine.range(doc.lineAt(node.from).from));
            // Unlike the other marks, the checkbox also shows on the cursor's line
            // (it appears as soon as `- [ ] ` is typed and can be checked right there); `- [ ]`
            // only shows again if the cursor or the selection touch the mark, so it can be edited.
            if (touchesSelection(replaceFrom, node.to)) return;
            decorationSet.push(Decoration.replace({ widget: new TaskCheckbox(isDone, node.from) }).range(replaceFrom, node.to));
            return;
          }
          case "HorizontalRule":
            if (options.separadores_como_linea && !touchesCursor(node.from, node.to)) {
              decorationSet.push(Decoration.replace({ widget: new Separator() }).range(node.from, node.to));
            }
            return;
        }
      },
    });
  }
  return Decoration.set(decorationSet, true);
}

/** The Markdown view options (to know whether any is on). */
const VIEW_PARTS: (keyof ViewOptions)[] = [
  "titulos_sin_almohadillas",
  "enfasis_sin_marcas",
  "codigo_en_linea_sin_marcas",
  "enlaces_solo_texto",
  "citas_con_linea",
  "vinetas_en_listas",
  "casillas_en_tareas",
  "separadores_como_linea",
];

/** Markdown view extension with the active parts (none: it adds nothing). */
export function markdownViewExtensions(options: ViewOptions): Extension {
  const hasSomethingOn = VIEW_PARTS.some((part) => options[part]);
  if (!hasSomethingOn) return [];
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = viewDecorations(view, options);
      }
      update(update: ViewUpdate) {
        const treeChanged = syntaxTree(update.startState) !== syntaxTree(update.state);
        if (update.docChanged || update.viewportChanged || update.selectionSet || treeChanged) {
          this.decorations = viewDecorations(update.view, options);
        }
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}

// Code helpers of the editor (Settings → Editor, per chamber; the «Programmer» preset turns them
// all on, but each one turns on separately and they can be combined with the writer's):
//   · Comfortable code blocks: when typing ``` (or ~~~, with or without a language: ```js) and
//     pressing Enter, the block closes itself and the cursor stays inside. If the block was
//     already closed, Enter is a normal Enter.
//   · Code blocks show with a background, to tell them apart from the text (only the visible
//     lines: it doesn't grow with the note's length).
//   · Parentheses, brackets and braces close themselves (and quotes, unless the writer's
//     typographic quotes are on, which already handle them when writing prose).
//   · The bracket matching the one next to the cursor is highlighted.
// `Editor.tsx` mounts it in the same `Compartment` as the writer helpers.

import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { bracketMatching, syntaxTree } from "@codemirror/language";
import { EditorSelection, EditorState, Prec, RangeSetBuilder, type Extension } from "@codemirror/state";
import type { EditorOptions } from "../settings";
import { Decoration, EditorView, ViewPlugin, keymap, type DecorationSet, type ViewUpdate } from "@codemirror/view";

/** Line that opens (or closes) a code block: indent, ``` or ~~~, and the language if any. */
const FENCE_PATTERN = /^(\s*)(`{3,}|~{3,})([\w+#.-]*)\s*$/;

/**
 * Whether the fence on line `lineNumber` opens a block that hasn't been closed yet: the syntax
 * tree sees a block (`FencedCode`) that starts on that line and doesn't end in a matching fence.
 */
export function opensUnclosedBlock(state: EditorState, lineNumber: number, fence: string): boolean {
  const line = state.doc.line(lineNumber);
  let node: ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]> | null = syntaxTree(state).resolveInner(line.to, -1);
  while (node && node.name !== "FencedCode") node = node.parent;
  if (!node || state.doc.lineAt(node.from).number !== lineNumber) return false;
  const lastLine = state.doc.lineAt(node.to);
  const isClosed = lastLine.number > lineNumber && lastLine.text.trim().startsWith(fence[0].repeat(fence.length));
  return !isClosed;
}

/** Enter at the end of a fence that opens a block: adds an empty line and the fence that closes it. */
function closeCodeBlock(view: EditorView): boolean {
  const { state } = view;
  const cursor = state.selection.main;
  if (!cursor.empty) return false;
  const line = state.doc.lineAt(cursor.head);
  const parts = FENCE_PATTERN.exec(line.text);
  if (!parts || cursor.head !== line.to) return false;
  const [, indent, fence] = parts;
  if (!opensUnclosedBlock(state, line.number, fence)) return false;
  const addedText = `\n${indent}\n${indent}${fence}`;
  view.dispatch({
    changes: { from: line.to, insert: addedText },
    selection: EditorSelection.cursor(line.to + 1 + indent.length),
    scrollIntoView: true,
    userEvent: "input",
  });
  return true;
}

/** Background of the lines of code blocks. */
const codeLine = Decoration.line({ class: "cm-code-line" });

/** Background decorations for the visible lines of code blocks. */
function blockDecorations(view: EditorView): DecorationSet {
  const constructor = new RangeSetBuilder<Decoration>();
  let lastMarkedLine = 0;
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter(node) {
        if (node.name !== "FencedCode") return;
        const firstLine = view.state.doc.lineAt(Math.max(node.from, from)).number;
        const lastLine = view.state.doc.lineAt(Math.min(node.to, to)).number;
        for (let lineNumber = Math.max(firstLine, lastMarkedLine + 1); lineNumber <= lastLine; lineNumber++) {
          constructor.add(view.state.doc.line(lineNumber).from, view.state.doc.line(lineNumber).from, codeLine);
          lastMarkedLine = lineNumber;
        }
        return false;
      },
    });
  }
  return constructor.finish();
}

/** Code blocks with a background: recomputed when typing or scrolling. */
const codeBlocksWithBackground = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = blockDecorations(view);
    }
    update(update: ViewUpdate) {
      const treeChanged = syntaxTree(update.startState) !== syntaxTree(update.state);
      if (update.docChanged || update.viewportChanged || treeChanged) this.decorations = blockDecorations(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

/** Extensions of the code helpers that are on in the options. */
export function programmerModeExtensions(options: EditorOptions): Extension {
  const extensions: Extension[] = [];
  if (options.cerrar_bloques_de_codigo) extensions.push(Prec.high(keymap.of([{ key: "Enter", run: closeCodeBlock }])));
  if (options.cerrar_parentesis) {
    // With typographic quotes on, quotes don't close themselves (typography converts them).
    const whatCloses = options.comillas_tipograficas ? ["(", "[", "{"] : ["(", "[", "{", "'", '"'];
    extensions.push(closeBrackets(), keymap.of(closeBracketsKeymap), EditorState.languageData.of(() => [{ closeBrackets: { brackets: whatCloses } }]));
  }
  if (options.marcar_el_par) extensions.push(bracketMatching());
  if (options.fondo_en_bloques_de_codigo) extensions.push(codeBlocksWithBackground);
  return extensions;
}

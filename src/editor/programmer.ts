// Ayudas para código del editor (Ajustes → Editor, por cámara; el preset «Programador» las activa
// todas, pero cada una se activa por separado y se pueden sumar a las del escritor):
//   · Bloques de código cómodos: al escribir ``` (o ~~~, con o sin lenguaje: ```js) y pulsar
//     Enter, se cierra el bloque solo y el cursor queda adentro. Si el bloque ya estaba cerrado,
//     Enter es un Enter normal.
//   · Los bloques de código se ven con un fondo, para distinguirlos del texto (solo las líneas a
//     la vista: no crece con el largo de la nota).
//   · Paréntesis, corchetes y llaves se cierran solos (y las comillas, salvo que estén activas las
//     tipográficas del escritor, que ya las manejan al escribir prosa).
//   · Se marca el par del paréntesis que está junto al cursor.
// `Editor.tsx` lo monta en el mismo `Compartment` que las ayudas del escritor.

import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { bracketMatching, syntaxTree } from "@codemirror/language";
import { EditorSelection, EditorState, Prec, RangeSetBuilder, type Extension } from "@codemirror/state";
import type { EditorOptions } from "../settings";
import { Decoration, EditorView, ViewPlugin, keymap, type DecorationSet, type ViewUpdate } from "@codemirror/view";

/** Línea que abre (o cierra) un bloque de código: sangría, ``` o ~~~, y el lenguaje si lo hay. */
const FENCE_PATTERN = /^(\s*)(`{3,}|~{3,})([\w+#.-]*)\s*$/;

/**
 * Si la valla de la línea `numeroDeLinea` abre un bloque que todavía no se cerró: el árbol de
 * sintaxis ve un bloque (`FencedCode`) que empieza en esa línea y no termina en otra valla igual.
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

/** Enter al final de una valla que abre un bloque: agrega una línea vacía y la valla que lo cierra. */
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

/** Fondo de las líneas de los bloques de código. */
const codeLine = Decoration.line({ class: "cm-linea-de-codigo" });

/** Decoraciones de fondo para las líneas de bloques de código a la vista. */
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

/** Bloques de código con fondo: se recalculan al escribir o al desplazarse. */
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

/** Extensiones de las ayudas para código que estén activas en las opciones. */
export function programmerModeExtensions(options: EditorOptions): Extension {
  const extensions: Extension[] = [];
  if (options.cerrar_bloques_de_codigo) extensions.push(Prec.high(keymap.of([{ key: "Enter", run: closeCodeBlock }])));
  if (options.cerrar_parentesis) {
    // Con las comillas tipográficas activas, las comillas no se cierran solas (las convierte la tipografía).
    const whatCloses = options.comillas_tipograficas ? ["(", "[", "{"] : ["(", "[", "{", "'", '"'];
    extensions.push(closeBrackets(), keymap.of(closeBracketsKeymap), EditorState.languageData.of(() => [{ closeBrackets: { brackets: whatCloses } }]));
  }
  if (options.marcar_el_par) extensions.push(bracketMatching());
  if (options.fondo_en_bloques_de_codigo) extensions.push(codeBlocksWithBackground);
  return extensions;
}

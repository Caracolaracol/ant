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
export function opensUnclosedBlock(estado: EditorState, numeroDeLinea: number, fence: string): boolean {
  const linea = estado.doc.line(numeroDeLinea);
  let node: ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]> | null = syntaxTree(estado).resolveInner(linea.to, -1);
  while (node && node.name !== "FencedCode") node = node.parent;
  if (!node || estado.doc.lineAt(node.from).number !== numeroDeLinea) return false;
  const ultimaLinea = estado.doc.lineAt(node.to);
  const isClosed = ultimaLinea.number > numeroDeLinea && ultimaLinea.text.trim().startsWith(fence[0].repeat(fence.length));
  return !isClosed;
}

/** Enter al final de una valla que abre un bloque: agrega una línea vacía y la valla que lo cierra. */
function closeCodeBlock(vista: EditorView): boolean {
  const { state: estado } = vista;
  const cursor = estado.selection.main;
  if (!cursor.empty) return false;
  const linea = estado.doc.lineAt(cursor.head);
  const parts = FENCE_PATTERN.exec(linea.text);
  if (!parts || cursor.head !== linea.to) return false;
  const [, indent, fence] = parts;
  if (!opensUnclosedBlock(estado, linea.number, fence)) return false;
  const addedText = `\n${indent}\n${indent}${fence}`;
  vista.dispatch({
    changes: { from: linea.to, insert: addedText },
    selection: EditorSelection.cursor(linea.to + 1 + indent.length),
    scrollIntoView: true,
    userEvent: "input",
  });
  return true;
}

/** Fondo de las líneas de los bloques de código. */
const codeLine = Decoration.line({ class: "cm-linea-de-codigo" });

/** Decoraciones de fondo para las líneas de bloques de código a la vista. */
function blockDecorations(vista: EditorView): DecorationSet {
  const constructor = new RangeSetBuilder<Decoration>();
  let lastMarkedLine = 0;
  for (const { from: desde, to: hasta } of vista.visibleRanges) {
    syntaxTree(vista.state).iterate({
      from: desde,
      to: hasta,
      enter(node) {
        if (node.name !== "FencedCode") return;
        const firstLine = vista.state.doc.lineAt(Math.max(node.from, desde)).number;
        const ultimaLinea = vista.state.doc.lineAt(Math.min(node.to, hasta)).number;
        for (let numeroDeLinea = Math.max(firstLine, lastMarkedLine + 1); numeroDeLinea <= ultimaLinea; numeroDeLinea++) {
          constructor.add(vista.state.doc.line(numeroDeLinea).from, vista.state.doc.line(numeroDeLinea).from, codeLine);
          lastMarkedLine = numeroDeLinea;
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
    constructor(vista: EditorView) {
      this.decorations = blockDecorations(vista);
    }
    update(actualizacion: ViewUpdate) {
      const treeChanged = syntaxTree(actualizacion.startState) !== syntaxTree(actualizacion.state);
      if (actualizacion.docChanged || actualizacion.viewportChanged || treeChanged) this.decorations = blockDecorations(actualizacion.view);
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

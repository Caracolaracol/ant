// Vista del Markdown en el editor (Ajustes → Editor, por cámara, cada parte con su casilla): el
// texto se ve como queda y no con sus marcas. Las marcas de una línea aparecen en cuanto el cursor
// (o la selección) está en ella, para poder editarlas; en las demás no se ven:
//   · Títulos sin `#`.
//   · Negrita, itálica y tachado sin `**`, `*`, `_` ni `~~`.
//   · Código en línea sin las comillas invertidas, con un fondo.
//   · Enlaces que muestran solo su texto (sin `[`, `](dirección)`).
//   · Citas con una línea a la izquierda en vez del `>`.
//   · Viñetas `•` en vez de `-`, `*` o `+` en las listas.
//   · Casillas en las tareas (`- [ ]`, `- [x]`) que se marcan con un clic (eso sí cambia el texto);
//     estas se ven también en la línea del cursor, salvo que el cursor toque `- [ ]`.
//   · `---` como una línea a lo ancho.
// Todo sale del árbol de sintaxis del Markdown (así nada de esto pasa dentro de un bloque de
// código) y solo se revisan las líneas a la vista: no crece con el largo de la nota.

import type { Extension, Range } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";
import type { EditorOptions } from "../settings";

/** Las partes de la vista del Markdown que están activas. */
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

/** Esconde un tramo de texto (una marca). */
const hiddenMark = Decoration.replace({});
/** Fondo del código en línea. */
const inlineCode = Decoration.mark({ class: "cm-codigo-en-linea" });
/** Línea a la izquierda de cada línea de una cita. */
const quoteLine = Decoration.line({ class: "cm-linea-de-cita" });
/** Línea de una tarea, un poco más alta para que su casilla sea fácil de tocar. */
const lineaDeTarea = Decoration.line({ class: "cm-linea-de-tarea" });

/** Viñeta `•` en lugar de la marca de una lista. */
class Bullet extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const bullet = document.createElement("span");
    bullet.className = "cm-vineta";
    bullet.textContent = "•";
    return bullet;
  }
}

/** Línea a lo ancho en lugar de `---`. */
class Separator extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const separator = document.createElement("span");
    separator.className = "cm-separador";
    return separator;
  }
}

/**
 * Casilla de una tarea; un clic la marca o desmarca, cambiando `[ ]` ↔ `[x]` en el texto. Es un
 * `span` dibujado con CSS (`.cm-casilla-de-tarea` en `theme.ts`) y no un `<input>`: la casilla del
 * sistema tiene un tamaño fijo en píxeles y se desalinea con otra letra o tamaño; esta se mide en
 * `em` y queda centrada en la línea con cualquiera.
 */
class TaskCheckbox extends WidgetType {
  constructor(readonly isDone: boolean, readonly markPosition: number) {
    super();
  }
  eq(other: TaskCheckbox) {
    return other.isDone === this.isDone && other.markPosition === this.markPosition;
  }
  toDOM(vista: EditorView) {
    const checkbox = document.createElement("span");
    checkbox.className = this.isDone ? "cm-casilla-de-tarea hecha" : "cm-casilla-de-tarea";
    checkbox.setAttribute("role", "checkbox");
    checkbox.setAttribute("aria-checked", String(this.isDone));
    // En el mousedown (antes de que el editor mueva el cursor a esa línea y muestre las marcas).
    checkbox.addEventListener("mousedown", (evento) => {
      evento.preventDefault();
      vista.dispatch({ changes: { from: this.markPosition + 1, to: this.markPosition + 2, insert: this.isDone ? " " : "x" } });
    });
    return checkbox;
  }
  ignoreEvent() {
    return true;
  }
}

/** Decoraciones de la vista del Markdown para las líneas a la vista (salvo las del cursor). */
function viewDecorations(vista: EditorView, options: ViewOptions): DecorationSet {
  const { state: estado } = vista;
  const doc = estado.doc;
  const cursorLines = new Set<number>();
  for (const range of estado.selection.ranges) {
    for (let numeroDeLinea = doc.lineAt(range.from).number; numeroDeLinea <= doc.lineAt(range.to).number; numeroDeLinea++) {
      cursorLines.add(numeroDeLinea);
    }
  }
  /** Si el tramo está en una línea donde está el cursor (ahí se ven las marcas). */
  const touchesCursor = (from: number, hasta: number) => {
    for (let numeroDeLinea = doc.lineAt(from).number; numeroDeLinea <= doc.lineAt(hasta).number; numeroDeLinea++) {
      if (cursorLines.has(numeroDeLinea)) return true;
    }
    return false;
  };
  /** Si el cursor o algún tramo seleccionado toca el tramo (con sus bordes incluidos). */
  const touchesSelection = (from: number, hasta: number) => estado.selection.ranges.some((range) => range.from <= hasta && range.to >= from);
  /** Cuántos espacios siguen a `posicion` en su línea (para esconder la marca con su espacio). */
  const spacesEnd = (position: number) => {
    const finDeLaLinea = doc.lineAt(position).to;
    let fin = position;
    while (fin < finDeLaLinea && doc.sliceString(fin, fin + 1) === " ") fin++;
    return fin;
  };

  const decorationSet: Range<Decoration>[] = [];
  for (const { from: desde, to: hasta } of vista.visibleRanges) {
    syntaxTree(estado).iterate({
      from: desde,
      to: hasta,
      enter(node) {
        const padre = node.node.parent?.name;
        switch (node.name) {
          case "HeaderMark": {
            // Solo los `#` del principio (no los de cierre ni el subrayado `===`).
            if (!options.titulos_sin_almohadillas || touchesCursor(node.from, node.to)) return;
            const linea = doc.lineAt(node.from);
            const isAtStart = doc.sliceString(linea.from, node.from).trim() === "";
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
            // `[texto](dirección)`: queda solo el texto. Los `[[…]]` y las imágenes no son `Link`.
            if (!options.enlaces_solo_texto || touchesCursor(node.from, node.to)) return;
            const marks = node.node.getChildren("LinkMark");
            if (marks.length < 2 || doc.sliceString(marks[0].from, marks[0].to) !== "[") return;
            const textClosing = marks.find((mark) => doc.sliceString(mark.from, mark.to) === "]");
            // Solo enlaces con dirección: `[texto]` solo (o `[[nota]]` de Obsidian) queda como está.
            const hasUrl = marks.some((mark) => doc.sliceString(mark.from, mark.to) === "(");
            if (!textClosing || !hasUrl) return;
            decorationSet.push(hiddenMark.range(marks[0].from, marks[0].to));
            if (textClosing.from < node.to) decorationSet.push(hiddenMark.range(textClosing.from, node.to));
            return false;
          }
          case "Blockquote": {
            if (!options.citas_con_linea) return;
            for (let numeroDeLinea = doc.lineAt(node.from).number; numeroDeLinea <= doc.lineAt(node.to).number; numeroDeLinea++) {
              decorationSet.push(quoteLine.range(doc.line(numeroDeLinea).from));
            }
            return;
          }
          case "QuoteMark":
            if (options.citas_con_linea && !touchesCursor(node.from, node.to)) decorationSet.push(hiddenMark.range(node.from, spacesEnd(node.to)));
            return;
          case "ListMark": {
            // Solo en listas con viñetas (las numeradas conservan su número), y no en las tareas
            // (ahí va la casilla).
            const item = node.node.parent;
            const esDeTarea = Boolean(item?.getChild("Task"));
            if (!options.vinetas_en_listas || esDeTarea || item?.parent?.name !== "BulletList" || touchesCursor(node.from, node.to)) return;
            decorationSet.push(Decoration.replace({ widget: new Bullet() }).range(node.from, node.to));
            return;
          }
          case "TaskMarker": {
            if (!options.casillas_en_tareas || padre !== "Task") return;
            const isDone = /x/i.test(doc.sliceString(node.from, node.to));
            // La casilla reemplaza también el `-` de la lista que la precede.
            const listMark = node.node.parent?.parent?.getChild("ListMark");
            const replaceFrom = listMark && listMark.to <= node.from ? listMark.from : node.from;
            // La línea es más alta aunque se vea `- [ ]` (así no salta al entrar y salir el cursor).
            decorationSet.push(lineaDeTarea.range(doc.lineAt(node.from).from));
            // A diferencia de las otras marcas, la casilla se ve también en la línea del cursor
            // (aparece apenas se escribe `- [ ] ` y se puede marcar ahí mismo); `- [ ]` solo
            // vuelve a verse si el cursor o la selección tocan la marca, para poder editarla.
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

/** Las opciones de la vista del Markdown (para saber si hay alguna activa). */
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

/** Extensión de la vista del Markdown con las partes activas (ninguna: no agrega nada). */
export function markdownViewExtensions(options: ViewOptions): Extension {
  const hasSomethingOn = VIEW_PARTS.some((part) => options[part]);
  if (!hasSomethingOn) return [];
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(vista: EditorView) {
        this.decorations = viewDecorations(vista, options);
      }
      update(actualizacion: ViewUpdate) {
        const treeChanged = syntaxTree(actualizacion.startState) !== syntaxTree(actualizacion.state);
        if (actualizacion.docChanged || actualizacion.viewportChanged || actualizacion.selectionSet || treeChanged) {
          this.decorations = viewDecorations(actualizacion.view, options);
        }
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}

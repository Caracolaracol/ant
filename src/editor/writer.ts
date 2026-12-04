// Ayudas para escribir prosa del editor (Ajustes → Editor, por cámara; el preset «Escritor» las
// activa todas, pero cada una se activa por separado y se pueden sumar a las del programador). Adapta CodeMirror a escribir prosa, al estilo del
// plugin Smart Typography de Obsidian pero pensado también para el español:
//   · Tipografía al escribir: comillas rectas → tipográficas (“ ” o « » según el idioma),
//     `--` → raya de diálogo `—`, `...` → `…`, `<<` `>>` → `«` `»`, `->` `<-` → `→` `←`.
//     Backspace justo después de un cambio lo deshace (vuelve lo que se tecleó). Nada se cambia
//     dentro de código, HTML, URLs ni del encabezado YAML.
//   · Letra de libro: con serifa, más grande y con una columna más angosta por defecto.
//   · Corrector ortográfico del sistema.
// El texto que ya existe nunca se convierte: solo cambia lo que se teclea con el modo activo.
// `Editor.tsx` monta estas extensiones en un `Compartment` para encenderlas y apagarlas en vivo.
// «Compilar y exportar» usa `reemplazoTipografico` para corregir la tipografía de un libro entero.

import { EditorSelection, Prec, StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";
import type { WriterModeOptions } from "../settings";
import type { Language } from "../language";

/** Lo que el editor necesita saber del modo escritor, ya resuelto (por ejemplo, qué comillas usar). */
export interface WriterModeConfiguration {
  /** Comillas dobles de apertura y cierre, o `null` si no se reemplazan. */
  doubleQuotes: [string, string] | null;
  /** Comillas simples (y apóstrofo) de apertura y cierre, o `null` si no se reemplazan. */
  singleQuotes: [string, string] | null;
  dialogueDashes: boolean;
  ellipsis: boolean;
  guillemetQuotes: boolean;
  arrows: boolean;
  bookFontOn: boolean;
  spellCheck: boolean;
  /** Idioma de la interfaz, para que el corrector sepa qué idioma esperar. */
  language: Language;
}

/**
 * Traduce las opciones guardadas en los ajustes a la configuración del editor. Con «auto», las
 * comillas siguen el idioma de la app: latinas « » en español (como recomienda la RAE) y curvas
 * “ ” en inglés.
 */
export function createWriterModeConfiguration(
  options: WriterModeOptions,
  idioma: Language,
): WriterModeConfiguration {
  const quoteStyleOf =
    options.estilo_de_comillas === "auto" ? (idioma === "es" ? "latinas" : "curvas") : options.estilo_de_comillas;
  return {
    doubleQuotes: options.comillas_tipograficas ? (quoteStyleOf === "latinas" ? ["«", "»"] : ["“", "”"]) : null,
    singleQuotes: options.comillas_tipograficas ? ["‘", "’"] : null,
    dialogueDashes: options.rayas_de_dialogo,
    ellipsis: options.puntos_suspensivos,
    guillemetQuotes: options.comillas_angulares,
    arrows: options.flechas,
    bookFontOn: options.letra_de_libro,
    spellCheck: options.corrector_ortografico,
    language: idioma,
  };
}

/** Un reemplazo hecho al escribir: el tramo donde quedó y el texto tecleado originalmente. */
interface DoneReplacement {
  from: number;
  hasta: number;
  typedText: string;
}

/** Marca la transacción que hizo un reemplazo, para poder deshacerlo con Backspace. */
const replacementDoneEffect = StateEffect.define<DoneReplacement>();

/**
 * Último reemplazo, mientras siga siendo lo último que pasó. Cualquier otro cambio del texto o
 * movimiento del cursor lo olvida: Backspace solo deshace un reemplazo recién hecho.
 */
const lastDoneReplacement = StateField.define<DoneReplacement | null>({
  create: () => null,
  update(previousReplacement, transaction) {
    for (const effect of transaction.effects) if (effect.is(replacementDoneEffect)) return effect.value;
    return transaction.docChanged || transaction.selection ? null : previousReplacement;
  },
});

/** Nodo del árbol del Markdown (el tipo viene de @lezer/common, que no es dependencia directa). */
type MarkdownNode = ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]>;

/** Nodos del Markdown donde no se reemplaza nada (código, HTML, comentarios y direcciones). */
const UNTOUCHED_NODES = /^(FencedCode|CodeBlock|InlineCode|CodeText|CodeInfo|CodeMark|HTMLBlock|HTMLTag|Comment|CommentBlock|URL|Autolink)$/;

/** Indica si `posicion` está dentro de código, HTML o una URL, según el árbol del Markdown. */
function isInsideCode(estado: EditorState, position: number): boolean {
  for (let node: MarkdownNode | null = syntaxTree(estado).resolveInner(position, -1); node; node = node.parent) {
    if (UNTOUCHED_NODES.test(node.name)) return true;
  }
  return false;
}

/** Indica si `posicion` está dentro del encabezado YAML (entre las dos líneas `---` del principio). */
function isInsideYamlHeader(estado: EditorState, position: number): boolean {
  const doc = estado.doc;
  if (doc.line(1).text.trim() !== "---") return false;
  for (let numeroDeLinea = 2; numeroDeLinea <= doc.lines; numeroDeLinea++) {
    const linea = doc.line(numeroDeLinea);
    if (linea.text.trim() === "---") return position <= linea.from;
  }
  return false;
}

/** Caracteres después de los cuales unas comillas abren (y no cierran). */
const OPENING_CONTEXT_CHARACTERS = /[\s([{«“‘—–\-¡¿]$/;

/**
 * Decide si al teclear `caracterTecleado`, con `textoAntesDelCursor` (la línea hasta el cursor),
 * hay que reemplazar algo. Devuelve cuántos caracteres de antes se borran y qué se inserta en su
 * lugar (junto con lo tecleado), o `null` si se escribe tal cual. Se exporta para poder probarla
 * sola y para corregir la tipografía al compilar.
 */
export function typographicReplacement(
  textBeforeCursor: string,
  typedCharacter: string,
  configuration: WriterModeConfiguration,
): { deletedCharacters: number; insertedText: string } | null {
  const caracterAnterior = textBeforeCursor.slice(-1);
  const quotesOpen = textBeforeCursor === "" || OPENING_CONTEXT_CHARACTERS.test(textBeforeCursor);
  const replace = (deletedCharacters: number, insertedText: string) => ({ deletedCharacters: deletedCharacters, insertedText: insertedText });

  if (typedCharacter === '"' && configuration.doubleQuotes) return replace(0, configuration.doubleQuotes[quotesOpen ? 0 : 1]);
  // La comilla simple de cierre también es el apóstrofo (it’s, l’amour).
  if (typedCharacter === "'" && configuration.singleQuotes) return replace(0, configuration.singleQuotes[quotesOpen ? 0 : 1]);

  if (typedCharacter === "-") {
    if (configuration.arrows && caracterAnterior === "<") return replace(1, "←");
    if (configuration.dialogueDashes) {
      // `---` solo en la línea (separador de Markdown o encabezado YAML) queda tal cual.
      if (textBeforeCursor.trim() === "—") return replace(1, "---");
      // En las tablas de Markdown (`|---|`) los guiones son parte de la sintaxis.
      if (caracterAnterior === "-" && !textBeforeCursor.trimStart().startsWith("|")) return replace(1, "—");
    }
  }

  if (typedCharacter === "." && configuration.ellipsis && textBeforeCursor.endsWith("..")) return replace(2, "…");

  if (typedCharacter === ">") {
    if (configuration.arrows && caracterAnterior === "-") return replace(1, "→");
    // `>>` al principio de la línea es una cita dentro de otra cita.
    if (configuration.guillemetQuotes && caracterAnterior === ">" && !/^\s*(>\s*)+$/.test(textBeforeCursor)) {
      return replace(1, "»");
    }
  }
  if (typedCharacter === "<" && configuration.guillemetQuotes && caracterAnterior === "<") return replace(1, "«");

  return null;
}

/**
 * Atiende cada carácter tecleado: si corresponde un reemplazo, lo hace en una sola transacción
 * (así Cmd+Z lo deshace de una vez) y lo recuerda para que Backspace pueda revertirlo.
 */
function typographyAsYouType(configuration: WriterModeConfiguration): Extension {
  return EditorView.inputHandler.of((vista, fromPosition, toPosition, textoTecleado) => {
    if (textoTecleado.length !== 1 || fromPosition !== toPosition || vista.composing) return false;
    const estado = vista.state;
    if (isInsideCode(estado, fromPosition) || isInsideYamlHeader(estado, fromPosition)) return false;
    const linea = estado.doc.lineAt(fromPosition);
    const textBeforeCursor = estado.sliceDoc(linea.from, fromPosition);
    const replacement = typographicReplacement(textBeforeCursor, textoTecleado, configuration);
    if (!replacement) return false;
    const replacementStart = fromPosition - replacement.deletedCharacters;
    const replacementEnd = replacementStart + replacement.insertedText.length;
    const originalText = textBeforeCursor.slice(textBeforeCursor.length - replacement.deletedCharacters) + textoTecleado;
    vista.dispatch({
      changes: { from: replacementStart, to: toPosition, insert: replacement.insertedText },
      selection: EditorSelection.cursor(replacementEnd),
      effects: replacementDoneEffect.of({ from: replacementStart, hasta: replacementEnd, typedText: originalText }),
      userEvent: "input.type",
      scrollIntoView: true,
    });
    return true;
  });
}

/** Backspace justo después de un reemplazo devuelve lo que se tecleó (`«` vuelve a `"`). */
const undoReplacementWithBackspace = Prec.highest(
  keymap.of([
    {
      key: "Backspace",
      run(vista) {
        const replacement = vista.state.field(lastDoneReplacement, false);
        const seleccion = vista.state.selection.main;
        if (!replacement || !seleccion.empty || seleccion.head !== replacement.hasta) return false;
        vista.dispatch({
          changes: { from: replacement.from, to: replacement.hasta, insert: replacement.typedText },
          selection: EditorSelection.cursor(replacement.from + replacement.typedText.length),
          userEvent: "delete.backward",
        });
        return true;
      },
    },
  ]),
);

/** Letra de libro: serifa más grande y columna más angosta si no se eligió un ancho en Ajustes. */
const letraDeLibro = Prec.highest(
  EditorView.theme({
    ".cm-content": {
      // La letra y el tamaño elegidos en Apariencia → Tipografía mandan sobre los de libro.
      fontFamily: 'var(--fuente-del-editor, ui-serif, "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif)',
      fontSize: "var(--tamano-del-editor-con-libro, 1.2em)",
      lineHeight: "1.75",
      maxWidth: "min(100%, var(--ancho-del-texto, 34em))",
    },
  }),
);

/** Extensiones del modo escritor según su configuración, o ninguna si está apagado (`null`). */
export function writerModeExtensions(configuration: WriterModeConfiguration | null): Extension {
  if (!configuration) return [];
  const extensions: Extension[] = [lastDoneReplacement, typographyAsYouType(configuration), undoReplacementWithBackspace];
  if (configuration.bookFontOn) extensions.push(letraDeLibro);
  if (configuration.spellCheck) {
    extensions.push(
      EditorView.contentAttributes.of({ spellcheck: "true", lang: configuration.language, autocorrect: "off", autocapitalize: "off" }),
    );
  }
  return extensions;
}

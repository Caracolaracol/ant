// Prose-writing helpers of the editor (Settings → Editor, per chamber; the «Writer» preset turns
// them all on, but each one turns on separately and they can be combined with the programmer's). It adapts CodeMirror to writing prose, in the style of
// Obsidian's Smart Typography plugin but also thought for Spanish:
//   · Typography while typing: straight quotes → typographic (“ ” or « » depending on the
//     language), `--` → dialogue dash `—`, `...` → `…`, `<<` `>>` → `«` `»`, `->` `<-` → `→` `←`.
//     Backspace right after a change undoes it (what was typed comes back). Nothing changes
//     inside code, HTML, URLs or the YAML front matter.
//   · Book font: serif, bigger and with a narrower column by default.
//   · The system spellchecker.
// Existing text is never converted: only what's typed with the mode on changes.
// `Editor.tsx` mounts these extensions in a `Compartment` to turn them on and off live.
// «Compile and export» uses `typographicReplacement` to correct the typography of a whole book.

import { EditorSelection, Prec, StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";
import type { WriterModeOptions } from "../settings";
import type { Language } from "../language";

/** What the editor needs to know about writer mode, already resolved (for example, which quotes to use). */
export interface WriterModeConfiguration {
  /** Opening and closing double quotes, or `null` if they aren't replaced. */
  doubleQuotes: [string, string] | null;
  /** Opening and closing single quotes (and apostrophe), or `null` if they aren't replaced. */
  singleQuotes: [string, string] | null;
  dialogueDashes: boolean;
  ellipsis: boolean;
  guillemetQuotes: boolean;
  arrows: boolean;
  bookFontOn: boolean;
  spellCheck: boolean;
  /** Interface language, so the spellchecker knows which language to expect. */
  language: Language;
}

/**
 * Turns the options saved in the settings into the editor's configuration. With «auto», quotes
 * follow the app's language: angle « » in Spanish (as the RAE recommends) and curly “ ” in English.
 */
export function createWriterModeConfiguration(
  options: WriterModeOptions,
  language: Language,
): WriterModeConfiguration {
  const quoteStyleOf =
    options.estilo_de_comillas === "auto" ? (language === "es" ? "latinas" : "curvas") : options.estilo_de_comillas;
  return {
    doubleQuotes: options.comillas_tipograficas ? (quoteStyleOf === "latinas" ? ["«", "»"] : ["“", "”"]) : null,
    singleQuotes: options.comillas_tipograficas ? ["‘", "’"] : null,
    dialogueDashes: options.rayas_de_dialogo,
    ellipsis: options.puntos_suspensivos,
    guillemetQuotes: options.comillas_angulares,
    arrows: options.flechas,
    bookFontOn: options.letra_de_libro,
    spellCheck: options.corrector_ortografico,
    language,
  };
}

/** A replacement made while typing: the stretch where it ended up and the text originally typed. */
interface DoneReplacement {
  from: number;
  to: number;
  typedText: string;
}

/** Marks the transaction that made a replacement, so Backspace can undo it. */
const replacementDoneEffect = StateEffect.define<DoneReplacement>();

/**
 * Last replacement, while it's still the last thing that happened. Any other text change or
 * cursor move forgets it: Backspace only undoes a just-made replacement.
 */
const lastDoneReplacement = StateField.define<DoneReplacement | null>({
  create: () => null,
  update(previousReplacement, transaction) {
    for (const effect of transaction.effects) if (effect.is(replacementDoneEffect)) return effect.value;
    return transaction.docChanged || transaction.selection ? null : previousReplacement;
  },
});

/** Markdown tree node (the type comes from @lezer/common, which isn't a direct dependency). */
type MarkdownNode = ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]>;

/** Markdown nodes where nothing is replaced (code, HTML, comments and addresses). */
const UNTOUCHED_NODES = /^(FencedCode|CodeBlock|InlineCode|CodeText|CodeInfo|CodeMark|HTMLBlock|HTMLTag|Comment|CommentBlock|URL|Autolink)$/;

/** Whether `position` is inside code, HTML or a URL, according to the Markdown tree. */
function isInsideCode(state: EditorState, position: number): boolean {
  for (let node: MarkdownNode | null = syntaxTree(state).resolveInner(position, -1); node; node = node.parent) {
    if (UNTOUCHED_NODES.test(node.name)) return true;
  }
  return false;
}

/** Whether `position` is inside the YAML front matter (between the two leading `---` lines). */
function isInsideYamlHeader(state: EditorState, position: number): boolean {
  const doc = state.doc;
  if (doc.line(1).text.trim() !== "---") return false;
  for (let lineNumber = 2; lineNumber <= doc.lines; lineNumber++) {
    const line = doc.line(lineNumber);
    if (line.text.trim() === "---") return position <= line.from;
  }
  return false;
}

/** Characters after which quotes open (and don't close). */
const OPENING_CONTEXT_CHARACTERS = /[\s([{«“‘—–\-¡¿]$/;

/**
 * Decides whether typing `typedCharacter`, with `textBeforeCursor` (the line up to the cursor),
 * should replace something. Returns how many previous characters are deleted and what's inserted
 * in their place (together with what was typed), or `null` if it's written as is. Exported so it
 * can be tested alone and to correct typography when compiling.
 */
export function typographicReplacement(
  textBeforeCursor: string,
  typedCharacter: string,
  configuration: WriterModeConfiguration,
): { deletedCharacters: number; insertedText: string } | null {
  const previousCharacter = textBeforeCursor.slice(-1);
  const quotesOpen = textBeforeCursor === "" || OPENING_CONTEXT_CHARACTERS.test(textBeforeCursor);
  const replace = (deletedCharacters: number, insertedText: string) => ({ deletedCharacters, insertedText });

  if (typedCharacter === '"' && configuration.doubleQuotes) return replace(0, configuration.doubleQuotes[quotesOpen ? 0 : 1]);
  // The closing single quote is also the apostrophe (it’s, l’amour).
  if (typedCharacter === "'" && configuration.singleQuotes) return replace(0, configuration.singleQuotes[quotesOpen ? 0 : 1]);

  if (typedCharacter === "-") {
    if (configuration.arrows && previousCharacter === "<") return replace(1, "←");
    if (configuration.dialogueDashes) {
      // `---` alone on the line (Markdown separator or YAML front matter) stays as is.
      if (textBeforeCursor.trim() === "—") return replace(1, "---");
      // In Markdown tables (`|---|`) the dashes are part of the syntax.
      if (previousCharacter === "-" && !textBeforeCursor.trimStart().startsWith("|")) return replace(1, "—");
    }
  }

  if (typedCharacter === "." && configuration.ellipsis && textBeforeCursor.endsWith("..")) return replace(2, "…");

  if (typedCharacter === ">") {
    if (configuration.arrows && previousCharacter === "-") return replace(1, "→");
    // `>>` at the start of the line is a quote inside another quote.
    if (configuration.guillemetQuotes && previousCharacter === ">" && !/^\s*(>\s*)+$/.test(textBeforeCursor)) {
      return replace(1, "»");
    }
  }
  if (typedCharacter === "<" && configuration.guillemetQuotes && previousCharacter === "<") return replace(1, "«");

  return null;
}

/**
 * Handles each typed character: if a replacement applies, it does it in a single transaction (so
 * Cmd+Z undoes it at once) and remembers it so Backspace can revert it.
 */
function typographyAsYouType(configuration: WriterModeConfiguration): Extension {
  return EditorView.inputHandler.of((view, fromPosition, toPosition, typedText) => {
    if (typedText.length !== 1 || fromPosition !== toPosition || view.composing) return false;
    const state = view.state;
    if (isInsideCode(state, fromPosition) || isInsideYamlHeader(state, fromPosition)) return false;
    const line = state.doc.lineAt(fromPosition);
    const textBeforeCursor = state.sliceDoc(line.from, fromPosition);
    const replacement = typographicReplacement(textBeforeCursor, typedText, configuration);
    if (!replacement) return false;
    const replacementStart = fromPosition - replacement.deletedCharacters;
    const replacementEnd = replacementStart + replacement.insertedText.length;
    const originalText = textBeforeCursor.slice(textBeforeCursor.length - replacement.deletedCharacters) + typedText;
    view.dispatch({
      changes: { from: replacementStart, to: toPosition, insert: replacement.insertedText },
      selection: EditorSelection.cursor(replacementEnd),
      effects: replacementDoneEffect.of({ from: replacementStart, to: replacementEnd, typedText: originalText }),
      userEvent: "input.type",
      scrollIntoView: true,
    });
    return true;
  });
}

/** Backspace right after a replacement gives back what was typed (`«` goes back to `"`). */
const undoReplacementWithBackspace = Prec.highest(
  keymap.of([
    {
      key: "Backspace",
      run(view) {
        const replacement = view.state.field(lastDoneReplacement, false);
        const selection = view.state.selection.main;
        if (!replacement || !selection.empty || selection.head !== replacement.to) return false;
        view.dispatch({
          changes: { from: replacement.from, to: replacement.to, insert: replacement.typedText },
          selection: EditorSelection.cursor(replacement.from + replacement.typedText.length),
          userEvent: "delete.backward",
        });
        return true;
      },
    },
  ]),
);

/** Book font: bigger serif and narrower column if no width was chosen in Settings. */
const bookFontOn = Prec.highest(
  EditorView.theme({
    ".cm-content": {
      // The font and size chosen in Appearance → Typography win over the book ones.
      fontFamily: 'var(--editor-font, ui-serif, "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif)',
      fontSize: "var(--editor-size-with-book-font, 1.2em)",
      lineHeight: "1.75",
      maxWidth: "min(100%, var(--text-width, 34em))",
    },
  }),
);

/** Writer mode extensions according to its configuration, or none if it's off (`null`). */
export function writerModeExtensions(configuration: WriterModeConfiguration | null): Extension {
  if (!configuration) return [];
  const extensions: Extension[] = [lastDoneReplacement, typographyAsYouType(configuration), undoReplacementWithBackspace];
  if (configuration.bookFontOn) extensions.push(bookFontOn);
  if (configuration.spellCheck) {
    extensions.push(
      EditorView.contentAttributes.of({ spellcheck: "true", lang: configuration.language, autocorrect: "off", autocapitalize: "off" }),
    );
  }
  return extensions;
}

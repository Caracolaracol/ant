// The editor's look: CodeMirror's colors and typography and the Markdown highlighting.
// Colors come from CSS variables defined in `App.css` (like Left's themes), so a theme change
// only touches those variables and not this file.

import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";

/** Styles of the view: background, text, cursor, selection and reading margins. */
export const editorTheme = EditorView.theme(
  {
    // No background of its own: the window's shows (`body` in App.css), which may be a gradient.
    "&": { height: "100%", color: "var(--text)", backgroundColor: "transparent" },
    "&.cm-focused": { outline: "none" },
    // Font and size from Settings → Appearance → Typography (`appearance.ts`), or the defaults.
    ".cm-scroller": { fontFamily: "var(--editor-font, var(--font))", fontSize: "var(--editor-size, 1em)", lineHeight: "1.7", overflow: "auto" },
    // Centered column: the width chosen in Settings wins over the typography's.
    ".cm-content": {
      maxWidth: "min(100%, var(--text-width, 72ch))",
      margin: "0 auto", padding: "24px 24px 48px", caretColor: "var(--accent)",
    },
    ".cm-cursor": { borderLeftColor: "var(--accent)", borderLeftWidth: "2px" },
    ".cm-activeLine": { backgroundColor: "transparent" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
      backgroundColor: "var(--selection) !important",
    },
    ".cm-selectionMatch": { backgroundColor: "var(--match)" },
    // Search panel (Cmd+F) with the app's colors.
    ".cm-panels": { backgroundColor: "var(--bar-background)", color: "var(--text)" },
    ".cm-panels input, .cm-panels button": { fontFamily: "inherit", color: "inherit" },
    // Note images (`images.ts`), below their line: at most as wide as the column, no taller than
    // half the screen. If it isn't found, its dim name.
    ".cm-image": { padding: "6px 0 10px" },
    ".cm-image img": { display: "block", maxWidth: "100%", maxHeight: "60vh", borderRadius: "6px" },
    ".cm-image.not-found": { color: "var(--dim)", fontSize: "0.85em" },
    // Lines of code blocks in programmer mode (`programmer.ts`).
    ".cm-code-line": { backgroundColor: "var(--bar-background)" },
    // Markdown view (`markdownView.ts`): inline code, quotes, bullets, tasks and separators.
    ".cm-inline-code": { backgroundColor: "var(--bar-background)", borderRadius: "4px", padding: "1px 4px" },
    ".cm-quote-line": { borderLeft: "3px solid var(--selection)", paddingLeft: "12px !important" },
    ".cm-bullet": { color: "var(--accent)" },
    // A task's checkbox, in `em` so it grows with the font; `vertical-align` centers it on the
    // capitals' height, so it stays aligned with the text in any font and size. It's somewhat
    // bigger than the font so it's easy to hit, and its line a bit taller so it fits.
    ".cm-task-line": { paddingTop: "0.2em", paddingBottom: "0.2em" },
    ".cm-task-checkbox": {
      display: "inline-block",
      position: "relative",
      boxSizing: "border-box",
      width: "1.15em",
      height: "1.15em",
      margin: "0 0.2em 0 0.05em",
      verticalAlign: "-0.22em",
      border: "0.09em solid var(--dim)",
      borderRadius: "0.24em",
      cursor: "pointer",
    },
    ".cm-task-checkbox:hover": { borderColor: "var(--accent)" },
    ".cm-task-checkbox.done": { backgroundColor: "var(--accent)", borderColor: "var(--accent)" },
    // The ✓: a rotated L, in the background color over the accent.
    ".cm-task-checkbox.done::after": {
      content: '""',
      position: "absolute",
      left: "0.33em",
      top: "0.1em",
      width: "0.24em",
      height: "0.52em",
      border: "solid var(--background)",
      borderWidth: "0 0.12em 0.12em 0",
      transform: "rotate(45deg)",
    },
    ".cm-separator": { display: "inline-block", width: "100%", verticalAlign: "middle", borderTop: "1px solid var(--selection)" },
  },
  { dark: true },
);

/** Markdown colors: headings, emphasis, links, code and quotes. */
export const markdownHighlight = syntaxHighlighting(
  HighlightStyle.define([
    // Headings: their font and size from Appearance (the # one is `--headings-size`).
    { tag: tags.heading1, fontSize: "var(--headings-size, 1.5em)", fontFamily: "var(--headings-font, inherit)", fontWeight: "700", color: "var(--heading)" },
    { tag: tags.heading2, fontSize: "calc(var(--headings-size, 1.5em) * 0.833)", fontFamily: "var(--headings-font, inherit)", fontWeight: "700", color: "var(--heading)" },
    { tag: [tags.heading3, tags.heading4, tags.heading5, tags.heading6], fontWeight: "700", color: "var(--heading)" },
    // Bold also a bit lighter, so it shows even if the font has little weight contrast.
    { tag: tags.strong, fontWeight: "700", color: "var(--heading)" },
    { tag: tags.emphasis, fontStyle: "italic" },
    { tag: tags.strikethrough, textDecoration: "line-through" },
    { tag: [tags.link, tags.url], color: "var(--accent)" },
    // Code always goes in a monospaced font, also with writer mode's book font.
    { tag: tags.monospace, color: "var(--code)", fontFamily: "var(--font)" },
    { tag: tags.quote, color: "var(--dim)", fontStyle: "italic" },
    // Markup symbols (#, *, >, -) are dimmed so the text stands out.
    { tag: [tags.processingInstruction, tags.meta, tags.contentSeparator], color: "var(--dim)" },
  ]),
);

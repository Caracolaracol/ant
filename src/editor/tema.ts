// Apariencia del editor: colores y tipografía de CodeMirror y el resaltado del Markdown.
// Los colores salen de variables CSS definidas en `App.css` (como los temas de Left), así un
// cambio de tema solo toca esas variables y no este archivo.

import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";

/** Estilos de la vista: fondo, texto, cursor, selección y márgenes de lectura. */
export const temaDelEditor = EditorView.theme(
  {
    // Sin fondo propio: se ve el de la ventana (`body` en App.css), que puede ser un degradado.
    "&": { height: "100%", color: "var(--texto)", backgroundColor: "transparent" },
    "&.cm-focused": { outline: "none" },
    // Letra y tamaño de Ajustes → Apariencia → Tipografía (`apariencia.ts`), o los de por defecto.
    ".cm-scroller": { fontFamily: "var(--fuente-del-editor, var(--fuente))", fontSize: "var(--tamano-del-editor, 1em)", lineHeight: "1.7", overflow: "auto" },
    // Columna centrada: el ancho elegido en Ajustes prevalece sobre el de la tipografía.
    ".cm-content": {
      maxWidth: "min(100%, var(--ancho-del-texto, 72ch))",
      margin: "0 auto", padding: "24px 24px 48px", caretColor: "var(--acento)",
    },
    ".cm-cursor": { borderLeftColor: "var(--acento)", borderLeftWidth: "2px" },
    ".cm-activeLine": { backgroundColor: "transparent" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
      backgroundColor: "var(--seleccion) !important",
    },
    ".cm-selectionMatch": { backgroundColor: "var(--coincidencia)" },
    // Panel de búsqueda (Cmd+F) con los colores de la app.
    ".cm-panels": { backgroundColor: "var(--fondo-bajo)", color: "var(--texto)" },
    ".cm-panels input, .cm-panels button": { fontFamily: "inherit", color: "inherit" },
    // Imágenes de la nota (`imagenes.ts`), debajo de su línea: a lo ancho de la columna como
    // máximo, sin pasar de media pantalla de alto. Si no se encuentra, su nombre tenue.
    ".cm-imagen": { padding: "6px 0 10px" },
    ".cm-imagen img": { display: "block", maxWidth: "100%", maxHeight: "60vh", borderRadius: "6px" },
    ".cm-imagen.no-encontrada": { color: "var(--tenue)", fontSize: "0.85em" },
    // Líneas de los bloques de código en el modo programador (`programador.ts`).
    ".cm-linea-de-codigo": { backgroundColor: "var(--fondo-bajo)" },
    // Vista del Markdown (`vistaDelMarkdown.ts`): código en línea, citas, viñetas, tareas y separadores.
    ".cm-codigo-en-linea": { backgroundColor: "var(--fondo-bajo)", borderRadius: "4px", padding: "1px 4px" },
    ".cm-linea-de-cita": { borderLeft: "3px solid var(--seleccion)", paddingLeft: "12px !important" },
    ".cm-vineta": { color: "var(--acento)" },
    // Casilla de una tarea, en `em` para que crezca con la letra; `vertical-align` la centra en la
    // altura de las mayúsculas, así queda alineada con el texto en cualquier letra y tamaño. Es algo
    // más grande que la letra para que sea fácil de tocar, y su línea un poco más alta para que quepa.
    ".cm-linea-de-tarea": { paddingTop: "0.2em", paddingBottom: "0.2em" },
    ".cm-casilla-de-tarea": {
      display: "inline-block",
      position: "relative",
      boxSizing: "border-box",
      width: "1.15em",
      height: "1.15em",
      margin: "0 0.2em 0 0.05em",
      verticalAlign: "-0.22em",
      border: "0.09em solid var(--tenue)",
      borderRadius: "0.24em",
      cursor: "pointer",
    },
    ".cm-casilla-de-tarea:hover": { borderColor: "var(--acento)" },
    ".cm-casilla-de-tarea.hecha": { backgroundColor: "var(--acento)", borderColor: "var(--acento)" },
    // El ✓: una L girada, del color del fondo sobre el acento.
    ".cm-casilla-de-tarea.hecha::after": {
      content: '""',
      position: "absolute",
      left: "0.33em",
      top: "0.1em",
      width: "0.24em",
      height: "0.52em",
      border: "solid var(--fondo)",
      borderWidth: "0 0.12em 0.12em 0",
      transform: "rotate(45deg)",
    },
    ".cm-separador": { display: "inline-block", width: "100%", verticalAlign: "middle", borderTop: "1px solid var(--seleccion)" },
  },
  { dark: true },
);

/** Colores del Markdown: títulos, énfasis, enlaces, código y citas. */
export const resaltadoDelMarkdown = syntaxHighlighting(
  HighlightStyle.define([
    // Los títulos: su letra y tamaño de Apariencia (el del # es el de `--tamano-de-los-titulos`).
    { tag: tags.heading1, fontSize: "var(--tamano-de-los-titulos, 1.5em)", fontFamily: "var(--fuente-de-los-titulos, inherit)", fontWeight: "700", color: "var(--titulo)" },
    { tag: tags.heading2, fontSize: "calc(var(--tamano-de-los-titulos, 1.5em) * 0.833)", fontFamily: "var(--fuente-de-los-titulos, inherit)", fontWeight: "700", color: "var(--titulo)" },
    { tag: [tags.heading3, tags.heading4, tags.heading5, tags.heading6], fontWeight: "700", color: "var(--titulo)" },
    // La negrita también un poco más clara, para que se note aunque la letra tenga poco contraste de grosor.
    { tag: tags.strong, fontWeight: "700", color: "var(--titulo)" },
    { tag: tags.emphasis, fontStyle: "italic" },
    { tag: tags.strikethrough, textDecoration: "line-through" },
    { tag: [tags.link, tags.url], color: "var(--acento)" },
    // El código va siempre en letra de ancho fijo, también con la letra de libro del modo escritor.
    { tag: tags.monospace, color: "var(--codigo)", fontFamily: "var(--fuente)" },
    { tag: tags.quote, color: "var(--tenue)", fontStyle: "italic" },
    // Los símbolos de marcado (#, *, >, -) van atenuados para que el texto destaque.
    { tag: [tags.processingInstruction, tags.meta, tags.contentSeparator], color: "var(--tenue)" },
  ]),
);

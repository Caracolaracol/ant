// Test page of images in the editor, outside Tauri (`pnpm dev`, then
// http://localhost:1420/test/images.html). Shows a note with an inline image (data:), which
// shows, and a relative one and an Obsidian one, which can't be read outside Tauri and stay as
// their dim name. Useful to review how they're drawn; reading files only works in the app.
// With `?escritor`, with the Writer preset (typography and the Markdown view: without `#`, `**`…,
// except on the cursor's line, which stays on the first).

import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { changeNoteLocation, visibleImages, editorNoteLocation } from "../src/editor/images";
import { markdownViewExtensions } from "../src/editor/markdownView";
import { markdownHighlight, editorTheme } from "../src/editor/theme";
import { createWriterModeConfiguration, writerModeExtensions } from "../src/editor/writer";
import { EDITOR_PRESETS } from "../src/settings";
import "../src/App.css";

/** An example drawing as an inline image: an anthill with three chambers. */
const drawing =
  "data:image/svg+xml," +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="260"><rect width="640" height="260" fill="#3b2a1e"/>` +
    `<path d="M40 40 H600" stroke="#e5ea15" stroke-width="6"/><ellipse cx="160" cy="150" rx="90" ry="50" fill="#1d1d20"/>` +
    `<ellipse cx="340" cy="190" rx="80" ry="40" fill="#1d1d20"/><ellipse cx="500" cy="130" rx="70" ry="45" fill="#1d1d20"/></svg>`);

const text = [
  "# Mapa del nido",
  "",
  "## Las cámaras",
  "",
  "Así se ven las cámaras desde arriba:",
  "",
  `![mapa](${drawing})`,
  "",
  "Una imagen junto a la nota (fuera de Tauri no se puede leer):",
  "",
  "![foto](Images/foto-de-la-reina.png)",
  "",
  "Y una de Obsidian: ![[Pasted image 20240101.png]]",
  "",
  "Sigue el texto de la nota, con **negrita**, *itálica*, ~~tachado~~, `código` y un [enlace](https://ejemplo.cl).",
  "",
  "> Una cita de la reina.",
  "",
  "- Primer punto",
  "- [ ] Tarea pendiente",
  "- [x] Tarea hecha",
  "",
  "---",
].join("\n");

const view = new EditorView({
  parent: document.getElementById("editor")!,
  state: EditorState.create({
    doc: text,
    // The cursor stays at the start: what's below shows without marks with the Writer preset.
    selection: { anchor: 0 },
    extensions: [
      EditorView.lineWrapping,
      markdown({ base: markdownLanguage }),
      editorTheme,
      markdownHighlight,
      editorNoteLocation,
      visibleImages,
      location.search.includes("escritor") ? writerModeExtensions(createWriterModeConfiguration(EDITOR_PRESETS.writer, "es")) : [],
      location.search.includes("escritor") ? markdownViewExtensions(EDITOR_PRESETS.writer) : [],
    ],
  }),
});
view.dispatch({ effects: changeNoteLocation.of({ notePath: "/Users/yo/Hormiguero/Novela/Mapa del nido.md", anthillFolder: "/Users/yo/Hormiguero" }) });

// Test page (not part of the app): Ant's own editor, outside Tauri, to compare it in different
// browsers (Safari = WebKit, like Ant on macOS; Chrome = Chromium, like Obsidian; Zen = Firefox)
// with a long note. Shows frames per second and the slowest frame, and lets you turn extensions
// off to see which one weighs.
// Opens with `pnpm dev` at http://localhost:1420/test/editor.html

import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, drawSelection, highlightActiveLine } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { highlightSelectionMatches } from "@codemirror/search";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { editorTheme, markdownHighlight } from "../src/editor/theme";
import "../src/App.css";

/** Long test note: many sections with headings, long paragraphs, lists and code. */
function longNote(): string {
  const paragraph =
    "Las hormigas del género Camponotus construyen sus nidos en madera blanda y salen de noche a buscar " +
    "alimento. Siguen rastros de feromonas que dejan sus compañeras y pueden recorrer **distancias largas** " +
    "sin perderse, guiándose también por la luz polarizada y por _marcas del terreno_.";
  const parts: string[] = [];
  for (let i = 1; i <= 400; i++) {
    parts.push(`# Capítulo ${i}`, "", paragraph, "", `## Sección ${i}.1`, "", paragraph + " " + paragraph, "",
      "- primer punto de la lista", "- segundo punto con `código`", "", "```js", `const n = ${i};`, "```", "");
  }
  return parts.join("\n");
}

// Each optional extension goes in its own compartment, so it can be turned off without recreating the editor.
const options = {
  matches: { compartment: new Compartment(), createExtensions: () => highlightSelectionMatches() },
  setting: { compartment: new Compartment(), createExtensions: () => EditorView.lineWrapping },
  markdown: { compartment: new Compartment(), createExtensions: () => [markdown({ base: markdownLanguage, codeLanguages: languages }), markdownHighlight] },
  selection: { compartment: new Compartment(), createExtensions: () => drawSelection() },
};

const view = new EditorView({
  parent: document.getElementById("editor")!,
  state: EditorState.create({
    doc: longNote(),
    extensions: [
      history(), highlightActiveLine(), keymap.of([...defaultKeymap, ...historyKeymap]), editorTheme,
      ...Object.values(options).map((option) => option.compartment.of(option.createExtensions())),
    ],
  }),
});

// Checkboxes: turn each extension on or off.
document.querySelectorAll<HTMLInputElement>("input[data-op]").forEach((checkbox) => {
  checkbox.addEventListener("change", () => {
    const option = options[checkbox.dataset.op as keyof typeof options];
    view.dispatch({ effects: option.compartment.reconfigure(checkbox.checked ? option.createExtensions() : []) });
  });
});

// Browser engine, so the windows aren't confused when comparing.
const userAgent = navigator.userAgent;
document.getElementById("motor")!.textContent =
  /Firefox/.test(userAgent) ? "Firefox (Zen)" : /Chrome/.test(userAgent) ? "Chromium" : /Safari/.test(userAgent) ? "WebKit (Safari)" : "?";

// Meter: counts frames per second and keeps the slowest frame of the last second.
let frames = 0, worst = 0, previous = performance.now(), start = previous;
function measure(now: number) {
  frames++;
  worst = Math.max(worst, now - previous);
  previous = now;
  if (now - start >= 1000) {
    document.getElementById("fps")!.textContent = `${Math.round((frames * 1000) / (now - start))} fps`;
    document.getElementById("peor")!.textContent = `peor cuadro: ${Math.round(worst)} ms`;
    frames = 0; worst = 0; start = now;
  }
  requestAnimationFrame(measure);
}
requestAnimationFrame(measure);

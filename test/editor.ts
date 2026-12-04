// Página de prueba (no es parte de la app): el mismo editor de Ant, fuera de Tauri, para
// compararlo en distintos navegadores (Safari = WebKit, como Ant en macOS; Chrome = Chromium,
// como Obsidian; Zen = Firefox) con una nota larga. Muestra los cuadros por segundo y el cuadro
// más lento, y permite apagar extensiones para ver cuál pesa.
// Se abre con `pnpm dev` en http://localhost:1420/test/editor.html

import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, drawSelection, highlightActiveLine } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { highlightSelectionMatches } from "@codemirror/search";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { temaDelEditor, markdownHighlight } from "../src/editor/theme";
import "../src/App.css";

/** Nota larga de prueba: muchas secciones con títulos, párrafos largos, listas y código. */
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

// Cada extensión opcional va en su propio compartimento, para poder apagarla sin recrear el editor.
const options = {
  matches: { compartment: new Compartment(), createExtensions: () => highlightSelectionMatches() },
  setting: { compartment: new Compartment(), createExtensions: () => EditorView.lineWrapping },
  markdown: { compartment: new Compartment(), createExtensions: () => [markdown({ base: markdownLanguage, codeLanguages: languages }), markdownHighlight] },
  seleccion: { compartment: new Compartment(), createExtensions: () => drawSelection() },
};

const vista = new EditorView({
  parent: document.getElementById("editor")!,
  state: EditorState.create({
    doc: longNote(),
    extensions: [
      history(), highlightActiveLine(), keymap.of([...defaultKeymap, ...historyKeymap]), temaDelEditor,
      ...Object.values(options).map((option) => option.compartment.of(option.createExtensions())),
    ],
  }),
});

// Casillas: encienden o apagan cada extensión.
document.querySelectorAll<HTMLInputElement>("input[data-op]").forEach((checkbox) => {
  checkbox.addEventListener("change", () => {
    const option = options[checkbox.dataset.op as keyof typeof options];
    vista.dispatch({ effects: option.compartment.reconfigure(checkbox.checked ? option.createExtensions() : []) });
  });
});

// Motor del navegador, para no confundir las ventanas al comparar.
const userAgent = navigator.userAgent;
document.getElementById("motor")!.textContent =
  /Firefox/.test(userAgent) ? "Firefox (Zen)" : /Chrome/.test(userAgent) ? "Chromium" : /Safari/.test(userAgent) ? "WebKit (Safari)" : "?";

// Medidor: cuenta cuadros por segundo y guarda el cuadro más lento del último segundo.
let cuadros = 0, worst = 0, anterior = performance.now(), start = anterior;
function measure(now: number) {
  cuadros++;
  worst = Math.max(worst, now - anterior);
  anterior = now;
  if (now - start >= 1000) {
    document.getElementById("fps")!.textContent = `${Math.round((cuadros * 1000) / (now - start))} fps`;
    document.getElementById("peor")!.textContent = `peor cuadro: ${Math.round(worst)} ms`;
    cuadros = 0; worst = 0; start = now;
  }
  requestAnimationFrame(measure);
}
requestAnimationFrame(measure);

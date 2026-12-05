// Página de prueba del diálogo «Compilar y exportar» fuera de Tauri (`pnpm dev`, luego
// http://localhost:1420/test/compile.html, con `?es` para verlo en español y `?libro` para
// abrirlo con el estilo libro). Muestra el diálogo con una carpeta de ejemplo para revisar su
// diseño; exportar no funciona aquí porque necesita los comandos de Rust.

import ReactDOM from "react-dom/client";
import "../src/App.css";
import { DEFAULT_SETTINGS, type Settings, type CompileOptions } from "../src/settings";
import type { TreeEntry } from "../src/folderTree";
import { Compile } from "../src/compile/Compile";
import { UiTextsContext, textsForLanguage } from "../src/language";

const base = "/Users/yo/Hormiguero/Novela";
const note = (path: string): TreeEntry => ({ nombre: path.split("/").pop()!, ruta: `${base}/${path}`, esCarpeta: false, hijos: [] });
const folder = (name: string, children: TreeEntry[]): TreeEntry => ({ nombre: name, ruta: `${base}/${name}`, esCarpeta: true, hijos: children });
const tree: TreeEntry[] = [
  folder("Libro I", [note("Libro I/01 - El hormiguero.md"), note("Libro I/02 - La lluvia.md"), note("Libro I/03 - La mudanza.md"), note("Libro I/Notas de investigación.md")]),
  folder("Personajes", [note("Personajes/Reina.md")]),
  note("Ideas.md"),
];
const text = "# Capítulo\n\n" + "La hormiga caminaba por el borde de la mesa pensando en la lluvia. ".repeat(60);
const inSpanish = location.search.includes("es");
const settings: Settings = { ...DEFAULT_SETTINGS, idioma: inSpanish ? "es" : "en", nombre_del_autor: "Agustín Rojas", hormiguero: "/Users/yo/Hormiguero", camara_abierta: "Novela" };
const savedOptionsByFolder: Record<string, CompileOptions> = {};
if (location.search.includes("libro")) {
  Object.assign(savedOptionsByFolder, {
    [`${base}/Libro I`]: { orden: [], excluidas: [`${base}/Libro I/Notas de investigación.md`], titulo: "La colonia", formato: "pdf", estilo: "libro", pagina: "a4", origenTitulo: "titulo", tipografia: true },
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <UiTextsContext.Provider value={textsForLanguage(settings.idioma)}>
    <main className="app" />
    <Compile
      chamberFolder={base}
      chamberTree={tree}
      visibleNotePath={`${base}/Libro I/02 - La lluvia.md`}
      settings={settings}
      writerModeOptions={settings.opciones_del_modo_escritor}
      openNoteTextByPath={() => text}
      changeSettings={() => {}}
      savedOptionsByFolder={savedOptionsByFolder}
      onRememberOptions={() => {}}
      onClose={() => {}}
    />
  </UiTextsContext.Provider>,
);

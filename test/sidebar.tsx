// Página de prueba de la barra lateral con el selector de cámaras y los fijados (iconos), el menú
// de clic derecho y las ventanitas de Ajustes, «Cámara nueva», «Nota nueva», «Carpeta nueva» y el
// selector de iconos, fuera de Tauri (`pnpm dev`, luego http://localhost:1420/test/sidebar.html).
// Parámetros: `?es` en español, `?ajustes` abre los Ajustes (`?ajustes=atajos` en esa área),
// `?nueva` la ventanita «Cámara nueva», `?nota` la de «Nota nueva», `?carpeta` la de «Carpeta
// nueva», `?menu` el clic derecho de una nota, `?iconos` el selector de iconos, `?globo` muestra el
// globo del primer fijado, `?camaras` despliega el selector de cámaras, `?entrada` abre la
// «Entrada», `?diario` el calendario del modo diario (la tecla D lo activa o apaga, con su animación),
// `?diariotodo` el del diario para todo el hormiguero, `?sinnota` la invitación a crear una nota
// (sin ninguna abierta), `?bloqueada` la cámara cifrada y bloqueada, `?cifrar` la ventanita para
// cifrar una cámara, `?pestanas` notas abiertas en pestañas (y resaltadas en el árbol), `?texto` el
// editor de verdad con un capítulo de ejemplo (de ahí sale la captura del README) y `?captura` (con
// `?ajustes`) deja solo los Ajustes, arriba a la izquierda y a todo su alto y solo con el hormiguero
// y las cámaras de General, para sacar la captura del sitio. `?tareas` muestra la lista de tareas
// (con un `todo.txt` de ejemplo en memoria: los cambios no se guardan) en el lugar del editor;
// `?tareas=borrador` abre además el borrador de una tarea nueva y `?tareas=ayuda` la ayuda.

import { useEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom/client";
import "../src/App.css";
import { DEFAULT_SETTINGS, chamberEditorOptions, type Settings } from "../src/settings";
import { SettingsModal } from "../src/settings/SettingsModal";
import { visibleAppearance, applyAppearance, type Appearance } from "../src/appearance";
import { Sidebar } from "../src/sidebar/Sidebar";
import { ENTRANCE_CHAMBER } from "../src/anthill/anthill";
import { NewNoteOrFolder } from "../src/anthill/NewNoteOrFolder";
import { NewNoteInvitation } from "../src/openNotes/NewNoteInvitation";
import { Tabs } from "../src/openNotes/Tabs";
import { EncryptChamber } from "../src/anthill/EncryptChamber";
import { UnlockChamber } from "../src/anthill/UnlockChamber";
import type { TreeEntry } from "../src/folderTree";
import { ChoosePinIcon } from "../src/sidebar/ChoosePinIcon";
import { NewChamber } from "../src/anthill/NewChamber";
import { UiTextsContext, textsForLanguage } from "../src/language";
import { extractNoteHeadings } from "../src/noteHeadings";
import { Editor, type EditorControl } from "../src/editor/Editor";
import { createWriterModeConfiguration } from "../src/editor/writer";
import { TasksView } from "../src/tasks/TasksView";
import { completeOptions, type TaskOptions } from "../src/tasks/taskOptions";
import { writeDate, todayDate, parseDate, addDays } from "../src/tasks/todoTxt";
import type { TaskStore } from "../src/tasks/useTaskList";
import { checkboxesInText } from "../src/tasks/noteTasks";

const urlParams = new URLSearchParams(location.search);
const isSpanish = urlParams.has("es");
// Nombres del hormiguero y las cámaras de ejemplo en el idioma de la página (así sirven para las
// capturas del sitio en los dos idiomas).
const anthill = isSpanish ? "/Users/yo/Documents/Hormiguero" : "/Users/me/Documents/Anthill";
const novelChamber = isSpanish ? "Novela" : "Novel";
const encryptedChamber = isSpanish ? "Bóveda" : "Vault";
const openTheEntrance = urlParams.has("entrada");
const base = openTheEntrance ? anthill : `${anthill}/${novelChamber}`;
const chambers = [ENTRANCE_CHAMBER, novelChamber, "Personal", isSpanish ? "Trabajo" : "Work", encryptedChamber];
// Las carpetas y notas de ejemplo, también en el idioma de la página (para la captura del README).
const book = isSpanish ? "Libro I" : "Book I";
const chapter1 = `${book}/${isSpanish ? "01 - El hormiguero" : "01 - The anthill"}.md`;
const chapter2 = `${book}/${isSpanish ? "02 - La lluvia" : "02 - The rain"}.md`;
const chapter3 = `${book}/${isSpanish ? "03 - La mudanza" : "03 - Moving out"}.md`;
const characterNotes = isSpanish ? "Personajes" : "Characters";
const queen = `${characterNotes}/${isSpanish ? "Reina" : "Queen"}.md`;
const ideas = "Ideas.md";
const nestMap = isSpanish ? "Mapa del nido.md" : "Map of the nest.md";
const note = (path: string): TreeEntry => ({ nombre: path.split("/").pop()!, ruta: `${base}/${path}`, esCarpeta: false, hijos: [] });
const folder = (name: string, children: TreeEntry[]): TreeEntry => ({ nombre: name, ruta: `${base}/${name}`, esCarpeta: true, hijos: children });
const tree: TreeEntry[] = [
  folder(book, [note(chapter1), note(chapter2), note(chapter3)]),
  folder(characterNotes, [note(queen), note(`${characterNotes}/Mira.md`)]),
  note(ideas),
  note(nestMap),
];
const text = isSpanish ? "# La lluvia\n\nTexto.\n\n## La cueva\n\nMás texto.\n\n## La salida\n" : "# The rain\n\nText.\n\n## The cave\n\nMore text.\n\n## The way out\n";
const settings: Settings = {
  ...DEFAULT_SETTINGS,
  idioma: isSpanish ? "es" : "en",
  hormiguero: anthill,
  camara_abierta: openTheEntrance ? ENTRANCE_CHAMBER : novelChamber,
  // Un atajo cambiado, para ver cómo se marca en Ajustes → Atajos.
  atajos_de_teclado: { mostrar_panel: "CmdOrCtrl+Shift+KeyB" },
};
// Los fijados y sus iconos son datos de la cámara (en `.ant/`); aquí, de ejemplo.
const chamberData = {
  pinned: [`${base}/${book}`, `${base}/${ideas}`, `${base}/${chapter2}#${isSpanish ? "La cueva" : "The cave"}`, `${base}/${characterNotes}`, `${base}/Borrado.md`],
  iconos_de_fijados: { [`${base}/${characterNotes}`]: "drama", [`${base}/${ideas}`]: "lightbulb" },
};
// Con `?fuera`, la nota del editor es de otra cámara y no aparece en la barra lateral.
const visibleNote = {
  id: "a",
  filePath: urlParams.has("fuera") ? `${anthill}/Personal/Nota de otra cámara.md` : `${base}/${chapter2}`,
  lastKnownText: text,
  hasUnsavedChanges: false,
  textOnDisk: text,
};
const noop = () => {};
// Con `?pestanas`: tres notas abiertas en pestañas (la visible al medio y una nueva sin guardar).
const notesInTabs = [
  { ...visibleNote, id: "p1", filePath: `${base}/${chapter1}` },
  visibleNote,
  { ...visibleNote, id: "p3", filePath: `${base}/${queen}` },
  { ...visibleNote, id: "p4", filePath: null, hasUnsavedChanges: true },
];
const hasTabs = urlParams.has("pestanas");
const hasTasks = urlParams.has("tareas");

/** Un día a `dias` de hoy, para que el ejemplo tenga tareas vencidas, de hoy y de la semana. */
const dayFromToday = (days: number) => writeDate(addDays(parseDate(todayDate())!, days));
const exampleTasks = (isSpanish
  ? [
    `(A) ${dayFromToday(-6)} Revisar el capítulo 3 +novela @escritorio due:${dayFromToday(-1)}`,
    `  ${dayFromToday(-6)} Cortar la escena de la lluvia +novela`,
    `  ${dayFromToday(-6)} Leerlo en voz alta ::mira +novela`,
    `(B) ${dayFromToday(-3)} Mandar el manuscrito al concurso +novela due:${dayFromToday(0)} note:Tasks/mandar-el-manuscrito.md`,
    `${dayFromToday(-10)} Pagar el arriendo +casa @banco due:${dayFromToday(3)} rec:+1m t:-3d`,
    `(C) ${dayFromToday(-2)} Comprar cuadernos @almacen due:${dayFromToday(9)}`,
    `${dayFromToday(-1)} Llamar a la editorial ::ana @teléfono`,
    `${dayFromToday(-1)} Preparar el taller de cuentos +taller due:${dayFromToday(20)} t:${dayFromToday(14)}`,
    `x ${dayFromToday(-1)} ${dayFromToday(-5)} Ordenar las notas de personajes +novela`,
  ]
  : [
    `(A) ${dayFromToday(-6)} Revise chapter 3 +novel @desk due:${dayFromToday(-1)}`,
    `  ${dayFromToday(-6)} Cut the rain scene +novel`,
    `  ${dayFromToday(-6)} Read it out loud ::mira +novel`,
    `(B) ${dayFromToday(-3)} Send the manuscript to the contest +novel due:${dayFromToday(0)} note:Tasks/send-the-manuscript.md`,
    `${dayFromToday(-10)} Pay rent +home @bank due:${dayFromToday(3)} rec:+1m t:-3d`,
    `(C) ${dayFromToday(-2)} Buy notebooks @store due:${dayFromToday(9)}`,
    `${dayFromToday(-1)} Call the publisher ::ana @phone`,
    `${dayFromToday(-1)} Prepare the short story workshop +workshop due:${dayFromToday(20)} t:${dayFromToday(14)}`,
    `x ${dayFromToday(-1)} ${dayFromToday(-5)} Sort the character notes +novel`,
  ]).join("\n") + "\n";
/** Los archivos de la página de prueba, en memoria (empiezan con el `todo.txt` de ejemplo). */
const memoryFiles = new Map<string, string>([
  [`${base}/Tasks/todo.txt`, exampleTasks],
  // Notas con casillas, para ver las tareas de las notas en la lista.
  [`${base}/${chapter2}`, isSpanish
    ? `# La lluvia\n\n- [ ] Revisar los diálogos de la reina +novela\n  - [ ] Cambiar el final de la escena\n- [x] Buscar un nombre para la cueva\n`
    : `# The rain\n\n- [ ] Revise the queen's dialogue +novel\n  - [ ] Change the end of the scene\n- [x] Find a name for the cave\n`],
  [`${base}/${ideas}`, isSpanish ? `- [ ] Leer sobre hormigas cortadoras due:${dayFromToday(2)}\n` : `- [ ] Read about leafcutter ants due:${dayFromToday(2)}\n`],
]);
const memoryStore: TaskStore = {
  read: async (filePath) => memoryFiles.get(filePath) ?? null,
  write: async (filePath, contents) => void memoryFiles.set(filePath, contents),
  createIfMissing: async (filePath, contents) => !memoryFiles.has(filePath) && Boolean(memoryFiles.set(filePath, contents)),
  findCheckboxes: async (folderPath) =>
    [...memoryFiles].filter(([filePath]) => filePath.startsWith(folderPath) && filePath.endsWith(".md")).flatMap(([filePath, contents]) => checkboxesInText(filePath, contents)),
  toggleCheckboxAt: async (checkbox, done) => {
    const lines = (memoryFiles.get(checkbox.ruta) ?? "").split("\n");
    if (lines[checkbox.numeroDeLinea] !== checkbox.linea) throw new Error("casilla-cambiada");
    lines[checkbox.numeroDeLinea] = checkbox.linea.replace(/\[[ xX]\]/, done ? "[x]" : "[ ]");
    memoryFiles.set(checkbox.ruta, lines.join("\n"));
  },
};

/** La lista de tareas de ejemplo, con sus opciones en memoria. */
function TestTasks() {
  const [options, setOptions] = useState<TaskOptions>(completeOptions({ tareas_de_las_notas: true }));
  useEffect(() => {
    const whatToOpen = urlParams.get("tareas");
    if (!whatToOpen) return;
    setTimeout(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: whatToOpen === "borrador" ? "n" : whatToOpen === "ayuda" ? "?" : whatToOpen })), 150);
  }, []);
  return (
    <TasksView
      tasksFolder={`${base}/Tasks`}
      linksFolder={base}
      placeName={novelChamber}
      newNotesSubfolder="Tasks"
      notesWithCheckboxes={{ folder: base, onlyLooseNotes: false }}
      store={memoryStore}
      options={options}
      changeOptions={(changes) => setOptions((previous) => ({ ...previous, ...changes }))}
      onOpenNote={noop}
      onClose={noop}
      onError={(error) => console.error(error)}
    />
  );
}

/**
 * La barra lateral de ejemplo. La tecla D activa o apaga el modo diario, como al cambiar a una
 * cámara con o sin diario: sirve para ver cómo se pliega y despliega el calendario.
 */
function TestSidebar() {
  const [isDiaryModeOn, setIsDiaryModeOn] = useState(urlParams.has("diario"));
  useEffect(() => {
    const onKeyPress = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "d" && !(event.target instanceof HTMLInputElement)) setIsDiaryModeOn((isActive) => !isActive);
    };
    window.addEventListener("keydown", onKeyPress);
    return () => window.removeEventListener("keydown", onKeyPress);
  }, []);
  return (
    <Sidebar
      chamberFolder={base}
      openChamberName={settings.camara_abierta}
      isChamberEntrance={openTheEntrance}
      isChamberLocked={urlParams.has("bloqueada")}
      anthillChambers={chambers}
      encryptedChambers={[encryptedChamber]}
      onLockChamber={null}
      chamberTree={openTheEntrance ? tree.filter((entry) => !entry.esCarpeta) : tree}
      pinKeys={chamberData.pinned}
      chosenIconsByPin={chamberData.iconos_de_fijados}
      isDiaryModeOn={isDiaryModeOn}
      diaryForWholeAnthill={
        urlParams.has("diariotodo")
          ? { folder: `${anthill}/Daily`, entries: [{ nombre: "2026-11-03.md", ruta: `${anthill}/Daily/2026-11-03.md`, esCarpeta: false, hijos: [] }] }
          : null
      }
      visibleNote={visibleNote}
      openNotePaths={hasTabs ? new Set(notesInTabs.flatMap((openNote) => (openNote.filePath ? [openNote.filePath] : []))) : null}
      visibleNoteHeadings={extractNoteHeadings(text)}
      cursorHeadingIndex={1}
      widthInPixels={240}
      onChangeWidth={noop}
      onOpenNoteFromFile={noop}
      onOpenChapter={noop}
      onOpenDailyNote={noop}
      onJumpToHeading={noop}
      onPin={noop}
      onUnpin={noop}
      onChangePinIcon={noop}
      onOpenChamber={noop}
      onRequestNewChamber={noop}
      onRequestCreate={noop}
      justCreatedFolder={null}
      tasks={{ areOpen: hasTasks, openCount: 7, onPress: noop, hiddenPaths: [`${base}/Tasks`] }}
      onOpenSettings={noop}
    />
  );
}

/** Capítulo de ejemplo para `?texto`, en el idioma de la página. */
const exampleChapter = isSpanish
  ? `# La lluvia

Llovió toda la noche sobre el hormiguero. En la cámara más honda, Mira escribía a la luz de una vela, y cada gota que caía arriba sonaba como un paso.

—¿Otra vez despierta? —preguntó la reina desde el túnel.

—Si no lo escribo ahora, mañana ya no me acuerdo.

## La cueva

La cueva olía a tierra mojada. Antes de dormir, Mira repasó lo que faltaba:

- [x] Sellar la entrada norte
- [x] Subir las semillas al segundo piso
- [ ] Avisar a las obreras del ala este

Afuera, la lluvia seguía **sin prisa**, como si tuviera *toda la noche* por delante.
`
  : `# The rain

It rained all night over the anthill. In the deepest chamber, Mira was writing by candlelight, and every drop that fell above sounded like a footstep.

“Awake again?” the queen asked from the tunnel.

“If I don’t write it now, I won’t remember it tomorrow.”

## The cave

The cave smelled of wet earth. Before going to sleep, Mira went over what was left:

- [x] Seal the north entrance
- [x] Carry the seeds up to the second floor
- [ ] Tell the workers in the east wing

Outside, the rain kept going **in no hurry**, as if it had *the whole night* ahead of it.
`;

/** El editor de verdad (CodeMirror, con las opciones del escritor) mostrando el capítulo de ejemplo. */
function TestEditor() {
  const editorControl = useRef<EditorControl>(null);
  const editorOptions = chamberEditorOptions({}, settings);
  const editorConfiguration = useMemo(
    () => ({ options: editorOptions, writer: createWriterModeConfiguration(editorOptions, isSpanish ? "es" : "en") }),
    [],
  );
  // El cursor al final, en una línea sin marcas: así el título se ve sin su `#`.
  useEffect(() => {
    editorControl.current?.showNote("capitulo-de-ejemplo", exampleChapter);
    editorControl.current?.moveCursorTo(exampleChapter.length);
  }, []);
  return (
    <Editor
      ref={editorControl}
      onChangeText={noop}
      onCursorMove={noop}
      editorConfiguration={editorConfiguration}
      textWidth={null}
      visibleNotePath={null}
      anthillFolder={null}
      onPasteImages={noop}
      isHidden={false}
    />
  );
}

/**
 * Los Ajustes con sus propios ajustes en memoria, así se pueden probar (Apariencia cambia de
 * verdad los colores de la página). Nada se guarda.
 */
function TestSettings() {
  const [testSettings, setTestSettings] = useState(settings);
  const [openAppearance, setOpenAppearance] = useState<Appearance | null>(null);
  useEffect(() => applyAppearance(visibleAppearance(testSettings, openAppearance)), [testSettings, openAppearance]);
  return <SettingsModal settings={testSettings} changeSettings={(changes) => setTestSettings((previous) => ({ ...previous, ...changes }))} anthillChambers={chambers} hiddenChambers={["Adjuntos"]} onHideChamber={noop} onOpenChamber={noop} onChooseAnthill={noop} onRenameChamber={async () => {}} onRequestNewChamber={noop} encryptedChambers={[encryptedChamber]} onRequestEncryption={noop} editorOptions={chamberEditorOptions({}, settings)} changeEditorOptions={noop} chamberDiaryMode={urlParams.has("diario")} changeDiaryMode={noop} chamberTasksMode={hasTasks} changeTasksMode={noop} chamberTaskOptions={completeOptions({ tareas_de_las_notas: true })} changeChamberTaskOptions={noop} anthillTaskOptions={completeOptions(null)} changeAnthillTaskOptions={noop} chamberAppearance={openAppearance} changeChamberAppearance={setOpenAppearance} showError={noop} onClose={noop} initialArea={urlParams.get("ajustes") ?? undefined} />;
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <UiTextsContext.Provider value={textsForLanguage(settings.idioma)}>
    <main className="app">
      <div className="arrastre" style={{ paddingLeft: 240 }}>
        {hasTabs && <Tabs openNotes={notesInTabs} visibleNoteId={visibleNote.id} onShowNote={noop} onCloseNote={noop} />}
      </div>
      <div className="cuerpo">
        <TestSidebar />
        {urlParams.has("bloqueada") ? (
          <UnlockChamber chamberName={novelChamber} onUnlock={async () => {}} />
        ) : urlParams.has("sinnota") ? (
          <NewNoteInvitation chamberName={novelChamber} newNoteShortcut="⌘N" onCreateNewNote={noop} />
        ) : hasTasks ? (
          <TestTasks />
        ) : urlParams.has("texto") ? (
          <TestEditor />
        ) : (
          <div className="editor" />
        )}
      </div>
      <footer className="estado"><span>{chapter2.split("/").pop()}</span><span /></footer>
    </main>
    {urlParams.has("ajustes") && <TestSettings />}
    {urlParams.has("nueva") && <NewChamber anthillFolder={anthill} anthillChambers={chambers} onDigChamber={noop} onClose={noop} />}
    {urlParams.has("nota") && <NewNoteOrFolder whatIsCreated="note" parentFolder={`${base}/${book}`} visiblePlace={`${novelChamber} / ${book}`} onCreate={noop} onClose={noop} />}
    {urlParams.has("carpeta") && <NewNoteOrFolder whatIsCreated="folder" parentFolder={base} visiblePlace={novelChamber} onCreate={noop} onClose={noop} />}
    {urlParams.has("cifrar") && (
      <EncryptChamber whatIsDone="encrypt" chamberName="Contraseñas" onConfirm={async () => {}} onClose={noop} />
    )}
    {urlParams.has("iconos") && <ChoosePinIcon x={120} y={90} currentIcon="drama" onChooseIcon={noop} onClose={noop} />}
  </UiTextsContext.Provider>,
);

// Simula pasar el mouse por el primer fijado, para ver su globo.
if (urlParams.has("globo")) {
  setTimeout(() => document.querySelectorAll(".fijado")[2]?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })), 100);
}

// En las capturas sin ventana la animación de los menús no avanza: se apaga para verlos enteros.
if (urlParams.has("menu") || urlParams.has("camaras")) {
  document.head.insertAdjacentHTML("beforeend", "<style>.menu-contextual { animation: none; }</style>");
}

// Abre el clic derecho de la última nota del árbol, para ver el menú.
if (urlParams.has("menu")) {
  setTimeout(() => {
    const folderRow = [...document.querySelectorAll<HTMLElement>(".barra-nota")].pop();
    const rect = folderRow?.getBoundingClientRect();
    folderRow?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: (rect?.left ?? 0) + 40, clientY: (rect?.top ?? 0) + 10 }));
  }, 100);
}

// Despliega el selector de cámaras, para ver la lista.
if (urlParams.has("camaras")) {
  setTimeout(() => document.querySelector<HTMLElement>(".selector-de-camara")?.click(), 100);
}

// Para la captura de los Ajustes del sitio: sin la ventana de atrás ni el fondo oscuro, sin la
// cabecera, las áreas, el título ni el idioma (solo el hormiguero y las cámaras), y con el panel a
// todo su alto (sin scroll), así se ven todas las cámaras.
if (urlParams.has("captura")) {
  document.head.insertAdjacentHTML(
    "beforeend",
    `<style>
      body { background: transparent; }
      body > #root > main { display: none; }
      .modal-fondo { position: static; padding: 0; background: none; display: block; }
      .modal { box-shadow: none; }
      .ajustes { width: 540px; height: auto; max-height: none; }
      .ajustes-cabecera, .ajustes-areas, .ajustes-panel > h1, .ajustes-panel > .ajuste:first-of-type { display: none; }
      .ajustes-panel > .ajuste:nth-of-type(4) { display: none; }
      .ajustes-panel { overflow: visible; padding-top: 22px; }
    </style>`,
  );
}

// Área «Editor» de los Ajustes: lo que es de cada cámara. Arriba, el título y un buscador. Debajo,
// la cámara que se configura dibujada como una cámara del hormiguero (un hueco cavado en la
// tierra, como en el sitio: `HuecoCavado`), con todo lo suyo adentro, para que se entienda que lo
// que se cambia ahí es de esa cámara: su nombre (empieza en la abierta; se puede elegir otra sin
// abrirla, ver `useOpcionesDeLaCamaraElegida`), los presets como chips («Empezar como») y las
// opciones en pestañas (Diario, Tareas, Escritura, Página, Markdown, Código), cada una con cuántas tiene
// activas. Cada opción es una fila con su nombre, una línea de ayuda o un ejemplo (lo que se
// escribe → cómo queda) y un interruptor. El buscador filtra entre todas las pestañas a la vez.
// Fuera de la cámara, aparte, lo que es de este computador: el ancho del texto (`TextWidth.tsx`)
// y las notas en pestañas (`Ajustes.notas_en_pestanas`, ver `notasAbiertas/Pestanas.tsx`).

import { useState, type ReactNode } from "react";
import imagenDeLaTierra from "../../website/src/assets/tierra.svg";
import { EDITOR_PRESETS, matchingPreset, type Settings, type EditorOptions, type PresetDelEditor } from "../settings";
import { DIARY_FOLDER_NAME } from "../diary";
import { chamberDisplayName } from "../anthill/anthill";
import { DugHollow } from "../DugHollow";
import { Icon } from "../Icon";
import { validLanguage, useUiText } from "../language";
import { MenuContextual } from "../ContextMenu";
import { TextWidth } from "./TextWidth";
import { ES_MAC, shortcutText } from "../shortcuts";
import { useChosenChamberOptions, type ChamberOptions } from "./useChosenChamberOptions";
import type { TaskOptions } from "../tasks/taskOptions";

const PRESETS: PresetDelEditor[] = ["escritor", "programador", "simple"];
const TABS = ["diario", "tareas", "escritura", "pagina", "markdown", "codigo"] as const;
type Tab = (typeof TABS)[number];

/** Opciones del editor que se prenden o apagan (todas menos el estilo de comillas). */
type ToggleOption = Exclude<keyof EditorOptions, "estilo_de_comillas">;

/** Una fila del panel: su opción, en qué pestaña va, su nombre y su ayuda o su ejemplo. */
interface OptionRow {
  option: ToggleOption;
  tab: Exclude<Tab, "diario" | "tareas">;
  name: string;
  help?: string;
  /** Lo que se escribe y cómo queda. */
  example?: [string, string];
}

/** Para buscar sin que importen mayúsculas ni tildes («codigo» encuentra «Código»). */
const searchable = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

interface Props {
  settings: Settings;
  changeSettings(changes: Partial<Settings>): void;
  /** Cámaras del hormiguero que se pueden elegir. */
  anthillChambers: string[];
  encryptedChambers: string[];
  /** Lo de la cámara abierta, que maneja App (sus datos de `.ant/` en memoria). */
  ofOpenChamber: ChamberOptions;
  /** Las opciones de la lista de tareas de todo el hormiguero (`.ant/hormiguero.json`). */
  anthillTasks: { options: TaskOptions; change(cambios: Partial<TaskOptions>): void };
  showError(error: unknown): void;
}

export function PanelEditor({ settings: ajustes, changeSettings: cambiarAjustes, anthillChambers: camarasDelHormiguero, encryptedChambers: camarasCifradas, ofOpenChamber: deLaCamaraAbierta, anthillTasks: tareasDelHormiguero, showError: mostrarError }: Props) {
  const uiText = useUiText();
  const [camaraElegida, setChosenChamber] = useState(ajustes.camara_abierta);
  const [chosenTab, setChosenTab] = useState<Tab>("escritura");
  const [query, setQuery] = useState("");
  const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null);

  const hasChamber = camaraElegida !== null && Boolean(ajustes.hormiguero);
  const { editorOptions: opcionesDelEditor, changeEditorOptions: cambiarOpcionesDelEditor, diaryMode: modoDiario, changeDiaryMode: cambiarModoDiario, tasksMode: modoTareas, changeTasksMode: cambiarModoTareas, taskOptionsState: opcionesDeTareas, changeTaskOptionsOf: cambiarOpcionesDeTareas } = useChosenChamberOptions({
    settings: ajustes,
    changeSettings: cambiarAjustes,
    chosenChamber: camaraElegida,
    ofOpenChamber: deLaCamaraAbierta,
    showError: mostrarError,
  });
  const displayName = (chamberName: string) => chamberDisplayName(chamberName, uiText.entry);
  const isTheOpenOne = camaraElegida === ajustes.camara_abierta;
  const chosenPreset = matchingPreset(opcionesDelEditor);
  const usesLatinQuotes =
    opcionesDelEditor.estilo_de_comillas === "latinas" ||
    (opcionesDelEditor.estilo_de_comillas === "auto" && validLanguage(ajustes.idioma) === "es");

  const rows: OptionRow[] = [
    { option: "comillas_tipograficas", tab: "escritura", name: uiText.quotes, example: ['"hola"', usesLatinQuotes ? "«hola»" : "“hola”"] },
    { option: "rayas_de_dialogo", tab: "escritura", name: uiText.dashes, example: ["--", "—"] },
    { option: "puntos_suspensivos", tab: "escritura", name: uiText.dots, example: ["...", "…"] },
    { option: "comillas_angulares", tab: "escritura", name: uiText.guillemets, example: ["<< >>", "« »"] },
    { option: "flechas", tab: "escritura", name: uiText.arrows, example: ["-> <-", "→ ←"] },
    { option: "letra_de_libro", tab: "pagina", name: uiText.bookFont, help: uiText.bookFontHelp },
    { option: "corrector_ortografico", tab: "pagina", name: uiText.corrector, help: uiText.spellCheckHelp },
    { option: "titulos_sin_almohadillas", tab: "markdown", name: uiText.headingsWithoutHashes, example: [`## ${uiText.exampleHeading}`, uiText.exampleHeading] },
    { option: "enfasis_sin_marcas", tab: "markdown", name: uiText.emphasisWithoutMarks, example: [`**${uiText.exampleBold}**`, uiText.exampleBold] },
    { option: "codigo_en_linea_sin_marcas", tab: "markdown", name: uiText.inlineCodeWithoutMarks, example: [`\`${uiText.exampleCode}\``, uiText.exampleCode] },
    { option: "enlaces_solo_texto", tab: "markdown", name: uiText.linksAsText, example: ["[Ant](https://…)", "Ant"] },
    { option: "citas_con_linea", tab: "markdown", name: uiText.quotesWithLine, example: [`> ${uiText.exampleQuote}`, `▏${uiText.exampleQuote}`] },
    { option: "vinetas_en_listas", tab: "markdown", name: uiText.bulletsInLists, example: [`- ${uiText.exampleBullet}`, `• ${uiText.exampleBullet}`] },
    { option: "casillas_en_tareas", tab: "markdown", name: uiText.checkboxesInTasks, example: [`- [ ] ${uiText.exampleTask}`, `☐ ${uiText.exampleTask}`] },
    { option: "separadores_como_linea", tab: "markdown", name: uiText.separatorsAsLine, example: ["---", "────"] },
    { option: "mostrar_imagenes", tab: "markdown", name: uiText.showImages, help: uiText.showImagesHelp },
    { option: "cerrar_bloques_de_codigo", tab: "codigo", name: uiText.closeBlocks, help: uiText.closeBlocksHelp },
    { option: "cerrar_parentesis", tab: "codigo", name: uiText.closeBrackets, help: uiText.closeBracketsHelp },
    { option: "marcar_el_par", tab: "codigo", name: uiText.matchBrackets, help: uiText.matchBracketsHelp },
    { option: "fondo_en_bloques_de_codigo", tab: "codigo", name: uiText.blockBackground, help: uiText.blockBackgroundHelp },
  ];

  const normalizedQuery = searchable(query.trim());
  const hasSearch = normalizedQuery.length > 0;
  const visibleRows = hasSearch
    ? rows.filter((row) => searchable([row.name, row.help ?? "", ...(row.example ?? [])].join(" ")).includes(normalizedQuery))
    : rows.filter((row) => row.tab === chosenTab);
  const isDiaryOn = ajustes.diario_para_todo_el_hormiguero || modoDiario === true;
  // Lo de este computador se ve sin búsqueda, o si se lo busca por su nombre.
  const matchesSearch = (text: string) =>
    !hasSearch || searchable(`${text} ${uiText.onThisComputer}`).includes(normalizedQuery);
  const showsWidth = matchesSearch(uiText.textWidth);
  // Cmd+W (Ctrl+W fuera de macOS) cierra la pestaña visible; es fijo, no está en Ajustes → Atajos.
  const tabsHelp = uiText.notesInTabsHelp(shortcutText("CmdOrCtrl+KeyW", ES_MAC));
  const showsTabs = matchesSearch(`${uiText.notesInTabs} ${tabsHelp}`);
  const showsSomethingLocal = showsWidth || showsTabs;

  /** Abre la lista de cámaras bajo el botón (o la cierra si ya estaba abierta). */
  const toggleMenu = (button: HTMLElement) => {
    if (menuPosition) return setMenuPosition(null);
    const rect = button.getBoundingClientRect();
    setMenuPosition({ x: rect.left, y: rect.bottom + 4 });
  };

  /** Cuántas opciones de una pestaña están activas, como «3/5» (el diario: sí o no). */
  const tabCount = (tab: Tab) => {
    if (tab === "diario") return isDiaryOn ? uiText.si : uiText.no;
    if (tab === "tareas") return ajustes.tareas_para_todo_el_hormiguero || modoTareas ? uiText.si : uiText.no;
    const ofTab = rows.filter((row) => row.tab === tab);
    return `${ofTab.filter((row) => opcionesDelEditor[row.option]).length}/${ofTab.length}`;
  };

  /** Una línea de ayuda arriba de algunas pestañas. */
  const tabHelp: Partial<Record<Tab, string>> = {
    escritura: uiText.typographyHelp,
    markdown: uiText.markdownViewHelp,
  };

  if (!hasChamber) {
    return (
      <>
        <h1>{uiText.areas.editor}</h1>
        <p className="ajuste-ayuda">{uiText.noChamberForEditor}</p>
      </>
    );
  }

  return (
    <div className="editor-ajustes">
      <div className="editor-cabecera">
        <h1>{uiText.areas.editor}</h1>
        <label className="editor-buscador">
          <Icon iconName="search" sizeInPixels={14} />
          <input
            type="search"
            placeholder={uiText.searchOption}
            aria-label={uiText.searchOption}
            value={query}
            onChange={(evento) => setQuery(evento.target.value)}
          />
        </label>
      </div>

      <p className="ajuste-ayuda editor-ayuda">{uiText.editorPerChamberHelp}</p>

      {/* La cámara: un hueco cavado en la tierra con todo lo que es suyo adentro. */}
      <div className="editor-tierra" style={{ backgroundImage: `url(${imagenDeLaTierra})` }}>
        <DugHollow shape="sala" className="editor-sala">
          <div className="editor-camara">
            <button
              type="button"
              className="editor-camara-boton"
              aria-haspopup="listbox"
              aria-expanded={Boolean(menuPosition)}
              aria-label={uiText.chooseEditorChamber}
              // Sin esto, el mousedown cerraría la lista abierta y el clic la volvería a abrir.
              onMouseDown={(evento) => evento.stopPropagation()}
              onClick={(evento) => toggleMenu(evento.currentTarget)}
            >
              <span className="editor-camara-nombre">
                <small>{uiText.configuringChamber}</small>
                <b>
                  {camarasCifradas.includes(camaraElegida) && <Icon iconName="lock" sizeInPixels={15} />}
                  {displayName(camaraElegida)}
                </b>
              </span>
              {isTheOpenOne && <span className="editor-etiqueta">{uiText.openNow}</span>}
              <span className="editor-camara-cambiar">
                {uiText.switchChamber}
                <Icon iconName="chevrons-up-down" sizeInPixels={14} />
              </span>
            </button>
            <p className="ajuste-ayuda">{isTheOpenOne ? uiText.openChamberHelp : uiText.otherChamberHelp(displayName(camaraElegida))}</p>
            {menuPosition && (
              <MenuContextual
                x={menuPosition.x}
                y={menuPosition.y}
                onClose={() => setMenuPosition(null)}
                options={camarasDelHormiguero.map((chamberName) => ({
                  text: chamberName === ajustes.camara_abierta ? `${displayName(chamberName)} · ${uiText.openNow}` : displayName(chamberName),
                  isChecked: chamberName === camaraElegida,
                  icon: camarasCifradas.includes(chamberName) ? "lock" : undefined,
                  onChoose: () => setChosenChamber(chamberName),
                }))}
              />
            )}
          </div>

          <div className="editor-presets" title={uiText.editorPresetsHelp}>
            <span>{uiText.startAs}</span>
            {PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`editor-chip${preset === chosenPreset ? " elegido" : ""}`}
                aria-pressed={preset === chosenPreset}
                title={uiText.presets[preset].ayuda}
                // El estilo de comillas elegido se conserva: el preset no lo cambia.
                onClick={() => cambiarOpcionesDelEditor({ ...EDITOR_PRESETS[preset], estilo_de_comillas: opcionesDelEditor.estilo_de_comillas })}
              >
                {uiText.presets[preset].titulo}
              </button>
            ))}
            {!chosenPreset && <span className="editor-personalizado">· {uiText.custom}</span>}
          </div>

          {hasSearch ? (
            <div className="editor-resumen-de-busqueda">{uiText.optionsFound(visibleRows.length)}</div>
          ) : (
            <div className="editor-pestanas" role="tablist" aria-label={uiText.optionGroups}>
              {TABS.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={tab === chosenTab}
                  className={`editor-pestana${tab === chosenTab ? " elegida" : ""}`}
                  onClick={() => setChosenTab(tab)}
                >
                  {uiText.editorTabs[tab]}
                  <span className="editor-cuenta">{tabCount(tab)}</span>
                </button>
              ))}
            </div>
          )}

          <div className="editor-contenido">
            {!hasSearch && tabHelp[chosenTab] && <p className="ajuste-ayuda">{tabHelp[chosenTab]}</p>}

            {!hasSearch && chosenTab === "diario" && (
              <DiaryTab
                settings={ajustes}
                changeSettings={cambiarAjustes}
                chamberName={displayName(camaraElegida)}
                diaryMode={modoDiario}
                changeDiaryMode={cambiarModoDiario}
              />
            )}

            {!hasSearch && chosenTab === "tareas" && (
              <TasksTab
                settings={ajustes}
                changeSettings={cambiarAjustes}
                chamberName={displayName(camaraElegida)}
                tasksMode={modoTareas}
                changeTasksMode={cambiarModoTareas}
                listOptions={ajustes.tareas_para_todo_el_hormiguero ? tareasDelHormiguero.options : opcionesDeTareas}
                changeListOptions={ajustes.tareas_para_todo_el_hormiguero ? tareasDelHormiguero.change : cambiarOpcionesDeTareas}
              />
            )}

            {visibleRows.length > 0 && (
              <div className="editor-lista">
                {visibleRows.map((row) => (
                  <div key={row.option} className="editor-fila">
                    <div className="editor-fila-texto">
                      <span>
                        {row.name}
                        {hasSearch && <span className="editor-fila-grupo">{uiText.editorTabs[row.tab]}</span>}
                      </span>
                      {row.help && <small>{row.help}</small>}
                    </div>
                    {row.option === "comillas_tipograficas" && opcionesDelEditor.comillas_tipograficas && (
                      <select
                        className="ajuste-select"
                        aria-label={uiText.quotes}
                        value={opcionesDelEditor.estilo_de_comillas}
                        onChange={(evento) => cambiarOpcionesDelEditor({ estilo_de_comillas: evento.target.value as EditorOptions["estilo_de_comillas"] })}
                      >
                        {(["auto", "curvas", "latinas"] as const).map((quoteStyleOf) => (
                          <option key={quoteStyleOf} value={quoteStyleOf}>{uiText.quoteStyle[quoteStyleOf]}</option>
                        ))}
                      </select>
                    )}
                    {row.example && <code className="editor-ejemplo">{row.example[0]} → {row.example[1]}</code>}
                    <Interruptor
                      isActive={opcionesDelEditor[row.option]}
                      name={row.name}
                      onChange={(isActive) => cambiarOpcionesDelEditor({ [row.option]: isActive })}
                    />
                  </div>
                ))}
              </div>
            )}

            {hasSearch && visibleRows.length === 0 && !showsSomethingLocal && <p className="editor-sin-resultados">{uiText.noOption(query.trim())}</p>}
          </div>
        </DugHollow>
      </div>

      {/* Fuera de la cámara: lo que es de este computador y vale para todas. */}
      {showsSomethingLocal && (
        <section className="editor-local" aria-label={uiText.onThisComputer}>
          <div className="editor-local-titulo">
            <Icon iconName="monitor" sizeInPixels={14} />
            {uiText.onThisComputer}
            <small>{uiText.textWidthLocal}</small>
          </div>
          {showsWidth && (
            <TextWidth textWidth={ajustes.ancho_del_texto} changeTextWidth={(newWidth) => cambiarAjustes({ ancho_del_texto: newWidth })} />
          )}
          {showsTabs && (
            <div className="editor-fila editor-notas-en-pestanas">
              <div className="editor-fila-texto">
                <span>{uiText.notesInTabs}</span>
                <small>{tabsHelp}</small>
              </div>
              <Interruptor
                isActive={ajustes.notas_en_pestanas}
                name={uiText.notesInTabs}
                onChange={(isActive) => cambiarAjustes({ notas_en_pestanas: isActive })}
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/**
 * Pestaña «Diario»: uno por cámara o uno para todo el hormiguero (dos tarjetas que se eligen) y,
 * con uno por cámara, el interruptor de la cámara elegida (la «Entrada» no puede tener).
 */
function DiaryTab({ settings: settings, changeSettings: changeSettings, chamberName: chamberName, diaryMode: diaryMode, changeDiaryMode: changeDiaryMode }: {
  settings: Settings;
  changeSettings(changes: Partial<Settings>): void;
  chamberName: string;
  diaryMode: boolean | null;
  changeDiaryMode(isActive: boolean): void;
}) {
  const uiText = useUiText();
  const isDiaryShared = settings.diario_para_todo_el_hormiguero;
  const scopes: { paraTodo: boolean; name: string; help: string }[] = [
    { paraTodo: false, name: uiText.diaryPerChamber, help: uiText.diaryPerChamberHelp },
    { paraTodo: true, name: uiText.diaryForAll, help: uiText.diaryForAllShort },
  ];
  let lowerRow: ReactNode;
  if (isDiaryShared) {
    lowerRow = (
      <div className="editor-fila">
        <Icon iconName="calendar" sizeInPixels={18} />
        <small className="editor-fila-texto">{uiText.diaryForAllHelp(<code>{DIARY_FOLDER_NAME}</code>)}</small>
      </div>
    );
  } else if (diaryMode === null) {
    lowerRow = <div className="editor-fila"><small className="editor-fila-texto">{uiText.entranceWithoutDiary}</small></div>;
  } else {
    lowerRow = (
      <div className="editor-fila">
        <div className="editor-fila-texto">
          <span>{uiText.diaryInChamber(chamberName)}</span>
          <small>
            {uiText.diaryHelp(<code>{DIARY_FOLDER_NAME}/2026-11-20.md</code>, <code>{DIARY_FOLDER_NAME}</code>)}
          </small>
        </div>
        <Interruptor isActive={diaryMode} name={uiText.diaryInChamber(chamberName)} onChange={changeDiaryMode} />
      </div>
    );
  }
  return (
    <>
      <div className="editor-alcances" role="radiogroup" aria-label={uiText.diary}>
        {scopes.map((scope) => (
          <button
            key={String(scope.paraTodo)}
            type="button"
            role="radio"
            aria-checked={scope.paraTodo === isDiaryShared}
            className={`editor-alcance${scope.paraTodo === isDiaryShared ? " elegido" : ""}`}
            onClick={() => changeSettings({ diario_para_todo_el_hormiguero: scope.paraTodo })}
          >
            <b>{scope.name}</b>
            <small>{scope.help}</small>
          </button>
        ))}
      </div>
      <div className="editor-lista">{lowerRow}</div>
    </>
  );
}

/**
 * Pestaña «Tareas»: una lista por cámara o una para todo el hormiguero (dos tarjetas que se
 * eligen, como en el diario); con una por cámara, el interruptor de la cámara elegida (la
 * «Entrada» no puede tener); y, si hay lista, si suma las casillas (`- [ ]`) de las notas.
 */
function TasksTab(props: {
  settings: Settings;
  changeSettings(changes: Partial<Settings>): void;
  chamberName: string;
  tasksMode: boolean | null;
  changeTasksMode(isActive: boolean): void;
  listOptions: TaskOptions;
  changeListOptions(cambios: Partial<TaskOptions>): void;
}) {
  const uiText = useUiText();
  const sonParaTodo = props.settings.tareas_para_todo_el_hormiguero;
  const scopes: { paraTodo: boolean; name: string; help: string }[] = [
    { paraTodo: false, name: uiText.tasksPerChamber, help: uiText.tasksPerChamberHelp },
    { paraTodo: true, name: uiText.tasksForAll, help: uiText.tasksForAllShort },
  ];
  const hasList = sonParaTodo || props.tasksMode === true;
  let scopeRow: ReactNode;
  if (sonParaTodo) {
    scopeRow = (
      <div className="editor-fila">
        <Icon iconName="list-todo" sizeInPixels={18} />
        <small className="editor-fila-texto">{uiText.tasksForAllHelp(<code>Queen's chamber/Tasks/todo.txt</code>, <b>Tuxedo Task</b>)}</small>
      </div>
    );
  } else if (props.tasksMode === null) {
    scopeRow = <div className="editor-fila"><small className="editor-fila-texto">{uiText.entranceWithoutTasks}</small></div>;
  } else {
    scopeRow = (
      <div className="editor-fila">
        <div className="editor-fila-texto">
          <span>{uiText.tasksInChamber(props.chamberName)}</span>
          <small>{uiText.tasksHelp(<code>Tasks/todo.txt</code>, <b>Tuxedo Task</b>)}</small>
        </div>
        <Interruptor isActive={props.tasksMode} name={uiText.tasksInChamber(props.chamberName)} onChange={props.changeTasksMode} />
      </div>
    );
  }
  return (
    <>
      <div className="editor-alcances" role="radiogroup" aria-label={uiText.tasks.title}>
        {scopes.map((scope) => (
          <button
            key={String(scope.paraTodo)}
            type="button"
            role="radio"
            aria-checked={scope.paraTodo === sonParaTodo}
            className={`editor-alcance${scope.paraTodo === sonParaTodo ? " elegido" : ""}`}
            onClick={() => props.changeSettings({ tareas_para_todo_el_hormiguero: scope.paraTodo })}
          >
            <b>{scope.name}</b>
            <small>{scope.help}</small>
          </button>
        ))}
      </div>
      <div className="editor-lista">
        {scopeRow}
        {hasList && (
          <div className="editor-fila">
            <div className="editor-fila-texto">
              <span>{uiText.tasks.noteTasks}</span>
              <small>{uiText.tasks.noteTasksHelp}</small>
            </div>
            <code className="editor-ejemplo">- [ ] {uiText.exampleTask}</code>
            <Interruptor
              isActive={props.listOptions.tareas_de_las_notas}
              name={uiText.tasks.noteTasks}
              onChange={(isActive) => props.changeListOptions({ tareas_de_las_notas: isActive })}
            />
          </div>
        )}
      </div>
    </>
  );
}

/** Interruptor de una opción: un botón con `role="switch"`, que se lee y se maneja con el teclado. */
function Interruptor({ isActive: isActive, name: nombre, onChange: onChange }: { isActive: boolean; name: string; onChange(estaActivo: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isActive}
      aria-label={nombre}
      className={`interruptor${isActive ? " activo" : ""}`}
      onClick={() => onChange(!isActive)}
    >
      <span className="interruptor-perilla" />
    </button>
  );
}

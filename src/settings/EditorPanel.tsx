// «Editor» area of Settings: what belongs to each chamber. At the top, the title and a search box.
// Below, the chamber being configured drawn as a chamber of the anthill (a hollow dug in the soil,
// as on the website: `DugHollow`), with everything of its own inside, so it's clear that what's
// changed there belongs to that chamber: its name (it starts on the open one; another can be
// chosen without opening it, see `useChosenChamberOptions`), the presets as chips («Start as»)
// and the options in tabs (Diary, Tasks, Writing, Page, Markdown, Code), each with how many are
// on. Each option is a row with its name, a help line or an example (what's typed → how it ends
// up) and a switch. The search filters across all tabs at once.
// Outside the chamber, separately, what belongs to this computer: the text width (`TextWidth.tsx`)
// and notes in tabs (`Settings.notas_en_pestanas`, see `openNotes/Tabs.tsx`).

import { useState, type ReactNode } from "react";
import imagenDeLaTierra from "../../website/src/assets/soil.svg";
import { EDITOR_PRESETS, matchingPreset, type Settings, type EditorOptions, type EditorPreset } from "../settings";
import { DIARY_FOLDER_NAME } from "../diary";
import { chamberDisplayName } from "../anthill/anthill";
import { DugHollow } from "../DugHollow";
import { Icon } from "../Icon";
import { validLanguage, useUiText } from "../language";
import { ContextMenu } from "../ContextMenu";
import { TextWidth } from "./TextWidth";
import { IS_MAC, shortcutText } from "../shortcuts";
import { useChosenChamberOptions, type ChamberOptions } from "./useChosenChamberOptions";
import { getTaskListScope, getTaskListScopeChanges, type TaskListScope, type TaskOptions } from "../tasks/taskOptions";

const PRESETS: EditorPreset[] = ["writer", "programmer", "simple"];
const TABS = ["diary", "tasks", "writing", "page", "markdown", "code"] as const;
type Tab = (typeof TABS)[number];

/** Editor options that are turned on or off (all but the quote style). */
type ToggleOption = Exclude<keyof EditorOptions, "estilo_de_comillas">;

/** A row of the panel: its option, which tab it goes in, its name and its help or example. */
interface OptionRow {
  option: ToggleOption;
  tab: Exclude<Tab, "diary" | "tasks">;
  name: string;
  help?: string;
  /** What's typed and how it ends up. */
  example?: [string, string];
}

/** To search ignoring case and accents («codigo» finds «Código»). */
const searchable = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

interface Props {
  settings: Settings;
  changeSettings(changes: Partial<Settings>): void;
  /** The anthill's chambers that can be chosen. */
  anthillChambers: string[];
  encryptedChambers: string[];
  /** What belongs to the open chamber, handled by App (its `.ant/` data in memory). */
  ofOpenChamber: ChamberOptions;
  /** The options of the whole anthill's task list (`.ant/hormiguero.json`). */
  anthillTasks: { options: TaskOptions; change(changes: Partial<TaskOptions>): void };
  showError(error: unknown): void;
}

export function PanelEditor({ settings, changeSettings, anthillChambers, encryptedChambers, ofOpenChamber, anthillTasks, showError }: Props) {
  const uiText = useUiText();
  const [chosenChamber, setChosenChamber] = useState(settings.camara_abierta);
  const [chosenTab, setChosenTab] = useState<Tab>("writing");
  const [query, setQuery] = useState("");
  const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null);

  const hasChamber = chosenChamber !== null && Boolean(settings.hormiguero);
  const taskListScope = getTaskListScope(settings);
  const { editorOptions, changeEditorOptions, diaryMode, changeDiaryMode, tasksMode, changeTasksMode, taskOptions, changeTaskOptions } = useChosenChamberOptions({
    settings,
    changeSettings,
    chosenChamber,
    ofOpenChamber,
    showError,
  });
  const displayName = (chamberName: string) => chamberDisplayName(chamberName, uiText.entry);
  const isTheOpenOne = chosenChamber === settings.camara_abierta;
  const chosenPreset = matchingPreset(editorOptions);
  const usesLatinQuotes =
    editorOptions.estilo_de_comillas === "latinas" ||
    (editorOptions.estilo_de_comillas === "auto" && validLanguage(settings.idioma) === "es");

  const rows: OptionRow[] = [
    { option: "comillas_tipograficas", tab: "writing", name: uiText.quotes, example: ['"hola"', usesLatinQuotes ? "«hola»" : "“hola”"] },
    { option: "rayas_de_dialogo", tab: "writing", name: uiText.dashes, example: ["--", "—"] },
    { option: "puntos_suspensivos", tab: "writing", name: uiText.dots, example: ["...", "…"] },
    { option: "comillas_angulares", tab: "writing", name: uiText.guillemets, example: ["<< >>", "« »"] },
    { option: "flechas", tab: "writing", name: uiText.arrows, example: ["-> <-", "→ ←"] },
    { option: "letra_de_libro", tab: "page", name: uiText.bookFont, help: uiText.bookFontHelp },
    { option: "corrector_ortografico", tab: "page", name: uiText.spellcheck, help: uiText.spellCheckHelp },
    { option: "titulos_sin_almohadillas", tab: "markdown", name: uiText.headingsWithoutHashes, example: [`## ${uiText.exampleHeading}`, uiText.exampleHeading] },
    { option: "enfasis_sin_marcas", tab: "markdown", name: uiText.emphasisWithoutMarks, example: [`**${uiText.exampleBold}**`, uiText.exampleBold] },
    { option: "codigo_en_linea_sin_marcas", tab: "markdown", name: uiText.inlineCodeWithoutMarks, example: [`\`${uiText.exampleCode}\``, uiText.exampleCode] },
    { option: "enlaces_solo_texto", tab: "markdown", name: uiText.linksAsText, example: ["[Ant](https://…)", "Ant"] },
    { option: "citas_con_linea", tab: "markdown", name: uiText.quotesWithLine, example: [`> ${uiText.exampleQuote}`, `▏${uiText.exampleQuote}`] },
    { option: "vinetas_en_listas", tab: "markdown", name: uiText.bulletsInLists, example: [`- ${uiText.exampleBullet}`, `• ${uiText.exampleBullet}`] },
    { option: "casillas_en_tareas", tab: "markdown", name: uiText.checkboxesInTasks, example: [`- [ ] ${uiText.exampleTask}`, `☐ ${uiText.exampleTask}`] },
    { option: "separadores_como_linea", tab: "markdown", name: uiText.separatorsAsLine, example: ["---", "────"] },
    { option: "mostrar_imagenes", tab: "markdown", name: uiText.showImages, help: uiText.showImagesHelp },
    { option: "cerrar_bloques_de_codigo", tab: "code", name: uiText.closeBlocks, help: uiText.closeBlocksHelp },
    { option: "cerrar_parentesis", tab: "code", name: uiText.closeBrackets, help: uiText.closeBracketsHelp },
    { option: "marcar_el_par", tab: "code", name: uiText.matchBrackets, help: uiText.matchBracketsHelp },
    { option: "fondo_en_bloques_de_codigo", tab: "code", name: uiText.blockBackground, help: uiText.blockBackgroundHelp },
  ];

  const normalizedQuery = searchable(query.trim());
  const hasSearch = normalizedQuery.length > 0;
  const visibleRows = hasSearch
    ? rows.filter((row) => searchable([row.name, row.help ?? "", ...(row.example ?? [])].join(" ")).includes(normalizedQuery))
    : rows.filter((row) => row.tab === chosenTab);
  const isDiaryOn = settings.diario_para_todo_el_hormiguero || diaryMode === true;
  // What belongs to this computer shows without a search, or if it's searched by its name.
  const matchesSearch = (text: string) =>
    !hasSearch || searchable(`${text} ${uiText.onThisComputer}`).includes(normalizedQuery);
  const showsWidth = matchesSearch(uiText.textWidth);
  // Cmd+W (Ctrl+W outside macOS) closes the visible tab; it's fixed, not in Settings → Shortcuts.
  const tabsHelp = uiText.notesInTabsHelp(shortcutText("CmdOrCtrl+KeyW", IS_MAC));
  const showsTabs = matchesSearch(`${uiText.notesInTabs} ${tabsHelp}`);
  const showsSomethingLocal = showsWidth || showsTabs;

  /** Opens the list of chambers under the button (or closes it if it was open). */
  const toggleMenu = (button: HTMLElement) => {
    if (menuPosition) return setMenuPosition(null);
    const rect = button.getBoundingClientRect();
    setMenuPosition({ x: rect.left, y: rect.bottom + 4 });
  };

  /** How many options of a tab are on, like «3/5» (the diary: yes or no). */
  const tabCount = (tab: Tab) => {
    if (tab === "diary") return isDiaryOn ? uiText.si : uiText.no;
    if (tab === "tasks") return taskListScope === "anthill" || (taskListScope === "chamber" && tasksMode) ? uiText.si : uiText.no;
    const ofTab = rows.filter((row) => row.tab === tab);
    return `${ofTab.filter((row) => editorOptions[row.option]).length}/${ofTab.length}`;
  };

  /** A help line above some tabs. */
  const tabHelp: Partial<Record<Tab, string>> = {
    writing: uiText.typographyHelp,
    markdown: uiText.markdownViewHelp,
  };

  if (!hasChamber) {
    return (
      <>
        <h1>{uiText.areas.editor}</h1>
        <p className="setting-help">{uiText.noChamberForEditor}</p>
      </>
    );
  }

  return (
    <div className="editor-settings">
      <div className="editor-header">
        <h1>{uiText.areas.editor}</h1>
        <label className="editor-search">
          <Icon iconName="search" sizeInPixels={14} />
          <input
            type="search"
            placeholder={uiText.searchOption}
            aria-label={uiText.searchOption}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>

      <p className="setting-help editor-help">{uiText.editorPerChamberHelp}</p>

      {/* The chamber: a hollow dug in the soil with everything of its own inside. */}
      <div className="editor-soil" style={{ backgroundImage: `url(${imagenDeLaTierra})` }}>
        <DugHollow shape="room" className="editor-room">
          <div className="editor-chamber">
            <button
              type="button"
              className="editor-chamber-button"
              aria-haspopup="listbox"
              aria-expanded={Boolean(menuPosition)}
              aria-label={uiText.chooseEditorChamber}
              // Without this, mousedown would close the open list and the click would open it again.
              onMouseDown={(event) => event.stopPropagation()}
              onClick={(event) => toggleMenu(event.currentTarget)}
            >
              <span className="editor-chamber-name">
                <small>{uiText.configuringChamber}</small>
                <b>
                  {encryptedChambers.includes(chosenChamber) && <Icon iconName="lock" sizeInPixels={15} />}
                  {displayName(chosenChamber)}
                </b>
              </span>
              {isTheOpenOne && <span className="editor-label">{uiText.openNow}</span>}
              <span className="editor-chamber-change">
                {uiText.switchChamber}
                <Icon iconName="chevrons-up-down" sizeInPixels={14} />
              </span>
            </button>
            <p className="setting-help">{isTheOpenOne ? uiText.openChamberHelp : uiText.otherChamberHelp(displayName(chosenChamber))}</p>
            {menuPosition && (
              <ContextMenu
                x={menuPosition.x}
                y={menuPosition.y}
                onClose={() => setMenuPosition(null)}
                options={anthillChambers.map((chamberName) => ({
                  text: chamberName === settings.camara_abierta ? `${displayName(chamberName)} · ${uiText.openNow}` : displayName(chamberName),
                  isChecked: chamberName === chosenChamber,
                  icon: encryptedChambers.includes(chamberName) ? "lock" : undefined,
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
                className={`editor-chip${preset === chosenPreset ? " chosen" : ""}`}
                aria-pressed={preset === chosenPreset}
                title={uiText.presets[preset].help}
                // The chosen quote style is kept: the preset doesn't change it.
                onClick={() => changeEditorOptions({ ...EDITOR_PRESETS[preset], estilo_de_comillas: editorOptions.estilo_de_comillas })}
              >
                {uiText.presets[preset].title}
              </button>
            ))}
            {!chosenPreset && <span className="editor-custom">· {uiText.custom}</span>}
          </div>

          {hasSearch ? (
            <div className="editor-search-summary">{uiText.optionsFound(visibleRows.length)}</div>
          ) : (
            <div className="editor-tabs" role="tablist" aria-label={uiText.optionGroups}>
              {TABS.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={tab === chosenTab}
                  className={`editor-tab${tab === chosenTab ? " chosen" : ""}`}
                  onClick={() => setChosenTab(tab)}
                >
                  {uiText.editorTabs[tab]}
                  <span className="editor-count">{tabCount(tab)}</span>
                </button>
              ))}
            </div>
          )}

          <div className="editor-content">
            {!hasSearch && tabHelp[chosenTab] && <p className="setting-help">{tabHelp[chosenTab]}</p>}

            {!hasSearch && chosenTab === "diary" && (
              <DiaryTab
                settings={settings}
                changeSettings={changeSettings}
                chamberName={displayName(chosenChamber)}
                diaryMode={diaryMode}
                changeDiaryMode={changeDiaryMode}
              />
            )}

            {!hasSearch && chosenTab === "tasks" && (
              <TasksTab
                scope={taskListScope}
                changeScope={(scope) => changeSettings(getTaskListScopeChanges(scope))}
                chamberName={displayName(chosenChamber)}
                tasksMode={tasksMode}
                changeTasksMode={changeTasksMode}
                listOptions={taskListScope === "anthill" ? anthillTasks.options : taskOptions}
                changeListOptions={taskListScope === "anthill" ? anthillTasks.change : changeTaskOptions}
              />
            )}

            {visibleRows.length > 0 && (
              <div className="editor-list">
                {visibleRows.map((row) => (
                  <div key={row.option} className="editor-row">
                    <div className="editor-row-text">
                      <span>
                        {row.name}
                        {hasSearch && <span className="editor-row-group">{uiText.editorTabs[row.tab]}</span>}
                      </span>
                      {row.help && <small>{row.help}</small>}
                    </div>
                    {row.option === "comillas_tipograficas" && editorOptions.comillas_tipograficas && (
                      <select
                        className="setting-select"
                        aria-label={uiText.quotes}
                        value={editorOptions.estilo_de_comillas}
                        onChange={(event) => changeEditorOptions({ estilo_de_comillas: event.target.value as EditorOptions["estilo_de_comillas"] })}
                      >
                        {(["auto", "curvas", "latinas"] as const).map((quoteStyleOf) => (
                          <option key={quoteStyleOf} value={quoteStyleOf}>{uiText.quoteStyle[quoteStyleOf]}</option>
                        ))}
                      </select>
                    )}
                    {row.example && <code className="editor-example">{row.example[0]} → {row.example[1]}</code>}
                    <Interruptor
                      isActive={editorOptions[row.option]}
                      name={row.name}
                      onChange={(isActive) => changeEditorOptions({ [row.option]: isActive })}
                    />
                  </div>
                ))}
              </div>
            )}

            {hasSearch && visibleRows.length === 0 && !showsSomethingLocal && <p className="editor-no-results">{uiText.noOption(query.trim())}</p>}
          </div>
        </DugHollow>
      </div>

      {/* Outside the chamber: what belongs to this computer and applies to all. */}
      {showsSomethingLocal && (
        <section className="editor-local" aria-label={uiText.onThisComputer}>
          <div className="editor-local-title">
            <Icon iconName="monitor" sizeInPixels={14} />
            {uiText.onThisComputer}
            <small>{uiText.textWidthLocal}</small>
          </div>
          {showsWidth && (
            <TextWidth textWidth={settings.ancho_del_texto} changeTextWidth={(newWidth) => changeSettings({ ancho_del_texto: newWidth })} />
          )}
          {showsTabs && (
            <div className="editor-row editor-notes-in-tabs">
              <div className="editor-row-text">
                <span>{uiText.notesInTabs}</span>
                <small>{tabsHelp}</small>
              </div>
              <Interruptor
                isActive={settings.notas_en_pestanas}
                name={uiText.notesInTabs}
                onChange={(isActive) => changeSettings({ notas_en_pestanas: isActive })}
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/**
 * «Diary» tab: one per chamber or one for the whole anthill (two cards to choose from) and, with
 * one per chamber, the chosen chamber's switch (the «Entrance» can't have one).
 */
function DiaryTab({ settings, changeSettings, chamberName, diaryMode, changeDiaryMode }: {
  settings: Settings;
  changeSettings(changes: Partial<Settings>): void;
  chamberName: string;
  diaryMode: boolean | null;
  changeDiaryMode(isActive: boolean): void;
}) {
  const uiText = useUiText();
  const isDiaryShared = settings.diario_para_todo_el_hormiguero;
  const scopes: { forWholeAnthill: boolean; name: string; help: string }[] = [
    { forWholeAnthill: false, name: uiText.diaryPerChamber, help: uiText.diaryPerChamberHelp },
    { forWholeAnthill: true, name: uiText.diaryForAll, help: uiText.diaryForAllShort },
  ];
  let lowerRow: ReactNode;
  if (isDiaryShared) {
    lowerRow = (
      <div className="editor-row">
        <Icon iconName="calendar" sizeInPixels={18} />
        <small className="editor-row-text">{uiText.diaryForAllHelp(<code>{DIARY_FOLDER_NAME}</code>)}</small>
      </div>
    );
  } else if (diaryMode === null) {
    lowerRow = <div className="editor-row"><small className="editor-row-text">{uiText.entranceWithoutDiary}</small></div>;
  } else {
    lowerRow = (
      <div className="editor-row">
        <div className="editor-row-text">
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
      <div className="editor-scopes" role="radiogroup" aria-label={uiText.diary}>
        {scopes.map((scope) => (
          <button
            key={String(scope.forWholeAnthill)}
            type="button"
            role="radio"
            aria-checked={scope.forWholeAnthill === isDiaryShared}
            className={`editor-scope${scope.forWholeAnthill === isDiaryShared ? " chosen" : ""}`}
            onClick={() => changeSettings({ diario_para_todo_el_hormiguero: scope.forWholeAnthill })}
          >
            <b>{scope.name}</b>
            <small>{scope.help}</small>
          </button>
        ))}
      </div>
      <div className="editor-list">{lowerRow}</div>
    </>
  );
}

/**
 * «Tasks» tab: off, one list per chamber, or one for the whole anthill. With one per chamber, the
 * chosen chamber has its own switch (except the Entrance). Active lists can include the notes' checkboxes.
 */
function TasksTab(props: {
  scope: TaskListScope;
  changeScope(scope: TaskListScope): void;
  chamberName: string;
  tasksMode: boolean | null;
  changeTasksMode(isActive: boolean): void;
  listOptions: TaskOptions;
  changeListOptions(changes: Partial<TaskOptions>): void;
}) {
  const uiText = useUiText();
  const scopes: { value: TaskListScope; name: string; help: string }[] = [
    { value: "off", name: uiText.tasksOff, help: uiText.tasksOffHelp },
    { value: "chamber", name: uiText.tasksPerChamber, help: uiText.tasksPerChamberHelp },
    { value: "anthill", name: uiText.tasksForAll, help: uiText.tasksForAllShort },
  ];
  const hasList = props.scope === "anthill" || (props.scope === "chamber" && props.tasksMode === true);
  let scopeRow: ReactNode;
  if (props.scope === "off") {
    scopeRow = null;
  } else if (props.scope === "anthill") {
    scopeRow = (
      <div className="editor-row">
        <Icon iconName="list-todo" sizeInPixels={18} />
        <small className="editor-row-text">{uiText.tasksForAllHelp(<code>Queen's chamber/Tasks/todo.txt</code>, <b>Tuxedo Task</b>)}</small>
      </div>
    );
  } else if (props.tasksMode === null) {
    scopeRow = <div className="editor-row"><small className="editor-row-text">{uiText.entranceWithoutTasks}</small></div>;
  } else {
    scopeRow = (
      <div className="editor-row">
        <div className="editor-row-text">
          <span>{uiText.tasksInChamber(props.chamberName)}</span>
          <small>{uiText.tasksHelp(<code>Tasks/todo.txt</code>, <b>Tuxedo Task</b>)}</small>
        </div>
        <Interruptor isActive={props.tasksMode} name={uiText.tasksInChamber(props.chamberName)} onChange={props.changeTasksMode} />
      </div>
    );
  }
  return (
    <>
      <div className="editor-scopes editor-task-scopes" role="radiogroup" aria-label={uiText.tasks.title}>
        {scopes.map((scope) => (
          <button
            key={scope.value}
            type="button"
            role="radio"
            aria-checked={scope.value === props.scope}
            className={`editor-scope${scope.value === props.scope ? " chosen" : ""}`}
            onClick={() => props.changeScope(scope.value)}
          >
            <b>{scope.name}</b>
            <small>{scope.help}</small>
          </button>
        ))}
      </div>
      {props.scope !== "off" && (
        <div className="editor-list">
          {scopeRow}
          {hasList && (
            <div className="editor-row">
              <div className="editor-row-text">
                <span>{uiText.tasks.noteTasks}</span>
                <small>{uiText.tasks.noteTasksHelp}</small>
              </div>
              <code className="editor-example">- [ ] {uiText.exampleTask}</code>
              <Interruptor
                isActive={props.listOptions.tareas_de_las_notas}
                name={uiText.tasks.noteTasks}
                onChange={(isActive) => props.changeListOptions({ tareas_de_las_notas: isActive })}
              />
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** An option's switch: a button with `role="switch"`, readable and usable with the keyboard. */
function Interruptor({ isActive, name, onChange }: { isActive: boolean; name: string; onChange(isNowActive: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isActive}
      aria-label={name}
      className={`switch${isActive ? " active" : ""}`}
      onClick={() => onChange(!isActive)}
    >
      <span className="switch-knob" />
    </button>
  );
}

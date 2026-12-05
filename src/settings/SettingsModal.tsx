// Settings (Ant → Settings… or Cmd+,): a dialog over the main window, not a separate window.
// It's split in two: on the left the list of settings areas and on the right the options of the
// chosen area:
//   General (language, anthill and chambers) · Editor (what belongs to each chamber,
//   `EditorPanel.tsx`) · Appearance (colors, background and typography, of the whole anthill or of
//   each chamber, `AppearancePanel.tsx`) · Shortcuts (keys of each action, in `ShortcutsPanel.tsx`).
// Changes apply and save instantly (`changeSettings`, from App); it closes with Escape, Cmd+W,
// the × or a click outside. The texts come from `language.tsx`, so it switches language as soon
// as another is chosen. To add a new area: add it to `SETTINGS_AREAS` (and its name to `areas` in
// `language.tsx`), create its panel and show it in `SettingsModal`.

import type { TaskOptions } from "../tasks/taskOptions";
import { useEffect, useState } from "react";
import { Settings, EditorOptions } from "../settings";
import type { Appearance } from "../appearance";
import { AppearancePanel } from "./AppearancePanel";
import { PanelEditor } from "./EditorPanel";
import { chooseFolderWithDialog, isEntrance, chamberDisplayName } from "../anthill/anthill";
import { RenameChamber } from "../anthill/RenameChamber";
import { LANGUAGES, Language, validLanguage, useUiText } from "../language";
import { fileName } from "../noteFiles";
import { markAsLeftToRight } from "../folderTree";
import { ShortcutsPanel } from "./ShortcutsPanel";
import { Icon } from "../Icon";
import "./SettingsModal.css";

/** Editor presets, in the order they're offered (their names and help in `language.tsx`). */

/** Maximum widths of the text column offered by the picker, in pixels. */

/** Settings areas shown in the left column (their names are in `language.tsx`). */
const SETTINGS_AREAS = ["general", "editor", "apariencia", "atajos"] as const;
type SettingsArea = (typeof SETTINGS_AREAS)[number];

interface PanelProps {
  settings: Settings;
  changeSettings(changes: Partial<Settings>): void;
}

/**
 * «General» area: interface language, the anthill (it can be changed for another folder) and its
 * chambers, with the open one marked and the encrypted ones with a padlock. From here another
 * chamber is opened, a new one dug and one encrypted (or its encryption removed). Each folder of
 * the anthill is a chamber, even if created outside Ant; one that isn't is hidden with the
 * crossed-out eye (and comes back from «Hidden folders», below). When the anthill changes, the
 * welcome asks to choose one of its chambers.
 */
function PanelGeneral({
  settings,
  changeSettings,
  anthillChambers,
  onRequestNewChamber,
  encryptedChambers,
  onRequestEncryption,
  onOpenChamber,
  onChooseAnthill,
  onRenameChamber,
  hiddenChambers,
  onHideChamber,
}: PanelProps & Pick<Props, "anthillChambers" | "onRequestNewChamber" | "encryptedChambers" | "onRequestEncryption" | "onOpenChamber" | "onChooseAnthill" | "onRenameChamber" | "hiddenChambers" | "onHideChamber">) {
  const uiText = useUiText();
  const anthillFolder = settings.hormiguero;
  const [chamberToRename, setChamberToRename] = useState<string | null>(null);

  /** Chooses another folder as the anthill with the system dialog. */
  const switchAnthill = () =>
    chooseFolderWithDialog(anthillFolder).then(
      (chosenFolder) => chosenFolder && chosenFolder !== anthillFolder && onChooseAnthill(chosenFolder),
      () => {},
    );

  return (
    <>
      <h1>{uiText.areas.general}</h1>
      <div className="setting">
        <div className="setting-title">{uiText.language}</div>
        <p className="setting-help">{uiText.languageHelp}</p>
        <select
          className="setting-select"
          value={validLanguage(settings.idioma)}
          onChange={(event) => changeSettings({ idioma: event.target.value as Language })}
        >
          {LANGUAGES.map((availableLanguage) => (
            <option key={availableLanguage.id} value={availableLanguage.id}>{availableLanguage.name}</option>
          ))}
        </select>
      </div>
      {anthillFolder && (
        <div className="setting">
          <div className="setting-title">{uiText.anthill}</div>
          <p className="setting-help">{uiText.anthillHelp}</p>
          <div className="setting-chamber">
            <div className="setting-chamber-name">
              <b>{fileName(anthillFolder)}</b>
              <code title={anthillFolder}>{markAsLeftToRight(anthillFolder)}</code>
            </div>
            <button onClick={switchAnthill}>{uiText.change}</button>
          </div>
        </div>
      )}
      {anthillFolder && (
        <div className="setting">
          <div className="setting-title">{uiText.chambers}</div>
          <p className="setting-help">{uiText.chambersHelp}</p>
          <div className="setting-chambers">
            {anthillChambers.length === 0 && <p className="setting-help">{uiText.noChambers}</p>}
            {anthillChambers.map((chamberName) => {
              const isOpen = chamberName === settings.camara_abierta;
              const isEncrypted = encryptedChambers.includes(chamberName);
              return (
                <div key={chamberName} className={`setting-chamber${isOpen ? " current" : ""}`}>
                  <div className="setting-chamber-name">
                    <b>{chamberDisplayName(chamberName, uiText.entry)}</b>
                    {isEntrance(chamberName) && <span className="setting-chamber-detail">{uiText.entranceHelp}</span>}
                    {isEncrypted && (
                      <span className="setting-chamber-detail setting-chamber-encrypted">
                        <Icon iconName="lock" sizeInPixels={11} /> {uiText.encrypted}
                      </span>
                    )}
                  </div>
                  {/* The Entrance has no folder of its own: it can't be renamed or encrypted. */}
                  {!isEntrance(chamberName) && (
                    <button
                      className="setting-chamber-secondary setting-chamber-icon"
                      title={uiText.renameChamberTitle(chamberName)}
                      aria-label={uiText.renameChamberTitle(chamberName)}
                      onClick={() => setChamberToRename(chamberName)}
                    >
                      <Icon iconName="pencil" sizeInPixels={14} />
                    </button>
                  )}
                  {!isEntrance(chamberName) && (
                    <button
                      className="setting-chamber-secondary"
                      onClick={() => onRequestEncryption(isEncrypted ? "removeEncryption" : "encrypt", chamberName)}
                    >
                      {isEncrypted ? uiText.removeEncryptionButton : uiText.encryptChamberButton}
                    </button>
                  )}
                  {/* The open one isn't hidden (the app would be left without a chamber); the Entrance isn't a folder. */}
                  {!isEntrance(chamberName) && !isOpen && (
                    <button
                      className="setting-chamber-secondary setting-chamber-icon"
                      title={uiText.hideChamberTitle(chamberName)}
                      aria-label={uiText.hideChamberTitle(chamberName)}
                      onClick={() => onHideChamber(chamberName, true)}
                    >
                      <Icon iconName="eye-off" sizeInPixels={14} />
                    </button>
                  )}
                  {isOpen ? (
                    <span className="setting-chamber-open">{uiText.openStatus}</span>
                  ) : (
                    <button onClick={() => onOpenChamber(chamberName)}>{uiText.open}</button>
                  )}
                </div>
              );
            })}
          </div>
          <button className="setting-button" onClick={onRequestNewChamber}>{uiText.newChamberButton}</button>
        </div>
      )}
      {anthillFolder && hiddenChambers.length > 0 && (
        <div className="setting">
          <div className="setting-title">{uiText.hiddenFolders}</div>
          <p className="setting-help">{uiText.hiddenFoldersHelp}</p>
          <div className="setting-chambers">
            {hiddenChambers.map((folderName) => (
              <div key={folderName} className="setting-chamber hidden-folder">
                <div className="setting-chamber-name">
                  <b>{folderName}</b>
                </div>
                <button onClick={() => onHideChamber(folderName, false)}>
                  <Icon iconName="eye" sizeInPixels={14} /> {uiText.showAgain}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      {chamberToRename !== null && (
        <RenameChamber
          previousName={chamberToRename}
          onRename={(newName) => onRenameChamber(chamberToRename, newName)}
          onClose={() => setChamberToRename(null)}
        />
      )}
    </>
  );
}

interface Props {
  settings: Settings;
  /** Applies and saves a change instantly (there's no «OK» button, as on macOS). */
  changeSettings(changes: Partial<Settings>): void;
  /** The anthill's chambers, for the General area's list. */
  anthillChambers: string[];
  /** Folders of the anthill the user hid (they aren't chambers), to bring them back. */
  hiddenChambers: string[];
  /** Hides a folder from the chambers (`true`) or shows it again (`false`). */
  onHideChamber(folderName: string, isHidden: boolean): void;
  onOpenChamber(chamberName: string): void;
  onChooseAnthill(anthillFolder: string): void;
  onRenameChamber(previousName: string, newName: string): Promise<void>;
  /** Opens the «New chamber» dialog over Settings. */
  onRequestNewChamber(): void;
  /** Encrypted chambers, to mark them and offer removing their encryption. */
  encryptedChambers: string[];
  /** Editor options of the open chamber, and how to change them (saved in its `.ant/` data). */
  editorOptions: EditorOptions;
  changeEditorOptions(changes: Partial<EditorOptions>): void;
  /**
   * Whether the open chamber has diary mode (saved in its `.ant/` data), or `null` if it can't
   * have it: without an open chamber, or in the «Entrance» (its `Daily` would be another chamber).
   */
  chamberDiaryMode: boolean | null;
  changeDiaryMode(isActive: boolean): void;
  /** Whether the open chamber has a task list (in its `.ant/` data), or `null` if it can't have one (no chamber or in the «Entrance»). */
  chamberTasksMode: boolean | null;
  changeTasksMode(isActive: boolean): void;
  /** How the open chamber's task list looks, and how to change it (in its `.ant/` data). */
  chamberTaskOptions: TaskOptions;
  changeChamberTaskOptions(changes: Partial<TaskOptions>): void;
  /** The same for the whole anthill's list (in `.ant/hormiguero.json`). */
  anthillTaskOptions: TaskOptions;
  changeAnthillTaskOptions(changes: Partial<TaskOptions>): void;
  /** The open chamber's own appearance (in its `.ant/` data), or `null` if it uses the anthill's. */
  chamberAppearance: Appearance | null;
  changeChamberAppearance(appearance: Appearance | null): void;
  /** Shows an error (when reading or saving another chamber's data from the Editor area). */
  showError(error: unknown): void;
  /** Opens the dialog to encrypt a chamber or remove its encryption. */
  onRequestEncryption(whatIsDone: "encrypt" | "removeEncryption", chamberName: string): void;
  onClose(): void;
  /** Area shown on opening (General by default); the test page uses it. */
  initialArea?: string;
}

export function SettingsModal({
  settings,
  changeSettings,
  anthillChambers,
  hiddenChambers,
  onHideChamber,
  onOpenChamber,
  onChooseAnthill,
  onRenameChamber,
  onRequestNewChamber,
  encryptedChambers,
  onRequestEncryption,
  editorOptions,
  changeEditorOptions,
  chamberDiaryMode,
  changeDiaryMode,
  chamberTasksMode,
  changeTasksMode,
  chamberTaskOptions,
  changeChamberTaskOptions,
  anthillTaskOptions,
  changeAnthillTaskOptions,
  chamberAppearance,
  changeChamberAppearance,
  showError,
  onClose,
  initialArea,
}: Props) {
  const uiText = useUiText();
  // What belongs to the open chamber, handled by App: used by Editor and Appearance.
  const ofOpenChamber = {
    editorOptions,
    changeEditorOptions,
    diaryMode: chamberDiaryMode,
    changeDiaryMode,
    tasksMode: chamberTasksMode,
    changeTasksMode,
    taskOptions: chamberTaskOptions,
    changeTaskOptions: changeChamberTaskOptions,
    appearance: chamberAppearance,
    changeAppearance: changeChamberAppearance,
  };
  const [chosenArea, setChosenArea] = useState<SettingsArea>(() =>
    SETTINGS_AREAS.find((area) => area === initialArea) ?? "general",
  );

  // Escape and Cmd+W close Settings (Cmd+W doesn't close the main window). If there's a dialog on
  // top (new chamber) or an open list, Escape closes that first.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Also an open list (the Editor area's chambers): Escape closes it.
      const hasDialogOnTop = document.querySelector(".modal-on-top, .context-menu");
      const isEscape = event.key === "Escape" && !hasDialogOnTop;
      const isCmdW = event.metaKey && event.key.toLowerCase() === "w";
      if (isEscape || isCmdW) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="modal-backdrop settings-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal settings" role="dialog" aria-label={uiText.settings}>
        {/* Header of the dialog, full width: the title and the × to close, outside of what's being
            configured (and fixed, not scrolling with the options). */}
        <header className="settings-header">
          <span>{uiText.settings}</span>
          <button className="settings-close" aria-label={uiText.close} onClick={onClose}>×</button>
        </header>
        <div className="settings-body">
        <nav className="settings-areas">
          {SETTINGS_AREAS.map((area) => (
            <div key={area} className={`settings-area${area === chosenArea ? " active" : ""}`} onClick={() => setChosenArea(area)}>
              {uiText.areas[area]}
            </div>
          ))}
        </nav>
        <section className="settings-panel">
          {chosenArea === "general" && (
            <PanelGeneral
              settings={settings}
              changeSettings={changeSettings}
              anthillChambers={anthillChambers}
              onOpenChamber={onOpenChamber}
              onChooseAnthill={onChooseAnthill}
              onRenameChamber={onRenameChamber}
              onRequestNewChamber={onRequestNewChamber}
              encryptedChambers={encryptedChambers}
              onRequestEncryption={onRequestEncryption}
              hiddenChambers={hiddenChambers}
              onHideChamber={onHideChamber}
            />
          )}
          {chosenArea === "editor" && (
            <PanelEditor
              settings={settings}
              changeSettings={changeSettings}
              anthillChambers={anthillChambers}
              encryptedChambers={encryptedChambers}
              ofOpenChamber={ofOpenChamber}
              anthillTasks={{ options: anthillTaskOptions, change: changeAnthillTaskOptions }}
              showError={showError}
            />
          )}
          {chosenArea === "apariencia" && (
            <AppearancePanel
              settings={settings}
              changeSettings={changeSettings}
              anthillChambers={anthillChambers}
              encryptedChambers={encryptedChambers}
              ofOpenChamber={ofOpenChamber}
              showError={showError}
            />
          )}
          {chosenArea === "atajos" && <ShortcutsPanel settings={settings} changeSettings={changeSettings} />}
        </section>
        </div>
      </div>
    </div>
  );
}

// Ajustes (Ant → Settings… / Ajustes… o Cmd+,): una ventanita sobre la ventana principal, no una
// ventana aparte. Está dividida en dos: a la izquierda la lista de áreas de ajustes y a la
// derecha las opciones del área elegida:
//   General (idioma, hormiguero y cámaras) · Editor (lo de cada cámara, `EditorPanel.tsx`) ·
//   Apariencia (colores, fondo y tipografía, de todo el hormiguero o de cada cámara,
//   `AppearancePanel.tsx`) · Atajos (teclas de cada acción, en `ShortcutsPanel.tsx`).
// Los cambios se aplican y guardan al instante (`cambiarAjustes`, de App); se cierra con Escape,
// Cmd+W, la × o un clic fuera. Los textos salen de `language.tsx`, así cambia de idioma apenas se
// elige otro. Para agregar un área nueva: sumarla a `AREAS_DE_AJUSTES` (y su nombre a `areas` en
// `language.tsx`), crear su panel y mostrarlo en `ModalAjustes`.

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

/** Presets del editor, en el orden en que se ofrecen (sus nombres y ayudas en `language.tsx`). */

/** Anchos máximos de la columna del texto que ofrece el selector, en píxeles. */

/** Áreas de ajustes que aparecen en la columna izquierda (sus nombres están en `language.tsx`). */
const SETTINGS_AREAS = ["general", "editor", "apariencia", "atajos"] as const;
type SettingsArea = (typeof SETTINGS_AREAS)[number];

interface PropsDeUnPanel {
  settings: Settings;
  changeSettings(changes: Partial<Settings>): void;
}

/**
 * Área «General»: idioma de la interfaz, el hormiguero (se puede cambiar por otra carpeta) y sus
 * cámaras, con la abierta marcada y las cifradas con candado. Desde aquí se abre otra cámara, se
 * cava una nueva y se cifra una (o se le quita el cifrado). Cada carpeta del hormiguero es una
 * cámara, aunque se haya creado fuera de Ant; la que no lo sea se oculta con el ojo tachado (y
 * vuelve desde «Carpetas ocultas», debajo). Al cambiar de hormiguero, la bienvenida pide elegir
 * una de sus cámaras.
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
}: PropsDeUnPanel & Pick<Props, "anthillChambers" | "onRequestNewChamber" | "encryptedChambers" | "onRequestEncryption" | "onOpenChamber" | "onChooseAnthill" | "onRenameChamber" | "hiddenChambers" | "onHideChamber">) {
  const uiText = useUiText();
  const anthillFolder = settings.hormiguero;
  const [chamberToRename, setChamberToRename] = useState<string | null>(null);

  /** Elige otra carpeta como hormiguero con el diálogo del sistema. */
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
                  {/* La Entrada no tiene carpeta propia: no se cambia su nombre ni se cifra. */}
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
                  {/* La abierta no se oculta (la app quedaría sin cámara); la Entrada no es una carpeta. */}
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
  /** Aplica y guarda un cambio al instante (no hay botón «Aceptar», como en macOS). */
  changeSettings(changes: Partial<Settings>): void;
  /** Cámaras del hormiguero, para la lista del área General. */
  anthillChambers: string[];
  /** Carpetas del hormiguero que el usuario ocultó (no son cámaras), para devolverlas. */
  hiddenChambers: string[];
  /** Oculta una carpeta de las cámaras (`true`) o la vuelve a mostrar (`false`). */
  onHideChamber(folderName: string, isHidden: boolean): void;
  onOpenChamber(chamberName: string): void;
  onChooseAnthill(anthillFolder: string): void;
  onRenameChamber(previousName: string, newName: string): Promise<void>;
  /** Abre la ventanita «Cámara nueva» encima de los Ajustes. */
  onRequestNewChamber(): void;
  /** Cámaras cifradas, para marcarlas y ofrecer quitarles el cifrado. */
  encryptedChambers: string[];
  /** Opciones del editor de la cámara abierta, y cómo cambiarlas (se guardan en sus datos de `.ant/`). */
  editorOptions: EditorOptions;
  changeEditorOptions(changes: Partial<EditorOptions>): void;
  /**
   * Si la cámara abierta tiene el modo diario (se guarda en sus datos de `.ant/`), o `null` si no
   * puede tenerlo: sin cámara abierta, o en la «Entrada» (su `Daily` sería otra cámara).
   */
  chamberDiaryMode: boolean | null;
  changeDiaryMode(isActive: boolean): void;
  /** Si la cámara abierta tiene lista de tareas (en sus datos de `.ant/`), o `null` si no puede tenerla (sin cámara o en la «Entrada»). */
  chamberTasksMode: boolean | null;
  changeTasksMode(isActive: boolean): void;
  /** Cómo se ve la lista de tareas de la cámara abierta, y cómo cambiarlo (en sus datos de `.ant/`). */
  chamberTaskOptions: TaskOptions;
  changeChamberTaskOptions(changes: Partial<TaskOptions>): void;
  /** Lo mismo de la lista de todo el hormiguero (en `.ant/hormiguero.json`). */
  anthillTaskOptions: TaskOptions;
  changeAnthillTaskOptions(changes: Partial<TaskOptions>): void;
  /** Apariencia propia de la cámara abierta (en sus datos de `.ant/`), o `null` si usa la del hormiguero. */
  chamberAppearance: Appearance | null;
  changeChamberAppearance(appearance: Appearance | null): void;
  /** Muestra un error (al leer o guardar los datos de otra cámara desde el área Editor). */
  showError(error: unknown): void;
  /** Abre la ventanita para cifrar una cámara o quitarle el cifrado. */
  onRequestEncryption(whatIsDone: "encrypt" | "removeEncryption", chamberName: string): void;
  onClose(): void;
  /** Área que se muestra al abrir (por defecto, General); la usa la página de prueba. */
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
  // Lo de la cámara abierta, que maneja App: lo usan Editor y Apariencia.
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

  // Escape y Cmd+W cierran los Ajustes (Cmd+W no cierra la ventana principal). Si hay una
  // ventanita encima (cámara nueva) o una lista abierta, Escape la cierra a ella primero.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // También una lista abierta (la de cámaras del área Editor): Escape la cierra a ella.
      const hasDialogOnTop = document.querySelector(".modal-on-top, .context-menu");
      const esEscape = event.key === "Escape" && !hasDialogOnTop;
      const esCmdW = event.metaKey && event.key.toLowerCase() === "w";
      if (esEscape || esCmdW) {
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
        {/* Cabecera de la ventanita, a todo el ancho: el título y la × para cerrar, fuera de lo
            que se está configurando (y fijas, sin desplazarse con las opciones). */}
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

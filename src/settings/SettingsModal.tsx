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
  settings: ajustes,
  changeSettings: cambiarAjustes,
  anthillChambers: anthillChambers,
  onRequestNewChamber: onRequestNewChamber,
  encryptedChambers: encryptedChambers,
  onRequestEncryption: onRequestEncryption,
  onOpenChamber: onOpenChamber,
  onChooseAnthill: onChooseAnthill,
  onRenameChamber: onRenameChamber,
  hiddenChambers: hiddenChambers,
  onHideChamber: onHideChamber,
}: PropsDeUnPanel & Pick<Props, "anthillChambers" | "onRequestNewChamber" | "encryptedChambers" | "onRequestEncryption" | "onOpenChamber" | "onChooseAnthill" | "onRenameChamber" | "hiddenChambers" | "onHideChamber">) {
  const uiText = useUiText();
  const anthillFolder = ajustes.hormiguero;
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
      <div className="ajuste">
        <div className="ajuste-titulo">{uiText.language}</div>
        <p className="ajuste-ayuda">{uiText.languageHelp}</p>
        <select
          className="ajuste-select"
          value={validLanguage(ajustes.idioma)}
          onChange={(evento) => cambiarAjustes({ idioma: evento.target.value as Language })}
        >
          {LANGUAGES.map((availableLanguage) => (
            <option key={availableLanguage.id} value={availableLanguage.id}>{availableLanguage.name}</option>
          ))}
        </select>
      </div>
      {anthillFolder && (
        <div className="ajuste">
          <div className="ajuste-titulo">{uiText.anthill}</div>
          <p className="ajuste-ayuda">{uiText.anthillHelp}</p>
          <div className="ajuste-camara">
            <div className="ajuste-camara-nombre">
              <b>{fileName(anthillFolder)}</b>
              <code title={anthillFolder}>{markAsLeftToRight(anthillFolder)}</code>
            </div>
            <button onClick={switchAnthill}>{uiText.change}</button>
          </div>
        </div>
      )}
      {anthillFolder && (
        <div className="ajuste">
          <div className="ajuste-titulo">{uiText.chambers}</div>
          <p className="ajuste-ayuda">{uiText.chambersHelp}</p>
          <div className="ajuste-camaras">
            {anthillChambers.length === 0 && <p className="ajuste-ayuda">{uiText.noChambers}</p>}
            {anthillChambers.map((chamberName) => {
              const isOpen = chamberName === ajustes.camara_abierta;
              const isEncrypted = encryptedChambers.includes(chamberName);
              return (
                <div key={chamberName} className={`ajuste-camara${isOpen ? " actual" : ""}`}>
                  <div className="ajuste-camara-nombre">
                    <b>{chamberDisplayName(chamberName, uiText.entry)}</b>
                    {isEntrance(chamberName) && <span className="ajuste-camara-detalle">{uiText.entranceHelp}</span>}
                    {isEncrypted && (
                      <span className="ajuste-camara-detalle ajuste-camara-cifrada">
                        <Icon iconName="lock" sizeInPixels={11} /> {uiText.encrypted}
                      </span>
                    )}
                  </div>
                  {/* La Entrada no tiene carpeta propia: no se cambia su nombre ni se cifra. */}
                  {!isEntrance(chamberName) && (
                    <button
                      className="ajuste-camara-secundario ajuste-camara-icono"
                      title={uiText.renameChamberTitle(chamberName)}
                      aria-label={uiText.renameChamberTitle(chamberName)}
                      onClick={() => setChamberToRename(chamberName)}
                    >
                      <Icon iconName="pencil" sizeInPixels={14} />
                    </button>
                  )}
                  {!isEntrance(chamberName) && (
                    <button
                      className="ajuste-camara-secundario"
                      onClick={() => onRequestEncryption(isEncrypted ? "quitar_cifrado" : "cifrar", chamberName)}
                    >
                      {isEncrypted ? uiText.removeEncryptionButton : uiText.encryptChamberButton}
                    </button>
                  )}
                  {/* La abierta no se oculta (la app quedaría sin cámara); la Entrada no es una carpeta. */}
                  {!isEntrance(chamberName) && !isOpen && (
                    <button
                      className="ajuste-camara-secundario ajuste-camara-icono"
                      title={uiText.hideChamberTitle(chamberName)}
                      aria-label={uiText.hideChamberTitle(chamberName)}
                      onClick={() => onHideChamber(chamberName, true)}
                    >
                      <Icon iconName="eye-off" sizeInPixels={14} />
                    </button>
                  )}
                  {isOpen ? (
                    <span className="ajuste-camara-abierta">{uiText.openStatus}</span>
                  ) : (
                    <button onClick={() => onOpenChamber(chamberName)}>{uiText.open}</button>
                  )}
                </div>
              );
            })}
          </div>
          <button className="ajuste-boton" onClick={onRequestNewChamber}>{uiText.newChamberButton}</button>
        </div>
      )}
      {anthillFolder && hiddenChambers.length > 0 && (
        <div className="ajuste">
          <div className="ajuste-titulo">{uiText.hiddenFolders}</div>
          <p className="ajuste-ayuda">{uiText.hiddenFoldersHelp}</p>
          <div className="ajuste-camaras">
            {hiddenChambers.map((folderName) => (
              <div key={folderName} className="ajuste-camara ignorada">
                <div className="ajuste-camara-nombre">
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
  changeSettings(cambios: Partial<Settings>): void;
  /** Cámaras del hormiguero, para la lista del área General. */
  anthillChambers: string[];
  /** Carpetas del hormiguero que el usuario ocultó (no son cámaras), para devolverlas. */
  hiddenChambers: string[];
  /** Oculta una carpeta de las cámaras (`true`) o la vuelve a mostrar (`false`). */
  onHideChamber(nombreDeLaCarpeta: string, isHidden: boolean): void;
  onOpenChamber(nombreDeLaCamara: string): void;
  onChooseAnthill(carpetaDelHormiguero: string): void;
  onRenameChamber(nombreAnterior: string, nombreNuevo: string): Promise<void>;
  /** Abre la ventanita «Cámara nueva» encima de los Ajustes. */
  onRequestNewChamber(): void;
  /** Cámaras cifradas, para marcarlas y ofrecer quitarles el cifrado. */
  encryptedChambers: string[];
  /** Opciones del editor de la cámara abierta, y cómo cambiarlas (se guardan en sus datos de `.ant/`). */
  editorOptions: EditorOptions;
  changeEditorOptions(cambios: Partial<EditorOptions>): void;
  /**
   * Si la cámara abierta tiene el modo diario (se guarda en sus datos de `.ant/`), o `null` si no
   * puede tenerlo: sin cámara abierta, o en la «Entrada» (su `Daily` sería otra cámara).
   */
  chamberDiaryMode: boolean | null;
  changeDiaryMode(isActive: boolean): void;
  /** Si la cámara abierta tiene lista de tareas (en sus datos de `.ant/`), o `null` si no puede tenerla (sin cámara o en la «Entrada»). */
  chamberTasksMode: boolean | null;
  changeTasksMode(estaActivo: boolean): void;
  /** Cómo se ve la lista de tareas de la cámara abierta, y cómo cambiarlo (en sus datos de `.ant/`). */
  chamberTaskOptions: TaskOptions;
  changeChamberTaskOptions(cambios: Partial<TaskOptions>): void;
  /** Lo mismo de la lista de todo el hormiguero (en `.ant/hormiguero.json`). */
  anthillTaskOptions: TaskOptions;
  changeAnthillTaskOptions(cambios: Partial<TaskOptions>): void;
  /** Apariencia propia de la cámara abierta (en sus datos de `.ant/`), o `null` si usa la del hormiguero. */
  chamberAppearance: Appearance | null;
  changeChamberAppearance(appearance: Appearance | null): void;
  /** Muestra un error (al leer o guardar los datos de otra cámara desde el área Editor). */
  showError(error: unknown): void;
  /** Abre la ventanita para cifrar una cámara o quitarle el cifrado. */
  onRequestEncryption(whatIsDone: "cifrar" | "quitar_cifrado", nombreDeLaCamara: string): void;
  onClose(): void;
  /** Área que se muestra al abrir (por defecto, General); la usa la página de prueba. */
  initialArea?: string;
}

export function SettingsModal({
  settings: ajustes,
  changeSettings: cambiarAjustes,
  anthillChambers: camarasDelHormiguero,
  hiddenChambers: camarasIgnoradas,
  onHideChamber: alIgnorarCamara,
  onOpenChamber: alAbrirCamara,
  onChooseAnthill: alElegirHormiguero,
  onRenameChamber: alRenombrarCamara,
  onRequestNewChamber: alPedirCamaraNueva,
  encryptedChambers: camarasCifradas,
  onRequestEncryption: alPedirCifrado,
  editorOptions: opcionesDelEditor,
  changeEditorOptions: cambiarOpcionesDelEditor,
  chamberDiaryMode: modoDiarioDeLaCamara,
  changeDiaryMode: cambiarModoDiario,
  chamberTasksMode: modoTareasDeLaCamara,
  changeTasksMode: cambiarModoTareas,
  chamberTaskOptions: opcionesDeTareasDeLaCamara,
  changeChamberTaskOptions: cambiarOpcionesDeTareasDeLaCamara,
  anthillTaskOptions: opcionesDeTareasDelHormiguero,
  changeAnthillTaskOptions: cambiarOpcionesDeTareasDelHormiguero,
  chamberAppearance: aparienciaDeLaCamara,
  changeChamberAppearance: cambiarAparienciaDeLaCamara,
  showError: mostrarError,
  onClose: alCerrar,
  initialArea: areaInicial,
}: Props) {
  const uiText = useUiText();
  // Lo de la cámara abierta, que maneja App: lo usan Editor y Apariencia.
  const deLaCamaraAbierta = {
    editorOptions: opcionesDelEditor,
    changeEditorOptions: cambiarOpcionesDelEditor,
    diaryMode: modoDiarioDeLaCamara,
    changeDiaryMode: cambiarModoDiario,
    tasksMode: modoTareasDeLaCamara,
    changeTasksMode: cambiarModoTareas,
    taskOptionsState: opcionesDeTareasDeLaCamara,
    changeTaskOptionsOf: cambiarOpcionesDeTareasDeLaCamara,
    appearance: aparienciaDeLaCamara,
    changeAppearance: cambiarAparienciaDeLaCamara,
  };
  const [chosenArea, setChosenArea] = useState<SettingsArea>(() =>
    SETTINGS_AREAS.find((area) => area === areaInicial) ?? "general",
  );

  // Escape y Cmd+W cierran los Ajustes (Cmd+W no cierra la ventana principal). Si hay una
  // ventanita encima (cámara nueva) o una lista abierta, Escape la cierra a ella primero.
  useEffect(() => {
    const onKeyDown = (evento: KeyboardEvent) => {
      // También una lista abierta (la de cámaras del área Editor): Escape la cierra a ella.
      const hasDialogOnTop = document.querySelector(".modal-encima, .menu-contextual");
      const esEscape = evento.key === "Escape" && !hasDialogOnTop;
      const esCmdW = evento.metaKey && evento.key.toLowerCase() === "w";
      if (esEscape || esCmdW) {
        evento.preventDefault();
        alCerrar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [alCerrar]);

  return (
    <div className="modal-fondo ajustes-fondo" onMouseDown={(evento) => evento.target === evento.currentTarget && alCerrar()}>
      <div className="modal ajustes" role="dialog" aria-label={uiText.settings}>
        {/* Cabecera de la ventanita, a todo el ancho: el título y la × para cerrar, fuera de lo
            que se está configurando (y fijas, sin desplazarse con las opciones). */}
        <header className="ajustes-cabecera">
          <span>{uiText.settings}</span>
          <button className="ajustes-cerrar" aria-label={uiText.close} onClick={alCerrar}>×</button>
        </header>
        <div className="ajustes-cuerpo">
        <nav className="ajustes-areas">
          {SETTINGS_AREAS.map((area) => (
            <div key={area} className={`ajustes-area${area === chosenArea ? " activa" : ""}`} onClick={() => setChosenArea(area)}>
              {uiText.areas[area]}
            </div>
          ))}
        </nav>
        <section className="ajustes-panel">
          {chosenArea === "general" && (
            <PanelGeneral
              settings={ajustes}
              changeSettings={cambiarAjustes}
              anthillChambers={camarasDelHormiguero}
              onOpenChamber={alAbrirCamara}
              onChooseAnthill={alElegirHormiguero}
              onRenameChamber={alRenombrarCamara}
              onRequestNewChamber={alPedirCamaraNueva}
              encryptedChambers={camarasCifradas}
              onRequestEncryption={alPedirCifrado}
              hiddenChambers={camarasIgnoradas}
              onHideChamber={alIgnorarCamara}
            />
          )}
          {chosenArea === "editor" && (
            <PanelEditor
              settings={ajustes}
              changeSettings={cambiarAjustes}
              anthillChambers={camarasDelHormiguero}
              encryptedChambers={camarasCifradas}
              ofOpenChamber={deLaCamaraAbierta}
              anthillTasks={{ options: opcionesDeTareasDelHormiguero, change: cambiarOpcionesDeTareasDelHormiguero }}
              showError={mostrarError}
            />
          )}
          {chosenArea === "apariencia" && (
            <AppearancePanel
              settings={ajustes}
              changeSettings={cambiarAjustes}
              anthillChambers={camarasDelHormiguero}
              encryptedChambers={camarasCifradas}
              ofOpenChamber={deLaCamaraAbierta}
              showError={mostrarError}
            />
          )}
          {chosenArea === "atajos" && <ShortcutsPanel settings={ajustes} changeSettings={cambiarAjustes} />}
        </section>
        </div>
      </div>
    </div>
  );
}

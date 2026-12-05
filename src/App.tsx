// Ventana principal: la barra lateral, el editor y la barra de estado abajo, como en Left. Este
// archivo solo junta las piezas; cada una vive en su lugar:
//   · ajustes: `ajustes/useAjustesGuardados.ts`
//   · cámaras del hormiguero: `hormigueros/useCamarasDelHormiguero.ts`; árbol de la cámara
//     abierta: `hormigueros/useArbolDeLaCamara.ts`; sus datos en `.ant/` (fijados, iconos,
//     compilaciones): `hormigueros/useDatosDeLaCamara.ts`
//   · notas abiertas, guardado automático y cambios hechos fuera de Ant: `notasAbiertas/useNotasAbiertas.ts`
//   · atajos de teclado: `useKeyboardShortcuts.ts`
//   · imágenes arrastradas o pegadas en la nota: `editor/useImagenesEnLaNota.ts`
//   · barra lateral: `barraLateral/` · barra de estado: `StatusBar.tsx`
//   · lista de tareas de la cámara (el botón Tareas o Cmd+T la pone en el lugar del editor): `tareas/`
// Encima se abren, cuando toca: la bienvenida (sin hormiguero o sin cámara, o desde el menú), los
// Ajustes (Cmd+,), «Nota nueva» (Cmd+N) o «Carpeta nueva» (clic derecho en la barra lateral),
// «Cámara nueva» (Cmd+Shift+N) y «Compilar y exportar»
// (Cmd+Shift+E). Los ítems del menú los maneja
// Rust, que avisa con un evento (`EVENTOS_DE_RUST`) y aquí se abre lo que corresponda.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Editor, EditorControl } from "./editor/Editor";
import { createWriterModeConfiguration } from "./editor/writer";
import { Sidebar } from "./sidebar/Sidebar";
import { DEFAULT_SIDEBAR_WIDTH } from "./sidebar/useEdgeDrag";
import { StatusBar } from "./StatusBar";
import { hasActiveTypography, chamberEditorOptions, type Settings, type EditorOptions } from "./settings";
import { SettingsModal } from "./settings/SettingsModal";
import { useSavedSettings } from "./settings/useSavedSettings";
import { Welcome } from "./welcome/Welcome";
import { Compile } from "./compile/Compile";
import { folderContaining, isInside, isInChamber } from "./folderTree";
import { changesWhenRenamingChamber, changesToChooseAnthill, openChamberFolder, isEntrance, chamberDisplayName, renameChamber, chamberPath } from "./anthill/anthill";
import { NewChamber } from "./anthill/NewChamber";
import { useChamberTree } from "./anthill/useChamberTree";
import { useAnthillChambers } from "./anthill/useAnthillChambers";
import { chambersWithoutHidden } from "./anthill/anthillData";
import { fullAppearance, visibleAppearance, applyAppearance, type Appearance } from "./appearance";
import { useChamberData } from "./anthill/useChamberData";
import { chamberDiaryMode, chamberTasksMode } from "./anthill/chamberData";
import { TASK_NOTES_FOLDER, queensChamberName } from "./tasks/todoTxt";
import { TasksView } from "./tasks/TasksView";
import { DISK_STORE, prepareTasksFolder } from "./tasks/useTaskList";
import { useOpenTaskCount } from "./tasks/useOpenTaskCount";
import { completeOptions, type TaskOptions } from "./tasks/taskOptions";
import { DIARY_FOLDER_NAME, anthillDiaryFolderName } from "./diary";
import { useChamberEncryption } from "./anthill/useChamberEncryption";
import { isChamberLockedError, errorText } from "./anthill/encryptedChambers";
import { EncryptChamber } from "./anthill/EncryptChamber";
import { UnlockChamber } from "./anthill/UnlockChamber";
import { validLanguage, useUiText } from "./language";
import { extractNoteHeadings, headingIndexAtPosition } from "./noteHeadings";
import { fileName } from "./noteFiles";
import { waitsToBeSaved } from "./openNotes/openNote";
import { NewNoteOrFolder, type WhatIsCreated } from "./anthill/NewNoteOrFolder";
import { NewNoteInvitation } from "./openNotes/NewNoteInvitation";
import { Tabs } from "./openNotes/Tabs";
import { useOpenNotes } from "./openNotes/useOpenNotes";
import { useKeyboardShortcuts } from "./useKeyboardShortcuts";
import { ES_MAC, actionShortcut, shortcutText } from "./shortcuts";
import { useNoteImages } from "./editor/useNoteImages";
import { RUST_EVENTS, useRustEvent } from "./useRustEvent";
import "./App.css";

/**
 * Lo que ocupan a la izquierda de la franja de arriba los botones de la ventana (cerrar, minimizar,
 * maximizar) que dibuja macOS: con la barra lateral escondida, las pestañas empiezan después.
 */
const WINDOW_BUTTONS_SPACE = 80;

function App({ initialSettings }: { initialSettings: Settings }) {
  const editorControl = useRef<EditorControl>(null);
  const uiText = useUiText();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);

  /** Muestra un error en la barra de estado (los de las cámaras cifradas, en el idioma de la app). */
  const latestUiText = useRef(uiText);
  latestUiText.current = uiText;
  const showError = useCallback((error: unknown) => setErrorMessage(errorText(error, latestUiText.current)), []);
  /** Corre una acción del usuario: si sale bien, borra el error anterior; si falla, lo muestra. */
  const runShowingErrors = useCallback(
    (action: Promise<unknown>) => void action.then(() => setErrorMessage(null), showError),
    [showError],
  );

  const { settings, latestSettings, changeSettings } = useSavedSettings(initialSettings, showError);
  const anthillFolder = settings.hormiguero;
  const {
    anthillChambers,
    rereadAnthillChambers,
    hiddenFolders,
    hideFolder,
    anthillTaskOptions,
    changeAnthillTaskOptions,
  } = useAnthillChambers(anthillFolder, showError);
  const chamberFolder = openChamberFolder(settings, anthillChambers);

  // Diario para todo el hormiguero: su carpeta `Daily` está en la raíz, aparte de las cámaras (no
  // se muestra como una cámara más), y su árbol se lee aparte para marcar los días con nota. Si la
  // carpeta todavía no existe, se crea con la primera nota diaria.
  const isDiaryShared = settings.diario_para_todo_el_hormiguero && anthillFolder !== null;
  const anthillDiaryName = isDiaryShared ? anthillDiaryFolderName(anthillChambers ?? []) : null;
  const sharedDiaryFolder = isDiaryShared && anthillFolder
    ? chamberPath(anthillFolder, anthillDiaryName ?? DIARY_FOLDER_NAME)
    : null;
  // Tareas para todo el hormiguero: su `todo.txt` va en la carpeta `Tasks` de la «Queen's chamber»
  // (una cámara más, que se crea si no existe); el botón Tareas está en todas las cámaras.
  const areTasksShared = settings.tareas_para_todo_el_hormiguero && anthillFolder !== null;
  const { chamberTree: sharedDiaryEntries, rereadChamberTree: rereadSharedDiary } = useChamberTree(
    anthillDiaryName ? sharedDiaryFolder : null,
    false,
    showError,
  );
  // Las cámaras que se ofrecen (selector, Ajustes, bienvenida): sin la carpeta del diario para todo
  // ni las que el usuario ignoró, salvo que sea justo la cámara abierta. «Cámara nueva» sí las
  // cuenta, para no repetir el nombre. Ajustes → General muestra aparte las ignoradas.
  const chambersWithoutDiary = useMemo(
    () => (anthillChambers ?? []).filter((name) => name !== anthillDiaryName || name === settings.camara_abierta),
    [anthillChambers, anthillDiaryName, settings.camara_abierta],
  );
  const visibleChambers = useMemo(
    () => chambersWithoutHidden(chambersWithoutDiary, hiddenFolders, settings.camara_abierta),
    [chambersWithoutDiary, hiddenFolders, settings.camara_abierta],
  );
  const existingHiddenChambers = chambersWithoutDiary.filter((name) => !visibleChambers.includes(name));
  // En la «Entrada» (las notas sueltas de la raíz) el árbol y lo que es de la cámara cambian: lo
  // que está en las subcarpetas del hormiguero es de las otras cámaras.
  const isChamberEntrance = isEntrance(settings.camara_abierta);

  // Cámaras cifradas: si la abierta está bloqueada, no se lee su árbol ni se muestra nada de ella
  // hasta desbloquearla. Al bloquearla se guardan y cierran sus notas y el editor olvida su texto
  // (las notas abiertas se crean más abajo: se llega a ellas por una ref).
  const closeNotesInside = useRef<(folder: string) => Promise<void>>(async () => {});
  // Al bloquear se cierran sus notas, pero la última nota abierta se sigue recordando: al volver a
  // desbloquear la cámara (o al entrar de nuevo) se abre esa.
  const areNotesClosingForLock = useRef(false);
  const encryption = useChamberEncryption({
    anthillFolder,
    anthillChambers,
    chamberFolder,
    async prepareToLock(folder) {
      const isVisibleNoteClosing = visibleNote?.filePath && isInside(visibleNote.filePath, folder);
      if (isVisibleNoteClosing) areNotesClosingForLock.current = true;
      try {
        await closeNotesInside.current(folder);
      } catch (error) {
        if (isVisibleNoteClosing) areNotesClosingForLock.current = false;
        throw error;
      }
      editorControl.current?.forgetNotesInside(folder);
    },
    showError,
  });
  // Mientras no se sabe si está bloqueada (un instante, al cambiar de cámara) se trata como bloqueada.
  const isChamberVisible = encryption.openChamberState === "sin_cifrar" || encryption.openChamberState === "desbloqueada";
  const { chamberTree, rereadChamberTree } = useChamberTree(isChamberVisible ? chamberFolder : null, isChamberEntrance, showError);
  const { chamberData, areFromOpenChamber, changeChamberData, waitForChamberSave } = useChamberData({
    anthillFolder,
    chamberName: settings.camara_abierta,
    chamberFolder,
    latestSettings,
    changeSettings,
    showError,
  });
  const notes = useOpenNotes({
    editorControl,
    openChamberFolder: chamberFolder,
    rereadChamberTree,
    showError,
    withTabs: settings.notas_en_pestanas,
  });
  const { visibleNote } = notes;
  // Con pestañas, las notas abiertas se resaltan en el árbol de la barra lateral.
  const openNotePaths = useMemo(
    () => new Set(notes.openNotes.flatMap((note) => (note.filePath ? [note.filePath] : []))),
    [notes.openNotes],
  );

  // Al apagar las pestañas (Ajustes → Editor) queda abierta solo la nota que se ve.
  const hadTabsBefore = useRef(settings.notas_en_pestanas);
  useEffect(() => {
    if (hadTabsBefore.current && !settings.notas_en_pestanas) runShowingErrors(notes.keepOnlyVisibleNote());
    hadTabsBefore.current = settings.notas_en_pestanas;
  }, [settings.notas_en_pestanas]);
  const closeNotesWithFile = notes.closeNotesWithFile;
  closeNotesInside.current = closeNotesWithFile;

  /**
   * Desbloquea la cámara abierta con su contraseña y, si no hay ninguna nota a la vista, abre la
   * última que se usó si es de esa cámara.
   */
  const unlockChamber = async (password: string) => {
    await encryption.unlockOpenChamber(password);
    const lastNotePath = latestSettings.current.ultima_nota_abierta;
    if (!notes.visibleNote && lastNotePath && chamberFolder && isInChamber(lastNotePath, chamberFolder, isChamberEntrance)) {
      runShowingErrors(notes.openNoteFromFile(lastNotePath));
    }
  };

  // Imágenes arrastradas o pegadas en la nota visible (se guardan junto a ella).
  const { pasteImages } = useNoteImages({
    editorControl,
    visibleNotePath: visibleNote?.filePath ?? null,
    anthillFolder,
    openNoteFromFile: notes.openNoteFromFile,
    runShowingErrors,
  });

  // Ventanita «Nota nueva» o «Carpeta nueva»: qué se crea y dónde, o null si está cerrada. Se
  // pide con clic derecho en la barra lateral (en una carpeta, junto a una nota o en la cámara), o
  // con Cmd+N (la nota).
  const [requestedCreation, setRequestedCreation] = useState<{ whatIsCreated: WhatIsCreated; parentFolder: string } | null>(null);
  // La última carpeta creada, para que la barra lateral la despliegue.
  const [justCreatedFolder, setJustCreatedFolder] = useState<string | null>(null);

  /**
   * «Nota nueva» de Cmd+N: junto a la nota visible si es de la cámara (así los
   * capítulos de «Libro I» quedan juntos) o, si no, en la cámara misma.
   */
  const requestNewNote = () => {
    if (chamberFolder && !isChamberVisible) return; // Cámara cifrada bloqueada: primero hay que desbloquearla.
    if (!chamberFolder) return notes.openBlankNote();
    const visibleNotePath = visibleNote?.filePath;
    const isVisibleNoteInChamber = visibleNotePath && isInChamber(visibleNotePath, chamberFolder, isChamberEntrance);
    setRequestedCreation({ whatIsCreated: "note", parentFolder: isVisibleNoteInChamber ? folderContaining(visibleNotePath) : chamberFolder });
  };

  useKeyboardShortcuts(
    {
      requestNewNote,
      openNoteWithDialog: notes.openNoteWithDialog,
      saveVisibleNote: notes.saveVisibleNote,
      goToNeighborNote: notes.goToNeighborNote,
      // Cmd+W cierra la nota que se ve solo con pestañas (sin ellas no hace nada: no cierra la ventana).
      closeVisibleNote: settings.notas_en_pestanas ? notes.closeVisibleNote : null,
      toggleSidebar: () => setIsSidebarVisible((visible) => !visible),
      toggleTasks: () => (areTasksVisible ? closeTasks() : tasksFolder !== null && setAreTasksRequested(true)),
    },
    settings.atajos_de_teclado,
    () => setErrorMessage(null),
    showError,
  );

  // Lo que se abre encima del editor desde el menú: «Compilar y exportar», Ajustes, «Cámara
  // nueva» y la bienvenida (que también aparece sola mientras falte el hormiguero o la cámara).
  const [isCompileOpen, setIsCompileOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isDiggingNewChamber, setIsDiggingNewChamber] = useState(false);
  // Ventanita para cifrar una cámara o quitarle el cifrado (desde Ajustes → General), o null.
  const [requestedEncryption, setRequestedEncryption] = useState<{ whatIsDone: "encrypt" | "removeEncryption"; chamberName: string } | null>(null);
  const [isWelcomeRequested, setIsWelcomeRequested] = useState(false);
  useRustEvent(RUST_EVENTS.openCompile, useCallback(() => setIsCompileOpen(true), []));
  useRustEvent(RUST_EVENTS.openSettings, useCallback(() => setIsSettingsOpen(true), []));
  useRustEvent(RUST_EVENTS.digNewChamber, useCallback(() => setIsDiggingNewChamber(true), []));
  useRustEvent(RUST_EVENTS.openWelcome, useCallback(() => setIsWelcomeRequested(true), []));
  const needsChamberChoice = !chamberFolder;
  const isWelcomeVisible = isWelcomeRequested || needsChamberChoice;

  /** Usa la carpeta elegida en la bienvenida como hormiguero; la cámara se elige en la página siguiente. */
  const chooseAnthill = useCallback(async (chosenAnthillFolder: string) => {
    if (chosenAnthillFolder === latestSettings.current.hormiguero) return;
    await closeNotesWithFile();
    changeSettings({ ...changesToChooseAnthill(chosenAnthillFolder), ultima_nota_abierta: null });
  }, [closeNotesWithFile, changeSettings, latestSettings]);

  /**
   * Abre una cámara (recién cavada o que ya existía) y cierra lo que se abrió para elegirla. Antes
   * relee la lista de cámaras, así una recién cavada ya está en ella y no parece que falta.
   */
  const openChamber = useCallback(async (chamberName: string) => {
    if (chamberName !== latestSettings.current.camara_abierta) {
      await rereadAnthillChambers();
      // Si no se puede guardar la nota, no cambia de cámara ni pierde lo escrito.
      await closeNotesWithFile();
      changeSettings({ camara_abierta: chamberName, ultima_nota_abierta: null });
    }
    setIsDiggingNewChamber(false);
    setIsWelcomeRequested(false);
  }, [latestSettings, closeNotesWithFile, changeSettings, rereadAnthillChambers]);

  /** Guarda lo abierto antes de mover la carpeta y vuelve a abrir la nota con su nueva ruta. */
  const renameAChamber = async (previousName: string, newName: string) => {
    const anthill = latestSettings.current.hormiguero;
    if (!anthill) return;
    const previousPath = chamberPath(anthill, previousName);
    await waitForChamberSave(previousPath);
    const visiblePath = visibleNote?.filePath;
    const movingNote = visiblePath && isInside(visiblePath, previousPath) ? visiblePath : null;
    const isEncrypted = encryption.encryptedChambers.includes(previousName) ||
      (previousPath === chamberFolder && encryption.openChamberState === "desbloqueada");
    if (movingNote) areNotesClosingForLock.current = true;
    try {
      await closeNotesWithFile(previousPath);
    } catch (error) {
      if (movingNote) areNotesClosingForLock.current = false;
      throw error;
    }

    let nameOnDisk: string;
    try {
      nameOnDisk = await renameChamber(anthill, previousName, newName);
    } catch (error) {
      if (movingNote) await notes.openNoteFromFile(movingNote).catch(showError);
      throw error;
    }
    editorControl.current?.forgetNotesInside(previousPath);
    await rereadAnthillChambers();
    const currentSettings = latestSettings.current;
    const changes = changesWhenRenamingChamber(
      movingNote ? { ...currentSettings, ultima_nota_abierta: movingNote } : currentSettings,
      previousName,
      nameOnDisk,
    );
    changeSettings(changes);
    // Si era cifrada, la nota se volverá a abrir solo después de desbloquear la nueva ruta.
    if (movingNote && changes.ultima_nota_abierta && !isEncrypted) {
      await notes.openNoteFromFile(changes.ultima_nota_abierta).catch(showError);
    }
  };

  // Fijados de la cámara abierta: se guardan en su archivo de `.ant/`, no en los ajustes.

  /** Fija una carpeta, nota o capítulo arriba de la barra lateral. */
  const pin = useCallback((key: string) => {
    changeChamberData(({ fijados: pinnedKeys }) => (pinnedKeys.includes(key) ? {} : { fijados: [...pinnedKeys, key] }));
  }, [changeChamberData]);

  /** Quita un fijado, y su icono si tenía uno elegido. */
  const unpin = useCallback((key: string) => {
    changeChamberData(({ fijados: pinnedKeys, iconos_de_fijados }) => {
      const { [key]: _iconoQueSeQuita, ...remainingIcons } = iconos_de_fijados;
      return { fijados: pinnedKeys.filter((pinnedKey) => pinnedKey !== key), iconos_de_fijados: remainingIcons };
    });
  }, [changeChamberData]);

  /** Cambia el icono de un fijado; `null` vuelve al de su tipo. */
  const changePinIcon = useCallback((key: string, icon: string | null) => {
    changeChamberData(({ iconos_de_fijados }) => {
      const pinIcons = { ...iconos_de_fijados };
      if (icon) pinIcons[key] = icon;
      else delete pinIcons[key];
      return { iconos_de_fijados: pinIcons };
    });
  }, [changeChamberData]);

  // Títulos de la nota visible y el título donde está el cursor. La posición del cursor va en una
  // ref y no en el estado: cambia en cada movimiento del mouse al seleccionar, y si cada cambio
  // volviera a dibujar la ventana, el scroll al seleccionar texto largo perdería cuadros. Solo se
  // vuelve a dibujar cuando el cursor pasa a otro título.
  const visibleNoteText = visibleNote?.lastKnownText ?? "";
  const visibleNoteHeadings = useMemo(() => extractNoteHeadings(visibleNoteText), [visibleNoteText]);
  const latestHeadings = useRef(visibleNoteHeadings);
  latestHeadings.current = visibleNoteHeadings;
  const cursorPosition = useRef(0);
  const [, setCursorHeadingIndex] = useState(-1);
  const onCursorMove = useCallback((position: number) => {
    cursorPosition.current = position;
    setCursorHeadingIndex(headingIndexAtPosition(latestHeadings.current, position));
  }, []);

  // Opciones del editor de la cámara abierta (cada cámara tiene las suyas, en sus datos de `.ant/`;
  // la que no eligió usa las de los ajustes generales) y, para el editor, ya resueltas: las del
  // escritor, con las comillas según el idioma.
  const editorOptions = chamberEditorOptions(chamberData, settings);
  const editorConfiguration = useMemo(
    () => ({ options: editorOptions, writer: createWriterModeConfiguration(editorOptions, validLanguage(settings.idioma)) }),
    [JSON.stringify(editorOptions), settings.idioma],
  );
  // Modo diario de la cámara abierta (cada cámara tiene el suyo). Al cambiar de cámara, mientras se
  // leen sus datos se mantiene el de antes: así el calendario no aparece y desaparece de más.
  const shownDiaryMode = useRef(false);
  if (areFromOpenChamber) shownDiaryMode.current = chamberDiaryMode(chamberData, settings);
  const isDiaryModeOn = shownDiaryMode.current;
  /** Activa o apaga el modo diario de la cámara abierta (se guarda en sus datos de `.ant/`). */
  const changeDiaryMode = (isActive: boolean) => changeChamberData(() => ({ modo_diario: isActive }));

  // Lista de tareas (ver `tareas/`): una para todo el hormiguero o la de la cámara abierta, si la
  // tiene (la «Entrada» no puede). Va en una carpeta `Tasks` dentro de la cámara de la reina o de la
  // cámara, que se crea al activarla (y nunca se borra al desactivarla). Como el diario, mientras
  // se leen los datos de otra cámara se mantiene lo de antes.
  const shownTasksMode = useRef(false);
  if (areFromOpenChamber) shownTasksMode.current = !isChamberEntrance && chamberTasksMode(chamberData);
  const tasksBaseFolder = areTasksShared && anthillFolder
    ? chamberPath(anthillFolder, queensChamberName(anthillChambers ?? []))
    : shownTasksMode.current && chamberFolder !== null && isChamberVisible ? chamberFolder : null;
  // La carpeta `Tasks` ya creada (Rust devuelve su ruta, que puede ser una «tasks» que ya existía).
  const [preparedFolder, setPreparedFolder] = useState<{ base: string; tasks: string } | null>(null);
  useEffect(() => {
    // Sin lista no se prepara nada (y no se borra nada); al volver a activarla se busca de nuevo la
    // carpeta `Tasks` que exista y se usa tal cual, con sus archivos.
    if (!tasksBaseFolder) return setPreparedFolder(null);
    if (preparedFolder?.base === tasksBaseFolder) return;
    let isStillCurrent = true;
    // Antes, el `todo.txt` iba en la raíz de la cámara, o en una `Tasks` de la raíz del hormiguero: se muda.
    const previousFolder = areTasksShared && anthillFolder ? chamberPath(anthillFolder, TASK_NOTES_FOLDER) : tasksBaseFolder;
    prepareTasksFolder(tasksBaseFolder, previousFolder).then((taskFolder) => {
      if (!isStillCurrent) return;
      setPreparedFolder({ base: tasksBaseFolder, tasks: taskFolder });
      // La cámara de la reina puede ser nueva, y la carpeta `Tasks` no tiene que verse en el árbol.
      void rereadAnthillChambers();
      rereadChamberTree();
    }, showError);
    return () => {
      isStillCurrent = false;
    };
  }, [tasksBaseFolder]);
  const tasksFolder = preparedFolder && preparedFolder.base === tasksBaseFolder ? preparedFolder.tasks : null;
  const [areTasksRequested, setAreTasksRequested] = useState(false);
  const areTasksVisible = areTasksRequested && tasksFolder !== null;
  /** Cambia cómo se ve la lista de tareas de la cámara abierta (en sus datos de `.ant/`). */
  const changeOpenChamberTaskOptions = useCallback(
    (changes: Partial<TaskOptions>) => changeChamberData((data) => ({ opciones_de_tareas: { ...completeOptions(data.opciones_de_tareas), ...changes } })),
    [changeChamberData],
  );
  // Cómo se ve la lista: la del hormiguero (en `.ant/hormiguero.json`) o la de la cámara.
  const taskOptions = areTasksShared ? anthillTaskOptions : completeOptions(chamberData.opciones_de_tareas);
  const changeTaskOptions = areTasksShared ? changeAnthillTaskOptions : changeOpenChamberTaskOptions;
  // Dónde se buscan las casillas de las notas: en todo el hormiguero, o en la cámara de la lista.
  const notesWithCheckboxes = { folder: (areTasksShared ? anthillFolder : tasksBaseFolder) ?? "", onlyLooseNotes: false };
  const { openCount, setCount, rereadCount } = useOpenTaskCount(
    tasksFolder,
    taskOptions.tareas_de_las_notas && notesWithCheckboxes.folder ? notesWithCheckboxes : null,
  );
  /** Activa o apaga la lista de tareas de la cámara abierta (se guarda en sus datos de `.ant/`). */
  const changeTasksMode = (isActive: boolean) => changeChamberData(() => ({ modo_tareas: isActive }));
  /** Vuelve a las notas desde la lista de tareas (y pone al día la cuenta del botón). */
  const closeTasks = () => {
    setAreTasksRequested(false);
    rereadCount();
  };
  // Al pasar a otra nota (desde la barra, Cmd+O, la nota siguiente…), se vuelve a las notas.
  const visibleNoteId = visibleNote?.id ?? null;
  useEffect(() => setAreTasksRequested(false), [visibleNoteId]);

  /** Cambia opciones del editor de la cámara abierta (se guardan en sus datos de `.ant/`, ya con la forma nueva). */
  const changeEditorOptions = (changes: Partial<EditorOptions>) =>
    changeChamberData((data) => ({
      opciones_del_editor: { ...chamberEditorOptions(data, latestSettings.current), ...changes },
      editor: null,
    }));

  // Apariencia que se ve: la propia de la cámara abierta (si tiene una y se permite) o la de todo
  // el hormiguero. Al cambiar de cámara, mientras se leen sus datos, queda la de antes.
  const openChamberAppearance = chamberData.apariencia ? fullAppearance(chamberData.apariencia) : null;
  const shownAppearance = visibleAppearance(settings, openChamberAppearance);
  const shownAppearanceAsText = JSON.stringify(shownAppearance);
  useEffect(() => applyAppearance(shownAppearance), [shownAppearanceAsText]);
  /** Le da a la cámara abierta su propia apariencia (o `null`: vuelve a la del hormiguero). */
  const changeChamberAppearance = (appearance: Appearance | null) => changeChamberData(() => ({ apariencia: appearance }));

  const visibleNoteName = !visibleNote ? null : visibleNote.filePath ? fileName(visibleNote.filePath) : uiText.untitled;
  const visibleNoteWaitsToBeSaved = visibleNote !== null && waitsToBeSaved(visibleNote);

  // Al entrar a la app se vuelve a abrir la última nota (si todavía existe); si no había, la app
  // arranca sin notas, con la invitación a crear una. Nunca se crea una nota de la nada.
  const triedToOpenLastNote = useRef(false);
  useEffect(() => {
    if (triedToOpenLastNote.current) return;
    triedToOpenLastNote.current = true;
    const lastNotePath = initialSettings.ultima_nota_abierta;
    // Si es de una cámara cifrada bloqueada, se sigue recordando: se abre al desbloquearla.
    if (lastNotePath) {
      notes.openNoteFromFile(lastNotePath).catch((error) => !isChamberLockedError(error) && changeSettings({ ultima_nota_abierta: null }));
    }
  }, []);

  // Se recuerda la última nota abierta (o que no quedó ninguna, al cerrar la última). Una nota en
  // blanco sin archivo no cambia lo recordado.
  const visibleNotePath = visibleNote?.filePath ?? null;
  useEffect(() => {
    if (visibleNote && !visibleNotePath) return;
    if (areNotesClosingForLock.current) {
      areNotesClosingForLock.current = false;
      if (!visibleNote) return;
    }
    if (visibleNotePath !== latestSettings.current.ultima_nota_abierta) changeSettings({ ultima_nota_abierta: visibleNotePath });
  }, [visibleNotePath, visibleNote === null]);

  // Sin el menú de clic derecho del sistema (que en la ventana solo ofrece «Recargar» o
  // «Inspeccionar»): la barra lateral tiene el suyo (`MenuContextual`). Se deja en el editor y en
  // los campos de texto, donde trae cortar, copiar, pegar y las sugerencias del corrector.
  useEffect(() => {
    const onRequestSystemMenu = (event: MouseEvent) => {
      const clickPosition = event.target instanceof Element ? event.target : null;
      if (!clickPosition?.closest(".cm-editor, input, textarea")) event.preventDefault();
    };
    window.addEventListener("contextmenu", onRequestSystemMenu);
    return () => window.removeEventListener("contextmenu", onRequestSystemMenu);
  }, []);

  // El título de la ventana (visible en Mission Control y el Dock) muestra la nota y si está sin guardar.
  useEffect(() => {
    // Sin ninguna nota abierta, solo «Ant».
    // Con la lista de tareas a la vista, «Tareas».
    const title = areTasksVisible ? uiText.tasks.title : `${visibleNoteWaitsToBeSaved ? "• " : ""}${visibleNoteName ?? "Ant"}`;
    getCurrentWindow().setTitle(title).catch(() => {});
  }, [visibleNoteName, visibleNoteWaitsToBeSaved, areTasksVisible, uiText]);

  /** Ancho de la barra lateral (el panel) en píxeles. */
  const sidebarWidth = settings.ancho_de_la_barra_lateral ?? DEFAULT_SIDEBAR_WIDTH;

  /** Devuelve el foco al editor al cerrar una ventanita. */
  const focusEditor = () => editorControl.current?.focus();

  /** Una carpeta de la cámara como se muestra: el nombre de la cámara y las subcarpetas («Novela / Libro I»). */
  const visiblePlaceInChamber = (folderPath: string) => {
    const chamberName = chamberDisplayName(settings.camara_abierta ?? "", uiText.entry);
    const subfolders = chamberFolder ? folderPath.slice(chamberFolder.length).split(/[\\/]/).filter(Boolean) : [];
    return [chamberName, ...subfolders].join(" / ");
  };

  return (
    <main className="app">
      {/* Franja superior que reemplaza la barra de título nativa (oculta en tauri.conf.json):
          deja espacio a los botones de la ventana y permite arrastrarla. Con pestañas, van ahí,
          sobre la columna del editor (la franja está siempre: el texto no se mueve). */}
      <div
        className="arrastre"
        data-tauri-drag-region
        style={{ paddingLeft: Math.max(isSidebarVisible ? sidebarWidth : 0, WINDOW_BUTTONS_SPACE) }}
      >
        {settings.notas_en_pestanas && notes.openNotes.length > 0 && isChamberVisible && (
          <Tabs
            openNotes={notes.openNotes}
            visibleNoteId={visibleNote?.id ?? null}
            onShowNote={notes.showOpenNote}
            onCloseNote={(noteId) => runShowingErrors(notes.closeNote(noteId))}
          />
        )}
      </div>
      <div className="cuerpo">
        {isSidebarVisible && (
          <Sidebar
            chamberFolder={chamberFolder}
            openChamberName={settings.camara_abierta}
            isChamberEntrance={isChamberEntrance}
            isChamberLocked={!isChamberVisible}
            anthillChambers={visibleChambers}
            encryptedChambers={encryption.encryptedChambers}
            onLockChamber={
              encryption.openChamberState === "desbloqueada" && chamberFolder
                ? () => runShowingErrors(encryption.lockChamber(chamberFolder))
                : null
            }
            chamberTree={chamberTree}
            pinKeys={chamberData.fijados}
            chosenIconsByPin={chamberData.iconos_de_fijados}
            isDiaryModeOn={isDiaryModeOn}
            diaryForWholeAnthill={sharedDiaryFolder ? { folder: sharedDiaryFolder, entries: sharedDiaryEntries } : null}
            visibleNote={visibleNote}
            openNotePaths={settings.notas_en_pestanas ? openNotePaths : null}
            visibleNoteHeadings={visibleNoteHeadings}
            cursorHeadingIndex={headingIndexAtPosition(visibleNoteHeadings, cursorPosition.current)}
            widthInPixels={sidebarWidth}
            onChangeWidth={(widthInPixels) => changeSettings({ ancho_de_la_barra_lateral: widthInPixels })}
            onOpenNoteFromFile={(filePath) => {
              setAreTasksRequested(false);
              runShowingErrors(notes.openNoteFromFile(filePath));
            }}
            onOpenChapter={(notePath, title) => {
              setAreTasksRequested(false);
              runShowingErrors(notes.openChapter(notePath, title));
            }}
            onOpenDailyNote={(chosenDay) => {
              setAreTasksRequested(false);
              runShowingErrors(
                notes.openDailyNote(chosenDay, isDiaryShared ? anthillFolder : null).then(() => {
                  // La nota nueva (y, la primera vez, la carpeta `Daily`) tiene que aparecer.
                  if (!isDiaryShared) return;
                  rereadSharedDiary();
                  void rereadAnthillChambers();
                }),
              );
            }}
            onJumpToHeading={(headingPosition) => {
              setAreTasksRequested(false);
              editorControl.current?.moveCursorTo(headingPosition);
            }}
            onPin={pin}
            onUnpin={unpin}
            onChangePinIcon={changePinIcon}
            onOpenChamber={(chamberName) => runShowingErrors(openChamber(chamberName))}
            onRequestNewChamber={() => setIsDiggingNewChamber(true)}
            onRequestCreate={(whatIsCreated, parentFolder) => setRequestedCreation({ whatIsCreated, parentFolder })}
            justCreatedFolder={justCreatedFolder}
            tasks={tasksFolder !== null ? {
              areOpen: areTasksVisible,
              openCount,
              onPress: () => (areTasksVisible ? closeTasks() : setAreTasksRequested(true)),
              // La carpeta `Tasks` no se muestra en el árbol de la cámara (ni en el de la cámara de la reina).
              hiddenPaths: [tasksFolder],
            } : null}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />
        )}
        <Editor
          ref={editorControl}
          onChangeText={notes.onChangeTextInEditor}
          onCursorMove={onCursorMove}
          editorConfiguration={editorConfiguration}
          textWidth={settings.ancho_del_texto}
          visibleNotePath={visibleNotePath}
          anthillFolder={anthillFolder}
          onPasteImages={pasteImages}
          isHidden={!visibleNote || encryption.isChamberLocked || areTasksVisible}
        />
        {areTasksVisible && tasksFolder && (
          <TasksView
            key={tasksFolder}
            tasksFolder={tasksFolder}
            linksFolder={preparedFolder?.base ?? tasksFolder}
            placeName={areTasksShared && anthillFolder ? fileName(anthillFolder) : chamberDisplayName(settings.camara_abierta ?? "", uiText.entry)}
            newNotesSubfolder={fileName(tasksFolder)}
            notesWithCheckboxes={notesWithCheckboxes}
            store={DISK_STORE}
            options={taskOptions}
            changeOptions={changeTaskOptions}
            onOpenNote={(notePath, lineNumber) => {
              closeTasks();
              // La nota puede ser nueva (Shift+O): que aparezca en el árbol.
              rereadChamberTree();
              runShowingErrors(lineNumber === undefined ? notes.openNoteFromFile(notePath) : notes.openNoteAtLine(notePath, lineNumber));
            }}
            prepareNoteChange={async () => {
              await notes.saveAllChangedNotes();
            }}
            onChangeNote={() => runShowingErrors(notes.reloadNotesChangedOutsideAnt())}
            onClose={() => {
              closeTasks();
              focusEditor();
            }}
            onError={showError}
            onChangeOpenCount={setCount}
          />
        )}
        {encryption.isChamberLocked && chamberFolder && !areTasksVisible && (
          <UnlockChamber
            key={chamberFolder}
            chamberName={chamberDisplayName(settings.camara_abierta ?? "", uiText.entry)}
            onUnlock={unlockChamber}
          />
        )}
        {!visibleNote && chamberFolder && isChamberVisible && !areTasksVisible && (
          <NewNoteInvitation
            chamberName={chamberDisplayName(settings.camara_abierta ?? "", uiText.entry)}
            newNoteShortcut={shortcutText(actionShortcut(settings.atajos_de_teclado, "nota_nueva"), ES_MAC)}
            onCreateNewNote={() => setRequestedCreation({ whatIsCreated: "note", parentFolder: chamberFolder })}
          />
        )}
      </div>
      {isCompileOpen && !isWelcomeVisible && (
        <Compile
          chamberFolder={chamberFolder}
          chamberTree={chamberTree}
          visibleNotePath={visibleNotePath}
          settings={settings}
          writerModeOptions={hasActiveTypography(editorOptions) ? editorOptions : null}
          openNoteTextByPath={notes.openNoteTextByPath}
          changeSettings={changeSettings}
          savedOptionsByFolder={chamberData.opciones_de_compilacion_por_carpeta}
          onRememberOptions={(folderPath, options) =>
            changeChamberData(({ opciones_de_compilacion_por_carpeta }) => ({
              opciones_de_compilacion_por_carpeta: { ...opciones_de_compilacion_por_carpeta, [folderPath]: options },
            }))
          }
          onClose={() => {
            setIsCompileOpen(false);
            focusEditor();
          }}
        />
      )}
      {isSettingsOpen && !isWelcomeVisible && (
        <SettingsModal
          settings={settings}
          changeSettings={changeSettings}
          anthillChambers={visibleChambers}
          hiddenChambers={existingHiddenChambers}
          onHideChamber={hideFolder}
          onOpenChamber={(chamberName) => runShowingErrors(openChamber(chamberName))}
          onChooseAnthill={(chosenFolder) => runShowingErrors(chooseAnthill(chosenFolder))}
          onRenameChamber={renameAChamber}
          onRequestNewChamber={() => setIsDiggingNewChamber(true)}
          encryptedChambers={encryption.encryptedChambers}
          editorOptions={editorOptions}
          changeEditorOptions={changeEditorOptions}
          chamberDiaryMode={isChamberEntrance || !chamberFolder ? null : isDiaryModeOn}
          changeDiaryMode={changeDiaryMode}
          chamberTasksMode={isChamberEntrance || !chamberFolder ? null : shownTasksMode.current}
          changeTasksMode={changeTasksMode}
          chamberTaskOptions={completeOptions(chamberData.opciones_de_tareas)}
          changeChamberTaskOptions={changeOpenChamberTaskOptions}
          anthillTaskOptions={anthillTaskOptions}
          changeAnthillTaskOptions={changeAnthillTaskOptions}
          chamberAppearance={areFromOpenChamber ? openChamberAppearance : null}
          changeChamberAppearance={changeChamberAppearance}
          showError={showError}
          onRequestEncryption={(whatIsDone, chamberName) => setRequestedEncryption({ whatIsDone, chamberName })}
          onClose={() => {
            setIsSettingsOpen(false);
            focusEditor();
          }}
        />
      )}
      {isWelcomeVisible && (
        <Welcome
          language={validLanguage(settings.idioma)}
          onChangeLanguage={(chosenLanguage) => changeSettings({ idioma: chosenLanguage })}
          anthillFolder={anthillFolder}
          anthillChambers={visibleChambers}
          onChooseAnthill={chooseAnthill}
          onChooseChamber={openChamber}
          startAtChambers={Boolean(anthillFolder) && needsChamberChoice}
          onClose={needsChamberChoice ? undefined : () => setIsWelcomeRequested(false)}
        />
      )}
      {requestedCreation && chamberFolder && !isWelcomeVisible && (
        <NewNoteOrFolder
          whatIsCreated={requestedCreation.whatIsCreated}
          parentFolder={requestedCreation.parentFolder}
          visiblePlace={visiblePlaceInChamber(requestedCreation.parentFolder)}
          onCreate={async (createdPath) => {
            setRequestedCreation(null);
            if (requestedCreation.whatIsCreated === "folder") setJustCreatedFolder(createdPath);
            else await notes.openNoteFromFile(createdPath).catch(showError);
            // Lo nuevo aparece en el árbol; una nota suelta en la raíz también hace aparecer la «Entrada».
            rereadChamberTree();
            void rereadAnthillChambers();
            focusEditor();
          }}
          onClose={() => {
            setRequestedCreation(null);
            focusEditor();
          }}
        />
      )}
      {requestedEncryption && anthillFolder && (
        <EncryptChamber
          whatIsDone={requestedEncryption.whatIsDone}
          chamberName={requestedEncryption.chamberName}
          onConfirm={async (password) => {
            const folder = chamberPath(anthillFolder, requestedEncryption.chamberName);
            if (requestedEncryption.whatIsDone === "encrypt") await encryption.encryptAChamber(folder, password);
            else await encryption.removeChamberEncryption(folder, password);
            setRequestedEncryption(null);
          }}
          onClose={() => setRequestedEncryption(null)}
        />
      )}
      {isDiggingNewChamber && anthillFolder && !isWelcomeVisible && (
        <NewChamber
          anthillFolder={anthillFolder}
          anthillChambers={anthillChambers ?? []}
          onDigChamber={openChamber} onClose={() => setIsDiggingNewChamber(false)} />
      )}
      <StatusBar
        noteName={visibleNoteName}
        waitsToBeSaved={visibleNoteWaitsToBeSaved}
        textToCount={visibleNote ? visibleNote.lastKnownText : null}
        errorMessage={errorMessage}
      />
    </main>
  );
}

export default App;

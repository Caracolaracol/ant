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
import { Editor, ControlDelEditor } from "./editor/Editor";
import { createWriterModeConfiguration } from "./editor/writer";
import { BarraLateral } from "./sidebar/Sidebar";
import { DEFAULT_SIDEBAR_WIDTH } from "./sidebar/useEdgeDrag";
import { BarraDeEstado } from "./StatusBar";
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

function App({ initialSettings: initialSettings }: { initialSettings: Settings }) {
  const controlDelEditor = useRef<ControlDelEditor>(null);
  const uiText = useUiText();
  const [mensajeDeError, setErrorMessage] = useState<string | null>(null);
  const [barraLateralVisible, setBarraLateralVisible] = useState(true);

  /** Muestra un error en la barra de estado (los de las cámaras cifradas, en el idioma de la app). */
  const latestUiText = useRef(uiText);
  latestUiText.current = uiText;
  const mostrarError = useCallback((error: unknown) => setErrorMessage(errorText(error, latestUiText.current)), []);
  /** Corre una acción del usuario: si sale bien, borra el error anterior; si falla, lo muestra. */
  const ejecutarMostrandoErrores = useCallback(
    (action: Promise<unknown>) => void action.then(() => setErrorMessage(null), mostrarError),
    [mostrarError],
  );

  const { settings: ajustes, latestSettings: ajustesVigentes, changeSettings: cambiarAjustes } = useSavedSettings(initialSettings, mostrarError);
  const carpetaDelHormiguero = ajustes.hormiguero;
  const {
    anthillChambers: camarasDelHormiguero,
    rereadAnthillChambers: releerCamarasDelHormiguero,
    hiddenFolders: carpetasIgnoradas,
    hideFolder: ignorarCarpeta,
    anthillTaskOptions: opcionesDeTareasDelHormiguero,
    changeAnthillTaskOptions: cambiarOpcionesDeTareasDelHormiguero,
  } = useAnthillChambers(carpetaDelHormiguero, mostrarError);
  const carpetaDeLaCamara = openChamberFolder(ajustes, camarasDelHormiguero);

  // Diario para todo el hormiguero: su carpeta `Daily` está en la raíz, aparte de las cámaras (no
  // se muestra como una cámara más), y su árbol se lee aparte para marcar los días con nota. Si la
  // carpeta todavía no existe, se crea con la primera nota diaria.
  const isDiaryShared = ajustes.diario_para_todo_el_hormiguero && carpetaDelHormiguero !== null;
  const anthillDiaryName = isDiaryShared ? anthillDiaryFolderName(camarasDelHormiguero ?? []) : null;
  const sharedDiaryFolder = isDiaryShared && carpetaDelHormiguero
    ? chamberPath(carpetaDelHormiguero, anthillDiaryName ?? DIARY_FOLDER_NAME)
    : null;
  // Tareas para todo el hormiguero: su `todo.txt` va en la carpeta `Tasks` de la «Queen's chamber»
  // (una cámara más, que se crea si no existe); el botón Tareas está en todas las cámaras.
  const areTasksShared = ajustes.tareas_para_todo_el_hormiguero && carpetaDelHormiguero !== null;
  const { chamberTree: sharedDiaryEntries, rereadChamberTree: rereadSharedDiary } = useChamberTree(
    anthillDiaryName ? sharedDiaryFolder : null,
    false,
    mostrarError,
  );
  // Las cámaras que se ofrecen (selector, Ajustes, bienvenida): sin la carpeta del diario para todo
  // ni las que el usuario ignoró, salvo que sea justo la cámara abierta. «Cámara nueva» sí las
  // cuenta, para no repetir el nombre. Ajustes → General muestra aparte las ignoradas.
  const chambersWithoutDiary = useMemo(
    () => (camarasDelHormiguero ?? []).filter((nombre) => nombre !== anthillDiaryName || nombre === ajustes.camara_abierta),
    [camarasDelHormiguero, anthillDiaryName, ajustes.camara_abierta],
  );
  const visibleChambers = useMemo(
    () => chambersWithoutHidden(chambersWithoutDiary, carpetasIgnoradas, ajustes.camara_abierta),
    [chambersWithoutDiary, carpetasIgnoradas, ajustes.camara_abierta],
  );
  const existingHiddenChambers = chambersWithoutDiary.filter((nombre) => !visibleChambers.includes(nombre));
  // En la «Entrada» (las notas sueltas de la raíz) el árbol y lo que es de la cámara cambian: lo
  // que está en las subcarpetas del hormiguero es de las otras cámaras.
  const laCamaraEsLaEntrada = isEntrance(ajustes.camara_abierta);

  // Cámaras cifradas: si la abierta está bloqueada, no se lee su árbol ni se muestra nada de ella
  // hasta desbloquearla. Al bloquearla se guardan y cierran sus notas y el editor olvida su texto
  // (las notas abiertas se crean más abajo: se llega a ellas por una ref).
  const closeNotesInside = useRef<(carpeta: string) => Promise<void>>(async () => {});
  // Al bloquear se cierran sus notas, pero la última nota abierta se sigue recordando: al volver a
  // desbloquear la cámara (o al entrar de nuevo) se abre esa.
  const areNotesClosingForLock = useRef(false);
  const encryption = useChamberEncryption({
    anthillFolder: carpetaDelHormiguero,
    anthillChambers: camarasDelHormiguero,
    chamberFolder: carpetaDeLaCamara,
    async prepareToLock(folder) {
      const isVisibleNoteClosing = notaVisible?.filePath && isInside(notaVisible.filePath, folder);
      if (isVisibleNoteClosing) areNotesClosingForLock.current = true;
      try {
        await closeNotesInside.current(folder);
      } catch (error) {
        if (isVisibleNoteClosing) areNotesClosingForLock.current = false;
        throw error;
      }
      controlDelEditor.current?.forgetNotesInside(folder);
    },
    showError: mostrarError,
  });
  // Mientras no se sabe si está bloqueada (un instante, al cambiar de cámara) se trata como bloqueada.
  const isChamberVisible = encryption.openChamberState === "sin_cifrar" || encryption.openChamberState === "desbloqueada";
  const { chamberTree: arbolDeLaCamara, rereadChamberTree: releerArbolDeLaCamara } = useChamberTree(isChamberVisible ? carpetaDeLaCamara : null, laCamaraEsLaEntrada, mostrarError);
  const { datosDeLaCamara: chamberData, areFromOpenChamber: areFromOpenChamber, changeChamberData: cambiarDatosDeLaCamara, waitForChamberSave: esperarGuardadoDeLaCamara } = useChamberData({
    anthillFolder: carpetaDelHormiguero,
    chamberName: ajustes.camara_abierta,
    chamberFolder: carpetaDeLaCamara,
    latestSettings: ajustesVigentes,
    changeSettings: cambiarAjustes,
    showError: mostrarError,
  });
  const notes = useOpenNotes({
    controlDelEditor,
    openChamberFolder: carpetaDeLaCamara,
    rereadChamberTree: releerArbolDeLaCamara,
    showError: mostrarError,
    withTabs: ajustes.notas_en_pestanas,
  });
  const { notaVisible } = notes;
  // Con pestañas, las notas abiertas se resaltan en el árbol de la barra lateral.
  const rutasDeLasNotasAbiertas = useMemo(
    () => new Set(notes.openNotes.flatMap((note) => (note.filePath ? [note.filePath] : []))),
    [notes.openNotes],
  );

  // Al apagar las pestañas (Ajustes → Editor) queda abierta solo la nota que se ve.
  const hadTabsBefore = useRef(ajustes.notas_en_pestanas);
  useEffect(() => {
    if (hadTabsBefore.current && !ajustes.notas_en_pestanas) ejecutarMostrandoErrores(notes.keepOnlyVisibleNote());
    hadTabsBefore.current = ajustes.notas_en_pestanas;
  }, [ajustes.notas_en_pestanas]);
  const closeNotesWithFile = notes.closeNotesWithFile;
  closeNotesInside.current = closeNotesWithFile;

  /**
   * Desbloquea la cámara abierta con su contraseña y, si no hay ninguna nota a la vista, abre la
   * última que se usó si es de esa cámara.
   */
  const unlockChamber = async (password: string) => {
    await encryption.unlockOpenChamber(password);
    const lastNotePath = ajustesVigentes.current.ultima_nota_abierta;
    if (!notes.notaVisible && lastNotePath && carpetaDeLaCamara && isInChamber(lastNotePath, carpetaDeLaCamara, laCamaraEsLaEntrada)) {
      ejecutarMostrandoErrores(notes.openNoteFromFile(lastNotePath));
    }
  };

  // Imágenes arrastradas o pegadas en la nota visible (se guardan junto a ella).
  const { pasteImages: pegarImagenes } = useNoteImages({
    controlDelEditor,
    visibleNotePath: notaVisible?.filePath ?? null,
    anthillFolder: carpetaDelHormiguero,
    openNoteFromFile: notes.openNoteFromFile,
    runShowingErrors: ejecutarMostrandoErrores,
  });

  // Ventanita «Nota nueva» o «Carpeta nueva»: qué se crea y dónde, o null si está cerrada. Se
  // pide con clic derecho en la barra lateral (en una carpeta, junto a una nota o en la cámara), o
  // con Cmd+N (la nota).
  const [requestedCreation, setRequestedCreation] = useState<{ whatIsCreated: WhatIsCreated; parentFolder: string } | null>(null);
  // La última carpeta creada, para que la barra lateral la despliegue.
  const [carpetaRecienCreada, setJustCreatedFolder] = useState<string | null>(null);

  /**
   * «Nota nueva» de Cmd+N: junto a la nota visible si es de la cámara (así los
   * capítulos de «Libro I» quedan juntos) o, si no, en la cámara misma.
   */
  const pedirNotaNueva = () => {
    if (carpetaDeLaCamara && !isChamberVisible) return; // Cámara cifrada bloqueada: primero hay que desbloquearla.
    if (!carpetaDeLaCamara) return notes.openBlankNote();
    const visibleNotePath = notaVisible?.filePath;
    const isVisibleNoteInChamber = visibleNotePath && isInChamber(visibleNotePath, carpetaDeLaCamara, laCamaraEsLaEntrada);
    setRequestedCreation({ whatIsCreated: "nota", parentFolder: isVisibleNoteInChamber ? folderContaining(visibleNotePath) : carpetaDeLaCamara });
  };

  useKeyboardShortcuts(
    {
      requestNewNote: pedirNotaNueva,
      openNoteWithDialog: notes.openNoteWithDialog,
      saveVisibleNote: notes.saveVisibleNote,
      goToNeighborNote: notes.goToNeighborNote,
      // Cmd+W cierra la nota que se ve solo con pestañas (sin ellas no hace nada: no cierra la ventana).
      closeVisibleNote: ajustes.notas_en_pestanas ? notes.closeVisibleNote : null,
      toggleSidebar: () => setBarraLateralVisible((visible) => !visible),
      toggleTasks: () => (areTasksVisible ? closeTasks() : carpetaDeLasTareas !== null && setAreTasksRequested(true)),
    },
    ajustes.atajos_de_teclado,
    () => setErrorMessage(null),
    mostrarError,
  );

  // Lo que se abre encima del editor desde el menú: «Compilar y exportar», Ajustes, «Cámara
  // nueva» y la bienvenida (que también aparece sola mientras falte el hormiguero o la cámara).
  const [isCompileOpen, setIsCompileOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isDiggingNewChamber, setIsDiggingNewChamber] = useState(false);
  // Ventanita para cifrar una cámara o quitarle el cifrado (desde Ajustes → General), o null.
  const [requestedEncryption, setRequestedEncryption] = useState<{ whatIsDone: "cifrar" | "quitar_cifrado"; chamberName: string } | null>(null);
  const [isWelcomeRequested, setIsWelcomeRequested] = useState(false);
  useRustEvent(RUST_EVENTS.openCompile, useCallback(() => setIsCompileOpen(true), []));
  useRustEvent(RUST_EVENTS.openSettings, useCallback(() => setIsSettingsOpen(true), []));
  useRustEvent(RUST_EVENTS.digNewChamber, useCallback(() => setIsDiggingNewChamber(true), []));
  useRustEvent(RUST_EVENTS.openWelcome, useCallback(() => setIsWelcomeRequested(true), []));
  const needsChamberChoice = !carpetaDeLaCamara;
  const isWelcomeVisible = isWelcomeRequested || needsChamberChoice;

  /** Usa la carpeta elegida en la bienvenida como hormiguero; la cámara se elige en la página siguiente. */
  const chooseAnthill = useCallback(async (chosenAnthillFolder: string) => {
    if (chosenAnthillFolder === ajustesVigentes.current.hormiguero) return;
    await closeNotesWithFile();
    cambiarAjustes({ ...changesToChooseAnthill(chosenAnthillFolder), ultima_nota_abierta: null });
  }, [closeNotesWithFile, cambiarAjustes, ajustesVigentes]);

  /**
   * Abre una cámara (recién cavada o que ya existía) y cierra lo que se abrió para elegirla. Antes
   * relee la lista de cámaras, así una recién cavada ya está en ella y no parece que falta.
   */
  const openChamber = useCallback(async (chamberName: string) => {
    if (chamberName !== ajustesVigentes.current.camara_abierta) {
      await releerCamarasDelHormiguero();
      // Si no se puede guardar la nota, no cambia de cámara ni pierde lo escrito.
      await closeNotesWithFile();
      cambiarAjustes({ camara_abierta: chamberName, ultima_nota_abierta: null });
    }
    setIsDiggingNewChamber(false);
    setIsWelcomeRequested(false);
  }, [ajustesVigentes, closeNotesWithFile, cambiarAjustes, releerCamarasDelHormiguero]);

  /** Guarda lo abierto antes de mover la carpeta y vuelve a abrir la nota con su nueva ruta. */
  const renameAChamber = async (previousName: string, newName: string) => {
    const anthill = ajustesVigentes.current.hormiguero;
    if (!anthill) return;
    const rutaAnterior = chamberPath(anthill, previousName);
    await esperarGuardadoDeLaCamara(rutaAnterior);
    const rutaVisible = notaVisible?.filePath;
    const movingNote = rutaVisible && isInside(rutaVisible, rutaAnterior) ? rutaVisible : null;
    const isEncrypted = encryption.encryptedChambers.includes(previousName) ||
      (rutaAnterior === carpetaDeLaCamara && encryption.openChamberState === "desbloqueada");
    if (movingNote) areNotesClosingForLock.current = true;
    try {
      await closeNotesWithFile(rutaAnterior);
    } catch (error) {
      if (movingNote) areNotesClosingForLock.current = false;
      throw error;
    }

    let nameOnDisk: string;
    try {
      nameOnDisk = await renameChamber(anthill, previousName, newName);
    } catch (error) {
      if (movingNote) await notes.openNoteFromFile(movingNote).catch(mostrarError);
      throw error;
    }
    controlDelEditor.current?.forgetNotesInside(rutaAnterior);
    await releerCamarasDelHormiguero();
    const currentSettings = ajustesVigentes.current;
    const changes = changesWhenRenamingChamber(
      movingNote ? { ...currentSettings, ultima_nota_abierta: movingNote } : currentSettings,
      previousName,
      nameOnDisk,
    );
    cambiarAjustes(changes);
    // Si era cifrada, la nota se volverá a abrir solo después de desbloquear la nueva ruta.
    if (movingNote && changes.ultima_nota_abierta && !isEncrypted) {
      await notes.openNoteFromFile(changes.ultima_nota_abierta).catch(mostrarError);
    }
  };

  // Fijados de la cámara abierta: se guardan en su archivo de `.ant/`, no en los ajustes.

  /** Fija una carpeta, nota o capítulo arriba de la barra lateral. */
  const pin = useCallback((clave: string) => {
    cambiarDatosDeLaCamara(({ fijados }) => (fijados.includes(clave) ? {} : { fijados: [...fijados, clave] }));
  }, [cambiarDatosDeLaCamara]);

  /** Quita un fijado, y su icono si tenía uno elegido. */
  const unpin = useCallback((clave: string) => {
    cambiarDatosDeLaCamara(({ fijados, iconos_de_fijados }) => {
      const { [clave]: _iconoQueSeQuita, ...remainingIcons } = iconos_de_fijados;
      return { fijados: fijados.filter((pinnedKey) => pinnedKey !== clave), iconos_de_fijados: remainingIcons };
    });
  }, [cambiarDatosDeLaCamara]);

  /** Cambia el icono de un fijado; `null` vuelve al de su tipo. */
  const changePinIcon = useCallback((clave: string, icon: string | null) => {
    cambiarDatosDeLaCamara(({ iconos_de_fijados }) => {
      const pinIcons = { ...iconos_de_fijados };
      if (icon) pinIcons[clave] = icon;
      else delete pinIcons[clave];
      return { iconos_de_fijados: pinIcons };
    });
  }, [cambiarDatosDeLaCamara]);

  // Títulos de la nota visible y el título donde está el cursor. La posición del cursor va en una
  // ref y no en el estado: cambia en cada movimiento del mouse al seleccionar, y si cada cambio
  // volviera a dibujar la ventana, el scroll al seleccionar texto largo perdería cuadros. Solo se
  // vuelve a dibujar cuando el cursor pasa a otro título.
  const visibleNoteText = notaVisible?.lastKnownText ?? "";
  const titulosDeLaNotaVisible = useMemo(() => extractNoteHeadings(visibleNoteText), [visibleNoteText]);
  const latestHeadings = useRef(titulosDeLaNotaVisible);
  latestHeadings.current = titulosDeLaNotaVisible;
  const cursorPosition = useRef(0);
  const [, setCursorHeadingIndex] = useState(-1);
  const alMoverCursor = useCallback((position: number) => {
    cursorPosition.current = position;
    setCursorHeadingIndex(headingIndexAtPosition(latestHeadings.current, position));
  }, []);

  // Opciones del editor de la cámara abierta (cada cámara tiene las suyas, en sus datos de `.ant/`;
  // la que no eligió usa las de los ajustes generales) y, para el editor, ya resueltas: las del
  // escritor, con las comillas según el idioma.
  const editorOptions = chamberEditorOptions(chamberData, ajustes);
  const configuracionDelEditor = useMemo(
    () => ({ options: editorOptions, writer: createWriterModeConfiguration(editorOptions, validLanguage(ajustes.idioma)) }),
    [JSON.stringify(editorOptions), ajustes.idioma],
  );
  // Modo diario de la cámara abierta (cada cámara tiene el suyo). Al cambiar de cámara, mientras se
  // leen sus datos se mantiene el de antes: así el calendario no aparece y desaparece de más.
  const shownDiaryMode = useRef(false);
  if (areFromOpenChamber) shownDiaryMode.current = chamberDiaryMode(chamberData, ajustes);
  const modoDiarioActivo = shownDiaryMode.current;
  /** Activa o apaga el modo diario de la cámara abierta (se guarda en sus datos de `.ant/`). */
  const changeDiaryMode = (isActive: boolean) => cambiarDatosDeLaCamara(() => ({ modo_diario: isActive }));

  // Lista de tareas (ver `tareas/`): una para todo el hormiguero o la de la cámara abierta, si la
  // tiene (la «Entrada» no puede). Va en una carpeta `Tasks` dentro de la cámara de la reina o de la
  // cámara, que se crea al activarla (y nunca se borra al desactivarla). Como el diario, mientras
  // se leen los datos de otra cámara se mantiene lo de antes.
  const shownTasksMode = useRef(false);
  if (areFromOpenChamber) shownTasksMode.current = !laCamaraEsLaEntrada && chamberTasksMode(chamberData);
  const tasksBaseFolder = areTasksShared && carpetaDelHormiguero
    ? chamberPath(carpetaDelHormiguero, queensChamberName(camarasDelHormiguero ?? []))
    : shownTasksMode.current && carpetaDeLaCamara !== null && isChamberVisible ? carpetaDeLaCamara : null;
  // La carpeta `Tasks` ya creada (Rust devuelve su ruta, que puede ser una «tasks» que ya existía).
  const [preparedFolder, setPreparedFolder] = useState<{ base: string; tasks: string } | null>(null);
  useEffect(() => {
    // Sin lista no se prepara nada (y no se borra nada); al volver a activarla se busca de nuevo la
    // carpeta `Tasks` que exista y se usa tal cual, con sus archivos.
    if (!tasksBaseFolder) return setPreparedFolder(null);
    if (preparedFolder?.base === tasksBaseFolder) return;
    let isStillCurrent = true;
    // Antes, el `todo.txt` iba en la raíz de la cámara, o en una `Tasks` de la raíz del hormiguero: se muda.
    const previousFolder = areTasksShared && carpetaDelHormiguero ? chamberPath(carpetaDelHormiguero, TASK_NOTES_FOLDER) : tasksBaseFolder;
    prepareTasksFolder(tasksBaseFolder, previousFolder).then((taskFolder) => {
      if (!isStillCurrent) return;
      setPreparedFolder({ base: tasksBaseFolder, tasks: taskFolder });
      // La cámara de la reina puede ser nueva, y la carpeta `Tasks` no tiene que verse en el árbol.
      void releerCamarasDelHormiguero();
      releerArbolDeLaCamara();
    }, mostrarError);
    return () => {
      isStillCurrent = false;
    };
  }, [tasksBaseFolder]);
  const carpetaDeLasTareas = preparedFolder && preparedFolder.base === tasksBaseFolder ? preparedFolder.tasks : null;
  const [areTasksRequested, setAreTasksRequested] = useState(false);
  const areTasksVisible = areTasksRequested && carpetaDeLasTareas !== null;
  /** Cambia cómo se ve la lista de tareas de la cámara abierta (en sus datos de `.ant/`). */
  const changeChamberTaskOptionsNow = useCallback(
    (changes: Partial<TaskOptions>) => cambiarDatosDeLaCamara((data) => ({ opciones_de_tareas: { ...completeOptions(data.opciones_de_tareas), ...changes } })),
    [cambiarDatosDeLaCamara],
  );
  // Cómo se ve la lista: la del hormiguero (en `.ant/hormiguero.json`) o la de la cámara.
  const taskOptions = areTasksShared ? opcionesDeTareasDelHormiguero : completeOptions(chamberData.opciones_de_tareas);
  const changeTaskOptions = areTasksShared ? cambiarOpcionesDeTareasDelHormiguero : changeChamberTaskOptionsNow;
  // Dónde se buscan las casillas de las notas: en todo el hormiguero, o en la cámara de la lista.
  const notasConCasillas = { folder: (areTasksShared ? carpetaDelHormiguero : tasksBaseFolder) ?? "", onlyLooseNotes: false };
  const { openCount: cuantasAbiertas, setCount: cambiarCuenta, rereadCount: releerCuenta } = useOpenTaskCount(
    carpetaDeLasTareas,
    taskOptions.tareas_de_las_notas && notasConCasillas.folder ? notasConCasillas : null,
  );
  /** Activa o apaga la lista de tareas de la cámara abierta (se guarda en sus datos de `.ant/`). */
  const changeTasksMode = (isActive: boolean) => cambiarDatosDeLaCamara(() => ({ modo_tareas: isActive }));
  /** Vuelve a las notas desde la lista de tareas (y pone al día la cuenta del botón). */
  const closeTasks = () => {
    setAreTasksRequested(false);
    releerCuenta();
  };
  // Al pasar a otra nota (desde la barra, Cmd+O, la nota siguiente…), se vuelve a las notas.
  const idDeLaNotaVisible = notaVisible?.id ?? null;
  useEffect(() => setAreTasksRequested(false), [idDeLaNotaVisible]);

  /** Cambia opciones del editor de la cámara abierta (se guardan en sus datos de `.ant/`, ya con la forma nueva). */
  const changeEditorOptions = (changes: Partial<EditorOptions>) =>
    cambiarDatosDeLaCamara((data) => ({
      opciones_del_editor: { ...chamberEditorOptions(data, ajustesVigentes.current), ...changes },
      editor: null,
    }));

  // Apariencia que se ve: la propia de la cámara abierta (si tiene una y se permite) o la de todo
  // el hormiguero. Al cambiar de cámara, mientras se leen sus datos, queda la de antes.
  const openChamberAppearance = chamberData.apariencia ? fullAppearance(chamberData.apariencia) : null;
  const shownAppearance = visibleAppearance(ajustes, openChamberAppearance);
  const shownAppearanceAsText = JSON.stringify(shownAppearance);
  useEffect(() => applyAppearance(shownAppearance), [shownAppearanceAsText]);
  /** Le da a la cámara abierta su propia apariencia (o `null`: vuelve a la del hormiguero). */
  const changeChamberAppearance = (appearance: Appearance | null) => cambiarDatosDeLaCamara(() => ({ apariencia: appearance }));

  const visibleNoteName = !notaVisible ? null : notaVisible.filePath ? fileName(notaVisible.filePath) : uiText.untitled;
  const visibleNoteWaitsToBeSaved = notaVisible !== null && waitsToBeSaved(notaVisible);

  // Al entrar a la app se vuelve a abrir la última nota (si todavía existe); si no había, la app
  // arranca sin notas, con la invitación a crear una. Nunca se crea una nota de la nada.
  const triedToOpenLastNote = useRef(false);
  useEffect(() => {
    if (triedToOpenLastNote.current) return;
    triedToOpenLastNote.current = true;
    const lastNotePath = initialSettings.ultima_nota_abierta;
    // Si es de una cámara cifrada bloqueada, se sigue recordando: se abre al desbloquearla.
    if (lastNotePath) {
      notes.openNoteFromFile(lastNotePath).catch((error) => !isChamberLockedError(error) && cambiarAjustes({ ultima_nota_abierta: null }));
    }
  }, []);

  // Se recuerda la última nota abierta (o que no quedó ninguna, al cerrar la última). Una nota en
  // blanco sin archivo no cambia lo recordado.
  const rutaDeLaNotaVisible = notaVisible?.filePath ?? null;
  useEffect(() => {
    if (notaVisible && !rutaDeLaNotaVisible) return;
    if (areNotesClosingForLock.current) {
      areNotesClosingForLock.current = false;
      if (!notaVisible) return;
    }
    if (rutaDeLaNotaVisible !== ajustesVigentes.current.ultima_nota_abierta) cambiarAjustes({ ultima_nota_abierta: rutaDeLaNotaVisible });
  }, [rutaDeLaNotaVisible, notaVisible === null]);

  // Sin el menú de clic derecho del sistema (que en la ventana solo ofrece «Recargar» o
  // «Inspeccionar»): la barra lateral tiene el suyo (`MenuContextual`). Se deja en el editor y en
  // los campos de texto, donde trae cortar, copiar, pegar y las sugerencias del corrector.
  useEffect(() => {
    const onRequestSystemMenu = (evento: MouseEvent) => {
      const clickPosition = evento.target instanceof Element ? evento.target : null;
      if (!clickPosition?.closest(".cm-editor, input, textarea")) evento.preventDefault();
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
  const sidebarWidth = ajustes.ancho_de_la_barra_lateral ?? DEFAULT_SIDEBAR_WIDTH;

  /** Devuelve el foco al editor al cerrar una ventanita. */
  const focusEditor = () => controlDelEditor.current?.focus();

  /** Una carpeta de la cámara como se muestra: el nombre de la cámara y las subcarpetas («Novela / Libro I»). */
  const visiblePlaceInChamber = (folderPath: string) => {
    const chamberName = chamberDisplayName(ajustes.camara_abierta ?? "", uiText.entry);
    const subfolders = carpetaDeLaCamara ? folderPath.slice(carpetaDeLaCamara.length).split(/[\\/]/).filter(Boolean) : [];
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
        style={{ paddingLeft: Math.max(barraLateralVisible ? sidebarWidth : 0, WINDOW_BUTTONS_SPACE) }}
      >
        {ajustes.notas_en_pestanas && notes.openNotes.length > 0 && isChamberVisible && (
          <Tabs
            openNotes={notes.openNotes}
            visibleNoteId={notaVisible?.id ?? null}
            onShowNote={notes.showOpenNote}
            onCloseNote={(noteId) => ejecutarMostrandoErrores(notes.closeNote(noteId))}
          />
        )}
      </div>
      <div className="cuerpo">
        {barraLateralVisible && (
          <BarraLateral
            chamberFolder={carpetaDeLaCamara}
            openChamberName={ajustes.camara_abierta}
            isChamberEntrance={laCamaraEsLaEntrada}
            isChamberLocked={!isChamberVisible}
            anthillChambers={visibleChambers}
            encryptedChambers={encryption.encryptedChambers}
            onLockChamber={
              encryption.openChamberState === "desbloqueada" && carpetaDeLaCamara
                ? () => ejecutarMostrandoErrores(encryption.lockChamber(carpetaDeLaCamara))
                : null
            }
            chamberTree={arbolDeLaCamara}
            pinKeys={chamberData.fijados}
            chosenIconsByPin={chamberData.iconos_de_fijados}
            isDiaryModeOn={modoDiarioActivo}
            diaryForWholeAnthill={sharedDiaryFolder ? { folder: sharedDiaryFolder, entries: sharedDiaryEntries } : null}
            visibleNote={notaVisible}
            openNotePaths={ajustes.notas_en_pestanas ? rutasDeLasNotasAbiertas : null}
            visibleNoteHeadings={titulosDeLaNotaVisible}
            cursorHeadingIndex={headingIndexAtPosition(titulosDeLaNotaVisible, cursorPosition.current)}
            widthInPixels={sidebarWidth}
            onChangeWidth={(widthInPixels) => cambiarAjustes({ ancho_de_la_barra_lateral: widthInPixels })}
            onOpenNoteFromFile={(filePath) => {
              setAreTasksRequested(false);
              ejecutarMostrandoErrores(notes.openNoteFromFile(filePath));
            }}
            onOpenChapter={(notePath, title) => {
              setAreTasksRequested(false);
              ejecutarMostrandoErrores(notes.openChapter(notePath, title));
            }}
            onOpenDailyNote={(chosenDay) => {
              setAreTasksRequested(false);
              ejecutarMostrandoErrores(
                notes.openDailyNote(chosenDay, isDiaryShared ? carpetaDelHormiguero : null).then(() => {
                  // La nota nueva (y, la primera vez, la carpeta `Daily`) tiene que aparecer.
                  if (!isDiaryShared) return;
                  rereadSharedDiary();
                  void releerCamarasDelHormiguero();
                }),
              );
            }}
            onJumpToHeading={(headingPosition) => {
              setAreTasksRequested(false);
              controlDelEditor.current?.moveCursorTo(headingPosition);
            }}
            onPin={pin}
            onUnpin={unpin}
            onChangePinIcon={changePinIcon}
            onOpenChamber={(chamberName) => ejecutarMostrandoErrores(openChamber(chamberName))}
            onRequestNewChamber={() => setIsDiggingNewChamber(true)}
            onRequestCreate={(queSeCrea, carpetaDondeCrearla) => setRequestedCreation({ whatIsCreated: queSeCrea, parentFolder: carpetaDondeCrearla })}
            justCreatedFolder={carpetaRecienCreada}
            tasks={carpetaDeLasTareas !== null ? {
              areOpen: areTasksVisible,
              openCount: cuantasAbiertas,
              onPress: () => (areTasksVisible ? closeTasks() : setAreTasksRequested(true)),
              // La carpeta `Tasks` no se muestra en el árbol de la cámara (ni en el de la cámara de la reina).
              hiddenPaths: [carpetaDeLasTareas],
            } : null}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />
        )}
        <Editor
          ref={controlDelEditor}
          onChangeText={notes.onChangeTextInEditor}
          alMoverCursor={alMoverCursor}
          editorConfiguration={configuracionDelEditor}
          textWidth={ajustes.ancho_del_texto}
          visibleNotePath={rutaDeLaNotaVisible}
          anthillFolder={carpetaDelHormiguero}
          onPasteImages={pegarImagenes}
          isHidden={!notaVisible || encryption.isChamberLocked || areTasksVisible}
        />
        {areTasksVisible && carpetaDeLasTareas && (
          <TasksView
            key={carpetaDeLasTareas}
            tasksFolder={carpetaDeLasTareas}
            linksFolder={preparedFolder?.base ?? carpetaDeLasTareas}
            placeName={areTasksShared && carpetaDelHormiguero ? fileName(carpetaDelHormiguero) : chamberDisplayName(ajustes.camara_abierta ?? "", uiText.entry)}
            newNotesSubfolder={fileName(carpetaDeLasTareas)}
            notesWithCheckboxes={notasConCasillas}
            store={DISK_STORE}
            options={taskOptions}
            changeOptions={changeTaskOptions}
            onOpenNote={(notePath, numeroDeLinea) => {
              closeTasks();
              // La nota puede ser nueva (Shift+O): que aparezca en el árbol.
              releerArbolDeLaCamara();
              ejecutarMostrandoErrores(numeroDeLinea === undefined ? notes.openNoteFromFile(notePath) : notes.openNoteAtLine(notePath, numeroDeLinea));
            }}
            prepareNoteChange={async () => {
              await notes.saveAllChangedNotes();
            }}
            onChangeNote={() => ejecutarMostrandoErrores(notes.reloadNotesChangedOutsideAnt())}
            onClose={() => {
              closeTasks();
              focusEditor();
            }}
            onError={mostrarError}
            onChangeOpenCount={cambiarCuenta}
          />
        )}
        {encryption.isChamberLocked && carpetaDeLaCamara && !areTasksVisible && (
          <UnlockChamber
            key={carpetaDeLaCamara}
            chamberName={chamberDisplayName(ajustes.camara_abierta ?? "", uiText.entry)}
            onUnlock={unlockChamber}
          />
        )}
        {!notaVisible && carpetaDeLaCamara && isChamberVisible && !areTasksVisible && (
          <NewNoteInvitation
            chamberName={chamberDisplayName(ajustes.camara_abierta ?? "", uiText.entry)}
            newNoteShortcut={shortcutText(actionShortcut(ajustes.atajos_de_teclado, "nota_nueva"), ES_MAC)}
            onCreateNewNote={() => setRequestedCreation({ whatIsCreated: "nota", parentFolder: carpetaDeLaCamara })}
          />
        )}
      </div>
      {isCompileOpen && !isWelcomeVisible && (
        <Compile
          chamberFolder={carpetaDeLaCamara}
          chamberTree={arbolDeLaCamara}
          visibleNotePath={rutaDeLaNotaVisible}
          settings={ajustes}
          writerModeOptions={hasActiveTypography(editorOptions) ? editorOptions : null}
          openNoteTextByPath={notes.openNoteTextByPath}
          changeSettings={cambiarAjustes}
          savedOptionsByFolder={chamberData.opciones_de_compilacion_por_carpeta}
          onRememberOptions={(folderPath, options) =>
            cambiarDatosDeLaCamara(({ opciones_de_compilacion_por_carpeta }) => ({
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
          settings={ajustes}
          changeSettings={cambiarAjustes}
          anthillChambers={visibleChambers}
          hiddenChambers={existingHiddenChambers}
          onHideChamber={ignorarCarpeta}
          onOpenChamber={(chamberName) => ejecutarMostrandoErrores(openChamber(chamberName))}
          onChooseAnthill={(chosenFolder) => ejecutarMostrandoErrores(chooseAnthill(chosenFolder))}
          onRenameChamber={renameAChamber}
          onRequestNewChamber={() => setIsDiggingNewChamber(true)}
          encryptedChambers={encryption.encryptedChambers}
          editorOptions={editorOptions}
          changeEditorOptions={changeEditorOptions}
          chamberDiaryMode={laCamaraEsLaEntrada || !carpetaDeLaCamara ? null : modoDiarioActivo}
          changeDiaryMode={changeDiaryMode}
          chamberTasksMode={laCamaraEsLaEntrada || !carpetaDeLaCamara ? null : shownTasksMode.current}
          changeTasksMode={changeTasksMode}
          chamberTaskOptions={completeOptions(chamberData.opciones_de_tareas)}
          changeChamberTaskOptions={changeChamberTaskOptionsNow}
          anthillTaskOptions={opcionesDeTareasDelHormiguero}
          changeAnthillTaskOptions={cambiarOpcionesDeTareasDelHormiguero}
          chamberAppearance={areFromOpenChamber ? openChamberAppearance : null}
          changeChamberAppearance={changeChamberAppearance}
          showError={mostrarError}
          onRequestEncryption={(queSeHace, nombreDeLaCamara) => setRequestedEncryption({ whatIsDone: queSeHace, chamberName: nombreDeLaCamara })}
          onClose={() => {
            setIsSettingsOpen(false);
            focusEditor();
          }}
        />
      )}
      {isWelcomeVisible && (
        <Welcome
          language={validLanguage(ajustes.idioma)}
          onChangeLanguage={(chosenLanguage) => cambiarAjustes({ idioma: chosenLanguage })}
          anthillFolder={carpetaDelHormiguero}
          anthillChambers={visibleChambers}
          onChooseAnthill={chooseAnthill}
          onChooseChamber={openChamber}
          startAtChambers={Boolean(carpetaDelHormiguero) && needsChamberChoice}
          onClose={needsChamberChoice ? undefined : () => setIsWelcomeRequested(false)}
        />
      )}
      {requestedCreation && carpetaDeLaCamara && !isWelcomeVisible && (
        <NewNoteOrFolder
          whatIsCreated={requestedCreation.whatIsCreated}
          parentFolder={requestedCreation.parentFolder}
          visiblePlace={visiblePlaceInChamber(requestedCreation.parentFolder)}
          onCreate={async (createdPath) => {
            setRequestedCreation(null);
            if (requestedCreation.whatIsCreated === "carpeta") setJustCreatedFolder(createdPath);
            else await notes.openNoteFromFile(createdPath).catch(mostrarError);
            // Lo nuevo aparece en el árbol; una nota suelta en la raíz también hace aparecer la «Entrada».
            releerArbolDeLaCamara();
            void releerCamarasDelHormiguero();
            focusEditor();
          }}
          onClose={() => {
            setRequestedCreation(null);
            focusEditor();
          }}
        />
      )}
      {requestedEncryption && carpetaDelHormiguero && (
        <EncryptChamber
          whatIsDone={requestedEncryption.whatIsDone}
          chamberName={requestedEncryption.chamberName}
          onConfirm={async (password) => {
            const folder = chamberPath(carpetaDelHormiguero, requestedEncryption.chamberName);
            if (requestedEncryption.whatIsDone === "cifrar") await encryption.encryptAChamber(folder, password);
            else await encryption.removeChamberEncryption(folder, password);
            setRequestedEncryption(null);
          }}
          onClose={() => setRequestedEncryption(null)}
        />
      )}
      {isDiggingNewChamber && carpetaDelHormiguero && !isWelcomeVisible && (
        <NewChamber
          anthillFolder={carpetaDelHormiguero}
          anthillChambers={camarasDelHormiguero ?? []}
          onDigChamber={openChamber} onClose={() => setIsDiggingNewChamber(false)} />
      )}
      <BarraDeEstado
        noteName={visibleNoteName}
        waitsToBeSaved={visibleNoteWaitsToBeSaved}
        textToCount={notaVisible ? notaVisible.lastKnownText : null}
        errorMessage={mensajeDeError}
      />
    </main>
  );
}

export default App;

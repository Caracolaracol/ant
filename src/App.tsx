// Main window: the sidebar, the editor and the status bar at the bottom, as in Left. This file
// only puts the pieces together; each one lives in its own place:
//   · settings: `settings/useSavedSettings.ts`
//   · anthill chambers: `anthill/useAnthillChambers.ts`; tree of the open chamber:
//     `anthill/useChamberTree.ts`; its data in `.ant/` (pins, icons, compile options):
//     `anthill/useChamberData.ts`
//   · open notes, autosave and changes made outside Ant: `openNotes/useOpenNotes.ts`
//   · keyboard shortcuts: `useKeyboardShortcuts.ts`
//   · images dragged or pasted into the note: `editor/useNoteImages.ts`
//   · sidebar: `sidebar/` · status bar: `StatusBar.tsx`
//   · the chamber's task list (the Tasks button or Cmd+T puts it in place of the editor): `tasks/`
// On top of it open, when needed: the welcome (with no anthill or no chamber, or from the menu),
// Settings (Cmd+,), «New note» (Cmd+N) or «New folder» (right click in the sidebar),
// «New chamber» (Cmd+Shift+N) and «Compile and export»
// (Cmd+Shift+E). Menu items are handled by
// Rust, which sends an event (`RUST_EVENTS`), and here the matching thing opens.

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
import { completeOptions, getTaskListScope, type TaskOptions } from "./tasks/taskOptions";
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
import { IS_MAC, actionShortcut, shortcutText } from "./shortcuts";
import { useNoteImages } from "./editor/useNoteImages";
import { RUST_EVENTS, useRustEvent } from "./useRustEvent";
import "./App.css";

/**
 * Room taken on the left of the top strip by the window buttons (close, minimize, maximize) that
 * macOS draws: with the sidebar hidden, the tabs start after them.
 */
const WINDOW_BUTTONS_SPACE = 80;

function App({ initialSettings }: { initialSettings: Settings }) {
  const editorControl = useRef<EditorControl>(null);
  const uiText = useUiText();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);

  /** Shows an error in the status bar (those of encrypted chambers, in the app's language). */
  const latestUiText = useRef(uiText);
  latestUiText.current = uiText;
  const showError = useCallback((error: unknown) => setErrorMessage(errorText(error, latestUiText.current)), []);
  /** Runs a user action: if it works, clears the previous error; if it fails, shows it. */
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

  // Diary for the whole anthill: its `Daily` folder is at the root, apart from the chambers (it is
  // not shown as one more chamber), and its tree is read separately to mark the days with a note.
  // If the folder doesn't exist yet, it is created with the first daily note.
  const isDiaryShared = settings.diario_para_todo_el_hormiguero && anthillFolder !== null;
  const anthillDiaryName = isDiaryShared ? anthillDiaryFolderName(anthillChambers ?? []) : null;
  const sharedDiaryFolder = isDiaryShared && anthillFolder
    ? chamberPath(anthillFolder, anthillDiaryName ?? DIARY_FOLDER_NAME)
    : null;
  // Tasks for the whole anthill: its `todo.txt` goes in the `Tasks` folder of the «Queen's chamber»
  // (one more chamber, created if missing); the Tasks button is in every chamber.
  const taskListScope = getTaskListScope(settings);
  const areTasksShared = taskListScope === "anthill" && anthillFolder !== null;
  const { chamberTree: sharedDiaryEntries, rereadChamberTree: rereadSharedDiary } = useChamberTree(
    anthillDiaryName ? sharedDiaryFolder : null,
    false,
    showError,
  );
  // The chambers offered (selector, Settings, welcome): without the folder of the shared diary nor
  // the ones the user hid, unless it is the open chamber. «New chamber» does count them, so a name
  // isn't repeated. Settings → General shows the hidden ones separately.
  const chambersWithoutDiary = useMemo(
    () => (anthillChambers ?? []).filter((name) => name !== anthillDiaryName || name === settings.camara_abierta),
    [anthillChambers, anthillDiaryName, settings.camara_abierta],
  );
  const visibleChambers = useMemo(
    () => chambersWithoutHidden(chambersWithoutDiary, hiddenFolders, settings.camara_abierta),
    [chambersWithoutDiary, hiddenFolders, settings.camara_abierta],
  );
  const existingHiddenChambers = chambersWithoutDiary.filter((name) => !visibleChambers.includes(name));
  // In the «Entrance» (the loose notes at the root) the tree and what belongs to the chamber change:
  // what is in the anthill's subfolders belongs to the other chambers.
  const isChamberEntrance = isEntrance(settings.camara_abierta);

  // Encrypted chambers: if the open one is locked, its tree isn't read and nothing of it is shown
  // until it is unlocked. Locking it saves and closes its notes and the editor forgets their text
  // (the open notes are created further down: they are reached through a ref).
  const closeNotesInside = useRef<(folder: string) => Promise<void>>(async () => {});
  // Locking closes its notes, but the last open note is still remembered: when the chamber is
  // unlocked again (or on the next start) that one opens.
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
  // While it isn't known whether it is locked (an instant, when changing chambers) it's treated as locked.
  const isChamberVisible = encryption.openChamberState === "unencrypted" || encryption.openChamberState === "unlocked";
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
  // With tabs, the open notes are highlighted in the sidebar tree.
  const openNotePaths = useMemo(
    () => new Set(notes.openNotes.flatMap((note) => (note.filePath ? [note.filePath] : []))),
    [notes.openNotes],
  );

  // Turning tabs off (Settings → Editor) leaves only the visible note open.
  const hadTabsBefore = useRef(settings.notas_en_pestanas);
  useEffect(() => {
    if (hadTabsBefore.current && !settings.notas_en_pestanas) runShowingErrors(notes.keepOnlyVisibleNote());
    hadTabsBefore.current = settings.notas_en_pestanas;
  }, [settings.notas_en_pestanas]);
  const closeNotesWithFile = notes.closeNotesWithFile;
  closeNotesInside.current = closeNotesWithFile;

  /**
   * Unlocks the open chamber with its password and, if no note is on screen, opens the last one
   * used if it belongs to that chamber.
   */
  const unlockChamber = async (password: string) => {
    await encryption.unlockOpenChamber(password);
    const lastNotePath = latestSettings.current.ultima_nota_abierta;
    if (!notes.visibleNote && lastNotePath && chamberFolder && isInChamber(lastNotePath, chamberFolder, isChamberEntrance)) {
      runShowingErrors(notes.openNoteFromFile(lastNotePath));
    }
  };

  // Images dragged or pasted into the visible note (saved next to it).
  const { pasteImages } = useNoteImages({
    editorControl,
    visibleNotePath: visibleNote?.filePath ?? null,
    anthillFolder,
    openNoteFromFile: notes.openNoteFromFile,
    runShowingErrors,
  });

  // «New note» or «New folder» dialog: what is created and where, or null when closed. Requested
  // with a right click in the sidebar (on a folder, next to a note or in the chamber), or with
  // Cmd+N (the note).
  const [requestedCreation, setRequestedCreation] = useState<{ whatIsCreated: WhatIsCreated; parentFolder: string } | null>(null);
  // The last folder created, so the sidebar expands it.
  const [justCreatedFolder, setJustCreatedFolder] = useState<string | null>(null);

  /**
   * «New note» from Cmd+N: next to the visible note if it belongs to the chamber (so the
   * chapters of «Book I» stay together) or, if not, in the chamber itself.
   */
  const requestNewNote = () => {
    if (chamberFolder && !isChamberVisible) return; // Locked encrypted chamber: it has to be unlocked first.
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
      // Cmd+W closes the visible note only with tabs (without them it does nothing: it doesn't close the window).
      closeVisibleNote: settings.notas_en_pestanas ? notes.closeVisibleNote : null,
      toggleSidebar: () => setIsSidebarVisible((visible) => !visible),
      toggleTasks: () => (areTasksVisible ? closeTasks() : tasksFolder !== null && setAreTasksRequested(true)),
    },
    settings.atajos_de_teclado,
    () => setErrorMessage(null),
    showError,
  );

  // What opens over the editor from the menu: «Compile and export», Settings, «New
  // chamber» and the welcome (which also shows by itself while the anthill or the chamber is missing).
  const [isCompileOpen, setIsCompileOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isDiggingNewChamber, setIsDiggingNewChamber] = useState(false);
  // Dialog to encrypt a chamber or remove its encryption (from Settings → General), or null.
  const [requestedEncryption, setRequestedEncryption] = useState<{ whatIsDone: "encrypt" | "removeEncryption"; chamberName: string } | null>(null);
  const [isWelcomeRequested, setIsWelcomeRequested] = useState(false);
  useRustEvent(RUST_EVENTS.openCompile, useCallback(() => setIsCompileOpen(true), []));
  useRustEvent(RUST_EVENTS.openSettings, useCallback(() => setIsSettingsOpen(true), []));
  useRustEvent(RUST_EVENTS.digNewChamber, useCallback(() => setIsDiggingNewChamber(true), []));
  useRustEvent(RUST_EVENTS.openWelcome, useCallback(() => setIsWelcomeRequested(true), []));
  const needsChamberChoice = !chamberFolder;
  const isWelcomeVisible = isWelcomeRequested || needsChamberChoice;

  /** Uses the folder chosen in the welcome as the anthill; the chamber is chosen on the next page. */
  const chooseAnthill = useCallback(async (chosenAnthillFolder: string) => {
    if (chosenAnthillFolder === latestSettings.current.hormiguero) return;
    await closeNotesWithFile();
    changeSettings({ ...changesToChooseAnthill(chosenAnthillFolder), ultima_nota_abierta: null });
  }, [closeNotesWithFile, changeSettings, latestSettings]);

  /**
   * Opens a chamber (just dug or existing) and closes what was opened to choose it. First it
   * rereads the list of chambers, so a just-dug one is already there and doesn't look missing.
   */
  const openChamber = useCallback(async (chamberName: string) => {
    if (chamberName !== latestSettings.current.camara_abierta) {
      await rereadAnthillChambers();
      // If the note can't be saved, it doesn't change chambers nor lose what was written.
      await closeNotesWithFile();
      changeSettings({ camara_abierta: chamberName, ultima_nota_abierta: null });
    }
    setIsDiggingNewChamber(false);
    setIsWelcomeRequested(false);
  }, [latestSettings, closeNotesWithFile, changeSettings, rereadAnthillChambers]);

  /** Saves what's open before moving the folder and reopens the note at its new path. */
  const renameAChamber = async (previousName: string, newName: string) => {
    const anthill = latestSettings.current.hormiguero;
    if (!anthill) return;
    const previousPath = chamberPath(anthill, previousName);
    await waitForChamberSave(previousPath);
    const visiblePath = visibleNote?.filePath;
    const movingNote = visiblePath && isInside(visiblePath, previousPath) ? visiblePath : null;
    const isEncrypted = encryption.encryptedChambers.includes(previousName) ||
      (previousPath === chamberFolder && encryption.openChamberState === "unlocked");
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
    // If it was encrypted, the note reopens only after unlocking the new path.
    if (movingNote && changes.ultima_nota_abierta && !isEncrypted) {
      await notes.openNoteFromFile(changes.ultima_nota_abierta).catch(showError);
    }
  };

  // Pins of the open chamber: saved in its `.ant/` file, not in the settings.

  /** Pins a folder, note or chapter at the top of the sidebar. */
  const pin = useCallback((key: string) => {
    changeChamberData(({ fijados: pinnedKeys }) => (pinnedKeys.includes(key) ? {} : { fijados: [...pinnedKeys, key] }));
  }, [changeChamberData]);

  /** Removes a pin, and its icon if one was chosen. */
  const unpin = useCallback((key: string) => {
    changeChamberData(({ fijados: pinnedKeys, iconos_de_fijados }) => {
      const { [key]: _removedIcon, ...remainingIcons } = iconos_de_fijados;
      return { fijados: pinnedKeys.filter((pinnedKey) => pinnedKey !== key), iconos_de_fijados: remainingIcons };
    });
  }, [changeChamberData]);

  /** Changes a pin's icon; `null` goes back to the one for its kind. */
  const changePinIcon = useCallback((key: string, icon: string | null) => {
    changeChamberData(({ iconos_de_fijados }) => {
      const pinIcons = { ...iconos_de_fijados };
      if (icon) pinIcons[key] = icon;
      else delete pinIcons[key];
      return { iconos_de_fijados: pinIcons };
    });
  }, [changeChamberData]);

  // Headings of the visible note and the heading where the cursor is. The cursor position goes in a
  // ref and not in state: it changes on every mouse move while selecting, and if every change
  // redrew the window, scrolling while selecting long text would drop frames. It only redraws
  // when the cursor moves to another heading.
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

  // Editor options of the open chamber (each chamber has its own, in its `.ant/` data; one that
  // never chose uses the general settings) and, for the editor, already resolved: the writer's,
  // with quotes according to the language.
  const editorOptions = chamberEditorOptions(chamberData, settings);
  const editorConfiguration = useMemo(
    () => ({ options: editorOptions, writer: createWriterModeConfiguration(editorOptions, validLanguage(settings.idioma)) }),
    [JSON.stringify(editorOptions), settings.idioma],
  );
  // Diary mode of the open chamber (each chamber has its own). When changing chambers, the previous
  // one is kept while its data is read: so the calendar doesn't flicker in and out.
  const shownDiaryMode = useRef(false);
  if (areFromOpenChamber) shownDiaryMode.current = chamberDiaryMode(chamberData, settings);
  const isDiaryModeOn = shownDiaryMode.current;
  /** Turns the open chamber's diary mode on or off (saved in its `.ant/` data). */
  const changeDiaryMode = (isActive: boolean) => changeChamberData(() => ({ modo_diario: isActive }));

  // Task list (see `tasks/`): one for the whole anthill or the open chamber's, if it has one
  // (the «Entrance» can't). It goes in a `Tasks` folder inside the queen's chamber or the
  // chamber, created when turned on (and never deleted when turned off). Like the diary, while
  // another chamber's data is read the previous state is kept.
  const shownTasksMode = useRef(false);
  if (areFromOpenChamber) shownTasksMode.current = !isChamberEntrance && chamberTasksMode(chamberData);
  const tasksBaseFolder = areTasksShared && anthillFolder
    ? chamberPath(anthillFolder, queensChamberName(anthillChambers ?? []))
    : taskListScope === "chamber" && shownTasksMode.current && isChamberVisible ? chamberFolder : null;
  // The `Tasks` folder once created (Rust returns its path, which may be an existing «tasks»).
  const [preparedFolder, setPreparedFolder] = useState<{ base: string; tasks: string } | null>(null);
  useEffect(() => {
    // Without a list nothing is prepared (and nothing is deleted); turning it on again looks again
    // for an existing `Tasks` folder and uses it as is, with its files.
    if (!tasksBaseFolder) return setPreparedFolder(null);
    if (preparedFolder?.base === tasksBaseFolder) return;
    let isStillCurrent = true;
    // The `todo.txt` used to go at the chamber's root, or in a `Tasks` at the anthill's root: it is moved.
    const previousFolder = areTasksShared && anthillFolder ? chamberPath(anthillFolder, TASK_NOTES_FOLDER) : tasksBaseFolder;
    prepareTasksFolder(tasksBaseFolder, previousFolder).then((taskFolder) => {
      if (!isStillCurrent) return;
      setPreparedFolder({ base: tasksBaseFolder, tasks: taskFolder });
      // The queen's chamber may be new, and the `Tasks` folder must not show in the tree.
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
  /** Changes how the open chamber's task list looks (in its `.ant/` data). */
  const changeOpenChamberTaskOptions = useCallback(
    (changes: Partial<TaskOptions>) => changeChamberData((data) => ({ opciones_de_tareas: { ...completeOptions(data.opciones_de_tareas), ...changes } })),
    [changeChamberData],
  );
  // How the list looks: the anthill's (in `.ant/hormiguero.json`) or the chamber's.
  const taskOptions = areTasksShared ? anthillTaskOptions : completeOptions(chamberData.opciones_de_tareas);
  const changeTaskOptions = areTasksShared ? changeAnthillTaskOptions : changeOpenChamberTaskOptions;
  // Where the notes' checkboxes are searched: in the whole anthill, or in the list's chamber.
  const notesWithCheckboxes = { folder: (areTasksShared ? anthillFolder : tasksBaseFolder) ?? "", onlyLooseNotes: false };
  const { openCount, setCount, rereadCount } = useOpenTaskCount(
    tasksFolder,
    taskOptions.tareas_de_las_notas && notesWithCheckboxes.folder ? notesWithCheckboxes : null,
  );
  /** Turns the open chamber's task list on or off (saved in its `.ant/` data). */
  const changeTasksMode = (isActive: boolean) => changeChamberData(() => ({ modo_tareas: isActive }));
  /** Goes back to the notes from the task list (and updates the button's count). */
  const closeTasks = () => {
    setAreTasksRequested(false);
    rereadCount();
  };
  // Moving to another note or changing task scope closes the previous list.
  const visibleNoteId = visibleNote?.id ?? null;
  useEffect(() => setAreTasksRequested(false), [visibleNoteId, taskListScope]);

  /** Changes editor options of the open chamber (saved in its `.ant/` data, in the new shape). */
  const changeEditorOptions = (changes: Partial<EditorOptions>) =>
    changeChamberData((data) => ({
      opciones_del_editor: { ...chamberEditorOptions(data, latestSettings.current), ...changes },
      editor: null,
    }));

  // The visible appearance: the open chamber's own (if it has one and it's allowed) or the whole
  // anthill's. When changing chambers, the previous one stays while its data is read.
  const openChamberAppearance = chamberData.apariencia ? fullAppearance(chamberData.apariencia) : null;
  const shownAppearance = visibleAppearance(settings, openChamberAppearance);
  const shownAppearanceAsText = JSON.stringify(shownAppearance);
  useEffect(() => applyAppearance(shownAppearance), [shownAppearanceAsText]);
  /** Gives the open chamber its own appearance (or `null`: back to the anthill's). */
  const changeChamberAppearance = (appearance: Appearance | null) => changeChamberData(() => ({ apariencia: appearance }));

  const visibleNoteName = !visibleNote ? null : visibleNote.filePath ? fileName(visibleNote.filePath) : uiText.untitled;
  const visibleNoteWaitsToBeSaved = visibleNote !== null && waitsToBeSaved(visibleNote);

  // On start the app reopens the last note (if it still exists); if there was none, the app
  // starts without notes, with the invitation to create one. A note is never created out of nothing.
  const triedToOpenLastNote = useRef(false);
  useEffect(() => {
    if (triedToOpenLastNote.current) return;
    triedToOpenLastNote.current = true;
    const lastNotePath = initialSettings.ultima_nota_abierta;
    // If it belongs to a locked encrypted chamber, it's still remembered: it opens on unlock.
    if (lastNotePath) {
      notes.openNoteFromFile(lastNotePath).catch((error) => !isChamberLockedError(error) && changeSettings({ ultima_nota_abierta: null }));
    }
  }, []);

  // The last open note is remembered (or that none is left, when closing the last one). A blank
  // note without a file doesn't change what's remembered.
  const visibleNotePath = visibleNote?.filePath ?? null;
  useEffect(() => {
    if (visibleNote && !visibleNotePath) return;
    if (areNotesClosingForLock.current) {
      areNotesClosingForLock.current = false;
      if (!visibleNote) return;
    }
    if (visibleNotePath !== latestSettings.current.ultima_nota_abierta) changeSettings({ ultima_nota_abierta: visibleNotePath });
  }, [visibleNotePath, visibleNote === null]);

  // Without the system's right-click menu (which in the window only offers «Reload» or
  // «Inspect»): the sidebar has its own (`ContextMenu`). It's kept in the editor and in
  // text fields, where it brings cut, copy, paste and the spellchecker's suggestions.
  useEffect(() => {
    const onRequestSystemMenu = (event: MouseEvent) => {
      const clickPosition = event.target instanceof Element ? event.target : null;
      if (!clickPosition?.closest(".cm-editor, input, textarea")) event.preventDefault();
    };
    window.addEventListener("contextmenu", onRequestSystemMenu);
    return () => window.removeEventListener("contextmenu", onRequestSystemMenu);
  }, []);

  // The window title (visible in Mission Control and the Dock) shows the note and whether it's unsaved.
  useEffect(() => {
    // With no note open, just «Ant».
    // With the task list on screen, «Tasks».
    const title = areTasksVisible ? uiText.tasks.title : `${visibleNoteWaitsToBeSaved ? "• " : ""}${visibleNoteName ?? "Ant"}`;
    getCurrentWindow().setTitle(title).catch(() => {});
  }, [visibleNoteName, visibleNoteWaitsToBeSaved, areTasksVisible, uiText]);

  /** Width of the sidebar (the panel) in pixels. */
  const sidebarWidth = settings.ancho_de_la_barra_lateral ?? DEFAULT_SIDEBAR_WIDTH;

  /** Gives focus back to the editor when a dialog closes. */
  const focusEditor = () => editorControl.current?.focus();

  /** A chamber folder as shown: the chamber's name and the subfolders («Novel / Book I»). */
  const visiblePlaceInChamber = (folderPath: string) => {
    const chamberName = chamberDisplayName(settings.camara_abierta ?? "", uiText.entry);
    const subfolders = chamberFolder ? folderPath.slice(chamberFolder.length).split(/[\\/]/).filter(Boolean) : [];
    return [chamberName, ...subfolders].join(" / ");
  };

  return (
    <main className="app">
      {/* Top strip replacing the native title bar (hidden in tauri.conf.json): it leaves room
          for the window buttons and lets the window be dragged. With tabs, they go there,
          over the editor column (the strip is always there: the text doesn't move). */}
      <div
        className="drag-strip"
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
      <div className="body">
        {isSidebarVisible && (
          <Sidebar
            chamberFolder={chamberFolder}
            openChamberName={settings.camara_abierta}
            isChamberEntrance={isChamberEntrance}
            isChamberLocked={!isChamberVisible}
            anthillChambers={visibleChambers}
            encryptedChambers={encryption.encryptedChambers}
            onLockChamber={
              encryption.openChamberState === "unlocked" && chamberFolder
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
                  // The new note (and, the first time, the `Daily` folder) has to show up.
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
              // The `Tasks` folder isn't shown in the chamber's tree (nor in the queen's chamber's).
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
              // The note may be new (Shift+O): it has to show up in the tree.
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
            newNoteShortcut={shortcutText(actionShortcut(settings.atajos_de_teclado, "nota_nueva"), IS_MAC)}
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
            // What's new shows up in the tree; a loose note at the root also makes the «Entrance» appear.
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

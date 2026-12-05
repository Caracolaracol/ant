// The window's open notes and everything that happens to them: opening them, showing them in the
// editor, saving them automatically, closing them and not overwriting changes made outside Ant.
//
// Rules:
//   · There may be no open note: that's how the app starts (unless it reopens the last one, see
//     `App`) and how it stays after leaving a chamber. A note is never created out of nothing.
//   · Without tabs (the default), a single note with a file is open at a time: opening another
//     saves and closes the previous one. Only new notes (without a file) that already have
//     something written stay open, so they aren't lost. With tabs (`Settings.notas_en_pestanas`),
//     opening another adds it to the open ones, next to the visible one, and each closes with its
//     × (`closeNote`). Changing chambers saves and closes all those with a file, with or without tabs.
//   · Autosave: a note with a file is saved `SAVE_DELAY` after the last keystroke, when opening
//     another, when leaving the window, when closing it and when quitting the app (Rust notifies
//     with `before-quit` and waits for the interface to call `quit`). A new note is saved with
//     Cmd+S the first time (it asks where).
//   · Before saving the file is reread: if it changed outside Ant, it isn't overwritten (a notice
//     shows; Cmd+S forces it). When coming back to the window, notes whose file changed outside
//     are reloaded.
//   · On each keystroke the text isn't copied: the editor has it. The last known text (to count
//     words and headings) is updated after `COUNT_DELAY`.

import { RefObject, useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { EditorControl } from "../editor/Editor";
import { openOrCreateDailyNote } from "../diary";
import { useUiText } from "../language";
import { extractNoteHeadings } from "../noteHeadings";
import { chooseNoteWithDialog, chooseSaveLocationWithDialog, saveNoteToDisk, readNoteFromDisk, fileName } from "../noteFiles";
import { useRustEvent } from "../useRustEvent";
import { OpenNote, createBlankNote, isBlankNote, fileNoteId, noteShownAfterClose, notesWithOpened } from "./openNote";
import { isInside } from "../folderTree";

/** How long after the last keystroke the note saves itself, in milliseconds. */
const SAVE_DELAY = 600;

/**
 * How long after the last keystroke the text used to count words and find headings is updated.
 * Doing it on each keystroke would go through the whole note every time, and with a novel in a
 * single note typing would become slow.
 */
const COUNT_DELAY = 250;

/** Joins a folder and a file name with the separator the folder uses. */
const joinFolderAndName = (folder: string, name: string) =>
  `${folder.replace(/[\\/]+$/, "")}${folder.includes("\\") ? "\\" : "/"}${name}`;

interface OpenNotesParams {
  editorControl: RefObject<EditorControl | null>;
  /** Open chamber: new notes are proposed to be saved there and daily notes go there. */
  openChamberFolder: string | null;
  /** Rereads the chamber's tree (after creating a note). */
  rereadChamberTree(): void;
  /** Shows in the status bar an error that happened without the user doing anything (when autosaving). */
  showError(error: unknown): void;
  /** Whether opening a note adds it to the open ones (tabs) instead of closing the previous one. */
  withTabs: boolean;
}

export function useOpenNotes({
  editorControl,
  openChamberFolder,
  rereadChamberTree,
  showError,
  withTabs,
}: OpenNotesParams) {
  const uiText = useUiText();
  const [openNotes, setOpenNotes] = useState<OpenNote[]>([]);
  // Note shown in the editor, or `null` if none is open.
  const [visibleNoteIdNow, setVisibleNoteId] = useState<string | null>(null);

  // Copies in refs so the callbacks, which aren't recreated, always read the latest.
  const latestOpenNotes = useRef(openNotes);
  latestOpenNotes.current = openNotes;
  const latestVisibleNoteId = useRef(visibleNoteIdNow);
  latestVisibleNoteId.current = visibleNoteIdNow;
  const latestUiText = useRef(uiText);
  latestUiText.current = uiText;
  const latestChamberFolder = useRef(openChamberFolder);
  latestChamberFolder.current = openChamberFolder;
  const latestWithTabs = useRef(withTabs);
  latestWithTabs.current = withTabs;

  // A save timer per note with changes.
  const saveTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  // Waits for a write that already started before saving and closing the same note.
  const writesInProgress = useRef(new Map<string, Promise<void>>());
  // How many changes each note has: when a save finishes, if the number changed then typing went
  // on, and the note still has unsaved changes.
  const changeCountByNote = useRef(new Map<string, number>());
  // Timer to update the last known text after a pause.
  const countTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Where to take the cursor as soon as the note being opened shows: to a heading (when opening a
  // pinned chapter) or to a line, counting from 0 (when opening a task from the task list).
  const locationToShow = useRef<{ title: string } | { line: number } | null>(null);

  /** Changes some data of an open note. */
  const changeNoteData = useCallback((noteId: string, changes: Partial<OpenNote>) => {
    setOpenNotes((notes) => notes.map((note) => (note.id === noteId ? { ...note, ...changes } : note)));
  }, []);

  /** A note's current text: the editor's (up to date) or, if the editor doesn't have it, the last known. */
  const currentNoteText = useCallback(
    (note: OpenNote) => editorControl.current?.getNoteText(note.id) ?? note.lastKnownText,
    [editorControl],
  );

  /** Error message for a file that changed outside Ant and wasn't overwritten. */
  const changedOutsideAntError = (filePath: string) =>
    new Error(latestUiText.current.changedOutsideAnt(fileName(filePath)));

  /**
   * Saves a note with changes to its file now. It first checks the file: if it changed outside
   * Ant since it was last read or saved, it doesn't overwrite it and fails with a notice. With
   * `evenIfChangedOutsideAnt` (Cmd+S) it saves anyway, keeping Ant's version.
   */
  const saveNoteToDiskNow = useCallback(async (noteId: string, evenIfChangedOutsideAnt = false) => {
    clearTimeout(saveTimers.current.get(noteId));
    saveTimers.current.delete(noteId);
    for (let escritura = writesInProgress.current.get(noteId); escritura; escritura = writesInProgress.current.get(noteId)) {
      try {
        await escritura;
      } catch (error) {
        if (!evenIfChangedOutsideAnt) throw error;
      }
    }
    const noteToSave = latestOpenNotes.current.find((note) => note.id === noteId);
    if (!noteToSave?.filePath || !noteToSave.hasUnsavedChanges) return;
    const filePath = noteToSave.filePath;
    const textToSave = currentNoteText(noteToSave);
    const changesWhenSaveStarted = changeCountByNote.current.get(noteId) ?? 0;
    /** Checks the file before writing and updates the saved version. */
    const save = async () => {
      if (!evenIfChangedOutsideAnt) {
        // If the file no longer exists (deleted or moved), it's created again with what Ant has.
        const currentTextOnDisk = await readNoteFromDisk(filePath).catch(() => null);
        const changedOutsideAntNow =
          currentTextOnDisk !== null &&
          currentTextOnDisk !== noteToSave.textOnDisk &&
          currentTextOnDisk !== textToSave;
        if (changedOutsideAntNow) throw changedOutsideAntError(filePath);
      }
      await saveNoteToDisk(filePath, textToSave);
      const keptTyping = (changeCountByNote.current.get(noteId) ?? 0) !== changesWhenSaveStarted;
      const changes = { textOnDisk: textToSave, hasUnsavedChanges: keptTyping };
      // Whoever waits for this write may read the ref before React updates the view.
      latestOpenNotes.current = latestOpenNotes.current.map((note) => note.id === noteId ? { ...note, ...changes } : note);
      changeNoteData(noteId, changes);
    };
    const escritura = save();
    writesInProgress.current.set(noteId, escritura);
    try {
      await escritura;
    } finally {
      writesInProgress.current.delete(noteId);
    }
  }, [currentNoteText, changeNoteData]);

  /** Saves now all the notes with a file that have changes (when leaving the window or the app). */
  const saveAllChangedNotes = useCallback(
    () =>
      Promise.all(
        latestOpenNotes.current
          .filter((note) => note.filePath && note.hasUnsavedChanges)
          .map((note) => saveNoteToDiskNow(note.id)),
      ),
    [saveNoteToDiskNow],
  );

  /**
   * Updates the open notes whose file changed outside Ant (in Obsidian, through a sync…). If they
   * also had unsaved changes in Ant, they're not touched and the conflict is reported (Cmd+S keeps
   * Ant's version).
   */
  const reloadNotesChangedOutsideAnt = useCallback(async () => {
    for (const openNote of latestOpenNotes.current) {
      if (!openNote.filePath) continue;
      const diskText = await readNoteFromDisk(openNote.filePath).catch(() => null);
      if (diskText === null || diskText === openNote.textOnDisk) continue;
      if (openNote.hasUnsavedChanges && diskText !== currentNoteText(openNote)) {
        throw changedOutsideAntError(openNote.filePath);
      }
      editorControl.current?.replaceTextFromDisk(openNote.id, diskText);
      changeNoteData(openNote.id, {
        lastKnownText: diskText,
        textOnDisk: diskText,
        hasUnsavedChanges: false,
      });
    }
  }, [editorControl, currentNoteText, changeNoteData]);

  // When leaving the window what's pending is saved; when coming back, notes that changed outside
  // Ant are reloaded.
  useEffect(() => {
    const stopListening = getCurrentWindow().onFocusChanged(({ payload: windowHasFocus }) => {
      if (windowHasFocus) reloadNotesChangedOutsideAnt().catch(showError);
      else saveAllChangedNotes().catch(showError);
    });
    return () => void stopListening.then((stop) => stop());
  }, [reloadNotesChangedOutsideAnt, saveAllChangedNotes, showError]);

  // Before closing the window (red button) what's pending is saved; if it fails, the window
  // closes anyway, so it isn't stuck.
  useEffect(() => {
    const stopListening = getCurrentWindow().onCloseRequested(() =>
      saveAllChangedNotes().then(() => {}, () => {}),
    );
    return () => void stopListening.then((stop) => stop());
  }, [saveAllChangedNotes]);

  // When quitting the app (Cmd+Q, the Dock) Rust waits for what's pending to be saved.
  useRustEvent(
    "before-quit",
    useCallback(() => void saveAllChangedNotes().finally(() => invoke("quit")), [saveAllChangedNotes]),
  );

  /** Takes the cursor to the heading `soughtHeading` of the visible note, whose text is `noteText`. */
  const moveCursorToHeading = useCallback((noteText: string, soughtHeading: string) => {
    const title = extractNoteHeadings(noteText).find((bookmark) => bookmark.text === soughtHeading);
    if (title) editorControl.current?.moveCursorTo(title.position);
  }, [editorControl]);

  /** Takes the cursor to the start of a line of the visible note (counting from 0). */
  const moveCursorToLine = useCallback((noteText: string, lineNumber: number) => {
    const lines = noteText.split("\n");
    const position = lines.slice(0, Math.min(lineNumber, lines.length)).reduce((sum, line) => sum + line.length + 1, 0);
    editorControl.current?.moveCursorTo(Math.min(position, noteText.length));
  }, [editorControl]);

  /** Takes the cursor to the requested place (a heading or a line) of the visible note. */
  const moveCursorToLocation = useCallback((noteText: string, location: { title: string } | { line: number }) => {
    if ("title" in location) moveCursorToHeading(noteText, location.title);
    else moveCursorToLine(noteText, location.line);
  }, [moveCursorToHeading, moveCursorToLine]);

  // When the visible note changes, the editor shows it (or creates it with its text the first time)
  // and, if it was opened from a pinned chapter or a task, takes the cursor to that heading or line.
  useEffect(() => {
    const noteToShow = latestOpenNotes.current.find((note) => note.id === visibleNoteIdNow);
    if (!noteToShow) return;
    editorControl.current?.showNote(noteToShow.id, noteToShow.lastKnownText);
    if (locationToShow.current) moveCursorToLocation(noteToShow.lastKnownText, locationToShow.current);
    locationToShow.current = null;
  }, [visibleNoteIdNow, editorControl, moveCursorToLocation]);

  /**
   * Each keystroke in the editor: the visible note gets changes (that redraws the window only on
   * the first keystroke), its save is scheduled if it has a file, and after a pause its last known
   * text is updated. None of this grows with the note's length.
   */
  const onChangeTextInEditor = useCallback(() => {
    const noteId = latestVisibleNoteId.current;
    if (!noteId) return;
    changeCountByNote.current.set(noteId, (changeCountByNote.current.get(noteId) ?? 0) + 1);
    const changedNote = latestOpenNotes.current.find((note) => note.id === noteId);
    if (changedNote && !changedNote.hasUnsavedChanges) changeNoteData(noteId, { hasUnsavedChanges: true });
    clearTimeout(countTimer.current);
    countTimer.current = setTimeout(() => {
      const noteText = editorControl.current?.getNoteText(noteId);
      if (noteText !== undefined) changeNoteData(noteId, { lastKnownText: noteText });
    }, COUNT_DELAY);
    if (!changedNote?.filePath) return;
    clearTimeout(saveTimers.current.get(noteId));
    saveTimers.current.set(
      noteId,
      setTimeout(() => saveNoteToDiskNow(noteId).catch(showError), SAVE_DELAY),
    );
  }, [editorControl, changeNoteData, saveNoteToDiskNow, showError]);

  /**
   * Leaves `remainingNote` visible as the only open note with a file: the others with a file are
   * saved and closed (the editor remembers them, with their cursor and history, in case they open
   * again), and the blank note is discarded. Only new notes that already have something written
   * stay open.
   */
  const keepAsOnlyOpenNote = useCallback(async (remainingNote: OpenNote) => {
    const otherNotes = latestOpenNotes.current.filter((note) => note.id !== remainingNote.id);
    const closingNotes = otherNotes.filter(
      (note) => note.filePath || (!note.lastKnownText && !note.hasUnsavedChanges),
    );
    await Promise.all(closingNotes.map((note) => saveNoteToDiskNow(note.id)));
    for (const note of closingNotes) {
      if (!note.filePath) editorControl.current?.forgetNote(note.id);
    }
    setOpenNotes([...otherNotes.filter((note) => !closingNotes.includes(note)), remainingNote]);
    setVisibleNoteId(remainingNote.id);
  }, [editorControl, saveNoteToDiskNow]);

  /**
   * With tabs: shows `openingNote` without closing the others. If it was already open, it stays in
   * its place (with its data updated); if not, it's added next to the visible one. The blank note
   * (without file or text) is discarded, as without tabs.
   */
  const addToOpenNotes = useCallback((openingNote: OpenNote) => {
    const newNotes = notesWithOpened(latestOpenNotes.current, openingNote, latestVisibleNoteId.current);
    for (const note of latestOpenNotes.current) {
      if (!newNotes.some((remainingNote) => remainingNote.id === note.id)) editorControl.current?.forgetNote(note.id);
    }
    latestOpenNotes.current = newNotes;
    setOpenNotes(newNotes);
    setVisibleNoteId(openingNote.id);
  }, [editorControl]);

  /** Shows a note being opened: with tabs it's added to the open ones; without them, it stays alone. */
  const showOpeningNote = useCallback(
    async (openingNote: OpenNote) =>
      latestWithTabs.current ? addToOpenNotes(openingNote) : keepAsOnlyOpenNote(openingNote),
    [addToOpenNotes, keepAsOnlyOpenNote],
  );

  /**
   * Opens the note at `filePath` in place of the previous one. It always reads the file, so it
   * opens with what's on disk even if it changed outside Ant.
   */
  const openNoteFromFile = useCallback(async (filePath: string) => {
    const alreadyOpen = latestOpenNotes.current.find((note) => note.filePath === filePath);
    if (alreadyOpen?.hasUnsavedChanges) return showOpeningNote(alreadyOpen);
    const diskText = await readNoteFromDisk(filePath);
    const noteId = alreadyOpen?.id ?? fileNoteId(filePath);
    // If the editor remembers it from before, it's updated with the file (it may have changed outside
    // Ant) without losing its cursor or history.
    const editor = editorControl.current;
    if (editor?.remembersNote(noteId)) editor.replaceTextFromDisk(noteId, diskText);
    await showOpeningNote({
      id: noteId,
      filePath,
      lastKnownText: diskText,
      textOnDisk: diskText,
      hasUnsavedChanges: false,
    });
  }, [editorControl, showOpeningNote]);

  /** Opens a pinned chapter's note and takes the cursor to its heading. */
  /** Opens a note and takes the cursor to a place (a heading or a line); if it already shows, only moves the cursor. */
  const openNoteAtLocation = useCallback(async (filePath: string, location: { title: string } | { line: number }) => {
    const alreadyOpen = latestOpenNotes.current.find((note) => note.filePath === filePath);
    if (alreadyOpen && alreadyOpen.id === latestVisibleNoteId.current) {
      return moveCursorToLocation(currentNoteText(alreadyOpen), location);
    }
    locationToShow.current = location;
    try {
      await openNoteFromFile(filePath);
    } catch (error) {
      locationToShow.current = null;
      throw error;
    }
  }, [openNoteFromFile, moveCursorToLocation, currentNoteText]);

  /** Opens a note at a heading (a pinned chapter). */
  const openChapter = useCallback(
    (filePath: string, chapterTitle: string) => openNoteAtLocation(filePath, { title: chapterTitle }),
    [openNoteAtLocation],
  );

  /** Opens a note at a line (counting from 0): a task's, written as a checkbox. */
  const openNoteAtLine = useCallback(
    (filePath: string, lineNumber: number) => openNoteAtLocation(filePath, { line: lineNumber }),
    [openNoteAtLocation],
  );

  /**
   * Diary mode: opens the note of the day chosen in the calendar (`Daily/YYYY-MM-DD.md`). The
   * diary goes in the open chamber, or in `sharedDiaryFolder` (the anthill) if it's one for the
   * whole anthill. Rust creates the folder and the note if missing; then the tree is reread so
   * they show (the shared diary's tree is reread by the caller).
   */
  const openDailyNote = useCallback(async (chosenDay: Date, sharedDiaryFolder: string | null = null) => {
    const diaryParentFolder = sharedDiaryFolder ?? latestChamberFolder.current;
    if (!diaryParentFolder) throw new Error(latestUiText.current.diaryWithoutFolder);
    await openNoteFromFile(await openOrCreateDailyNote(diaryParentFolder, chosenDay, latestUiText.current.locale));
    rereadChamberTree();
  }, [openNoteFromFile, rereadChamberTree]);

  /** Shows the «Open» dialog (starting at the chamber) and opens the chosen note. */
  const openNoteWithDialog = useCallback(async () => {
    const chosenPath = await chooseNoteWithDialog(latestChamberFolder.current, latestUiText.current.notesFilter);
    if (chosenPath) await openNoteFromFile(chosenPath);
  }, [openNoteFromFile]);

  /** Opens a new blank note, without a file (Cmd+N when there's no chamber): in place of the previous one, or in another tab. */
  const openBlankNote = useCallback(() => showOpeningNote(createBlankNote()), [showOpeningNote]);

  /**
   * Saves an open note (the visible one with Cmd+S). If it has a file, it saves it now, even if
   * its file changed outside Ant. If it doesn't have a file yet, or `inOtherFile` (Cmd+Shift+S),
   * it asks where, proposing the open chamber, and rereads the tree so it shows.
   */
  const saveNote = useCallback(async (noteId: string, inOtherFile = false) => {
    const savingNote = latestOpenNotes.current.find((note) => note.id === noteId);
    if (!savingNote) return;
    if (savingNote.filePath && !inOtherFile) return saveNoteToDiskNow(savingNote.id, true);
    const texts = latestUiText.current;
    const proposedName = savingNote.filePath ? fileName(savingNote.filePath) : texts.newNote;
    const chamberFolder = latestChamberFolder.current;
    const chosenPath = await chooseSaveLocationWithDialog(
      chamberFolder ? joinFolderAndName(chamberFolder, proposedName) : proposedName,
      texts.notesFilter,
    );
    if (!chosenPath) return;
    clearTimeout(saveTimers.current.get(savingNote.id));
    const savedText = currentNoteText(savingNote);
    await saveNoteToDisk(chosenPath, savedText);
    const changes = { filePath: chosenPath, hasUnsavedChanges: false, textOnDisk: savedText };
    // Whoever waits for this save (`closeNote`) may read the ref before React updates the view.
    latestOpenNotes.current = latestOpenNotes.current.map((note) => (note.id === savingNote.id ? { ...note, ...changes } : note));
    changeNoteData(savingNote.id, changes);
    rereadChamberTree();
  }, [saveNoteToDiskNow, currentNoteText, changeNoteData, rereadChamberTree]);

  /** Saves the visible note (Cmd+S, or Cmd+Shift+S with `inOtherFile`). */
  const saveVisibleNote = useCallback(
    async (inOtherFile = false) => {
      if (latestVisibleNoteId.current) await saveNote(latestVisibleNoteId.current, inOtherFile);
    },
    [saveNote],
  );

  /**
   * Closes an open note (its tab's × or Cmd+W): saves it and removes it from the open ones; if it
   * was the visible one, the neighbor shows (or none). The editor still remembers it, with its
   * cursor and history, in case it opens again. A new note with something written first asks where
   * to save it: if cancelled, it isn't closed (what was written isn't lost). If it can't be saved
   * (the file changed outside Ant, for example), it isn't closed either and the error goes up to the caller.
   */
  const closeNote = useCallback(async (noteId: string) => {
    const closingNote = latestOpenNotes.current.find((note) => note.id === noteId);
    if (!closingNote) return;
    if (!closingNote.filePath && !isBlankNote(closingNote)) {
      setVisibleNoteId(noteId);
      await saveNote(noteId);
      if (!latestOpenNotes.current.find((note) => note.id === noteId)?.filePath) return;
    }
    // If typing happened while saving, it also waits for those changes before closing it.
    do {
      await saveNoteToDiskNow(noteId);
    } while (latestOpenNotes.current.some((note) => note.id === noteId && note.filePath && note.hasUnsavedChanges));
    const closingPosition = latestOpenNotes.current.findIndex((note) => note.id === noteId);
    const remainingNotes = latestOpenNotes.current.filter((note) => note.id !== noteId);
    latestOpenNotes.current = remainingNotes;
    setOpenNotes(remainingNotes);
    if (!closingNote.filePath && isBlankNote(closingNote)) editorControl.current?.forgetNote(noteId);
    if (latestVisibleNoteId.current === noteId) {
      setVisibleNoteId(noteShownAfterClose(remainingNotes, closingPosition)?.id ?? null);
    }
  }, [saveNote, saveNoteToDiskNow, editorControl]);

  /** Closes the visible note (Cmd+W with tabs). */
  const closeVisibleNote = useCallback(async () => {
    if (latestVisibleNoteId.current) await closeNote(latestVisibleNoteId.current);
  }, [closeNote]);

  /** When tabs are turned off, only the visible note stays open (and new ones with something written). */
  const keepOnlyVisibleNote = useCallback(async () => {
    const visibleNote = latestOpenNotes.current.find((note) => note.id === latestVisibleNoteId.current);
    if (visibleNote) await keepAsOnlyOpenNote(visibleNote);
  }, [keepAsOnlyOpenNote]);

  /**
   * Saves and closes file notes when leaving a chamber, or only those of the folder when locking or
   * renaming it. If they can't be saved, they stay open so the changes aren't lost.
   */
  const closeNotesWithFile = useCallback(async (folder?: string) => {
    const closingNotes = latestOpenNotes.current.filter((note) =>
      note.filePath && (folder === undefined || isInside(note.filePath, folder)),
    );
    if (!closingNotes.length) return;
    const closingIds = new Set(closingNotes.map((note) => note.id));
    // If typing happened while saving, it also waits for those changes before closing the note.
    do {
      await Promise.all(closingNotes.map((note) => saveNoteToDiskNow(note.id)));
    } while (latestOpenNotes.current.some((note) => closingIds.has(note.id) && note.hasUnsavedChanges));
    const remainingNotes = latestOpenNotes.current.filter((note) => !closingIds.has(note.id));
    latestOpenNotes.current = remainingNotes;
    setOpenNotes(remainingNotes);
    if (latestVisibleNoteId.current && closingIds.has(latestVisibleNoteId.current)) setVisibleNoteId(null);
  }, [saveNoteToDiskNow]);

  /** Shows one of the open notes (when its tab is touched). */
  const showOpenNote = useCallback((noteId: string) => {
    if (latestOpenNotes.current.some((note) => note.id === noteId)) setVisibleNoteId(noteId);
  }, []);

  /** Moves to the next (`step` = 1) or previous (`step` = -1) open note, wrapping around at the end. */
  const goToNeighborNote = useCallback((step: 1 | -1) => {
    const notes = latestOpenNotes.current;
    if (!notes.length) return;
    const currentPosition = notes.findIndex((note) => note.id === latestVisibleNoteId.current);
    setVisibleNoteId(notes[(currentPosition + step + notes.length) % notes.length].id);
  }, []);

  /** Text of an open note, with its unsaved changes (to compile it as it looks). */
  const openNoteTextByPath = useCallback((filePath: string) => {
    const note = latestOpenNotes.current.find((openNote) => openNote.filePath === filePath);
    return note ? editorControl.current?.getNoteText(note.id) : undefined;
  }, [editorControl]);

  /** The note shown in the editor, or `null` if none is open. */
  const visibleNote = openNotes.find((note) => note.id === visibleNoteIdNow) ?? null;

  return {
    openNotes,
    visibleNote,
    showOpenNote,
    closeNote,
    closeVisibleNote,
    keepOnlyVisibleNote,
    openNoteFromFile,
    openChapter,
    openNoteAtLine,
    openDailyNote,
    openNoteWithDialog,
    openBlankNote,
    saveVisibleNote,
    closeNotesWithFile,
    goToNeighborNote,
    onChangeTextInEditor,
    openNoteTextByPath,
    saveAllChangedNotes,
    reloadNotesChangedOutsideAnt,
  };
}

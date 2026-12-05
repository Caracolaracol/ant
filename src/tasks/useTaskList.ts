// The task list, on disk: the `todo.txt` of the `Tasks` folder (inside the chamber, or inside the
// anthill's «Queen's chamber» with a list for everything) and, for archived ones, the `done.txt`
// next to it (the same ones Tuxedo Task uses, so it can be opened with both apps). They're read
// and written with the Rust commands that understand encrypted chambers
// (`read_text_if_exists`, `save_note_to_disk`), and saved right after each change.
//
// To not overwrite what was changed in another app (Tuxedo, an editor, the sync): before writing
// it's read again, and if the file is no longer the known one, it isn't written: the new one is
// shown and a notice given. It's also reread when focus comes back to the window and every few
// seconds. «Undo» keeps the previous texts (up to 50) while the view is open.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { saveNoteToDisk } from "../noteFiles";
import { fullPathInChamber } from "../anthill/chamberData";
import { writeFile, parseFile, splitDone, type Task } from "./todoTxt";
import { findCheckboxesInNotes, toggleCheckboxInNote, type NoteCheckbox } from "./noteTasks";

export const TASKS_FILE_NAME = "todo.txt";
export const ARCHIVE_FILE_NAME = "done.txt";
/** How many changes can be undone. */
const REMEMBERED_CHANGES = 50;
/** How often the file is reread while the view is open. */
const REREAD_INTERVAL_MS = 4000;

/** Where the files are read and written (the disk, or memory on the test page). */
export interface TaskStore {
  read(path: string): Promise<string | null>;
  write(path: string, text: string): Promise<void>;
  /** Creates the file (and its folders) only if it doesn't exist; returns whether it created it. */
  createIfMissing(path: string, text: string): Promise<boolean>;
  /** The checkboxes (`- [ ]`) of a folder's notes (see `noteTasks.ts`). */
  findCheckboxes(folder: string, onlyLooseNotes: boolean): Promise<NoteCheckbox[]>;
  /** Checks or unchecks a checkbox in its note. */
  toggleCheckboxAt(checkbox: NoteCheckbox, done: boolean): Promise<void>;
}

/** The disk, through the Rust commands (which encrypt and decrypt in encrypted chambers). */
export const DISK_STORE: TaskStore = {
  read: (filePath) => invoke<string | null>("read_text_if_exists", { filePath: filePath }),
  write: saveNoteToDisk,
  createIfMissing: (filePath, text) => invoke<boolean>("create_file_if_missing", { filePath: filePath, text: text }),
  findCheckboxes: findCheckboxesInNotes,
  toggleCheckboxAt: toggleCheckboxInNote,
};

/**
 * Creates (if missing) `baseFolder` and its `Tasks` folder, moves there the `todo.txt` and
 * `done.txt` found in `previousFolder` (where they used to go) and returns the path of `Tasks`.
 * It never deletes anything.
 */
export const prepareTasksFolder = (baseFolder: string, previousFolder: string | null) =>
  invoke<string>("prepare_tasks_folder", { baseFolder: baseFolder, previousFolder: previousFolder });

/** Why a change couldn't be made (disk errors are shown separately). */
export type RejectionReason = "changedOutside" | "noChanges";

export function useTaskList(tasksFolder: string, store: TaskStore, onError: (error: unknown) => void) {
  const tasksPath = fullPathInChamber(TASKS_FILE_NAME, tasksFolder);
  const archivePath = fullPathInChamber(ARCHIVE_FILE_NAME, tasksFolder);
  // The `todo.txt` text as known (null while it's read the first time).
  const [knownText, setKnownText] = useState<string | null>(null);
  const [archiveText, setArchiveText] = useState<string | null>(null);
  const [undoCount, setUndoCount] = useState(0);
  const current = useRef({ knownText, archiveText, store, onError });
  current.current = { knownText, archiveText, store, onError };
  const historial = useRef<string[]>([]);
  // Changes go one after another: two keys in a row never write at the same time.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  /** Runs `work` once the previous ones finish. */
  const enqueue = useCallback(<Result,>(work: () => Promise<Result>): Promise<Result> => {
    const next = queue.current.then(work, work);
    queue.current = next.catch(() => undefined);
    return next;
  }, []);

  /** Reads both files and, if they changed, shows them. */
  const reread = useCallback(() => enqueue(async () => {
    try {
      const [tasks, archived] = await Promise.all([store.read(tasksPath), store.read(archivePath)]);
      setKnownText(tasks ?? "");
      setArchiveText(archived ?? "");
    } catch (error) {
      current.current.onError(error);
    }
  }), [store, tasksPath, archivePath, enqueue]);

  // On opening (or changing chambers) it starts from scratch; then it's reread when focus comes back and every so often.
  useEffect(() => {
    setKnownText(null);
    setArchiveText(null);
    historial.current = [];
    setUndoCount(0);
    void reread();
    const onRefocus = () => void reread();
    const timer = setInterval(() => !document.hidden && void reread(), REREAD_INTERVAL_MS);
    window.addEventListener("focus", onRefocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onRefocus);
    };
  }, [reread]);

  /**
   * Writes the new text if the file is still the known one (if not, shows the current one and
   * reports `changedOutside`). With `remember`, the previous one stays for undo.
   */
  const writeIfUnchangedOutside = useCallback(async (newText: string, remember: boolean): Promise<RejectionReason | null> => {
    const known = current.current.knownText;
    const onDisk = (await store.read(tasksPath)) ?? "";
    if (known === null || onDisk !== known) {
      setKnownText(onDisk);
      return "changedOutside";
    }
    if (newText === known) return "noChanges";
    await store.write(tasksPath, newText);
    if (remember) {
      historial.current = [...historial.current, known].slice(-REMEMBERED_CHANGES);
      setUndoCount(historial.current.length);
    }
    current.current.knownText = newText;
    setKnownText(newText);
    return null;
  }, [store, tasksPath]);

  /**
   * Changes the list: `transform` receives the current tasks and returns the new ones. Returns
   * `null` if it was saved, or why not. Disk errors are shown and `noChanges` is returned.
   */
  const changeTasks = useCallback((transform: (tasks: Task[]) => Task[]) => enqueue(async (): Promise<RejectionReason | null> => {
    try {
      const known = current.current.knownText;
      if (known === null) return "noChanges";
      return await writeIfUnchangedOutside(writeFile(transform(parseFile(known))), true);
    } catch (error) {
      current.current.onError(error);
      return "noChanges";
    }
  }), [enqueue, writeIfUnchangedOutside]);

  /** Goes back to the text before the last change. */
  const undo = useCallback(() => enqueue(async (): Promise<RejectionReason | null> => {
    const previous = historial.current[historial.current.length - 1];
    if (previous === undefined) return "noChanges";
    try {
      const reason = await writeIfUnchangedOutside(previous, false);
      if (reason === null || reason === "noChanges") {
        historial.current = historial.current.slice(0, -1);
        setUndoCount(historial.current.length);
      }
      return reason;
    } catch (error) {
      current.current.onError(error);
      return "noChanges";
    }
  }), [enqueue, writeIfUnchangedOutside]);

  /**
   * Moves the done ones to the end of `done.txt` (that one is written first, so one is never lost)
   * and removes them from `todo.txt`. Returns how many were archived, or why not.
   */
  const archiveTheDone = useCallback(() => enqueue(async (): Promise<number | RejectionReason> => {
    try {
      const known = current.current.knownText;
      if (known === null) return "noChanges";
      const onDisk = (await store.read(tasksPath)) ?? "";
      if (onDisk !== known) {
        setKnownText(onDisk);
        return "changedOutside";
      }
      const { remaining, archived } = splitDone(parseFile(known));
      if (!archived.length) return 0;
      const archivedBefore = (await store.read(archivePath)) ?? "";
      const archivedAfter = archivedBefore + (archivedBefore && !archivedBefore.endsWith("\n") ? "\n" : "") + writeFile(archived);
      await store.write(archivePath, archivedAfter);
      setArchiveText(archivedAfter);
      const reason = await writeIfUnchangedOutside(writeFile(remaining), false);
      // Archiving isn't undone with «u» (as in Tuxedo): the previous text wouldn't be the current file any more.
      historial.current = [];
      setUndoCount(0);
      return reason ?? archived.length;
    } catch (error) {
      current.current.onError(error);
      return "noChanges";
    }
  }), [store, enqueue, archivePath, tasksPath, writeIfUnchangedOutside]);

  /**
   * Changes `done.txt`: restore an archived one (it goes back to the end of `todo.txt`, not
   * completed) or delete it forever. `index` is its position in `done.txt`.
   */
  const changeArchived = useCallback((index: number, whatIsDone: "restore" | "delete") => enqueue(async (): Promise<RejectionReason | null> => {
    try {
      const archivedOnDisk = (await store.read(archivePath)) ?? "";
      if (archivedOnDisk !== current.current.archiveText) {
        setArchiveText(archivedOnDisk);
        return "changedOutside";
      }
      const archived = parseFile(archivedOnDisk);
      const task = archived[index];
      if (!task) return "noChanges";
      if (whatIsDone === "restore") {
        const known = current.current.knownText ?? "";
        const restored = writeFile([...parseFile(known), { ...task, level: 0 }]);
        const reason = await writeIfUnchangedOutside(restored, true);
        if (reason) return reason;
      }
      const remaining = writeFile(archived.filter((_archivada, i) => i !== index));
      await store.write(archivePath, remaining);
      setArchiveText(remaining);
      return null;
    } catch (error) {
      current.current.onError(error);
      return "noChanges";
    }
  }), [store, enqueue, archivePath, writeIfUnchangedOutside]);

  const tasks = useMemo(() => (knownText === null ? null : parseFile(knownText)), [knownText]);
  const archived = useMemo(() => (archiveText === null ? null : parseFile(archiveText)), [archiveText]);

  return {
    /** The tasks of `todo.txt`, or `null` while it's read. */
    tasks,
    /** Those of `done.txt`, or `null` while it's read. */
    archived,
    tasksPath,
    canUndo: undoCount > 0,
    changeTasks,
    undo,
    archiveTheDone,
    changeArchived,
    reread,
  };
}

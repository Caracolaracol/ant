// How many open tasks there are, for the sidebar's Tasks button: those in `todo.txt` and, if the
// list adds the notes' checkboxes, also the unchecked `- [ ]`. It's counted when the list changes,
// when focus comes back to the window and when asked (on closing the list); while the list is
// open, the list itself reports the count when it changes (`setCount`), so the button stays up to
// date without reading the files needlessly.

import { useCallback, useEffect, useState } from "react";
import { fullPathInChamber } from "../anthill/chamberData";
import { parseFile } from "./todoTxt";
import { DISK_STORE, TASKS_FILE_NAME } from "./useTaskList";
import { countOpen } from "./listView";

/**
 * `tasksFolder` is `null` if there's no list (or the chamber is locked): then nothing is read.
 * `notesWithCheckboxes` says where to look for the checkboxes, or `null` if they aren't added.
 */
export function useOpenTaskCount(tasksFolder: string | null, notesWithCheckboxes: { folder: string; onlyLooseNotes: boolean } | null) {
  const [count, setCount] = useState<number | null>(null);
  const notesFolder = notesWithCheckboxes?.folder ?? null;
  const onlyLooseNotes = notesWithCheckboxes?.onlyLooseNotes ?? false;

  const rereadCount = useCallback(() => {
    if (!tasksFolder) return setCount(null);
    Promise.all([
      DISK_STORE.read(fullPathInChamber(TASKS_FILE_NAME, tasksFolder)),
      notesFolder ? DISK_STORE.findCheckboxes(notesFolder, onlyLooseNotes) : Promise.resolve([]),
    ]).then(
      ([text, cells]) => setCount(countOpen(parseFile(text ?? "")) + cells.filter((checkbox) => !checkbox.done).length),
      () => setCount(null),
    );
  }, [tasksFolder, notesFolder, onlyLooseNotes]);

  useEffect(() => {
    rereadCount();
    window.addEventListener("focus", rereadCount);
    return () => window.removeEventListener("focus", rereadCount);
  }, [rereadCount]);

  return { openCount: count, setCount, rereadCount };
}

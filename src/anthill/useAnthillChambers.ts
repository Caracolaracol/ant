// The anthill's chambers (its top-level folders), for the welcome, Settings and knowing whether the
// open chamber still exists, and what belongs to the whole anthill in `.ant/hormiguero.json`: the
// folders the user said aren't chambers and the options of its task list (if it's one for the
// whole anthill). Read when the anthill changes and every time the window gets focus back, in
// case a folder was created, deleted or renamed from outside the app.

import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listAnthillChambers } from "./anthill";
import { changeHiddenFolder, saveAnthillData, readAnthillData } from "./anthillData";
import { completeOptions, type TaskOptions } from "../tasks/taskOptions";

/**
 * Returns `anthillChambers` (`null` while not read, `[]` if there's no anthill or it couldn't be
 * read), `rereadAnthillChambers`, which finishes once the list is up to date (for example, to
 * open a just-dug chamber knowing it's already listed), `hiddenFolders` and `hideFolder`, which
 * removes it from (or returns it to) the chambers and saves it in `.ant/`.
 */
export function useAnthillChambers(anthillFolder: string | null, showError: (error: unknown) => void) {
  const [anthillChambers, setAnthillChambers] = useState<string[] | null>(null);
  const [hiddenFolders, setHiddenFolders] = useState<string[]>([]);
  const [taskOptionsState, setTaskOptions] = useState<Partial<TaskOptions> | null>(null);
  const latestTaskOptions = useRef(taskOptionsState);
  latestTaskOptions.current = taskOptionsState;
  const latestFolder = useRef(anthillFolder);
  latestFolder.current = anthillFolder;
  const latestHidden = useRef(hiddenFolders);
  latestHidden.current = hiddenFolders;

  const rereadAnthillChambers = useCallback(async () => {
    const folder = latestFolder.current;
    if (!folder) {
      setHiddenFolders([]);
      return setAnthillChambers([]);
    }
    const [readChambers, readData] = await Promise.all([
      listAnthillChambers(folder).catch(() => []),
      readAnthillData(folder).catch(() => null),
    ]);
    // If the anthill changed while reading, this list is no longer valid.
    if (latestFolder.current !== folder) return;
    setAnthillChambers(readChambers);
    if (readData) {
      setHiddenFolders(readData.carpetas_ignoradas);
      setTaskOptions(readData.opciones_de_tareas ?? null);
    }
  }, []);

  /** Removes a folder from the chambers (or returns it) and saves it in `.ant/hormiguero.json`. */
  const hideFolder = useCallback(
    (folderName: string, isHidden: boolean) => {
      const folder = latestFolder.current;
      if (!folder) return;
      const newHidden = changeHiddenFolder(latestHidden.current, folderName, isHidden);
      setHiddenFolders(newHidden);
      // It's read again before saving, so what another computer added isn't overwritten.
      readAnthillData(folder)
        .then((currentData) =>
          saveAnthillData(folder, {
            ...currentData,
            carpetas_ignoradas: changeHiddenFolder(currentData.carpetas_ignoradas, folderName, isHidden),
          }),
        )
        .catch(showError);
    },
    [showError],
  );

  /**
   * Changes the options of the whole anthill's task list and saves them in `.ant/hormiguero.json`
   * (rereading it first, so what another computer added isn't overwritten).
   */
  const changeAnthillTaskOptions = useCallback(
    (changes: Partial<TaskOptions>) => {
      const folder = latestFolder.current;
      if (!folder) return;
      setTaskOptions({ ...completeOptions(latestTaskOptions.current), ...changes });
      readAnthillData(folder)
        .then((currentData) =>
          saveAnthillData(folder, { ...currentData, opciones_de_tareas: { ...completeOptions(currentData.opciones_de_tareas), ...changes } }),
        )
        .catch(showError);
    },
    [showError],
  );

  useEffect(() => {
    setAnthillChambers(null);
    setHiddenFolders([]);
    setTaskOptions(null);
    rereadAnthillChambers();
  }, [anthillFolder, rereadAnthillChambers]);
  useEffect(() => {
    const stopListening = getCurrentWindow().onFocusChanged(({ payload: windowHasFocus }) => {
      if (windowHasFocus) rereadAnthillChambers();
    });
    return () => void stopListening.then((stop) => stop());
  }, [rereadAnthillChambers]);

  return {
    anthillChambers,
    rereadAnthillChambers,
    hiddenFolders,
    hideFolder,
    /** The options of the whole anthill's task list, complete. */
    anthillTaskOptions: completeOptions(taskOptionsState),
    changeAnthillTaskOptions,
  };
}

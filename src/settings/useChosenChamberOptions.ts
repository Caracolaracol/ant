// Editor options, diary mode, task list and appearance of the chamber configured in Settings → Editor
// or Settings → Appearance, which may not be the open one. The open one uses what App already handles (its `.ant/` data in memory, so the
// editor changes instantly); another chamber is read and saved here, directly in its file in
// `.ant/camaras/`, and App reads it again when it opens.
//
// Editor options, diary mode, tasks and appearance have no paths, so another chamber's file is
// changed as read (with its relative paths), without converting it. If that chamber doesn't have
// a file yet, what it had in `ajustes.json` is moved into it first (as `useChamberData` does when
// opening it), so it isn't lost.

import { useCallback, useEffect, useRef, useState } from "react";
import { chamberEditorOptions, type Settings, type EditorOptions } from "../settings";
import {
  EMPTY_CHAMBER_DATA,
  dataToSave,
  dataLeftInSettings,
  saveChamberData,
  readChamberData,
  chamberDiaryMode,
  chamberTasksMode,
  type ChamberData,
} from "../anthill/chamberData";
import { isEntrance, chamberPath } from "../anthill/anthill";
import { fullAppearance, type Appearance } from "../appearance";
import { completeOptions, type TaskOptions } from "../tasks/taskOptions";

/** What the Editor area needs from a chamber. */
export interface ChamberOptions {
  editorOptions: EditorOptions;
  changeEditorOptions(changes: Partial<EditorOptions>): void;
  /** Whether it has its own diary, or `null` if it can't have one (the «Entrance»: its `Daily` would be another chamber). */
  diaryMode: boolean | null;
  changeDiaryMode(isActive: boolean): void;
  /** Whether it has a task list, or `null` if it can't have one (the «Entrance»: its `todo.txt` would be a loose note). */
  tasksMode: boolean | null;
  changeTasksMode(isActive: boolean): void;
  /** How its task list looks (what matters here is whether it adds the notes' checkboxes). */
  taskOptions: TaskOptions;
  changeTaskOptions(changes: Partial<TaskOptions>): void;
  /** Its own appearance, or `null` if it uses the whole anthill's. */
  appearance: Appearance | null;
  /** Gives it its own appearance (or `null`: back to the anthill's). */
  changeAppearance(appearance: Appearance | null): void;
}

interface Params {
  settings: Settings;
  changeSettings(changes: Partial<Settings>): void;
  /** Chamber being configured (`ENTRANCE_CHAMBER` for the «Entrance»). */
  chosenChamber: string | null;
  /** What belongs to the open chamber, handled by App. */
  ofOpenChamber: ChamberOptions;
  showError(error: unknown): void;
}

export function useChosenChamberOptions({ settings, changeSettings, chosenChamber, ofOpenChamber, showError }: Params): ChamberOptions {
  const anthillFolder = settings.hormiguero;
  const isTheOpenOne = chosenChamber === null || chosenChamber === settings.camara_abierta;

  // What was read from the other chamber's file: `null` in `data` if it doesn't have a file yet.
  const [fileRead, setFileRead] = useState<{ chamber: string; data: ChamberData | null } | null>(null);
  const latestSettings = useRef(settings);
  latestSettings.current = settings;
  // Writes are chained: two changes in a row don't overwrite each other.
  const lastSaved = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (isTheOpenOne || !anthillFolder || !chosenChamber) return;
    let isStillCurrent = true;
    readChamberData(anthillFolder, chosenChamber).then(
      (data) => isStillCurrent && setFileRead({ chamber: chosenChamber, data }),
      showError,
    );
    return () => {
      isStillCurrent = false;
    };
  }, [isTheOpenOne, anthillFolder, chosenChamber, showError]);

  const otherData = fileRead && fileRead.chamber === chosenChamber ? fileRead : null;

  /** Changes some of the other chamber's data and saves it in its file. */
  const changeOtherData = useCallback(
    (computeChanges: (currentData: ChamberData) => Partial<ChamberData>) => {
      if (!anthillFolder || !chosenChamber || !otherData) return;
      let base = otherData.data;
      let settingsWithoutMoved: Partial<Settings> | null = null;
      if (!base) {
        // No file yet: what that chamber had in the settings goes into it (with relative paths).
        const chamberFolder = chamberPath(anthillFolder, chosenChamber);
        const { chamberData, settingsWithoutThatData } = dataLeftInSettings(latestSettings.current, chamberFolder, isEntrance(chosenChamber));
        base = dataToSave(chamberData, chamberFolder);
        settingsWithoutMoved = settingsWithoutThatData;
      }
      const newData = { ...base, ...computeChanges(base) };
      setFileRead({ chamber: chosenChamber, data: newData });
      lastSaved.current = lastSaved.current
        .catch(() => {})
        .then(() => saveChamberData(anthillFolder, chosenChamber, newData))
        .then(() => {
          // The file first and then it's removed from the settings: if it fails, nothing is lost.
          if (settingsWithoutMoved) changeSettings(settingsWithoutMoved);
        });
      lastSaved.current.catch(showError);
    },
    [anthillFolder, chosenChamber, otherData, changeSettings, showError],
  );

  if (isTheOpenOne) return ofOpenChamber;
  const data = otherData?.data ?? EMPTY_CHAMBER_DATA;
  const editorOptions = chamberEditorOptions(data, settings);
  return {
    editorOptions,
    changeEditorOptions: (changes) =>
      changeOtherData((currentData) => ({
        opciones_del_editor: { ...chamberEditorOptions(currentData, latestSettings.current), ...changes },
        editor: null,
      })),
    diaryMode: chosenChamber && isEntrance(chosenChamber) ? null : chamberDiaryMode(data, settings),
    changeDiaryMode: (isActive) => changeOtherData(() => ({ modo_diario: isActive })),
    tasksMode: chosenChamber && isEntrance(chosenChamber) ? null : chamberTasksMode(data),
    changeTasksMode: (isActive) => changeOtherData(() => ({ modo_tareas: isActive })),
    taskOptions: completeOptions(data.opciones_de_tareas),
    changeTaskOptions: (changes) =>
      changeOtherData((currentData) => ({ opciones_de_tareas: { ...completeOptions(currentData.opciones_de_tareas), ...changes } })),
    appearance: data.apariencia ? fullAppearance(data.apariencia) : null,
    changeAppearance: (appearance) => changeOtherData(() => ({ apariencia: appearance })),
  };
}

// Data of the open chamber saved in the anthill's `.ant/` (pins, their icons, the «Compile and
// export» options, the editor's, diary mode and tasks; see `chamberData.ts`). Read when the chamber
// opens and every time the window gets focus back (in case changes arrived from another computer
// through a sync), and saved as soon as they change.
//
// The first time a chamber without a file opens, what that chamber had in `ajustes.json` (from
// earlier versions) is moved into it and removed from the settings.

import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Settings } from "../settings";
import {
  EMPTY_CHAMBER_DATA,
  ChamberData,
  dataToSave,
  dataToUse,
  dataLeftInSettings,
  saveChamberData,
  readChamberData,
  isDataEmpty,
} from "./chamberData";
import { isEntrance } from "./anthill";

interface Params {
  anthillFolder: string | null;
  /** Name of the open chamber (`ENTRANCE_CHAMBER` for the «Entrance»), or `null`. */
  chamberName: string | null;
  /** Folder of the open chamber, or `null` if there's none (or it no longer exists). */
  chamberFolder: string | null;
  /** The current settings, to move into the file what the chamber had in them. */
  latestSettings: { current: Settings };
  changeSettings(changes: Partial<Settings>): void;
  showError(error: unknown): void;
}

export function useChamberData({ anthillFolder, chamberName, chamberFolder, latestSettings, changeSettings, showError }: Params) {
  const [chamberData, setChamberData] = useState<ChamberData>(EMPTY_CHAMBER_DATA);
  // Which chamber the current data belongs to: when changing chambers, the previous one's stays
  // until the new one's is read (see `areFromOpenChamber` at the end).
  const [dataIdentifier, setDataIdentifier] = useState<string | null>(null);
  // The chamber the current data belongs to: a read that comes back late, from another chamber, is
  // discarded; and nothing is saved until the open chamber has been read.
  const openChamberName = anthillFolder && chamberName && chamberFolder
    ? { anthillFolder, chamberName, chamberFolder }
    : null;
  const chamberIdentifier = openChamberName ? `${anthillFolder}\n${chamberName}` : null;
  const latestChamber = useRef({ openChamberName, chamberIdentifier });
  latestChamber.current = { openChamberName, chamberIdentifier };
  const latestData = useRef<{ identifier: string | null; data: ChamberData }>({ identifier: null, data: EMPTY_CHAMBER_DATA });
  const savesInProgress = useRef(new Map<string, Promise<void>>());

  /** Serializes the `.ant/` writes so the last one isn't overwritten by an earlier one. */
  const saveData = useCallback((chamber: { anthillFolder: string; chamberName: string; chamberFolder: string }, data: ChamberData) => {
    const folder = chamber.chamberFolder;
    const previousSave = savesInProgress.current.get(folder);
    const saved = (async () => {
      await previousSave?.catch(() => {});
      await saveChamberData(chamber.anthillFolder, chamber.chamberName, dataToSave(data, folder));
    })().finally(() => {
      if (savesInProgress.current.get(folder) === saved) savesInProgress.current.delete(folder);
    });
    savesInProgress.current.set(folder, saved);
    return saved;
  }, []);

  /** Waits for Settings changes to finish before moving the chamber's file. */
  const waitForChamberSave = (folder: string) => savesInProgress.current.get(folder);

  /** Makes a chamber's data the current one. */
  const useData = useCallback((identifier: string, data: ChamberData) => {
    latestData.current = { identifier, data };
    setChamberData(data);
    setDataIdentifier(identifier);
  }, []);

  /** Reads the open chamber's data (or moves it from the settings if it doesn't have a file yet). */
  const rereadChamberData = useCallback(async () => {
    const { openChamberName: chamber, chamberIdentifier: identifier } = latestChamber.current;
    if (!chamber || !identifier) {
      latestData.current = { identifier: null, data: EMPTY_CHAMBER_DATA };
      setDataIdentifier(null);
      return setChamberData(EMPTY_CHAMBER_DATA);
    }
    const fileData = await readChamberData(chamber.anthillFolder, chamber.chamberName);
    if (latestChamber.current.chamberIdentifier !== identifier) return;
    if (fileData) return useData(identifier, dataToUse(fileData, chamber.chamberFolder));

    const { chamberData: settingsData, settingsWithoutThatData } = dataLeftInSettings(
      latestSettings.current,
      chamber.chamberFolder,
      isEntrance(chamber.chamberName),
    );
    useData(identifier, settingsData);
    if (isDataEmpty(settingsData)) return;
    // The file is saved first and only then removed from the settings: if it fails, nothing is lost.
    await saveData(chamber, settingsData);
    changeSettings(settingsWithoutThatData);
  }, [latestSettings, changeSettings, saveData, useData]);

  useEffect(() => {
    rereadChamberData().catch(showError);
  }, [chamberIdentifier, chamberFolder, rereadChamberData, showError]);
  useEffect(() => {
    const stopListening = getCurrentWindow().onFocusChanged(({ payload: windowHasFocus }) => {
      if (windowHasFocus) rereadChamberData().catch(showError);
    });
    return () => void stopListening.then((stop) => stop());
  }, [rereadChamberData, showError]);

  /**
   * Changes some of the open chamber's data and saves it in its file. Takes a function with the
   * current data, so two changes in a row don't overwrite each other.
   */
  const changeChamberData = useCallback((computeChanges: (currentData: ChamberData) => Partial<ChamberData>) => {
    const { openChamberName: chamber, chamberIdentifier: identifier } = latestChamber.current;
    if (!chamber || latestData.current.identifier !== identifier) return;
    const newData = { ...latestData.current.data, ...computeChanges(latestData.current.data) };
    useData(identifier!, newData);
    saveData(chamber, newData).catch(showError);
  }, [saveData, useData, showError]);

  /** Whether the data is already the open chamber's (and not the previous one's, while it's read). */
  const areFromOpenChamber = dataIdentifier === chamberIdentifier;

  return { chamberData, areFromOpenChamber, changeChamberData, waitForChamberSave };
}

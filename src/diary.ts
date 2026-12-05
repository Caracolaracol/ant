// Diary mode from the interface: dates in `YYYY-MM-DD` format (the name of each daily note), the
// title each note is born with and the call to Rust (`src-tauri/src/diary.rs`) that creates the
// `Daily` folder and the day's note if they don't exist yet. The diary can be per chamber (its
// `Daily`) or one for the whole anthill (`Daily` at the root, apart from the chambers).

import { invoke } from "@tauri-apps/api/core";
import type { TreeEntry } from "./folderTree";

/** Name of the daily notes folder, inside the chamber or the anthill (the same as in Rust). */
export const DIARY_FOLDER_NAME = "Daily";

/** Path where the `Daily` folder would be created inside the chamber, with the same separator its path uses. */
export const diaryFolderPath = (chamberFolder: string) =>
  `${chamberFolder.replace(/[\\/]+$/, "")}${chamberFolder.includes("\\") ? "\\" : "/"}${DIARY_FOLDER_NAME}`;

/** Local date as `YYYY-MM-DD` (not `toISOString`, which converts to UTC and can change the day). */
export function dayKey(day: Date): string {
  const padTwo = (value: number) => String(value).padStart(2, "0");
  return `${day.getFullYear()}-${padTwo(day.getMonth() + 1)}-${padTwo(day.getDate())}`;
}

/**
 * Title a day's note is born with, in the interface language (`languageCode`):
 * «# Friday, November 20, 2026» or «# Viernes 20 de noviembre de 2026».
 */
function dailyNoteTitle(day: Date, languageCode: string): string {
  let writtenDate = day.toLocaleDateString(languageCode, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  // In Spanish: «viernes, 20 de noviembre de 2026» → «Viernes 20 de noviembre de 2026».
  if (languageCode.startsWith("es")) writtenDate = writtenDate.charAt(0).toUpperCase() + writtenDate.slice(1).replace(",", "");
  return `# ${writtenDate}\n\n`;
}

/**
 * Returns the path of `day`'s note in the `Daily` folder of `diaryParentFolder` (the chamber, or
 * the anthill if the diary is shared), creating it if missing (Rust uses the `Daily` folder that
 * already exists, even if it's spelled `daily` or `DAILY`).
 */
export const openOrCreateDailyNote = (diaryParentFolder: string, day: Date, languageCode: string) =>
  invoke<string>("open_or_create_daily_note", {
    chamberFolder: diaryParentFolder,
    dayKey: dayKey(day),
    initialText: dailyNoteTitle(day, languageCode),
  });

/** `Daily` folder at the top level of the tree, ignoring case (`Daily`, `daily`…). */
export const findDiaryFolder = (chamberTree: TreeEntry[]) =>
  chamberTree.find(
    (entry) => entry.isFolder && entry.name.toLowerCase() === DIARY_FOLDER_NAME.toLowerCase(),
  );

/** Days that already have a note, according to the open chamber's tree (`Daily/YYYY-MM-DD.md`). */
export const daysWithNote = (chamberTree: TreeEntry[]) =>
  daysWithNoteInDiaryFolder(findDiaryFolder(chamberTree)?.children ?? []);

/** Days that already have a note, according to what's inside the `Daily` folder (`YYYY-MM-DD.md`). */
export function daysWithNoteInDiaryFolder(diaryEntries: TreeEntry[]): Set<string> {
  const days = new Set<string>();
  for (const entry of diaryEntries) {
    const datedName = /^(\d{4}-\d{2}-\d{2})\.md$/.exec(entry.name);
    if (datedName && !entry.isFolder) days.add(datedName[1]);
  }
  return days;
}

/**
 * Diary for the whole anthill (`Settings.diario_para_todo_el_hormiguero`): its folder is `Daily`
 * at the anthill's root, apart from the chambers. Returns the name it already has among the
 * top-level folders (ignoring case, as Rust does), or `null` if it doesn't exist yet.
 */
export const anthillDiaryFolderName = (topLevelFolders: string[]) =>
  topLevelFolders.find((name) => name.toLowerCase() === DIARY_FOLDER_NAME.toLowerCase()) ?? null;

/** If `path` is a daily note (`…/Daily/YYYY-MM-DD.md`), returns its `YYYY-MM-DD`; otherwise `null`. */
export function dailyNoteDay(path: string | null): string | null {
  const datedPath = path && /[\\/]Daily[\\/](\d{4}-\d{2}-\d{2})\.md$/i.exec(path);
  return datedPath ? datedPath[1] : null;
}

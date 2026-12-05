// Folder and note tree from the interface: asks Rust (`src-tauri/src/folders.rs`) for the tree of
// subfolders and notes of the open chamber, which the sidebar shows, and has the path utilities
// the rest of the app uses.

import { invoke } from "@tauri-apps/api/core";

/** A folder or note in the tree. Must match the Rust struct `TreeEntry`. */
export interface TreeEntry {
  name: string;
  path: string;
  isFolder: boolean;
  /** Contents of the folder (empty for notes). */
  children: TreeEntry[];
}

/**
 * Returns the tree of notes (.md, .markdown, .txt) of a folder, folders first. With
 * `onlyLooseNotes` (the anthill's «Entrance») returns only the notes at its top level.
 */
export const readFolderTree = (folderPath: string, onlyLooseNotes = false) =>
  invoke<TreeEntry[]>("read_folder_tree", { folderPath: folderPath, onlyLooseNotes: onlyLooseNotes });

/** Removes trailing slashes from a folder path. */
const withoutTrailingSlash = (folderPath: string) => folderPath.replace(/[\\/]+$/, "");

/** Whether `path` is inside `folderPath` (or is the folder itself). */
export function isInside(path: string, folderPath: string): boolean {
  const folder = withoutTrailingSlash(folderPath);
  return path === folder || path.startsWith(folder + "/") || path.startsWith(folder + "\\");
}

/** Folder containing `path` (without the trailing slash), or `""` if none. */
export function folderContaining(path: string): string {
  const lastSlashPosition = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return lastSlashPosition < 0 ? "" : path.slice(0, lastSlashPosition);
}

/**
 * Whether `path` belongs to the open chamber: if it's inside its folder or, in the «Entrance»
 * (`onlyLooseNotes`), if it's the anthill's root or a loose note in it (what's in its subfolders
 * belongs to the other chambers).
 */
export function isInChamber(path: string, chamberFolder: string, onlyLooseNotes: boolean): boolean {
  if (!onlyLooseNotes) return isInside(path, chamberFolder);
  const folder = withoutTrailingSlash(chamberFolder);
  return path === folder || folderContaining(path) === folder;
}

/**
 * Returns the folders containing `path` inside `chamberFolder`, from the deepest to the highest
 * (to expand them in the tree when a note opens).
 */
export function foldersContaining(path: string, chamberFolder: string): string[] {
  const containingFolders: string[] = [];
  let currentPath = path;
  for (;;) {
    const lastSlashPosition = Math.max(currentPath.lastIndexOf("/"), currentPath.lastIndexOf("\\"));
    if (lastSlashPosition <= 0) break;
    currentPath = currentPath.slice(0, lastSlashPosition);
    if (!isInside(currentPath, chamberFolder) || currentPath === withoutTrailingSlash(chamberFolder)) break;
    containingFolders.push(currentPath);
  }
  return containingFolders;
}

/** Finds the tree entry (folder or note) of `soughtPath`, at any depth. */
export function findEntryByPath(entries: TreeEntry[], soughtPath: string): TreeEntry | undefined {
  for (const entry of entries) {
    if (entry.path === soughtPath) return entry;
    if (entry.isFolder && isInside(soughtPath, entry.path)) {
      const foundEntry = findEntryByPath(entry.children, soughtPath);
      if (foundEntry) return foundEntry;
    }
  }
  return undefined;
}

/**
 * Marks a path as left-to-right text. Long paths are shown with `direction: rtl` so that, if they
 * don't fit, the beginning is cut and the end shows; without this mark the leading `/` would
 * appear at the end.
 */
export const markAsLeftToRight = (path: string) => `‎${path}‎`;

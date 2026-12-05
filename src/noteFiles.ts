// Note files from the interface: the system dialogs to open and save (Tauri plugin), reading and
// saving notes with the Rust commands (`src-tauri/src/lib.rs`), saving the binary files of
// «Compile and export» (Word, PDF), creating a new empty note and showing a file in its folder.

import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";

/** File types offered in the dialogs; `filterName` is «Notes» or «Notas» depending on the language. */
const noteFilters = (filterName: string) => [{ name: filterName, extensions: ["md", "markdown", "txt"] }];

/** Shows the «Open» dialog (starting at `initialFolder`, if any) and returns the chosen path, or `null`. */
export async function chooseNoteWithDialog(initialFolder: string | null, filterName: string): Promise<string | null> {
  const chosenPath = await open({
    multiple: false,
    directory: false,
    filters: noteFilters(filterName),
    defaultPath: initialFolder ?? undefined,
  });
  return typeof chosenPath === "string" ? chosenPath : null;
}

/** Shows the «Save as» dialog with `proposedPath` as the initial path and returns the chosen one, or `null`. */
export const chooseSaveLocationWithDialog = (proposedPath: string, filterName: string): Promise<string | null> =>
  save({ defaultPath: proposedPath, filters: noteFilters(filterName) });

/** Reads a note's text. */
/**
 * Creates an empty note `noteName` (with `.md` if it has no extension) in the folder and returns
 * its path (`create_new_note`, in `src-tauri/src/folders.rs`). Fails if one with that name exists.
 */
export const createNewNote = (parentFolder: string, noteName: string) =>
  invoke<string>("create_new_note", { folderToCreateItIn: parentFolder, noteName: noteName });

export const readNoteFromDisk = (filePath: string) => invoke<string>("read_note_from_disk", { filePath: filePath });

/** Saves a note's text (Rust writes a temporary file and renames it: it's never left half-written). */
export async function saveNoteToDisk(filePath: string, noteText: string): Promise<void> {
  await invoke("save_note_to_disk", { filePath: filePath, noteText: noteText });
}

/**
 * Saves bytes at `filePath` (the Word or PDF from «Compile and export»). The bytes go raw in the
 * body of the call and the path, encoded, in a header (see `save_binary_file` in Rust).
 */
export async function saveBinaryFileToDisk(filePath: string, fileBytes: Uint8Array): Promise<void> {
  await invoke("save_binary_file", fileBytes, { headers: { path: encodeURIComponent(filePath) } });
}

/** Shows the file in the Finder (or the system's file manager). */
export const showFileInFolder = (filePath: string) =>
  invoke<void>("show_file_in_folder", { filePath: filePath });

/** Returns only the file (or folder) name of a path; works on macOS, Linux and Windows. */
export function fileName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

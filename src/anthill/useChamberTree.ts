// Tree of subfolders and notes of the open chamber, for the sidebar and «Compile and export».
// Read when the chamber changes and every time the window gets focus back, in case notes were
// created, deleted or moved from outside the app (Finder, Obsidian…). Rust reads it off the main
// thread, so a big chamber doesn't freeze the window. In the «Entrance» (`onlyLooseNotes`) it's
// only the loose notes at the anthill's root: its folders are the other chambers.

import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { TreeEntry, readFolderTree } from "../folderTree";

const EMPTY_TREE: TreeEntry[] = [];

/** Keeps the current folder's tree as it opens or updates. */
export function useChamberTree(
  chamberFolder: string | null,
  onlyLooseNotes: boolean,
  showError: (error: unknown) => void,
) {
  // Labels each read: while the new tree arrives, the previous chamber's isn't shown.
  const [readTree, setReadTree] = useState<{ folder: string; onlyLoose: boolean; entries: TreeEntry[] } | null>(null);
  const chamberTree = readTree?.folder === chamberFolder && readTree.onlyLoose === onlyLooseNotes
    ? readTree.entries : EMPTY_TREE;
  const latestFolder = useRef(chamberFolder);
  latestFolder.current = chamberFolder;
  const latestOnlyLooseNotes = useRef(onlyLooseNotes);
  latestOnlyLooseNotes.current = onlyLooseNotes;

  /** Rereads the tree (after creating a note, or when coming back to the window). */
  const rereadChamberTree = useCallback(() => {
    const folder = latestFolder.current;
    if (!folder) return setReadTree(null);
    const onlyLoose = latestOnlyLooseNotes.current;
    readFolderTree(folder, onlyLoose).then(
      (entries) => {
        // If the chamber changed while reading, this tree is no longer valid.
        if (latestFolder.current === folder && latestOnlyLooseNotes.current === onlyLoose) setReadTree({ folder, onlyLoose, entries });
      },
      (error) => {
        if (latestFolder.current !== folder || latestOnlyLooseNotes.current !== onlyLoose) return;
        setReadTree(null);
        showError(error);
      },
    );
  }, [showError]);

  useEffect(rereadChamberTree, [chamberFolder, onlyLooseNotes, rereadChamberTree]);
  useEffect(() => {
    const stopListening = getCurrentWindow().onFocusChanged(({ payload: windowHasFocus }) => {
      if (windowHasFocus) rereadChamberTree();
    });
    return () => void stopListening.then((stop) => stop());
  }, [rereadChamberTree]);

  return { chamberTree, rereadChamberTree };
}

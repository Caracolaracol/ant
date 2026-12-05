// Adding images to the visible note, by dragging or pasting them:
//   · Drag: Tauri receives the files dropped on the window (with their paths, which the browser
//     wouldn't give) and notifies with `onDragDropEvent`. Each image from outside the anthill is
//     copied to `Images/` next to the note; one that's already in the anthill is linked where it
//     is, without copying it. The links go below the line where it was dropped. Dropping a note
//     (.md, .txt) opens it.
//   · Paste (a screenshot, a copied image): the editor passes the files and they're saved in
//     `Images/` next to the note.
// The note must have a file (its images' paths are relative to its folder).

import { useCallback, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { folderContaining, isInside } from "../folderTree";
import { useUiText } from "../language";
import type { EditorControl } from "./Editor";
import { imageLink, isImageFile, relativePathFrom } from "./imagesInText";

/** Extensions of the notes that open when dropped on the window. */
const NOTE_FILE_PATTERN = /\.(md|markdown|txt)$/i;

interface Params {
  editorControl: { current: EditorControl | null };
  visibleNotePath: string | null;
  anthillFolder: string | null;
  openNoteFromFile(filePath: string): Promise<void>;
  /** Runs an action and shows its error in the status bar if it fails. */
  runShowingErrors(action: Promise<unknown>): void;
}

/** Date and time for a pasted image's name: `2026-11-22 10.30.05`. */
function dateForName(): string {
  const now = new Date();
  const twoDigitsOf = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${twoDigitsOf(now.getMonth() + 1)}-${twoDigitsOf(now.getDate())} ${twoDigitsOf(now.getHours())}.${twoDigitsOf(now.getMinutes())}.${twoDigitsOf(now.getSeconds())}`;
}

export function useNoteImages({ editorControl, visibleNotePath, anthillFolder, openNoteFromFile, runShowingErrors }: Params) {
  const uiText = useUiText();
  const current = useRef({ visibleNotePath, anthillFolder, openNoteFromFile, runShowingErrors, uiText });
  current.current = { visibleNotePath, anthillFolder, openNoteFromFile, runShowingErrors, uiText };

  /** Folder of the visible note; fails with a notice if the note doesn't have a file yet. */
  const visibleNoteFolder = () => {
    const { visibleNotePath: notePath, uiText: texts } = current.current;
    if (!notePath) throw new Error(texts.imageWithoutFile);
    return folderContaining(notePath);
  };

  /** Adds images that are on disk (dragged), below the line where they were dropped. */
  const addImagesFromDisk = useCallback(async (imagePaths: string[], coordinates: { x: number; y: number }) => {
    const noteFolder = visibleNoteFolder();
    const { anthillFolder: anthill } = current.current;
    const links: string[] = [];
    for (const imagePath of imagePaths) {
      const isAlreadyInAnthill = anthill && isInside(imagePath, anthill);
      const relativePath = isAlreadyInAnthill
        ? relativePathFrom(noteFolder, imagePath)
        : await invoke<string>("copy_image_next_to_note", { imagePath: imagePath, noteFolder: noteFolder });
      links.push(imageLink(relativePath));
    }
    editorControl.current?.insertOnOwnLine(links.join("\n"), coordinates);
  }, [editorControl]);

  // Files dropped on the window: images to the visible note, or open a note.
  useEffect(() => {
    const stopListening = getCurrentWebview().onDragDropEvent(({ payload: dragEvent }) => {
      if (dragEvent.type !== "drop") return;
      const { runShowingErrors: execute, openNoteFromFile: openNote } = current.current;
      const images = dragEvent.paths.filter(isImageFile);
      const notes = dragEvent.paths.filter((path) => NOTE_FILE_PATTERN.test(path));
      // Tauri gives the position in physical pixels; the editor wants it in page pixels.
      const scale = window.devicePixelRatio || 1;
      const coordinates = { x: dragEvent.position.x / scale, y: dragEvent.position.y / scale };
      if (images.length) execute(addImagesFromDisk(images, coordinates));
      else if (notes.length) execute(openNote(notes[0]));
    });
    return () => void stopListening.then((stop) => stop());
  }, [addImagesFromDisk]);

  /** Saves pasted images in `Images/` next to the note and adds their links below the cursor. */
  const pasteImages = useCallback((files: File[]) => {
    const saveAndLink = async () => {
      const noteFolder = visibleNoteFolder();
      const links: string[] = [];
      for (const file of files) {
        const extension = file.type.split("/")[1]?.replace("jpeg", "jpg").replace("svg+xml", "svg") || "png";
        // Screenshots arrive as «image.png»: they're named with the date so they don't repeat.
        const fileName = file.name && file.name !== "image.png"
          ? file.name
          : `${current.current.uiText.pastedImage} ${dateForName()}.${extension}`;
        const imageBytes = new Uint8Array(await file.arrayBuffer());
        const relativePath = await invoke<string>("save_pasted_image", imageBytes, {
          headers: { folder: encodeURIComponent(noteFolder), name: encodeURIComponent(fileName) },
        });
        links.push(imageLink(relativePath));
      }
      editorControl.current?.insertOnOwnLine(links.join("\n"));
    };
    current.current.runShowingErrors(saveAndLink());
  }, [editorControl]);

  return { pasteImages };
}

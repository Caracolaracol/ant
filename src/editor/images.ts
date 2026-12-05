// Images inside the editor: each image written in the note (`![…](…)` or `![[…]]`, see
// `imagesInText.ts`) shows below its line, without hiding the Markdown (like the rest of the
// note, which shows as typed).
//
// Relative paths are resolved from the visible note's folder, which the editor knows through
// `changeNoteLocation` (also the anthill, to look up Obsidian's by name). Files are read with
// Tauri's `asset:` protocol, which only lets allowed folders be read: before showing an image its
// folder is allowed (`allow_showing_images_from`). An image in an encrypted chamber can't be read
// that way: its decrypted bytes are requested from Rust and it's shown from memory (a `blob:`
// address, released when the image is removed).
//
// Performance: images are searched in the whole note only when it opens; while typing, they're
// only searched again in the lines that changed (the other decorations shift with the change).

import { EditorState, Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { folderContaining } from "../folderTree";
import { isWebUrl, lineImages, fullImagePath } from "./imagesInText";

/** Where the visible note is: its file (or `null` if it has none) and the anthill. */
export interface NoteLocation {
  notePath: string | null;
  anthillFolder: string | null;
}

/** Effect to tell the editor where the visible note is (when opening it or saving it under another name). */
export const changeNoteLocation = StateEffect.define<NoteLocation>();

/** Where the note of this editor state is. */
const noteLocation = StateField.define<NoteLocation>({
  create: () => ({ notePath: null, anthillFolder: null }),
  update(location, transaction) {
    for (const effect of transaction.effects) if (effect.is(changeNoteLocation)) location = effect.value;
    return location;
  },
});

// Folders already allowed for the `asset:` protocol and Obsidian lookups already done, so Rust
// isn't called again every time an image is redrawn.
const allowedFolders = new Map<string, Promise<void>>();
const foundObsidianImages = new Map<string, string>();

/** Allows (once) the window to read the images of a folder. */
function allowFolder(folder: string): Promise<void> {
  let permission = allowedFolders.get(folder);
  if (!permission) {
    permission = invoke<void>("allow_showing_images_from", { folder: folder });
    allowedFolders.set(folder, permission);
    permission.catch(() => allowedFolders.delete(folder));
  }
  return permission;
}

/**
 * Address the window can show an image with, or `null` if it isn't found (a relative path in a
 * note without a file, or an Obsidian name that isn't in the anthill).
 */
async function imageUrl(image: NoteImage): Promise<string | null> {
  if (isWebUrl(image.target)) return image.target;
  if (!image.noteFolder) return null;
  let filePath: string | null;
  if (image.isFromObsidian) {
    const searchKey = `${image.anthillFolder}\n${image.noteFolder}\n${image.target}`;
    filePath = foundObsidianImages.get(searchKey) ?? null;
    if (!filePath) {
      filePath = await invoke<string | null>("find_image_in_anthill", {
        name: image.target,
        noteFolder: image.noteFolder,
        anthill: image.anthillFolder,
      });
      // Only what's found is remembered: if missing, it's searched again (maybe it was added later).
      if (filePath) foundObsidianImages.set(searchKey, filePath);
    }
  } else {
    filePath = fullImagePath(image.target, image.noteFolder);
  }
  if (!filePath) return null;
  if (await invoke<boolean>("is_encrypted_image", { path: filePath })) {
    const imageBytes = await invoke<ArrayBuffer>("read_encrypted_image", { path: filePath });
    return URL.createObjectURL(new Blob([imageBytes], { type: imageType(filePath) }));
  }
  await allowFolder(folderContaining(filePath));
  return convertFileSrc(filePath);
}

/** An image's type by its extension (to show SVGs right from memory). */
function imageType(path: string): string {
  const extension = path.split(".").pop()?.toLowerCase() ?? "";
  if (extension === "svg") return "image/svg+xml";
  if (extension === "jpg") return "image/jpeg";
  return `image/${extension}`;
}

/** The image drawn below its line. */
class NoteImage extends WidgetType {
  constructor(
    readonly target: string,
    readonly isFromObsidian: boolean,
    readonly noteFolder: string | null,
    readonly anthillFolder: string | null,
  ) {
    super();
  }

  /** Two equal images aren't redrawn (so they don't flicker when typing on another line). */
  eq(other: NoteImage) {
    return other.target === this.target && other.isFromObsidian === this.isFromObsidian && other.noteFolder === this.noteFolder && other.anthillFolder === this.anthillFolder;
  }

  toDOM(view: EditorView) {
    const container = document.createElement("div");
    container.className = "cm-image";
    /** If it isn't found or can't be read, shows its dim name instead of the image. */
    const showNotFound = () => {
      container.className = "cm-image not-found";
      container.textContent = `⚠ ${this.target}`;
      view.requestMeasure();
    };
    const image = document.createElement("img");
    image.alt = "";
    image.draggable = false;
    // Loading changes the line's height: CodeMirror has to measure again.
    image.onload = () => view.requestMeasure();
    image.onerror = showNotFound;
    container.append(image);
    imageUrl(this).then((direction) => (direction ? (image.src = direction) : showNotFound()), showNotFound);
    return container;
  }

  /** Removing the image releases its in-memory copy, if it came from an encrypted chamber. */
  destroy(container: HTMLElement) {
    const direction = container.querySelector("img")?.src;
    if (direction?.startsWith("blob:")) URL.revokeObjectURL(direction);
  }

  /** Clicks on the image reach the editor (they move the cursor to that line). */
  ignoreEvent() {
    return false;
  }
}

/** Decorations of the images of lines `firstLine`…`lastLine` (numbered from 1). */
function lineDecorations(state: EditorState, firstLine: number, lastLine: number): Range<Decoration>[] {
  const { notePath, anthillFolder } = state.field(noteLocation);
  const noteFolder = notePath ? folderContaining(notePath) : null;
  const decorationSet: Range<Decoration>[] = [];
  for (let lineNumber = firstLine; lineNumber <= lastLine; lineNumber++) {
    const line = state.doc.line(lineNumber);
    for (const image of lineImages(line.text)) {
      const widget = new NoteImage(image.target, image.isFromObsidian, noteFolder, anthillFolder);
      decorationSet.push(Decoration.widget({ widget, block: true, side: 1 }).range(line.to));
    }
  }
  return decorationSet;
}

/** All the note's images (when it opens or when its location changes). */
const wholeNoteDecorations = (state: EditorState) => Decoration.set(lineDecorations(state, 1, state.doc.lines));

/** The note's images, updated on each change (checking only the lines that changed). */
const noteImages = StateField.define<DecorationSet>({
  create: wholeNoteDecorations,
  update(decorationSet, transaction) {
    if (transaction.effects.some((effect) => effect.is(changeNoteLocation))) return wholeNoteDecorations(transaction.state);
    if (!transaction.docChanged) return decorationSet;
    let updatedDecorations = decorationSet.map(transaction.changes);
    const doc = transaction.state.doc;
    transaction.changes.iterChangedRanges((_desdeAntes, _hastaAntes, from, to) => {
      const firstLine = doc.lineAt(from);
      const lastLine = doc.lineAt(to);
      updatedDecorations = updatedDecorations.update({
        filterFrom: firstLine.from,
        filterTo: lastLine.to,
        filter: (fromDecoration) => fromDecoration < firstLine.from || fromDecoration > lastLine.to,
        add: lineDecorations(transaction.state, firstLine.number, lastLine.number),
      });
    });
    return updatedDecorations;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/**
 * Where the note is (it always goes in the editor, so it's known even if images are off) and the
 * visible images (only with «Show images» on in the chamber's options).
 */
export const editorNoteLocation = noteLocation;
export const visibleImages = noteImages;

// Sidebar pins: what each one is and which icon it's drawn with. In the data each pin is a text
// (its key): the path of a note or folder, or `path#heading` for a chapter (a `#` heading inside a
// note). The chosen icon is saved separately, in `iconos_de_fijados`.

/** A parsed pin: its key, the path of its note or folder and, if it's a chapter, its heading. */
export interface Pin {
  key: string;
  path: string;
  chapterTitle: string | null;
}

/** `path-of-a-note.md#Heading`: what follows the first `#` after the extension is the heading. */
const CHAPTER_KEY_PATTERN = /^(.*?\.(?:md|markdown|txt))#(.+)$/i;

/** Parses a pin's key. */
export function parsePinKey(key: string): Pin {
  const chapterParts = CHAPTER_KEY_PATTERN.exec(key);
  return chapterParts
    ? { key, path: chapterParts[1], chapterTitle: chapterParts[2] }
    : { key, path: key, chapterTitle: null };
}

/** Key a note's chapter is pinned with. */
export const chapterKey = (notePath: string, chapterTitle: string) => `${notePath}#${chapterTitle}`;

/** Kind of a pin, which decides its default icon. */
export type PinKind = "folder" | "note" | "chapter";

/** Icon of each kind of pin while the user doesn't choose another (names from `icons.ts`). */
export const DEFAULT_ICON_BY_KIND: Record<PinKind, string> = {
  folder: "folder",
  note: "file-text",
  chapter: "bookmark",
};

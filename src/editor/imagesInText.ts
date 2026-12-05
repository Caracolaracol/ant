// Images written in a note's text: finding them in a line, knowing which file they point to and
// writing the link of a new image. It's the part of `images.ts` (the editor) that doesn't depend
// on the window, so it's tested separately (`test/unit/images.test.ts`).
//
// Two forms are recognized:
//   · Markdown: `![text](Images/photo.png)`, `![](<My folder/photo 1.png>)`, `![](photo%201.png)`,
//     a full path or a web address.
//   · Obsidian: `![[photo.png]]` or `![[photo.png|300]]`, with only the name (looked up in the anthill).

/** An image found in a line. */
export interface ImageInText {
  /** Where it starts and ends, within the line. */
  from: number;
  to: number;
  /** Target as written, already without `< >` or `%20` (a relative or full path, or a web address). */
  target: string;
  /** Whether it's an Obsidian link (`![[…]]`): the target is a name to look up. */
  isFromObsidian: boolean;
}

/** `![text](target "title")`, with the target between `< >` or without spaces. */
const MARKDOWN_IMAGE_PATTERN = /!\[[^\]\n]*\]\(\s*(<[^>\n]+>|[^)\s]+)(?:\s+"[^"\n]*")?\s*\)/g;
/** `![[name]]` or `![[name|width]]`. */
const OBSIDIAN_IMAGE_PATTERN = /!\[\[([^\]|\n]+)(?:\|[^\]\n]*)?\]\]/g;
/** File extensions shown as images (must match those in `src-tauri/src/images.rs`). */
export const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"];

/** Whether a path or name has an image extension. */
export const isImageFile = (path: string) =>
  IMAGE_EXTENSIONS.includes(path.split(/[?#]/)[0].split(".").pop()?.toLowerCase() ?? "");

/** Whether the target is a web address (or inline data) and not a file. */
export const isWebUrl = (target: string) => /^(https?:|data:)/i.test(target);

/** Removes `%20` and other codes from a path written in Markdown (if any is malformed, leaves it as is). */
function decodePath(writtenPath: string): string {
  try {
    return decodeURI(writtenPath);
  } catch {
    return writtenPath;
  }
}

/** Images of a line, in order. Obsidian links only count if they point to an image. */
export function lineImages(lineText: string): ImageInText[] {
  if (!lineText.includes("![")) return [];
  const images: ImageInText[] = [];
  for (const coincidencia of lineText.matchAll(MARKDOWN_IMAGE_PATTERN)) {
    const writtenTarget = coincidencia[1].startsWith("<") ? coincidencia[1].slice(1, -1) : coincidencia[1];
    const target = isWebUrl(writtenTarget) ? writtenTarget : decodePath(writtenTarget);
    images.push({ from: coincidencia.index, to: coincidencia.index + coincidencia[0].length, target, isFromObsidian: false });
  }
  for (const coincidencia of lineText.matchAll(OBSIDIAN_IMAGE_PATTERN)) {
    const name = coincidencia[1].trim();
    if (!isImageFile(name)) continue;
    images.push({ from: coincidencia.index, to: coincidencia.index + coincidencia[0].length, target: name, isFromObsidian: true });
  }
  return images.sort((first, second) => first.from - second.from);
}

/** Path separator a folder uses (`\` on Windows, `/` on the others). */
const separatorOf = (path: string) => (path.includes("\\") && !path.includes("/") ? "\\" : "/");

/** Whether a path is absolute (`/…`, `C:\…`, `\\server\…`). */
const isAbsolutePath = (path: string) => /^(\/|[a-zA-Z]:[\\/]|\\\\)/.test(path);

/**
 * Full path of a Markdown image's file, from the note's folder: resolves `./` and `../`. A path
 * that's already absolute stays the same.
 */
export function fullImagePath(target: string, noteFolder: string): string {
  if (isAbsolutePath(target)) return target;
  const separator = separatorOf(noteFolder);
  const parts = noteFolder.replace(/[\\/]+$/, "").split(/[\\/]/);
  for (const part of target.split(/[\\/]/)) {
    if (part === "..") parts.pop();
    else if (part !== "." && part !== "") parts.push(part);
  }
  return parts.join(separator);
}

/**
 * Relative path of `filePath` seen from `noteFolder`, with `/` (`Images/a.png`, `../Other/a.png`).
 * Used to link an image that's already inside the anthill without copying it.
 */
export function relativePathFrom(noteFolder: string, filePath: string): string {
  const folderParts = noteFolder.replace(/[\\/]+$/, "").split(/[\\/]/);
  const fileParts = filePath.split(/[\\/]/);
  let common = 0;
  while (common < folderParts.length && common < fileParts.length - 1 && folderParts[common] === fileParts[common]) common++;
  const ups = folderParts.slice(common).map(() => "..");
  return [...ups, ...fileParts.slice(common)].join("/");
}

/**
 * Markdown link for an image, with its relative path: `![photo](Images/photo.png)`. If the path
 * has spaces it goes between `< >`, which any Markdown understands. The text is the name without extension.
 */
export function imageLink(relativePath: string): string {
  const nameWithoutExtension = (relativePath.split("/").pop() ?? "").replace(/\.[^.]+$/, "").replace(/[[\]]/g, "");
  const target = /\s/.test(relativePath) ? `<${relativePath}>` : relativePath;
  return `![${nameWithoutExtension}](${target})`;
}

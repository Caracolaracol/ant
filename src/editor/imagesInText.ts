// Imágenes escritas en el texto de una nota: encontrarlas en una línea, saber a qué archivo
// apuntan y escribir el enlace de una imagen nueva. Es la parte de `images.ts` (el editor) que
// no depende de la ventana, así se prueba aparte (`test/unit/images.test.ts`).
//
// Se reconocen dos formas:
//   · Markdown: `![texto](Images/foto.png)`, `![](<Mi carpeta/foto 1.png>)`, `![](foto%201.png)`,
//     una ruta completa o una dirección web.
//   · Obsidian: `![[foto.png]]` o `![[foto.png|300]]`, solo con el nombre (se busca en el hormiguero).

/** Una imagen encontrada en una línea. */
export interface ImageInText {
  /** Dónde empieza y termina, dentro de la línea. */
  from: number;
  hasta: number;
  /** Destino tal como está escrito, ya sin `< >` ni `%20` (una ruta relativa o completa, o una dirección web). */
  target: string;
  /** Si es un enlace de Obsidian (`![[…]]`): el destino es un nombre que hay que buscar. */
  esDeObsidian: boolean;
}

/** `![texto](destino "título")`, con el destino entre `< >` o sin espacios. */
const MARKDOWN_IMAGE_PATTERN = /!\[[^\]\n]*\]\(\s*(<[^>\n]+>|[^)\s]+)(?:\s+"[^"\n]*")?\s*\)/g;
/** `![[nombre]]` o `![[nombre|ancho]]`. */
const OBSIDIAN_IMAGE_PATTERN = /!\[\[([^\]|\n]+)(?:\|[^\]\n]*)?\]\]/g;
/** Extensiones de archivo que se muestran como imagen (deben coincidir con las de `src-tauri/src/images.rs`). */
export const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"];

/** Si una ruta o nombre tiene extensión de imagen. */
export const isImageFile = (ruta: string) =>
  IMAGE_EXTENSIONS.includes(ruta.split(/[?#]/)[0].split(".").pop()?.toLowerCase() ?? "");

/** Si el destino es una dirección web (o datos en línea) y no un archivo. */
export const isWebUrl = (target: string) => /^(https?:|data:)/i.test(target);

/** Quita `%20` y demás códigos de una ruta escrita en Markdown (si alguno está mal, la deja como está). */
function decodePath(writtenPath: string): string {
  try {
    return decodeURI(writtenPath);
  } catch {
    return writtenPath;
  }
}

/** Imágenes de una línea, en orden. Los enlaces de Obsidian solo cuentan si apuntan a una imagen. */
export function lineImages(lineText: string): ImageInText[] {
  if (!lineText.includes("![")) return [];
  const images: ImageInText[] = [];
  for (const coincidencia of lineText.matchAll(MARKDOWN_IMAGE_PATTERN)) {
    const writtenTarget = coincidencia[1].startsWith("<") ? coincidencia[1].slice(1, -1) : coincidencia[1];
    const destino = isWebUrl(writtenTarget) ? writtenTarget : decodePath(writtenTarget);
    images.push({ from: coincidencia.index, hasta: coincidencia.index + coincidencia[0].length, target: destino, esDeObsidian: false });
  }
  for (const coincidencia of lineText.matchAll(OBSIDIAN_IMAGE_PATTERN)) {
    const nombre = coincidencia[1].trim();
    if (!isImageFile(nombre)) continue;
    images.push({ from: coincidencia.index, hasta: coincidencia.index + coincidencia[0].length, target: nombre, esDeObsidian: true });
  }
  return images.sort((first, second) => first.from - second.from);
}

/** Separador de rutas que usa una carpeta (`\` en Windows, `/` en los demás). */
const separatorOf = (ruta: string) => (ruta.includes("\\") && !ruta.includes("/") ? "\\" : "/");

/** Si una ruta es completa (`/…`, `C:\…`, `\\servidor\…`). */
const isAbsolutePath = (ruta: string) => /^(\/|[a-zA-Z]:[\\/]|\\\\)/.test(ruta);

/**
 * Ruta completa del archivo de una imagen de Markdown, a partir de la carpeta de la nota: resuelve
 * `./` y `../`. Una ruta que ya es completa queda igual.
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
 * Ruta relativa de `rutaDelArchivo` vista desde `carpetaDeLaNota`, con `/` (`Images/a.png`,
 * `../Otra/a.png`). Se usa para enlazar una imagen que ya está dentro del hormiguero sin copiarla.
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
 * Enlace de Markdown para una imagen, con su ruta relativa: `![foto](Images/foto.png)`. Si la ruta
 * tiene espacios va entre `< >`, que entiende cualquier Markdown. El texto es el nombre sin extensión.
 */
export function imageLink(relativePath: string): string {
  const nameWithoutExtension = (relativePath.split("/").pop() ?? "").replace(/\.[^.]+$/, "").replace(/[[\]]/g, "");
  const target = /\s/.test(relativePath) ? `<${relativePath}>` : relativePath;
  return `![${nameWithoutExtension}](${target})`;
}

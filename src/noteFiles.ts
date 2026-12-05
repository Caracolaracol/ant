// Archivos de notas desde la interfaz: los diálogos del sistema para abrir y guardar (plugin de
// Tauri), leer y guardar notas con los comandos de Rust (`src-tauri/src/lib.rs`), guardar los
// archivos binarios de «Compilar y exportar» (Word, PDF), crear una nota nueva vacía y mostrar un
// archivo en su carpeta.

import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";

/** Tipos de archivo que se ofrecen en los diálogos; `nombreDelFiltro` es «Notes» o «Notas» según el idioma. */
const noteFilters = (filterName: string) => [{ name: filterName, extensions: ["md", "markdown", "txt"] }];

/** Muestra el diálogo «Abrir» (empezando en `carpetaInicial`, si hay) y devuelve la ruta elegida, o `null`. */
export async function chooseNoteWithDialog(initialFolder: string | null, filterName: string): Promise<string | null> {
  const chosenPath = await open({
    multiple: false,
    directory: false,
    filters: noteFilters(filterName),
    defaultPath: initialFolder ?? undefined,
  });
  return typeof chosenPath === "string" ? chosenPath : null;
}

/** Muestra el diálogo «Guardar como» con `rutaPropuesta` como ruta inicial y devuelve la elegida, o `null`. */
export const chooseSaveLocationWithDialog = (proposedPath: string, filterName: string): Promise<string | null> =>
  save({ defaultPath: proposedPath, filters: noteFilters(filterName) });

/** Lee el texto de una nota. */
/**
 * Crea una nota vacía `nombreDeLaNota` (con `.md` si no trae extensión) en la carpeta y devuelve
 * su ruta (`crear_nota_nueva`, en `src-tauri/src/folders.rs`). Falla si ya hay una con ese nombre.
 */
export const createNewNote = (parentFolder: string, noteName: string) =>
  invoke<string>("crear_nota_nueva", { carpetaDondeCrearla: parentFolder, nombreDeLaNota: noteName });

export const readNoteFromDisk = (filePath: string) => invoke<string>("leer_nota_del_disco", { rutaDelArchivo: filePath });

/** Guarda el texto de una nota (Rust escribe un archivo temporal y lo renombra: nunca queda a medias). */
export async function saveNoteToDisk(filePath: string, noteText: string): Promise<void> {
  await invoke("guardar_nota_en_el_disco", { rutaDelArchivo: filePath, textoDeLaNota: noteText });
}

/**
 * Guarda bytes en `rutaDelArchivo` (el Word o PDF de «Compilar y exportar»). Los bytes van crudos
 * en el cuerpo de la llamada y la ruta, codificada, en un encabezado (ver
 * `guardar_archivo_binario` en Rust).
 */
export async function saveBinaryFileToDisk(filePath: string, fileBytes: Uint8Array): Promise<void> {
  await invoke("guardar_archivo_binario", fileBytes, { headers: { ruta: encodeURIComponent(filePath) } });
}

/** Muestra el archivo en el Finder (o el explorador de archivos del sistema). */
export const showFileInFolder = (filePath: string) =>
  invoke<void>("mostrar_archivo_en_su_carpeta", { rutaDelArchivo: filePath });

/** Devuelve solo el nombre del archivo (o carpeta) de una ruta; sirve en macOS, Linux y Windows. */
export function fileName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

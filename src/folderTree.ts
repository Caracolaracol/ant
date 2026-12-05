// Árbol de carpetas y notas desde la interfaz: le pide a Rust (`src-tauri/src/folders.rs`) el
// árbol de subcarpetas y notas de la cámara abierta, que muestra la barra lateral, y tiene las
// utilidades de rutas que usa el resto de la app.

import { invoke } from "@tauri-apps/api/core";

/** Una carpeta o nota del árbol. Debe coincidir con la estructura `EntradaDelArbol` de Rust. */
export interface TreeEntry {
  nombre: string;
  ruta: string;
  esCarpeta: boolean;
  /** Contenido de la carpeta (vacío en las notas). */
  hijos: TreeEntry[];
}

/**
 * Devuelve el árbol de notas (.md, .markdown, .txt) de una carpeta, con las carpetas primero. Con
 * `soloNotasSueltas` (la «Entrada» del hormiguero) devuelve solo las notas de su primer nivel.
 */
export const readFolderTree = (folderPath: string, onlyLooseNotes = false) =>
  invoke<TreeEntry[]>("leer_arbol_de_carpeta", { rutaDeLaCarpeta: folderPath, soloNotasSueltas: onlyLooseNotes });

/** Quita las barras del final de una ruta de carpeta. */
const withoutTrailingSlash = (folderPath: string) => folderPath.replace(/[\\/]+$/, "");

/** Indica si `ruta` está dentro de `rutaDeLaCarpeta` (o es la carpeta misma). */
export function isInside(path: string, folderPath: string): boolean {
  const folder = withoutTrailingSlash(folderPath);
  return path === folder || path.startsWith(folder + "/") || path.startsWith(folder + "\\");
}

/** Carpeta que contiene a `ruta` (sin la barra del final), o `""` si no tiene. */
export function folderContaining(path: string): string {
  const lastSlashPosition = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return lastSlashPosition < 0 ? "" : path.slice(0, lastSlashPosition);
}

/**
 * Indica si `ruta` es de la cámara abierta: si está dentro de su carpeta o, en la «Entrada»
 * (`soloNotasSueltas`), si es la raíz del hormiguero o una nota suelta en ella (lo que está en sus
 * subcarpetas es de las otras cámaras).
 */
export function isInChamber(path: string, chamberFolder: string, onlyLooseNotes: boolean): boolean {
  if (!onlyLooseNotes) return isInside(path, chamberFolder);
  const folder = withoutTrailingSlash(chamberFolder);
  return path === folder || folderContaining(path) === folder;
}

/**
 * Devuelve las carpetas que contienen a `ruta` dentro de `carpetaDeLaCamara`, de la más honda
 * a la más alta (para desplegarlas en el árbol al abrir una nota).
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

/** Busca en el árbol la entrada (carpeta o nota) de `rutaBuscada`, a cualquier profundidad. */
export function findEntryByPath(entries: TreeEntry[], soughtPath: string): TreeEntry | undefined {
  for (const entry of entries) {
    if (entry.ruta === soughtPath) return entry;
    if (entry.esCarpeta && isInside(soughtPath, entry.ruta)) {
      const foundEntry = findEntryByPath(entry.hijos, soughtPath);
      if (foundEntry) return foundEntry;
    }
  }
  return undefined;
}

/**
 * Marca una ruta como texto de izquierda a derecha. Las rutas largas se muestran con
 * `direction: rtl` para que, si no caben, se corte el principio y se vea el final; sin esta marca
 * la `/` del principio aparecería al final.
 */
export const markAsLeftToRight = (path: string) => `‎${path}‎`;

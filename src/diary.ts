// Modo diario desde la interfaz: fechas en formato `AAAA-MM-DD` (el nombre de cada nota diaria),
// el título con que nace cada nota y la llamada a Rust (`src-tauri/src/diary.rs`) que crea la
// carpeta `Daily` y la nota del día si todavía no existen. El diario puede ser de cada cámara (su
// `Daily`) o uno para todo el hormiguero (`Daily` en la raíz, aparte de las cámaras).

import { invoke } from "@tauri-apps/api/core";
import type { TreeEntry } from "./folderTree";

/** Nombre de la carpeta de notas diarias, dentro de la cámara o del hormiguero (igual que en Rust). */
export const DIARY_FOLDER_NAME = "Daily";

/** Ruta donde se crearía la carpeta `Daily` dentro de la cámara, con el mismo separador que use su ruta. */
export const diaryFolderPath = (chamberFolder: string) =>
  `${chamberFolder.replace(/[\\/]+$/, "")}${chamberFolder.includes("\\") ? "\\" : "/"}${DIARY_FOLDER_NAME}`;

/** Fecha local como `AAAA-MM-DD` (no se usa `toISOString`, que pasa a UTC y puede cambiar el día). */
export function dayKey(day: Date): string {
  const padTwo = (numero: number) => String(numero).padStart(2, "0");
  return `${day.getFullYear()}-${padTwo(day.getMonth() + 1)}-${padTwo(day.getDate())}`;
}

/**
 * Título con que nace la nota de un día, en el idioma de la interfaz (`codigoDeIdioma`):
 * «# Friday, November 20, 2026» o «# Viernes 20 de noviembre de 2026».
 */
function dailyNoteTitle(dia: Date, languageCode: string): string {
  let writtenDate = dia.toLocaleDateString(languageCode, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  // En español: «viernes, 20 de noviembre de 2026» → «Viernes 20 de noviembre de 2026».
  if (languageCode.startsWith("es")) writtenDate = writtenDate.charAt(0).toUpperCase() + writtenDate.slice(1).replace(",", "");
  return `# ${writtenDate}\n\n`;
}

/**
 * Devuelve la ruta de la nota de `dia` en la carpeta `Daily` de `carpetaDondeVaElDiario` (la
 * cámara, o el hormiguero si el diario es uno para todo), creándola si no existe (Rust usa la
 * carpeta `Daily` que ya haya, aunque esté escrita `daily` o `DAILY`).
 */
export const openOrCreateDailyNote = (diaryParentFolder: string, day: Date, languageCode: string) =>
  invoke<string>("abrir_o_crear_nota_del_dia", {
    carpetaDeLaCamara: diaryParentFolder,
    claveDelDia: dayKey(day),
    textoInicial: dailyNoteTitle(day, languageCode),
  });

/** Carpeta `Daily` del primer nivel del árbol, sin importar mayúsculas (`Daily`, `daily`…). */
export const findDiaryFolder = (chamberTree: TreeEntry[]) =>
  chamberTree.find(
    (entry) => entry.esCarpeta && entry.nombre.toLowerCase() === DIARY_FOLDER_NAME.toLowerCase(),
  );

/** Días que ya tienen nota, según el árbol de la cámara abierta (`Daily/AAAA-MM-DD.md`). */
export const daysWithNote = (chamberTree: TreeEntry[]) =>
  daysWithNoteInDiaryFolder(findDiaryFolder(chamberTree)?.hijos ?? []);

/** Días que ya tienen nota, según lo que hay dentro de la carpeta `Daily` (`AAAA-MM-DD.md`). */
export function daysWithNoteInDiaryFolder(diaryEntries: TreeEntry[]): Set<string> {
  const days = new Set<string>();
  for (const entry of diaryEntries) {
    const datedName = /^(\d{4}-\d{2}-\d{2})\.md$/.exec(entry.nombre);
    if (datedName && !entry.esCarpeta) days.add(datedName[1]);
  }
  return days;
}

/**
 * Diario para todo el hormiguero (`Ajustes.diario_para_todo_el_hormiguero`): su carpeta es `Daily`
 * en la raíz del hormiguero, aparte de las cámaras. Devuelve el nombre con que ya existe entre las
 * carpetas de primer nivel (sin importar mayúsculas, como hace Rust), o `null` si todavía no existe.
 */
export const anthillDiaryFolderName = (topLevelFolders: string[]) =>
  topLevelFolders.find((nombre) => nombre.toLowerCase() === DIARY_FOLDER_NAME.toLowerCase()) ?? null;

/** Si `ruta` es una nota diaria (`…/Daily/AAAA-MM-DD.md`), devuelve su `AAAA-MM-DD`; si no, `null`. */
export function dailyNoteDay(ruta: string | null): string | null {
  const datedPath = ruta && /[\\/]Daily[\\/](\d{4}-\d{2}-\d{2})\.md$/i.exec(ruta);
  return datedPath ? datedPath[1] : null;
}

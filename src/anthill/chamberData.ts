// Datos de cada cámara guardados en el hormiguero, en su carpeta oculta `.ant/` (ver
// `src-tauri/src/anthill_data.rs`): los fijados, sus iconos, las opciones de «Compilar y
// exportar», las opciones de su editor (tipografía, página y código; ver `OpcionesDelEditor`), si
// tiene el modo diario y si tiene lista de tareas (con cómo se ve, ver `src/tasks/`). Así viajan
// con las notas al mover o sincronizar el hormiguero.
//
// En el archivo las rutas son relativas a la cámara y con `/` («Libro I/01.md#Inicio»; `.` es la
// cámara misma), para que sirvan en otro computador o sistema. En la app se usan completas, como
// en el resto del código: aquí están las conversiones de un lado a otro y el paso de los datos que
// antes vivían en `ajustes.json` (con rutas completas) al archivo de su cámara.

import { invoke } from "@tauri-apps/api/core";
import type { Settings, CompileOptions, EditorOptions, WriterModeOptions } from "../settings";
import type { Appearance } from "../appearance.ts";
import type { TaskOptions } from "../tasks/taskOptions.ts";
import { isInChamber } from "../folderTree.ts";
import { chapterKey, parsePinKey } from "../sidebar/pinKeys.ts";

/** Lo que se guarda de una cámara. Debe coincidir con `DatosDeLaCamara` de Rust. */
export interface ChamberData {
  /** Claves de lo fijado, en orden: la ruta, o `ruta#título` para un capítulo. */
  fijados: string[];
  /** Icono elegido para cada fijado, por su clave. */
  iconos_de_fijados: Record<string, string>;
  /** Opciones de «Compilar y exportar» de cada carpeta, por su ruta. */
  opciones_de_compilacion_por_carpeta: Record<string, CompileOptions>;
  /** Opciones del editor de esta cámara, o nada si todavía usa las de los ajustes generales. */
  opciones_del_editor?: Partial<EditorOptions> | null;
  /** Forma de antes de las opciones del editor (un modo); se lee con `opcionesDelEditorDeLaCamara`. */
  editor?: { modo?: string; opciones_del_modo_escritor?: WriterModeOptions } | null;
  /** Modo diario de esta cámara, o nada si todavía usa el de los ajustes generales (ver `modoDiarioDeLaCamara`). */
  modo_diario?: boolean | null;
  /** Apariencia propia de la cámara, o nada si usa la de los ajustes (ver `appearance.ts`). */
  apariencia?: Appearance | null;
  /** Si la cámara tiene lista de tareas (el `todo.txt` de su raíz y el botón Tareas de la barra lateral). */
  modo_tareas?: boolean | null;
  /** Cómo se ve su lista de tareas (ver `taskOptions.ts`); las que falten, las de por defecto. */
  opciones_de_tareas?: Partial<TaskOptions> | null;
}

/** Si la cámara tiene lista de tareas (la «Entrada» no: su `todo.txt` sería una nota suelta más). */
export const chamberTasksMode = (data: ChamberData) => data.modo_tareas === true;

/** Si la cámara tiene el modo diario: el suyo, o el de los ajustes generales si nunca lo eligió. */
export const chamberDiaryMode = (data: ChamberData, settings: Pick<Settings, "modo_diario">) =>
  data.modo_diario ?? settings.modo_diario;

/** Una cámara sin datos todavía. */
export const EMPTY_CHAMBER_DATA: ChamberData = { fijados: [], iconos_de_fijados: {}, opciones_de_compilacion_por_carpeta: {} };

/** Lee los datos de una cámara (con rutas relativas), o `null` si todavía no tiene archivo. */
export const readChamberData = (anthillFolder: string, chamberName: string) =>
  invoke<ChamberData | null>("leer_datos_de_la_camara", { carpetaDelHormiguero: anthillFolder, nombreDeLaCamara: chamberName });

/** Guarda los datos de una cámara (con rutas relativas) en `.ant/camaras/`. */
export const saveChamberData = (anthillFolder: string, chamberName: string, data: ChamberData) =>
  invoke<void>("guardar_datos_de_la_camara", { carpetaDelHormiguero: anthillFolder, nombreDeLaCamara: chamberName, datos: data });

/** Quita las barras del final de una ruta de carpeta. */
const sinBarraFinal = (folderPath: string) => folderPath.replace(/[\\/]+$/, "");

/** Ruta relativa a la cámara, con `/` (`.` es la cámara misma). Supone que la ruta está dentro de la cámara. */
export function relativePathInChamber(ruta: string, chamberFolder: string): string {
  const folder = sinBarraFinal(chamberFolder);
  if (ruta === folder) return ".";
  return ruta.slice(folder.length + 1).replace(/\\/g, "/");
}

/** Ruta completa a partir de una relativa a la cámara, con el separador que use la carpeta de la cámara. */
export function fullPathInChamber(relativePath: string, chamberFolder: string): string {
  const folder = sinBarraFinal(chamberFolder);
  if (relativePath === "." || relativePath === "") return folder;
  const separator = folder.includes("\\") && !folder.includes("/") ? "\\" : "/";
  return folder + separator + relativePath.split("/").join(separator);
}

/** Pasa la clave de un fijado a relativa (o a completa), sin tocar el título de un capítulo. */
function convertPinKey(clave: string, convertPath: (ruta: string) => string): string {
  const pinnedItem = parsePinKey(clave);
  const convertedPath = convertPath(pinnedItem.ruta);
  return pinnedItem.chapterTitle === null ? convertedPath : chapterKey(convertedPath, pinnedItem.chapterTitle);
}

/** Convierte todas las rutas de unos datos (claves de fijados, carpetas y notas de las compilaciones). */
function convertDataPaths(data: ChamberData, convertPath: (ruta: string) => string): ChamberData {
  const convertKey = (clave: string) => convertPinKey(clave, convertPath);
  return {
    ...(data.opciones_del_editor ? { opciones_del_editor: data.opciones_del_editor } : {}),
    ...(data.editor ? { editor: data.editor } : {}),
    ...(typeof data.modo_diario === "boolean" ? { modo_diario: data.modo_diario } : {}),
    ...(data.apariencia ? { apariencia: data.apariencia } : {}),
    ...(typeof data.modo_tareas === "boolean" ? { modo_tareas: data.modo_tareas } : {}),
    ...(data.opciones_de_tareas ? { opciones_de_tareas: data.opciones_de_tareas } : {}),
    fijados: (data.fijados ?? []).map(convertKey),
    iconos_de_fijados: Object.fromEntries(Object.entries(data.iconos_de_fijados ?? {}).map(([clave, icon]) => [convertKey(clave), icon])),
    opciones_de_compilacion_por_carpeta: Object.fromEntries(
      Object.entries(data.opciones_de_compilacion_por_carpeta ?? {}).map(([folderPath, options]) => [
        convertPath(folderPath),
        { ...options, orden: (options.orden ?? []).map(convertPath), excluidas: (options.excluidas ?? []).map(convertPath) },
      ]),
    ),
  };
}

/** Datos como se guardan en el archivo: rutas relativas a la cámara. */
export const dataToSave = (data: ChamberData, chamberFolder: string) =>
  convertDataPaths(data, (ruta) => relativePathInChamber(ruta, chamberFolder));

/** Datos como se usan en la app: rutas completas. */
export const dataToUse = (fileData: ChamberData, chamberFolder: string) =>
  convertDataPaths(fileData, (relativePath) => fullPathInChamber(relativePath, chamberFolder));

/** Si unos datos no tienen nada (no hace falta crear su archivo). */
export const isDataEmpty = (data: ChamberData) =>
  data.fijados.length === 0 && Object.keys(data.iconos_de_fijados).length === 0 && Object.keys(data.opciones_de_compilacion_por_carpeta).length === 0;

/**
 * Lo que una cámara tenía en `ajustes.json` antes de existir `.ant/` (fijados, iconos y
 * compilaciones dentro de su carpeta), con rutas completas, y los cambios de ajustes que lo
 * quitan de ahí una vez guardado en su archivo. Lo de las otras cámaras queda en los ajustes
 * hasta que se abran.
 */
export function dataLeftInSettings(settings: Settings, chamberFolder: string, onlyLooseNotes: boolean) {
  const isFromChamber = (clave: string) => isInChamber(parsePinKey(clave).ruta, chamberFolder, onlyLooseNotes);
  const pinned = settings.fijados ?? [];
  const icons = Object.entries(settings.iconos_de_fijados ?? {});
  const compilations = Object.entries(settings.opciones_de_compilacion_por_carpeta ?? {});
  const chamberData: ChamberData = {
    fijados: pinned.filter(isFromChamber),
    iconos_de_fijados: Object.fromEntries(icons.filter(([clave]) => isFromChamber(clave))),
    opciones_de_compilacion_por_carpeta: Object.fromEntries(compilations.filter(([folderPath]) => isFromChamber(folderPath))),
  };
  const settingsWithoutThatData: Partial<Settings> = {
    fijados: pinned.filter((clave) => !isFromChamber(clave)),
    iconos_de_fijados: Object.fromEntries(icons.filter(([clave]) => !isFromChamber(clave))),
    opciones_de_compilacion_por_carpeta: Object.fromEntries(compilations.filter(([folderPath]) => !isFromChamber(folderPath))),
  };
  return { chamberData: chamberData, settingsWithoutThatData: settingsWithoutThatData };
}

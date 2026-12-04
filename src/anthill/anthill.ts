// El hormiguero y sus cámaras. El hormiguero es una sola carpeta con todas las notas del usuario
// (lo que en Obsidian es la bóveda), en `Ajustes.hormiguero`. Sus carpetas de primer nivel son las
// cámaras: cada una un contexto (las notas personales, todo lo de una novela, el trabajo y sus
// proyectos). La barra lateral muestra una cámara a la vez (`Ajustes.camara_abierta`, guardada por
// nombre y no por ruta). Se cambia de cámara en Ajustes → General y se cava una nueva con
// File → New Chamber… Las notas sueltas en la raíz del hormiguero son la «Entrada»: una cámara más
// (la primera de la lista) que solo existe mientras haya notas sueltas.

import { invoke } from "@tauri-apps/api/core";
import { documentDir, homeDir } from "@tauri-apps/api/path";
import { open } from "@tauri-apps/plugin-dialog";
import type { Settings } from "../settings";
import { isInside } from "../folderTree.ts";
import { dayKey } from "../diary.ts";
import { saveChamberData, readChamberData, fullPathInChamber } from "./chamberData.ts";
import { exampleAnthill } from "./exampleAnthill.ts";

/**
 * Nombre con que se guarda y se lista la «Entrada», la cámara de las notas sueltas en la raíz del
 * hormiguero. Es «.» (la carpeta misma), que no puede ser el nombre de una carpeta de verdad; se
 * muestra como «Entrada». Debe coincidir con `CAMARA_DE_ENTRADA` de `src-tauri/src/folders.rs`.
 */
export const ENTRANCE_CHAMBER = ".";

/** Si la cámara `nombreDeLaCamara` es la «Entrada». */
export const isEntrance = (chamberName: string | null) => chamberName === ENTRANCE_CHAMBER;

/** Nombre que se muestra de una cámara: el de su carpeta, o `nombreDeLaEntrada` para la «Entrada». */
export const chamberDisplayName = (chamberName: string, entranceName: string) =>
  isEntrance(chamberName) ? entranceName : chamberName;

/**
 * Crea la carpeta `nombreDeLaCarpeta` dentro de `carpetaDondeCrearla` y devuelve su ruta: el
 * hormiguero (en Documentos u otro lugar) o una cámara (dentro del hormiguero). Falla si ya existe.
 */
export const createNewFolder = (parentFolder: string, folderName: string) =>
  invoke<string>("crear_carpeta_nueva", { carpetaDondeCrearla: parentFolder, nombreDeLaCarpeta: folderName });

/**
 * Nombres de las cámaras del hormiguero: sus carpetas de primer nivel, aunque estén vacías, y
 * antes, si hay notas sueltas en la raíz, la «Entrada» (`CAMARA_DE_ENTRADA`).
 */
export const listAnthillChambers = (anthillFolder: string) =>
  invoke<string[]>("listar_camaras", { carpetaDelHormiguero: anthillFolder });

/** Cambia el nombre de la carpeta y de sus datos en `.ant/`; devuelve el nuevo nombre. */
export const renameChamber = (anthillFolder: string, previousName: string, newName: string) =>
  invoke<string>("renombrar_camara", { carpetaDelHormiguero: anthillFolder, nombreAnterior: previousName, nombreNuevo: newName });

/** Dónde se propone crear el hormiguero: la carpeta Documentos (o la del usuario). */
export const proposedAnthillParent = () => documentDir().catch(() => homeDir());

/** Muestra el diálogo del sistema para elegir una carpeta; devuelve su ruta o `null` si se canceló. */
export async function chooseFolderWithDialog(initialFolder?: string | null): Promise<string | null> {
  const chosenFolder = await open({ directory: true, multiple: false, defaultPath: initialFolder ?? undefined });
  return typeof chosenFolder === "string" ? chosenFolder : null;
}

/**
 * Ruta de la cámara `nombreDeLaCamara` dentro del hormiguero, con el separador que use la ruta del
 * hormiguero. La de la «Entrada» es la del hormiguero mismo.
 */
export function chamberPath(anthillFolder: string, chamberName: string): string {
  const anthillWithoutTrailingSlash = anthillFolder.replace(/[\\/]+$/, "");
  if (isEntrance(chamberName)) return anthillWithoutTrailingSlash;
  const separator = anthillFolder.includes("\\") && !anthillFolder.includes("/") ? "\\" : "/";
  return anthillWithoutTrailingSlash + separator + chamberName;
}

/**
 * Si la cámara abierta existe en el hormiguero. Mientras todavía no se leyeron las cámaras
 * (`camarasDelHormiguero` es `null`, al abrir la app) se da por buena, así la barra lateral no
 * espera a esa lectura para mostrarse.
 */
export const openChamberExists = (settings: Settings, anthillChambers: string[] | null) =>
  settings.camara_abierta !== null && (anthillChambers === null || anthillChambers.includes(settings.camara_abierta));

/** Carpeta de la cámara abierta, o `null` si falta el hormiguero o la cámara (o ya no existe). */
export const openChamberFolder = (settings: Settings, anthillChambers: string[] | null) =>
  settings.hormiguero && openChamberExists(settings, anthillChambers) ? chamberPath(settings.hormiguero, settings.camara_abierta!) : null;

/** Actualiza las referencias locales absolutas; los datos de `.ant/` conservan sus rutas relativas. */
export function changesWhenRenamingChamber(settings: Settings, previousName: string, newName: string): Partial<Settings> {
  if (!settings.hormiguero) return {};
  const rutaAnterior = chamberPath(settings.hormiguero, previousName);
  const newPath = chamberPath(settings.hormiguero, newName);
  /** Cambia la raíz solo si la ruta pertenece a la cámara renombrada. */
  const changeRoot = (ruta: string) => isInside(ruta, rutaAnterior) ? newPath + ruta.slice(rutaAnterior.length) : ruta;
  /** Los fijados y compilaciones antiguos pueden seguir en los ajustes hasta abrir la cámara. */
  const changeKeys = <Valor,>(data: Record<string, Valor>) =>
    Object.fromEntries(Object.entries(data).map(([ruta, valor]) => [changeRoot(ruta), valor]));
  return {
    camara_abierta: settings.camara_abierta === previousName ? newName : settings.camara_abierta,
    ultima_nota_abierta: settings.ultima_nota_abierta ? changeRoot(settings.ultima_nota_abierta) : null,
    fijados: settings.fijados.map(changeRoot),
    iconos_de_fijados: changeKeys(settings.iconos_de_fijados),
    opciones_de_compilacion_por_carpeta: changeKeys(settings.opciones_de_compilacion_por_carpeta),
  };
}

/** Cambios de ajustes para usar otro hormiguero: su cámara se elige de nuevo (las del anterior no están ahí). */
export const changesToChooseAnthill = (anthillFolder: string): Partial<Settings> => ({
  hormiguero: anthillFolder,
  camara_abierta: null,
});

/**
 * Escribe el hormiguero de ejemplo (`exampleAnthill.ts`) en `carpetaDelHormiguero`, en el
 * idioma de la interfaz: sus notas y los datos de `.ant/` de cada cámara (fijados con su icono,
 * diario, lista de tareas). Nunca pisa nada: un archivo que ya existe o una cámara que ya tiene
 * datos se dejan como están. Lo usa la bienvenida justo después de cavar un hormiguero nuevo.
 */
export async function fillExampleAnthill(anthillFolder: string, language: "en" | "es") {
  const example = exampleAnthill(language, dayKey(new Date()));
  for (const file of example.files) {
    await invoke<boolean>("crear_archivo_si_no_existe", { rutaDelArchivo: fullPathInChamber(file.ruta, anthillFolder), texto: file.text });
  }
  for (const { chamberName: chamberName, data: datos } of example.chambersData) {
    if ((await readChamberData(anthillFolder, chamberName)) === null) {
      await saveChamberData(anthillFolder, chamberName, datos);
    }
  }
}

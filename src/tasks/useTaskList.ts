// La lista de tareas, en el disco: el `todo.txt` de la carpeta `Tasks` (dentro de la cámara, o de
// la «Queen's chamber» del hormiguero con una lista para todo) y, para las archivadas,
// el `done.txt` de al lado (los mismos que usa Tuxedo Task, así se puede abrir con las dos apps).
// Se leen y escriben con los comandos de Rust que entienden las cámaras cifradas
// (`leer_texto_si_existe`, `guardar_nota_en_el_disco`), y se guardan enseguida después de cada cambio.
//
// Para no pisar lo que se cambió en otra app (Tuxedo, un editor, la sincronización): antes de
// escribir se vuelve a leer, y si el archivo ya no es el que se conocía, no se escribe: se muestra
// el nuevo y se avisa. También se relee al volver el foco a la ventana y cada pocos segundos.
// «Deshacer» guarda los textos anteriores (hasta 50) mientras la vista esté abierta.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { saveNoteToDisk } from "../noteFiles";
import { fullPathInChamber } from "../anthill/chamberData";
import { writeFile, parseFile, splitDone, type Tarea } from "./todoTxt";
import { findCheckboxesInNotes, toggleCheckboxInNote, type NoteCheckbox } from "./noteTasks";

export const TASKS_FILE_NAME = "todo.txt";
export const ARCHIVE_FILE_NAME = "done.txt";
/** Cuántos cambios se pueden deshacer. */
const REMEMBERED_CHANGES = 50;
/** Cada cuánto se relee el archivo mientras la vista está abierta. */
const REREAD_INTERVAL_MS = 4000;

/** Dónde se leen y escriben los archivos (el disco, o la memoria en la página de prueba). */
export interface TaskStore {
  leer(ruta: string): Promise<string | null>;
  write(ruta: string, text: string): Promise<void>;
  /** Crea el archivo (y sus carpetas) solo si no existe; devuelve si lo creó. */
  createIfMissing(ruta: string, texto: string): Promise<boolean>;
  /** Las casillas (`- [ ]`) de las notas de una carpeta (ver `noteTasks.ts`). */
  findCheckboxes(folder: string, onlyLooseNotes: boolean): Promise<NoteCheckbox[]>;
  /** Marca o desmarca una casilla en su nota. */
  toggleCheckboxAt(checkbox: NoteCheckbox, done: boolean): Promise<void>;
}

/** El disco, por los comandos de Rust (que cifran y descifran en las cámaras cifradas). */
export const DISK_STORE: TaskStore = {
  leer: (filePath) => invoke<string | null>("leer_texto_si_existe", { rutaDelArchivo: filePath }),
  write: saveNoteToDisk,
  createIfMissing: (filePath, text) => invoke<boolean>("crear_archivo_si_no_existe", { rutaDelArchivo: filePath, texto: text }),
  findCheckboxes: findCheckboxesInNotes,
  toggleCheckboxAt: toggleCheckboxInNote,
};

/**
 * Crea (si faltan) `carpetaBase` y su carpeta `Tasks`, muda ahí el `todo.txt` y `done.txt` que
 * hubiera en `carpetaAnterior` (donde iban antes) y devuelve la ruta de `Tasks`. Nunca borra nada.
 */
export const prepareTasksFolder = (baseFolder: string, previousFolder: string | null) =>
  invoke<string>("preparar_carpeta_de_tareas", { carpetaBase: baseFolder, carpetaAnterior: previousFolder });

/** Por qué no se pudo hacer un cambio (los errores del disco se muestran aparte). */
export type RejectionReason = "cambio_fuera" | "sin_cambios";

export function useTaskList(tasksFolder: string, store: TaskStore, onError: (error: unknown) => void) {
  const tasksPath = fullPathInChamber(TASKS_FILE_NAME, tasksFolder);
  const archivePath = fullPathInChamber(ARCHIVE_FILE_NAME, tasksFolder);
  // El texto del `todo.txt` como se lo conoce (null mientras se lee la primera vez).
  const [knownText, setKnownText] = useState<string | null>(null);
  const [archiveText, setArchiveText] = useState<string | null>(null);
  const [undoCount, setUndoCount] = useState(0);
  const current = useRef({ textoConocido: knownText, textoDeLasArchivadas: archiveText, almacen: store, alFallar: onError });
  current.current = { textoConocido: knownText, textoDeLasArchivadas: archiveText, almacen: store, alFallar: onError };
  const historial = useRef<string[]>([]);
  // Los cambios van uno detrás de otro: dos teclas seguidas nunca escriben a la vez.
  const cola = useRef<Promise<unknown>>(Promise.resolve());

  /** Corre `trabajo` cuando terminen los anteriores. */
  const enCola = useCallback(<Result,>(work: () => Promise<Result>): Promise<Result> => {
    const next = cola.current.then(work, work);
    cola.current = next.catch(() => undefined);
    return next;
  }, []);

  /** Lee los dos archivos y, si cambiaron, los muestra. */
  const reread = useCallback(() => enCola(async () => {
    try {
      const [tasks, archived] = await Promise.all([store.leer(tasksPath), store.leer(archivePath)]);
      setKnownText(tasks ?? "");
      setArchiveText(archived ?? "");
    } catch (error) {
      current.current.alFallar(error);
    }
  }), [store, tasksPath, archivePath, enCola]);

  // Al abrir (o cambiar de cámara) se empieza de cero; luego se relee al volver el foco y cada tanto.
  useEffect(() => {
    setKnownText(null);
    setArchiveText(null);
    historial.current = [];
    setUndoCount(0);
    void reread();
    const onRefocus = () => void reread();
    const timer = setInterval(() => !document.hidden && void reread(), REREAD_INTERVAL_MS);
    window.addEventListener("focus", onRefocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onRefocus);
    };
  }, [reread]);

  /**
   * Escribe el texto nuevo si el archivo sigue siendo el que se conocía (si no, muestra el que hay y
   * avisa con `cambio_fuera`). Con `recordar`, el de antes queda para deshacer.
   */
  const writeIfUnchangedOutside = useCallback(async (newText: string, remember: boolean): Promise<RejectionReason | null> => {
    const known = current.current.textoConocido;
    const onDisk = (await store.leer(tasksPath)) ?? "";
    if (known === null || onDisk !== known) {
      setKnownText(onDisk);
      return "cambio_fuera";
    }
    if (newText === known) return "sin_cambios";
    await store.write(tasksPath, newText);
    if (remember) {
      historial.current = [...historial.current, known].slice(-REMEMBERED_CHANGES);
      setUndoCount(historial.current.length);
    }
    current.current.textoConocido = newText;
    setKnownText(newText);
    return null;
  }, [store, tasksPath]);

  /**
   * Cambia la lista: `transformar` recibe las tareas de ahora y devuelve las nuevas. Devuelve `null`
   * si se guardó, o por qué no. Los errores del disco se muestran y se devuelve `sin_cambios`.
   */
  const changeTasks = useCallback((transform: (tasks: Tarea[]) => Tarea[]) => enCola(async (): Promise<RejectionReason | null> => {
    try {
      const known = current.current.textoConocido;
      if (known === null) return "sin_cambios";
      return await writeIfUnchangedOutside(writeFile(transform(parseFile(known))), true);
    } catch (error) {
      current.current.alFallar(error);
      return "sin_cambios";
    }
  }), [enCola, writeIfUnchangedOutside]);

  /** Vuelve al texto de antes del último cambio. */
  const undo = useCallback(() => enCola(async (): Promise<RejectionReason | null> => {
    const anterior = historial.current[historial.current.length - 1];
    if (anterior === undefined) return "sin_cambios";
    try {
      const reason = await writeIfUnchangedOutside(anterior, false);
      if (reason === null || reason === "sin_cambios") {
        historial.current = historial.current.slice(0, -1);
        setUndoCount(historial.current.length);
      }
      return reason;
    } catch (error) {
      current.current.alFallar(error);
      return "sin_cambios";
    }
  }), [enCola, writeIfUnchangedOutside]);

  /**
   * Pasa las hechas al final de `done.txt` (primero se escribe ese, así nunca se pierde una) y las
   * quita de `todo.txt`. Devuelve cuántas se archivaron, o por qué no.
   */
  const archiveTheDone = useCallback(() => enCola(async (): Promise<number | RejectionReason> => {
    try {
      const known = current.current.textoConocido;
      if (known === null) return "sin_cambios";
      const onDisk = (await store.leer(tasksPath)) ?? "";
      if (onDisk !== known) {
        setKnownText(onDisk);
        return "cambio_fuera";
      }
      const { remaining: remaining, archived: archivadas } = splitDone(parseFile(known));
      if (!archivadas.length) return 0;
      const archivedBefore = (await store.leer(archivePath)) ?? "";
      const archivedAfter = archivedBefore + (archivedBefore && !archivedBefore.endsWith("\n") ? "\n" : "") + writeFile(archivadas);
      await store.write(archivePath, archivedAfter);
      setArchiveText(archivedAfter);
      const reason = await writeIfUnchangedOutside(writeFile(remaining), false);
      // Archivar no se deshace con «u» (como en Tuxedo): lo de antes ya no sería el archivo de ahora.
      historial.current = [];
      setUndoCount(0);
      return reason ?? archivadas.length;
    } catch (error) {
      current.current.alFallar(error);
      return "sin_cambios";
    }
  }), [store, enCola, archivePath, tasksPath, writeIfUnchangedOutside]);

  /**
   * Cambia `done.txt`: restaurar una archivada (vuelve al final de `todo.txt`, sin completar) o
   * borrarla para siempre. `indice` es su posición en `done.txt`.
   */
  const changeArchived = useCallback((index: number, whatIsDone: "restaurar" | "borrar") => enCola(async (): Promise<RejectionReason | null> => {
    try {
      const archivedOnDisk = (await store.leer(archivePath)) ?? "";
      if (archivedOnDisk !== current.current.textoDeLasArchivadas) {
        setArchiveText(archivedOnDisk);
        return "cambio_fuera";
      }
      const archived = parseFile(archivedOnDisk);
      const tarea = archived[index];
      if (!tarea) return "sin_cambios";
      if (whatIsDone === "restaurar") {
        const known = current.current.textoConocido ?? "";
        const restored = writeFile([...parseFile(known), { ...tarea, level: 0 }]);
        const reason = await writeIfUnchangedOutside(restored, true);
        if (reason) return reason;
      }
      const remaining = writeFile(archived.filter((_archivada, i) => i !== index));
      await store.write(archivePath, remaining);
      setArchiveText(remaining);
      return null;
    } catch (error) {
      current.current.alFallar(error);
      return "sin_cambios";
    }
  }), [store, enCola, archivePath, writeIfUnchangedOutside]);

  const tareas = useMemo(() => (knownText === null ? null : parseFile(knownText)), [knownText]);
  const archivadas = useMemo(() => (archiveText === null ? null : parseFile(archiveText)), [archiveText]);

  return {
    /** Las tareas de `todo.txt`, o `null` mientras se lee. */
    tareas,
    /** Las de `done.txt`, o `null` mientras se lee. */
    archivadas,
    tasksPath: tasksPath,
    canUndo: undoCount > 0,
    changeTasks: changeTasks,
    undo: undo,
    archiveTheDone: archiveTheDone,
    changeArchived: changeArchived,
    reread: reread,
  };
}

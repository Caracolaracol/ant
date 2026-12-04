// Cuántas tareas abiertas hay, para el botón Tareas de la barra lateral: las del `todo.txt` y, si
// la lista suma las casillas de las notas, también las `- [ ]` sin marcar. Se cuenta al cambiar de
// lista, al volver el foco a la ventana y cuando se pide (al cerrar la lista); mientras la lista
// está abierta, ella misma avisa la cuenta al cambiar (`cambiarCuenta`), así el botón queda al
// día sin leer los archivos de más.

import { useCallback, useEffect, useState } from "react";
import { fullPathInChamber } from "../anthill/chamberData";
import { parseFile } from "./todoTxt";
import { DISK_STORE, TASKS_FILE_NAME } from "./useTaskList";
import { countOpen } from "./listView";

/**
 * `carpetaDeLasTareas` es `null` si no hay lista (o la cámara está bloqueada): entonces no se lee
 * nada. `notasConCasillas` dice dónde buscar las casillas, o `null` si no se suman.
 */
export function useOpenTaskCount(tasksFolder: string | null, notesWithCheckboxes: { folder: string; onlyLooseNotes: boolean } | null) {
  const [count, setCount] = useState<number | null>(null);
  const notesFolder = notesWithCheckboxes?.folder ?? null;
  const onlyLooseNotes = notesWithCheckboxes?.onlyLooseNotes ?? false;

  const rereadCount = useCallback(() => {
    if (!tasksFolder) return setCount(null);
    Promise.all([
      DISK_STORE.leer(fullPathInChamber(TASKS_FILE_NAME, tasksFolder)),
      notesFolder ? DISK_STORE.findCheckboxes(notesFolder, onlyLooseNotes) : Promise.resolve([]),
    ]).then(
      ([text, cells]) => setCount(countOpen(parseFile(text ?? "")) + cells.filter((checkbox) => !checkbox.hecha).length),
      () => setCount(null),
    );
  }, [tasksFolder, notesFolder, onlyLooseNotes]);

  useEffect(() => {
    rereadCount();
    window.addEventListener("focus", rereadCount);
    return () => window.removeEventListener("focus", rereadCount);
  }, [rereadCount]);

  return { openCount: count, setCount: setCount, rereadCount: rereadCount };
}

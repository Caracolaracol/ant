// Atajos de teclado de la ventana principal que no están en el menú de la app: nota nueva (la
// ventanita «Nota nueva»), abrir, guardar, guardar como, nota abierta siguiente y anterior, y
// mostrar u ocultar la barra lateral y la lista de tareas; con pestañas, Cmd+W cierra la nota
// visible. Las teclas son las de `shortcuts.ts` (por defecto Cmd+N, Cmd+O, Cmd+S, Cmd+Shift+S,
// Cmd+Shift+] / [, Cmd+\ y Cmd+T), o las que el usuario eligió en Ajustes → Atajos.
// (Ajustes, cámara nueva y compilar los maneja el menú, en Rust.) Los errores de cada acción
// (permisos, disco lleno…) van a la barra de estado.

import { useEffect, useRef } from "react";
import { ES_MAC, actionShortcut, isTheShortcut, type ActionId } from "./shortcuts";

/** Lo que hace cada atajo. Cada acción puede devolver una promesa; si falla, se muestra el error. */
export interface ShortcutActions {
  requestNewNote(): Promise<void> | void;
  openNoteWithDialog(): Promise<void> | void;
  saveVisibleNote(inOtherFile: boolean): Promise<void> | void;
  goToNeighborNote(step: 1 | -1): void;
  toggleSidebar(): void;
  /** Cambia entre las notas y la lista de tareas de la cámara (si no tiene lista, nada). */
  toggleTasks(): void;
  /** Cmd+W (fijo, no se cambia en Ajustes → Atajos): cierra la nota visible, o nada si es `null` (sin pestañas). */
  closeVisibleNote: (() => Promise<void>) | null;
}

export function useKeyboardShortcuts(
  actions: ShortcutActions,
  /** Atajos que eligió el usuario (`Ajustes.atajos_de_teclado`); los que faltan, los de por defecto. */
  chosenShortcuts: Record<string, string>,
  onSuccess: () => void,
  onError: (error: unknown) => void,
) {
  // Las acciones en una ref: el listener se registra una sola vez y siempre usa las vigentes.
  const current = useRef({ actions, chosenShortcuts, onSuccess, onError });
  current.current = { actions, chosenShortcuts, onSuccess, onError };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const { actions: currentActions, chosenShortcuts: shortcuts, onSuccess: succeed, onError: fail } = current.current;
      // Cmd+W cierra la pestaña visible, salvo con una ventanita abierta (Ajustes la cierra ella).
      const esCmdW = (ES_MAC ? event.metaKey : event.ctrlKey) && !event.shiftKey && !event.altKey && event.code === "KeyW";
      if (esCmdW) {
        event.preventDefault();
        if (currentActions.closeVisibleNote && !document.querySelector(".modal-backdrop")) currentActions.closeVisibleNote().then(succeed, fail);
        return;
      }
      // Qué hace cada atajo de la ventana.
      const actionByShortcut: [ActionId, () => Promise<void> | void][] = [
        ["nota_nueva", currentActions.requestNewNote],
        ["abrir_nota", currentActions.openNoteWithDialog],
        ["guardar", () => currentActions.saveVisibleNote(false)],
        ["guardar_como", () => currentActions.saveVisibleNote(true)],
        ["nota_siguiente", () => currentActions.goToNeighborNote(1)],
        ["nota_anterior", () => currentActions.goToNeighborNote(-1)],
        ["mostrar_panel", currentActions.toggleSidebar],
        ["mostrar_tareas", currentActions.toggleTasks],
      ];
      const shortcutAction = actionByShortcut.find(([id]) => isTheShortcut(event, actionShortcut(shortcuts, id), ES_MAC))?.[1];
      if (!shortcutAction) return;
      event.preventDefault();
      Promise.resolve(shortcutAction()).then(succeed, fail);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}

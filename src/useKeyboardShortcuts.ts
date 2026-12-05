// Keyboard shortcuts of the main window that aren't in the app menu: new note (the «New note»
// dialog), open, save, save as, next and previous open note, and showing or hiding the sidebar
// and the task list; with tabs, Cmd+W closes the visible note. The keys are those in
// `shortcuts.ts` (by default Cmd+N, Cmd+O, Cmd+S, Cmd+Shift+S, Cmd+Shift+] / [, Cmd+\ and
// Cmd+T), or the ones the user chose in Settings → Shortcuts.
// (Settings, new chamber and compile are handled by the menu, in Rust.) Errors of each action
// (permissions, full disk…) go to the status bar.

import { useEffect, useRef } from "react";
import { IS_MAC, actionShortcut, isTheShortcut, type ActionId } from "./shortcuts";

/** What each shortcut does. Each action may return a promise; if it fails, the error is shown. */
export interface ShortcutActions {
  requestNewNote(): Promise<void> | void;
  openNoteWithDialog(): Promise<void> | void;
  saveVisibleNote(inOtherFile: boolean): Promise<void> | void;
  goToNeighborNote(step: 1 | -1): void;
  toggleSidebar(): void;
  /** Switches between the notes and the chamber's task list (if it has no list, nothing). */
  toggleTasks(): void;
  /** Cmd+W (fixed, not changeable in Settings → Shortcuts): closes the visible note, or nothing if `null` (no tabs). */
  closeVisibleNote: (() => Promise<void>) | null;
}

export function useKeyboardShortcuts(
  actions: ShortcutActions,
  /** Shortcuts the user chose (`Settings.atajos_de_teclado`); missing ones use the defaults. */
  chosenShortcuts: Record<string, string>,
  onSuccess: () => void,
  onError: (error: unknown) => void,
) {
  // The actions in a ref: the listener is registered once and always uses the current ones.
  const current = useRef({ actions, chosenShortcuts, onSuccess, onError });
  current.current = { actions, chosenShortcuts, onSuccess, onError };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const { actions: currentActions, chosenShortcuts: shortcuts, onSuccess: succeed, onError: fail } = current.current;
      // Cmd+W closes the visible tab, except with a dialog open (Settings closes itself).
      const isCmdW = (IS_MAC ? event.metaKey : event.ctrlKey) && !event.shiftKey && !event.altKey && event.code === "KeyW";
      if (isCmdW) {
        event.preventDefault();
        if (currentActions.closeVisibleNote && !document.querySelector(".modal-backdrop")) currentActions.closeVisibleNote().then(succeed, fail);
        return;
      }
      // What each window shortcut does.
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
      const shortcutAction = actionByShortcut.find(([id]) => isTheShortcut(event, actionShortcut(shortcuts, id), IS_MAC))?.[1];
      if (!shortcutAction) return;
      event.preventDefault();
      Promise.resolve(shortcutAction()).then(succeed, fail);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}

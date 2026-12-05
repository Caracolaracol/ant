// The app's keyboard shortcuts and how they're changed (Settings → Shortcuts). Each action has a
// default shortcut; the ones the user changes are saved in `Settings.atajos_de_teclado` (only the
// changed ones, by action id).
//
// A shortcut is written the way Tauri's menu understands it: modifiers and the physical key with
// its browser name (`KeyboardEvent.code`), separated by `+`: `CmdOrCtrl+Shift+KeyN`.
// `CmdOrCtrl` is ⌘ on macOS and Ctrl on Windows and Linux. Using the physical key (and not the
// character) keeps the shortcut the same across keyboard layouts.
//
// Menu actions (`isInMenu`) are handled by Rust (`src-tauri/src/menu.rs`, which reads the same
// ids and defaults); the others by `useKeyboardShortcuts.ts`. What doesn't depend on the window
// lives here so it can be tested separately (`test/unit/shortcuts.test.ts`).

/** Whether the app runs on macOS: the main shortcut key is ⌘ (on other systems, Ctrl). */
export const IS_MAC = typeof navigator !== "undefined" && /Mac/i.test(navigator.userAgent);

/** An action that can be done with a shortcut. Its visible name is in `language.tsx` (`shortcutActions`). */
export interface ShortcutAction {
  id: ActionId;
  byDefault: string;
  /** Whether the app menu (Rust) handles it and not the window. */
  isInMenu?: boolean;
}

export type ActionId =
  | "nota_nueva"
  | "abrir_nota"
  | "guardar"
  | "guardar_como"
  | "nota_siguiente"
  | "nota_anterior"
  | "mostrar_panel"
  | "mostrar_tareas"
  | "camara_nueva"
  | "compilar"
  | "ajustes";

/** Actions with a shortcut, in the order they appear in Settings. */
export const SHORTCUT_ACTIONS: ShortcutAction[] = [
  { id: "nota_nueva", byDefault: "CmdOrCtrl+KeyN" },
  { id: "abrir_nota", byDefault: "CmdOrCtrl+KeyO" },
  { id: "guardar", byDefault: "CmdOrCtrl+KeyS" },
  { id: "guardar_como", byDefault: "CmdOrCtrl+Shift+KeyS" },
  { id: "nota_siguiente", byDefault: "CmdOrCtrl+Shift+BracketRight" },
  { id: "nota_anterior", byDefault: "CmdOrCtrl+Shift+BracketLeft" },
  { id: "mostrar_panel", byDefault: "CmdOrCtrl+Backslash" },
  { id: "mostrar_tareas", byDefault: "CmdOrCtrl+KeyT" },
  { id: "camara_nueva", byDefault: "CmdOrCtrl+Shift+KeyN", isInMenu: true },
  { id: "compilar", byDefault: "CmdOrCtrl+Shift+KeyE", isInMenu: true },
  { id: "ajustes", byDefault: "CmdOrCtrl+Comma", isInMenu: true },
];

/**
 * Shortcuts that can't be chosen because the system or the editor already uses them (quit,
 * close, copy, paste, cut, undo, redo, select all, find, hide, minimize).
 */
export const RESERVED_SHORTCUTS = [
  "CmdOrCtrl+KeyQ", "CmdOrCtrl+KeyW", "CmdOrCtrl+KeyC", "CmdOrCtrl+KeyV", "CmdOrCtrl+KeyX", "CmdOrCtrl+KeyZ",
  "CmdOrCtrl+Shift+KeyZ", "CmdOrCtrl+KeyA", "CmdOrCtrl+KeyF", "CmdOrCtrl+KeyH", "CmdOrCtrl+KeyM",
];

/** Fixed editor shortcuts, shown in Settings but not changeable (names in `language.tsx`). */
export const EDITOR_SHORTCUTS = [
  { id: "buscar", shortcut: "CmdOrCtrl+KeyF" },
  { id: "deshacer", shortcut: "CmdOrCtrl+KeyZ" },
  { id: "rehacer", shortcut: "CmdOrCtrl+Shift+KeyZ" },
] as const;

/** An action's current shortcut: the one the user chose or the default. */
export function actionShortcut(chosenShortcuts: Record<string, string>, id: ActionId): string {
  return chosenShortcuts[id] ?? SHORTCUT_ACTIONS.find((action) => action.id === id)!.byDefault;
}

/** What matters of a pressed key (a `KeyboardEvent` works as is). */
export interface PressedKey {
  code: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/** Keys that are only modifiers: pressing them alone doesn't make a shortcut yet. */
const MODIFIER_KEYS = /^(Meta|Control|Alt|Shift|OS|CapsLock)/;

/**
 * Shortcut of a pressed key, written like those in `SHORTCUT_ACTIONS`, or `null` if it doesn't
 * make one: it must have ⌘ (on macOS) or Ctrl (on the others), and a key that isn't a modifier.
 * On macOS, Ctrl also counts as a separate modifier.
 */
export function keyShortcut(key: PressedKey, isMac: boolean): string | null {
  if (!key.code || MODIFIER_KEYS.test(key.code)) return null;
  const hasMainKey = isMac ? key.metaKey : key.ctrlKey;
  if (!hasMainKey) return null;
  const parts = ["CmdOrCtrl"];
  if (isMac && key.ctrlKey) parts.push("Ctrl");
  if (!isMac && key.metaKey) parts.push("Super");
  if (key.altKey) parts.push("Alt");
  if (key.shiftKey) parts.push("Shift");
  parts.push(key.code);
  return parts.join("+");
}

/** Whether a pressed key is the shortcut `shortcut`. */
export const isTheShortcut = (key: PressedKey, shortcut: string, isMac: boolean) => keyShortcut(key, isMac) === shortcut;

/** How each key reads on screen (the rest, by their name without `Key` or `Digit`). */
const KEY_TEXT: Record<string, string> = {
  Comma: ",", Period: ".", Slash: "/", Backslash: "\\", BracketLeft: "[", BracketRight: "]", Semicolon: ";",
  Quote: "'", Backquote: "`", Minus: "-", Equal: "=", Space: "Space", Enter: "↩", Backspace: "⌫", Tab: "⇥",
  ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Escape: "Esc", Delete: "⌦",
};

/**
 * Shortcut as it reads on screen: `⌃⌥⇧⌘N` on macOS (in Apple's order) and `Ctrl+Alt+Shift+N`
 * on Windows and Linux.
 */
export function shortcutText(shortcut: string, isMac: boolean): string {
  const parts = shortcut.split("+");
  const keyCode = parts.pop() ?? "";
  const key = KEY_TEXT[keyCode] ?? keyCode.replace(/^(Key|Digit|Numpad)/, "");
  const has = (modifier: string) => parts.includes(modifier);
  if (isMac) {
    return `${has("Ctrl") ? "⌃" : ""}${has("Alt") ? "⌥" : ""}${has("Shift") ? "⇧" : ""}${has("CmdOrCtrl") ? "⌘" : ""}${key}`;
  }
  const modifiers = [has("CmdOrCtrl") && "Ctrl", has("Super") && "Win", has("Alt") && "Alt", has("Shift") && "Shift"].filter(Boolean);
  return [...modifiers, key].join("+");
}

/** What prevents using a shortcut for an action: another action that has it, or the system using it. */
export type ShortcutRejection = { type: "reserved" } | { type: "inUse"; id: ActionId | (typeof EDITOR_SHORTCUTS)[number]["id"] };

/** Why `shortcut` can't be used for action `id`, or `null` if it can. */
export function shortcutRejection(chosenShortcuts: Record<string, string>, id: ActionId, shortcut: string): ShortcutRejection | null {
  const fromEditor = EDITOR_SHORTCUTS.find((editorShortcut) => editorShortcut.shortcut === shortcut);
  if (fromEditor) return { type: "inUse", id: fromEditor.id };
  if (RESERVED_SHORTCUTS.includes(shortcut)) return { type: "reserved" };
  const otherAction = SHORTCUT_ACTIONS.find((action) => action.id !== id && actionShortcut(chosenShortcuts, action.id) === shortcut);
  return otherAction ? { type: "inUse", id: otherAction.id } : null;
}

/**
 * Chosen shortcuts after giving `shortcut` to action `id`: if it's the default one, it's removed
 * from the chosen ones (so a future change of the default reaches it).
 */
export function shortcutsWithChange(chosenShortcuts: Record<string, string>, id: ActionId, shortcut: string | null): Record<string, string> {
  const { [id]: _anterior, ...others } = chosenShortcuts;
  const byDefault = SHORTCUT_ACTIONS.find((action) => action.id === id)!.byDefault;
  return shortcut && shortcut !== byDefault ? { ...others, [id]: shortcut } : others;
}

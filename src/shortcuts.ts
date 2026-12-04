// Atajos de teclado de la app y cómo se cambian (Ajustes → Atajos). Cada acción tiene un atajo
// por defecto; los que el usuario cambia se guardan en `Ajustes.atajos_de_teclado` (solo los
// cambiados, por el id de la acción).
//
// Un atajo se escribe como los entiende el menú de Tauri: modificadores y la tecla física con su
// nombre del navegador (`KeyboardEvent.code`), separados por `+`: `CmdOrCtrl+Shift+KeyN`.
// `CmdOrCtrl` es ⌘ en macOS y Ctrl en Windows y Linux. Usar la tecla física (y no el carácter)
// hace que el atajo no cambie con la distribución del teclado.
//
// Las acciones del menú (`esDelMenu`) las atiende Rust (`src-tauri/src/menu.rs`, que lee los mismos
// ids y valores por defecto); las demás, `useKeyboardShortcuts.ts`. Lo que no depende de la ventana
// está aquí para probarlo aparte (`test/unit/shortcuts.test.ts`).

/** Si la app corre en macOS: el atajo principal es ⌘ (en los demás sistemas, Ctrl). */
export const ES_MAC = typeof navigator !== "undefined" && /Mac/i.test(navigator.userAgent);

/** Una acción que se puede hacer con un atajo. Su nombre visible está en `language.tsx` (`accionesConAtajo`). */
export interface ShortcutAction {
  id: ActionId;
  byDefault: string;
  /** Si la atiende el menú de la app (Rust) y no la ventana. */
  esDelMenu?: boolean;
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

/** Acciones con atajo, en el orden en que aparecen en Ajustes. */
export const SHORTCUT_ACTIONS: ShortcutAction[] = [
  { id: "nota_nueva", byDefault: "CmdOrCtrl+KeyN" },
  { id: "abrir_nota", byDefault: "CmdOrCtrl+KeyO" },
  { id: "guardar", byDefault: "CmdOrCtrl+KeyS" },
  { id: "guardar_como", byDefault: "CmdOrCtrl+Shift+KeyS" },
  { id: "nota_siguiente", byDefault: "CmdOrCtrl+Shift+BracketRight" },
  { id: "nota_anterior", byDefault: "CmdOrCtrl+Shift+BracketLeft" },
  { id: "mostrar_panel", byDefault: "CmdOrCtrl+Backslash" },
  { id: "mostrar_tareas", byDefault: "CmdOrCtrl+KeyT" },
  { id: "camara_nueva", byDefault: "CmdOrCtrl+Shift+KeyN", esDelMenu: true },
  { id: "compilar", byDefault: "CmdOrCtrl+Shift+KeyE", esDelMenu: true },
  { id: "ajustes", byDefault: "CmdOrCtrl+Comma", esDelMenu: true },
];

/**
 * Atajos que no se pueden elegir porque ya los usa el sistema o el editor (salir, cerrar, copiar,
 * pegar, cortar, deshacer, rehacer, seleccionar todo, buscar, ocultar, minimizar).
 */
export const RESERVED_SHORTCUTS = [
  "CmdOrCtrl+KeyQ", "CmdOrCtrl+KeyW", "CmdOrCtrl+KeyC", "CmdOrCtrl+KeyV", "CmdOrCtrl+KeyX", "CmdOrCtrl+KeyZ",
  "CmdOrCtrl+Shift+KeyZ", "CmdOrCtrl+KeyA", "CmdOrCtrl+KeyF", "CmdOrCtrl+KeyH", "CmdOrCtrl+KeyM",
];

/** Atajos fijos del editor, que se muestran en Ajustes pero no se cambian (nombres en `language.tsx`). */
export const EDITOR_SHORTCUTS = [
  { id: "buscar", shortcut: "CmdOrCtrl+KeyF" },
  { id: "deshacer", shortcut: "CmdOrCtrl+KeyZ" },
  { id: "rehacer", shortcut: "CmdOrCtrl+Shift+KeyZ" },
] as const;

/** Atajo vigente de una acción: el que eligió el usuario o el de por defecto. */
export function actionShortcut(chosenShortcuts: Record<string, string>, id: ActionId): string {
  return chosenShortcuts[id] ?? SHORTCUT_ACTIONS.find((action) => action.id === id)!.byDefault;
}

/** Lo que importa de una tecla pulsada (un `KeyboardEvent` sirve tal cual). */
export interface PressedKey {
  code: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/** Teclas que solo son modificadores: pulsarlas solas todavía no forma un atajo. */
const MODIFIER_KEYS = /^(Meta|Control|Alt|Shift|OS|CapsLock)/;

/**
 * Atajo de una tecla pulsada, escrito como los de `ACCIONES_CON_ATAJO`, o `null` si no forma uno:
 * tiene que llevar ⌘ (en macOS) o Ctrl (en los demás), y una tecla que no sea un modificador. En
 * macOS, Ctrl también vale como modificador aparte.
 */
export function keyShortcut(tecla: PressedKey, esMac: boolean): string | null {
  if (!tecla.code || MODIFIER_KEYS.test(tecla.code)) return null;
  const hasMainKey = esMac ? tecla.metaKey : tecla.ctrlKey;
  if (!hasMainKey) return null;
  const parts = ["CmdOrCtrl"];
  if (esMac && tecla.ctrlKey) parts.push("Ctrl");
  if (!esMac && tecla.metaKey) parts.push("Super");
  if (tecla.altKey) parts.push("Alt");
  if (tecla.shiftKey) parts.push("Shift");
  parts.push(tecla.code);
  return parts.join("+");
}

/** Si una tecla pulsada es el atajo `atajo`. */
export const isTheShortcut = (tecla: PressedKey, shortcut: string, esMac: boolean) => keyShortcut(tecla, esMac) === shortcut;

/** Cómo se lee cada tecla en pantalla (las demás, con su nombre sin `Key` ni `Digit`). */
const KEY_TEXT: Record<string, string> = {
  Comma: ",", Period: ".", Slash: "/", Backslash: "\\", BracketLeft: "[", BracketRight: "]", Semicolon: ";",
  Quote: "'", Backquote: "`", Minus: "-", Equal: "=", Space: "Space", Enter: "↩", Backspace: "⌫", Tab: "⇥",
  ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Escape: "Esc", Delete: "⌦",
};

/**
 * Atajo como se lee en pantalla: `⌃⌥⇧⌘N` en macOS (en el orden de Apple) y `Ctrl+Alt+Shift+N`
 * en Windows y Linux.
 */
export function shortcutText(shortcut: string, esMac: boolean): string {
  const parts = shortcut.split("+");
  const keyCode = parts.pop() ?? "";
  const tecla = KEY_TEXT[keyCode] ?? keyCode.replace(/^(Key|Digit|Numpad)/, "");
  const has = (modifier: string) => parts.includes(modifier);
  if (esMac) {
    return `${has("Ctrl") ? "⌃" : ""}${has("Alt") ? "⌥" : ""}${has("Shift") ? "⇧" : ""}${has("CmdOrCtrl") ? "⌘" : ""}${tecla}`;
  }
  const modifiers = [has("CmdOrCtrl") && "Ctrl", has("Super") && "Win", has("Alt") && "Alt", has("Shift") && "Shift"].filter(Boolean);
  return [...modifiers, tecla].join("+");
}

/** Qué impide usar un atajo para una acción: otra acción que ya lo tiene, o que lo usa el sistema. */
export type ShortcutRejection = { type: "reservado" } | { type: "en_uso"; id: ActionId | (typeof EDITOR_SHORTCUTS)[number]["id"] };

/** Por qué no se puede usar `atajo` para la acción `id`, o `null` si se puede. */
export function shortcutRejection(chosenShortcuts: Record<string, string>, id: ActionId, shortcut: string): ShortcutRejection | null {
  const delEditor = EDITOR_SHORTCUTS.find((editorShortcut) => editorShortcut.shortcut === shortcut);
  if (delEditor) return { type: "en_uso", id: delEditor.id };
  if (RESERVED_SHORTCUTS.includes(shortcut)) return { type: "reservado" };
  const otherAction = SHORTCUT_ACTIONS.find((action) => action.id !== id && actionShortcut(chosenShortcuts, action.id) === shortcut);
  return otherAction ? { type: "en_uso", id: otherAction.id } : null;
}

/**
 * Atajos elegidos después de poner `atajo` a la acción `id`: si es el de por defecto, se quita de
 * los elegidos (así un cambio futuro del valor por defecto le llega).
 */
export function shortcutsWithChange(chosenShortcuts: Record<string, string>, id: ActionId, shortcut: string | null): Record<string, string> {
  const { [id]: _anterior, ...others } = chosenShortcuts;
  const byDefault = SHORTCUT_ACTIONS.find((action) => action.id === id)!.byDefault;
  return shortcut && shortcut !== byDefault ? { ...others, [id]: shortcut } : others;
}

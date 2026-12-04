// Pruebas automáticas de los atajos de teclado (`src/shortcuts.ts`): leer una tecla pulsada, mostrar
// un atajo, saber si está libre y guardar un cambio. Se corren con `pnpm test`.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SHORTCUT_ACTIONS,
  actionShortcut,
  keyShortcut,
  shortcutsWithChange,
  isTheShortcut,
  shortcutRejection,
  shortcutText,
} from "../../src/shortcuts.ts";

/** Una tecla pulsada de ejemplo. */
const tecla = (code: string, modifiers: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({
  code,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...modifiers,
});

test("lee el atajo de una tecla pulsada, con ⌘ en macOS y Ctrl en los demás", () => {
  assert.equal(keyShortcut(tecla("KeyN", { metaKey: true, shiftKey: true }), true), "CmdOrCtrl+Shift+KeyN");
  assert.equal(keyShortcut(tecla("KeyN", { ctrlKey: true }), false), "CmdOrCtrl+KeyN");
  assert.equal(keyShortcut(tecla("KeyN", { ctrlKey: true }), true), null, "en macOS hace falta ⌘");
  assert.equal(keyShortcut(tecla("KeyN", { metaKey: true, ctrlKey: true, altKey: true }), true), "CmdOrCtrl+Ctrl+Alt+KeyN");
  assert.equal(keyShortcut(tecla("MetaLeft", { metaKey: true }), true), null, "solo un modificador todavía no es un atajo");
  assert.equal(keyShortcut(tecla("KeyN"), true), null, "una letra sola se escribe, no es un atajo");
});

test("reconoce los atajos por defecto", () => {
  assert.ok(isTheShortcut(tecla("Backslash", { metaKey: true }), actionShortcut({}, "mostrar_panel"), true));
  assert.ok(isTheShortcut(tecla("BracketRight", { metaKey: true, shiftKey: true }), actionShortcut({}, "nota_siguiente"), true));
  assert.ok(!isTheShortcut(tecla("KeyN", { metaKey: true, shiftKey: true }), actionShortcut({}, "nota_nueva"), true));
  assert.equal(actionShortcut({ nota_nueva: "CmdOrCtrl+KeyT" }, "nota_nueva"), "CmdOrCtrl+KeyT");
});

test("muestra los atajos como se leen en cada sistema", () => {
  assert.equal(shortcutText("CmdOrCtrl+Shift+KeyN", true), "⇧⌘N");
  assert.equal(shortcutText("CmdOrCtrl+Ctrl+Alt+Digit1", true), "⌃⌥⌘1");
  assert.equal(shortcutText("CmdOrCtrl+Comma", true), "⌘,");
  assert.equal(shortcutText("CmdOrCtrl+Shift+BracketRight", false), "Ctrl+Shift+]");
});

test("no deja usar un atajo de otra acción, del editor o del sistema", () => {
  assert.deepEqual(shortcutRejection({}, "nota_nueva", "CmdOrCtrl+KeyO"), { type: "en_uso", id: "abrir_nota" });
  assert.deepEqual(shortcutRejection({}, "nota_nueva", "CmdOrCtrl+KeyF"), { type: "en_uso", id: "buscar" });
  assert.deepEqual(shortcutRejection({}, "nota_nueva", "CmdOrCtrl+KeyQ"), { type: "reservado" });
  assert.equal(shortcutRejection({}, "nota_nueva", "CmdOrCtrl+KeyN"), null, "su propio atajo sí");
  assert.equal(shortcutRejection({ abrir_nota: "CmdOrCtrl+KeyP" }, "nota_nueva", "CmdOrCtrl+KeyO"), null, "libre si la otra acción cambió el suyo");
});

test("guarda solo los atajos distintos del de por defecto", () => {
  assert.deepEqual(shortcutsWithChange({}, "guardar", "CmdOrCtrl+KeyG"), { guardar: "CmdOrCtrl+KeyG" });
  assert.deepEqual(shortcutsWithChange({ guardar: "CmdOrCtrl+KeyG" }, "guardar", "CmdOrCtrl+KeyS"), {}, "volver al de por defecto lo quita");
  assert.deepEqual(shortcutsWithChange({ guardar: "CmdOrCtrl+KeyG", ajustes: "CmdOrCtrl+Period" }, "guardar", null), { ajustes: "CmdOrCtrl+Period" });
  assert.equal(new Set(SHORTCUT_ACTIONS.map((action) => action.byDefault)).size, SHORTCUT_ACTIONS.length, "los de por defecto no se repiten");
});

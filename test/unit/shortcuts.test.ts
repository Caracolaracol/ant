// Automated tests of keyboard shortcuts (`src/shortcuts.ts`): reading a pressed key, showing a
// shortcut, knowing whether it's free and saving a change. Run with `pnpm test`.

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

/** An example pressed key. */
const key = (code: string, modifiers: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({
  code,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...modifiers,
});

test("reads the shortcut of a pressed key, with ⌘ on macOS and Ctrl on the others", () => {
  assert.equal(keyShortcut(key("KeyN", { metaKey: true, shiftKey: true }), true), "CmdOrCtrl+Shift+KeyN");
  assert.equal(keyShortcut(key("KeyN", { ctrlKey: true }), false), "CmdOrCtrl+KeyN");
  assert.equal(keyShortcut(key("KeyN", { ctrlKey: true }), true), null, "on macOS ⌘ is needed");
  assert.equal(keyShortcut(key("KeyN", { metaKey: true, ctrlKey: true, altKey: true }), true), "CmdOrCtrl+Ctrl+Alt+KeyN");
  assert.equal(keyShortcut(key("MetaLeft", { metaKey: true }), true), null, "a modifier alone isn't a shortcut yet");
  assert.equal(keyShortcut(key("KeyN"), true), null, "a single letter types, it isn't a shortcut");
});

test("recognizes the default shortcuts", () => {
  assert.ok(isTheShortcut(key("Backslash", { metaKey: true }), actionShortcut({}, "mostrar_panel"), true));
  assert.ok(isTheShortcut(key("BracketRight", { metaKey: true, shiftKey: true }), actionShortcut({}, "nota_siguiente"), true));
  assert.ok(!isTheShortcut(key("KeyN", { metaKey: true, shiftKey: true }), actionShortcut({}, "nota_nueva"), true));
  assert.equal(actionShortcut({ nota_nueva: "CmdOrCtrl+KeyT" }, "nota_nueva"), "CmdOrCtrl+KeyT");
});

test("shows shortcuts as they read on each system", () => {
  assert.equal(shortcutText("CmdOrCtrl+Shift+KeyN", true), "⇧⌘N");
  assert.equal(shortcutText("CmdOrCtrl+Ctrl+Alt+Digit1", true), "⌃⌥⌘1");
  assert.equal(shortcutText("CmdOrCtrl+Comma", true), "⌘,");
  assert.equal(shortcutText("CmdOrCtrl+Shift+BracketRight", false), "Ctrl+Shift+]");
});

test("doesn't allow a shortcut of another action, the editor or the system", () => {
  assert.deepEqual(shortcutRejection({}, "nota_nueva", "CmdOrCtrl+KeyO"), { type: "inUse", id: "abrir_nota" });
  assert.deepEqual(shortcutRejection({}, "nota_nueva", "CmdOrCtrl+KeyF"), { type: "inUse", id: "buscar" });
  assert.deepEqual(shortcutRejection({}, "nota_nueva", "CmdOrCtrl+KeyQ"), { type: "reserved" });
  assert.equal(shortcutRejection({}, "nota_nueva", "CmdOrCtrl+KeyN"), null, "its own shortcut, yes");
  assert.equal(shortcutRejection({ abrir_nota: "CmdOrCtrl+KeyP" }, "nota_nueva", "CmdOrCtrl+KeyO"), null, "free if the other action changed its own");
});

test("saves only the shortcuts different from the default", () => {
  assert.deepEqual(shortcutsWithChange({}, "guardar", "CmdOrCtrl+KeyG"), { guardar: "CmdOrCtrl+KeyG" });
  assert.deepEqual(shortcutsWithChange({ guardar: "CmdOrCtrl+KeyG" }, "guardar", "CmdOrCtrl+KeyS"), {}, "going back to the default removes it");
  assert.deepEqual(shortcutsWithChange({ guardar: "CmdOrCtrl+KeyG", ajustes: "CmdOrCtrl+Period" }, "guardar", null), { ajustes: "CmdOrCtrl+Period" });
  assert.equal(new Set(SHORTCUT_ACTIONS.map((action) => action.byDefault)).size, SHORTCUT_ACTIONS.length, "the defaults aren't repeated");
});

// Automated tests of each chamber's editor options (`src/settings.ts`): the presets, knowing which
// one matches and reading what's saved (also in the old shape, a mode). Run with `pnpm test`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, EDITOR_PRESETS, chamberEditorOptions, matchingPreset } from "../../src/settings.ts";

test("each preset matches itself, and mixing options is «custom»", () => {
  assert.equal(matchingPreset(EDITOR_PRESETS.writer), "writer");
  assert.equal(matchingPreset(EDITOR_PRESETS.programmer), "programmer");
  assert.equal(matchingPreset(EDITOR_PRESETS.simple), "simple");
  assert.equal(matchingPreset({ ...EDITOR_PRESETS.writer, estilo_de_comillas: "curvas" }), "writer", "the quote style doesn't count");
  assert.equal(matchingPreset({ ...EDITOR_PRESETS.writer, cerrar_bloques_de_codigo: true }), null, "writer and programmer at once");
});

test("reads a chamber's editor options, new, old or general", () => {
  const settings = DEFAULT_SETTINGS;
  assert.deepEqual(chamberEditorOptions({}, settings), { ...EDITOR_PRESETS.writer }, "with nothing saved, the settings' writer mode");
  assert.deepEqual(chamberEditorOptions({}, { ...settings, modo_escritor: false }), EDITOR_PRESETS.simple);
  assert.deepEqual(chamberEditorOptions({ editor: { modo: "programador" } }, settings), EDITOR_PRESETS.programmer, "the old shape");
  const saved = chamberEditorOptions({ opciones_del_editor: { flechas: true, cerrar_parentesis: true } }, settings);
  assert.ok(saved.flechas && saved.cerrar_parentesis && !saved.comillas_tipograficas, "what's missing stays off");
  assert.ok(saved.mostrar_imagenes && saved.casillas_en_tareas, "except images and task checkboxes");
  assert.equal(chamberEditorOptions({ opciones_del_editor: { casillas_en_tareas: false } }, settings).casillas_en_tareas, false, "turned off on purpose, they stay off");
});

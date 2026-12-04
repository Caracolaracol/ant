// Pruebas automáticas de las opciones del editor de cada cámara (`src/settings.ts`): los presets,
// saber cuál coincide y leer lo guardado (también con la forma de antes, un modo). Se corren con
// `pnpm test`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, EDITOR_PRESETS, chamberEditorOptions, matchingPreset } from "../../src/settings.ts";

test("cada preset coincide consigo mismo, y mezclar opciones es «personalizada»", () => {
  assert.equal(matchingPreset(EDITOR_PRESETS.escritor), "escritor");
  assert.equal(matchingPreset(EDITOR_PRESETS.programador), "programador");
  assert.equal(matchingPreset(EDITOR_PRESETS.simple), "simple");
  assert.equal(matchingPreset({ ...EDITOR_PRESETS.escritor, estilo_de_comillas: "curvas" }), "escritor", "el estilo de comillas no cuenta");
  assert.equal(matchingPreset({ ...EDITOR_PRESETS.escritor, cerrar_bloques_de_codigo: true }), null, "escritor y programador a la vez");
});

test("lee las opciones del editor de una cámara, nuevas, de antes o generales", () => {
  const settings = DEFAULT_SETTINGS;
  assert.deepEqual(chamberEditorOptions({}, settings), { ...EDITOR_PRESETS.escritor }, "sin nada guardado, el modo escritor de los ajustes");
  assert.deepEqual(chamberEditorOptions({}, { ...settings, modo_escritor: false }), EDITOR_PRESETS.simple);
  assert.deepEqual(chamberEditorOptions({ editor: { mode: "programador" } }, settings), EDITOR_PRESETS.programador, "la forma de antes");
  const saved = chamberEditorOptions({ opciones_del_editor: { flechas: true, cerrar_parentesis: true } }, settings);
  assert.ok(saved.flechas && saved.cerrar_parentesis && !saved.comillas_tipograficas, "lo que falta queda apagado");
  assert.ok(saved.mostrar_imagenes && saved.casillas_en_tareas, "salvo las imágenes y las casillas de las tareas");
  assert.equal(chamberEditorOptions({ opciones_del_editor: { casillas_en_tareas: false } }, settings).casillas_en_tareas, false, "apagadas a propósito, quedan apagadas");
});

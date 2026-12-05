// Pruebas automáticas del modo programador (`src/editor/programmer.ts`): saber si una valla de
// código (```) abre un bloque que todavía no se cerró, para cerrarlo solo al pulsar Enter. Se
// corren con `pnpm test`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { EditorState } from "@codemirror/state";
import { ensureSyntaxTree } from "@codemirror/language";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { opensUnclosedBlock } from "../../src/editor/programmer.ts";

/** Estado del editor con Markdown y su árbol de sintaxis ya armado. */
function stateWith(text: string) {
  const state = EditorState.create({ doc: text, extensions: [markdown({ base: markdownLanguage })] });
  ensureSyntaxTree(state, state.doc.length, 5000);
  return state;
}

test("una valla recién escrita abre un bloque sin cerrar", () => {
  assert.ok(opensUnclosedBlock(stateWith("Texto\n\n```js"), 3, "```"));
  assert.ok(opensUnclosedBlock(stateWith("```"), 1, "```"));
});

test("una valla de un bloque que ya se cerró no se vuelve a cerrar", () => {
  assert.ok(!opensUnclosedBlock(stateWith("```js\nconst a = 1;\n```\n"), 1, "```"));
  assert.ok(!opensUnclosedBlock(stateWith("```js\nconst a = 1;\n```\n"), 3, "```"), "la de cierre no abre nada");
});

// Automated tests of programmer mode (`src/editor/programmer.ts`): knowing whether a code fence
// (```) opens a block that hasn't been closed yet, to close it by itself on Enter. Run with
// `pnpm test`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { EditorState } from "@codemirror/state";
import { ensureSyntaxTree } from "@codemirror/language";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { opensUnclosedBlock } from "../../src/editor/programmer.ts";

/** Editor state with Markdown and its syntax tree already built. */
function stateWith(text: string) {
  const state = EditorState.create({ doc: text, extensions: [markdown({ base: markdownLanguage })] });
  ensureSyntaxTree(state, state.doc.length, 5000);
  return state;
}

test("a just-typed fence opens an unclosed block", () => {
  assert.ok(opensUnclosedBlock(stateWith("Texto\n\n```js"), 3, "```"));
  assert.ok(opensUnclosedBlock(stateWith("```"), 1, "```"));
});

test("a fence of an already closed block isn't closed again", () => {
  assert.ok(!opensUnclosedBlock(stateWith("```js\nconst a = 1;\n```\n"), 1, "```"));
  assert.ok(!opensUnclosedBlock(stateWith("```js\nconst a = 1;\n```\n"), 3, "```"), "the closing one opens nothing");
});

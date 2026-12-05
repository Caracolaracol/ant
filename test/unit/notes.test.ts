// Automated tests of the notes logic: a note's headings, the status bar count, pin keys and the
// open notes model. Run with `pnpm test` (Node, without dependencies:
// `node --experimental-strip-types --test`).

import { test } from "node:test";
import assert from "node:assert/strict";
import { extractNoteHeadings, headingIndexAtPosition } from "../../src/noteHeadings.ts";
import { countWordsLinesAndCharacters } from "../../src/textCount.ts";
import { chapterKey, parsePinKey } from "../../src/sidebar/pinKeys.ts";
import { createBlankNote, isBlankNote, waitsToBeSaved, fileNoteId, noteShownAfterClose, notesWithOpened } from "../../src/openNotes/openNote.ts";

test("extracts the headings with their level and position, ignoring code blocks", () => {
  const noteText = "# Uno\ntexto\n## Dos ##\n```\n# no es título\n```\n###### Seis";
  assert.deepEqual(extractNoteHeadings(noteText), [
    { text: "Uno", level: 1, position: 0 },
    { text: "Dos", level: 2, position: 12 },
    { text: "Seis", level: 6, position: noteText.indexOf("###### Seis") },
  ]);
  assert.deepEqual(extractNoteHeadings("#sin espacio\n####### siete"), []);
});

test("tells which heading the cursor is in", () => {
  const headings = extractNoteHeadings("intro\n# Uno\ntexto\n# Dos\nmás");
  assert.equal(headingIndexAtPosition(headings, 0), -1);
  assert.equal(headingIndexAtPosition(headings, 6), 0);
  assert.equal(headingIndexAtPosition(headings, 15), 0);
  assert.equal(headingIndexAtPosition(headings, 100), 1);
});

test("counts words, lines and characters", () => {
  assert.deepEqual(countWordsLinesAndCharacters(""), { wordCount: 0, lineCount: 1, characterCount: 0 });
  assert.deepEqual(countWordsLinesAndCharacters("  hola   mundo\n\nchau "), {
    wordCount: 3,
    lineCount: 3,
    characterCount: 21,
  });
});

test("parses pin keys: folders, notes and chapters", () => {
  assert.deepEqual(parsePinKey("/n/Libro I"), { key: "/n/Libro I", path: "/n/Libro I", chapterTitle: null });
  const chapterKeyOf = chapterKey("/n/02 - La lluvia.md", "La cueva #2");
  assert.deepEqual(parsePinKey(chapterKeyOf), {
    key: chapterKeyOf,
    path: "/n/02 - La lluvia.md",
    chapterTitle: "La cueva #2",
  });
  // A `#` in a folder's name doesn't make it a chapter.
  assert.equal(parsePinKey("/n/Ideas #1").chapterTitle, null);
});

test("open notes: blank, with a file and those waiting to be saved", () => {
  const blankNote = createBlankNote();
  assert.ok(isBlankNote(blankNote));
  assert.ok(!waitsToBeSaved(blankNote));
  assert.notEqual(createBlankNote().id, blankNote.id);
  const newNoteWithText = { ...blankNote, lastKnownText: "hola", hasUnsavedChanges: true };
  assert.ok(!isBlankNote(newNoteWithText));
  assert.ok(waitsToBeSaved(newNoteWithText));
  // A note with a file saves itself: it never «waits to be saved».
  assert.ok(!waitsToBeSaved({ ...newNoteWithText, filePath: "/n/a.md" }));
  assert.equal(fileNoteId("/n/a.md"), fileNoteId("/n/a.md"));
});

test("with tabs: where the opening note is added and which one shows after closing one", () => {
  const noteWithFile = (path: string) => ({ id: fileNoteId(path), filePath: path, lastKnownText: "texto", hasUnsavedChanges: false, textOnDisk: "texto" });
  const [uno, dos, tres] = [noteWithFile("/c/uno.md"), noteWithFile("/c/dos.md"), noteWithFile("/c/tres.md")];
  const ids = (notes: { id: string }[]) => notes.map((note) => note.id);
  assert.deepEqual(ids(notesWithOpened([uno, dos], tres, uno.id)), ids([uno, tres, dos]), "next to the visible one");
  assert.deepEqual(ids(notesWithOpened([uno, dos], tres, null)), ids([uno, dos, tres]), "without a visible one, at the end");
  const twoUpToDate = { ...dos, lastKnownText: "nuevo" };
  const reopenedNotes = notesWithOpened([uno, dos, tres], twoUpToDate, tres.id);
  assert.deepEqual(ids(reopenedNotes), ids([uno, dos, tres]), "the one already open stays in its place");
  assert.equal(reopenedNotes[1].lastKnownText, "nuevo", "with its data up to date");
  assert.deepEqual(ids(notesWithOpened([uno, createBlankNote()], dos, uno.id)), ids([uno, dos]), "the blank note is discarded");
  assert.equal(noteShownAfterClose([uno, tres], 1)?.id, tres.id, "when closing, the one on the right");
  assert.equal(noteShownAfterClose([uno, dos], 2)?.id, dos.id, "or the one on the left if it was the last");
  assert.equal(noteShownAfterClose([], 0), null, "or none");
});

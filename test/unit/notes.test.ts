// Pruebas automáticas de la lógica de las notas: títulos de una nota, conteo de la barra de
// estado, claves de los fijados y el modelo de las notas abiertas. Se corren con `pnpm test`
// (Node, sin dependencias: `node --experimental-strip-types --test`).

import { test } from "node:test";
import assert from "node:assert/strict";
import { extractNoteHeadings, headingIndexAtPosition } from "../../src/noteHeadings.ts";
import { countWordsLinesAndCharacters } from "../../src/textCount.ts";
import { chapterKey, parsePinKey } from "../../src/sidebar/pinKeys.ts";
import { createBlankNote, isBlankNote, waitsToBeSaved, fileNoteId, noteShownAfterClose, notesWithOpened } from "../../src/openNotes/openNote.ts";

test("extrae los títulos con su nivel y posición, ignorando los bloques de código", () => {
  const noteText = "# Uno\ntexto\n## Dos ##\n```\n# no es título\n```\n###### Seis";
  assert.deepEqual(extractNoteHeadings(noteText), [
    { text: "Uno", level: 1, position: 0 },
    { text: "Dos", level: 2, position: 12 },
    { text: "Seis", level: 6, position: noteText.indexOf("###### Seis") },
  ]);
  assert.deepEqual(extractNoteHeadings("#sin espacio\n####### siete"), []);
});

test("dice en qué título está el cursor", () => {
  const headings = extractNoteHeadings("intro\n# Uno\ntexto\n# Dos\nmás");
  assert.equal(headingIndexAtPosition(headings, 0), -1);
  assert.equal(headingIndexAtPosition(headings, 6), 0);
  assert.equal(headingIndexAtPosition(headings, 15), 0);
  assert.equal(headingIndexAtPosition(headings, 100), 1);
});

test("cuenta palabras, líneas y caracteres", () => {
  assert.deepEqual(countWordsLinesAndCharacters(""), { wordCount: 0, lineCount: 1, characterCount: 0 });
  assert.deepEqual(countWordsLinesAndCharacters("  hola   mundo\n\nchau "), {
    wordCount: 3,
    lineCount: 3,
    characterCount: 21,
  });
});

test("interpreta las claves de los fijados: carpetas, notas y capítulos", () => {
  assert.deepEqual(parsePinKey("/n/Libro I"), { clave: "/n/Libro I", ruta: "/n/Libro I", chapterTitle: null });
  const chapterKeyOf = chapterKey("/n/02 - La lluvia.md", "La cueva #2");
  assert.deepEqual(parsePinKey(chapterKeyOf), {
    clave: chapterKeyOf,
    ruta: "/n/02 - La lluvia.md",
    chapterTitle: "La cueva #2",
  });
  // Un `#` en el nombre de una carpeta no la convierte en capítulo.
  assert.equal(parsePinKey("/n/Ideas #1").chapterTitle, null);
});

test("las notas abiertas: en blanco, con archivo y las que esperan guardarse", () => {
  const blankNote = createBlankNote();
  assert.ok(isBlankNote(blankNote));
  assert.ok(!waitsToBeSaved(blankNote));
  assert.notEqual(createBlankNote().id, blankNote.id);
  const newNoteWithText = { ...blankNote, lastKnownText: "hola", hasUnsavedChanges: true };
  assert.ok(!isBlankNote(newNoteWithText));
  assert.ok(waitsToBeSaved(newNoteWithText));
  // Una nota con archivo se guarda sola: nunca «espera que la guarden».
  assert.ok(!waitsToBeSaved({ ...newNoteWithText, filePath: "/n/a.md" }));
  assert.equal(fileNoteId("/n/a.md"), fileNoteId("/n/a.md"));
});

test("con pestañas: dónde se suma la nota que se abre y cuál se ve al cerrar una", () => {
  const noteWithFile = (ruta: string) => ({ id: fileNoteId(ruta), filePath: ruta, lastKnownText: "texto", hasUnsavedChanges: false, textOnDisk: "texto" });
  const [uno, dos, tres] = [noteWithFile("/c/uno.md"), noteWithFile("/c/dos.md"), noteWithFile("/c/tres.md")];
  const ids = (notes: { id: string }[]) => notes.map((note) => note.id);
  assert.deepEqual(ids(notesWithOpened([uno, dos], tres, uno.id)), ids([uno, tres, dos]), "junto a la visible");
  assert.deepEqual(ids(notesWithOpened([uno, dos], tres, null)), ids([uno, dos, tres]), "sin visible, al final");
  const twoUpToDate = { ...dos, lastKnownText: "nuevo" };
  const reopenedNotes = notesWithOpened([uno, dos, tres], twoUpToDate, tres.id);
  assert.deepEqual(ids(reopenedNotes), ids([uno, dos, tres]), "la que ya estaba queda en su lugar");
  assert.equal(reopenedNotes[1].lastKnownText, "nuevo", "con sus datos al día");
  assert.deepEqual(ids(notesWithOpened([uno, createBlankNote()], dos, uno.id)), ids([uno, dos]), "la nota en blanco se descarta");
  assert.equal(noteShownAfterClose([uno, tres], 1)?.id, tres.id, "al cerrar, la de la derecha");
  assert.equal(noteShownAfterClose([uno, dos], 2)?.id, dos.id, "o la de la izquierda si era la última");
  assert.equal(noteShownAfterClose([], 0), null, "o ninguna");
});

// Automated tests of writer mode: which typographic replacement happens when typing each
// character. Run with `pnpm test`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createWriterModeConfiguration, typographicReplacement } from "../../src/editor/writer.ts";
import { DEFAULT_WRITER_MODE_OPTIONS } from "../../src/settings.ts";

const spanishConfiguration = createWriterModeConfiguration(DEFAULT_WRITER_MODE_OPTIONS, "es");
const englishConfiguration = createWriterModeConfiguration(DEFAULT_WRITER_MODE_OPTIONS, "en");

/** Simulates typing `typedText` letter by letter in writer mode and returns what's left. */
function type(typedText: string, configuration = spanishConfiguration): string {
  let writtenLine = "";
  for (const character of typedText) {
    const replacement = typographicReplacement(writtenLine, character, configuration);
    writtenLine = replacement
      ? writtenLine.slice(0, writtenLine.length - replacement.deletedCharacters) + replacement.insertedText
      : writtenLine + character;
  }
  return writtenLine;
}

test("quotes by language: angle in Spanish, curly in English", () => {
  assert.equal(type('dijo "hola"'), "dijo «hola»");
  assert.equal(type('said "hi"', englishConfiguration), "said “hi”");
  assert.equal(type("it's"), "it’s");
  assert.equal(type("('sí')"), "(‘sí’)");
});

test("dashes, ellipses, angle quotes and arrows", () => {
  assert.equal(type("--¿Hay alguien?"), "—¿Hay alguien?");
  assert.equal(type("y entonces..."), "y entonces…");
  assert.equal(type("<<hola>>"), "«hola»");
  assert.equal(type("a -> b <- c"), "a → b ← c");
});

test("respects Markdown syntax: separators, tables and quotes", () => {
  assert.equal(type("---"), "---");
  assert.equal(type("|---|---|"), "|---|---|");
  assert.equal(type(">> cita dentro de cita"), ">> cita dentro de cita");
});

test("each option turned off leaves the text as is", () => {
  const everythingOff = createWriterModeConfiguration(
    {
      ...DEFAULT_WRITER_MODE_OPTIONS,
      comillas_tipograficas: false,
      rayas_de_dialogo: false,
      puntos_suspensivos: false,
      comillas_angulares: false,
      flechas: false,
    },
    "es",
  );
  const textWithEverything = '"hola" -- ... << >> -> <-';
  assert.equal(type(textWithEverything, everythingOff), textWithEverything);
});

test("the chosen quote style beats the language", () => {
  const spanishCurly = createWriterModeConfiguration({ ...DEFAULT_WRITER_MODE_OPTIONS, estilo_de_comillas: "curvas" }, "es");
  assert.equal(type('"hola"', spanishCurly), "“hola”");
});

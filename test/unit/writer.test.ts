// Pruebas automáticas del modo escritor: qué reemplazo tipográfico se hace al teclear cada
// carácter. Se corren con `pnpm test`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createWriterModeConfiguration, typographicReplacement } from "../../src/editor/writer.ts";
import { DEFAULT_WRITER_MODE_OPTIONS } from "../../src/settings.ts";

const spanishConfiguration = createWriterModeConfiguration(DEFAULT_WRITER_MODE_OPTIONS, "es");
const englishConfiguration = createWriterModeConfiguration(DEFAULT_WRITER_MODE_OPTIONS, "en");

/** Simula teclear `textoTecleado` letra por letra con el modo escritor y devuelve lo que queda. */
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

test("comillas según el idioma: latinas en español, curvas en inglés", () => {
  assert.equal(type('dijo "hola"'), "dijo «hola»");
  assert.equal(type('said "hi"', englishConfiguration), "said “hi”");
  assert.equal(type("it's"), "it’s");
  assert.equal(type("('sí')"), "(‘sí’)");
});

test("rayas, puntos suspensivos, comillas angulares y flechas", () => {
  assert.equal(type("--¿Hay alguien?"), "—¿Hay alguien?");
  assert.equal(type("y entonces..."), "y entonces…");
  assert.equal(type("<<hola>>"), "«hola»");
  assert.equal(type("a -> b <- c"), "a → b ← c");
});

test("respeta la sintaxis de Markdown: separadores, tablas y citas", () => {
  assert.equal(type("---"), "---");
  assert.equal(type("|---|---|"), "|---|---|");
  assert.equal(type(">> cita dentro de cita"), ">> cita dentro de cita");
});

test("cada opción apagada deja el texto tal cual", () => {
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

test("el estilo de comillas elegido le gana al idioma", () => {
  const spanishCurly = createWriterModeConfiguration({ ...DEFAULT_WRITER_MODE_OPTIONS, estilo_de_comillas: "curvas" }, "es");
  assert.equal(type('"hola"', spanishCurly), "“hola”");
});

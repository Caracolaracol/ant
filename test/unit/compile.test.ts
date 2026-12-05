// Pruebas automáticas de «Compilar y exportar»: del Markdown al libro, los textos de la portada,
// el ZIP y que el PDF y el Word salgan bien armados. Se corren con `pnpm test`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import {
  parseNoteIntoBlocks,
  compileBook,
  countBlockWords,
  plainTextOf,
  titleFromFileName,
} from "../../src/compile/model.ts";
import { authorSurname, manuscriptHeader, roundedWordsForTitlePage } from "../../src/compile/format.ts";
import { computeCrc32, createZip } from "../../src/compile/zip.ts";
import { createPdf } from "../../src/compile/pdf.ts";
import { createDocx } from "../../src/compile/docx.ts";
import { createWriterModeConfiguration } from "../../src/editor/writer.ts";
import { DEFAULT_WRITER_MODE_OPTIONS } from "../../src/settings.ts";

const chapterText = `---
tags: [borrador]
---
# El hormiguero

Nadie *recordaba* quién había cavado el **túnel**.
Mira entró igual. %% revisar esto %%

***

Otra escena con [[Personajes/Mira|Mira]] y \`código\`.
![[mapa.png]]

> Una cita.`;

test("convierte Markdown en bloques: títulos, párrafos con estilo, escenas y citas", () => {
  const blocks = parseNoteIntoBlocks(chapterText);
  assert.deepEqual(blocks.map((block) => block.kind), ["heading", "paragraph", "paragraph", "sceneBreak", "paragraph", "paragraph"]);
  const firstParagraph = blocks[1];
  assert.ok(firstParagraph.kind === "paragraph");
  assert.ok(firstParagraph.textRuns.some((textRun) => textRun.italic && textRun.text === "recordaba"));
  assert.ok(firstParagraph.textRuns.some((textRun) => textRun.bold && textRun.text === "túnel"));
  const bookText = blocks.map((block) => ("textRuns" in block ? plainTextOf(block.textRuns) : "")).join("\n");
  assert.ok(!bookText.includes("revisar esto"), "las notas %% %% no se exportan");
  assert.ok(!bookText.includes("borrador"), "el encabezado YAML no se exporta");
  assert.ok(!bookText.includes("mapa.png"), "las imágenes no se exportan");
  assert.ok(bookText.includes("Otra escena con Mira y código."), "los enlaces dejan solo su texto");
  const quote = blocks[5];
  assert.ok(quote.kind === "paragraph" && quote.isQuote);
});

test("cuenta palabras sin contar signos sueltos", () => {
  assert.equal(countBlockWords(parseNoteIntoBlocks("Hola — mundo, ¿qué tal?")), 4);
});

test("arma el título de cada capítulo según el origen elegido", () => {
  assert.equal(titleFromFileName("01 - El viaje.md"), "El viaje");
  assert.equal(titleFromFileName("2026.md"), "2026");
  const notes = [{ fileName: "01 - Inicio.md", text: chapterText }];
  const baseOptions = { title: "La colonia", authorName: "Mira", typographyConfiguration: null };
  assert.equal(compileBook(notes, { ...baseOptions, titleSource: "titulo" }).chapters[0].title, "El hormiguero");
  assert.equal(compileBook(notes, { ...baseOptions, titleSource: "archivo" }).chapters[0].title, "Inicio");
  assert.equal(compileBook(notes, { ...baseOptions, titleSource: "ninguno" }).chapters[0].title, null);
});

test("corrige la tipografía del libro sin tocar el código", () => {
  const configuration = createWriterModeConfiguration(DEFAULT_WRITER_MODE_OPTIONS, "es");
  const book = compileBook([{ fileName: "a.md", text: 'Dijo "hola"... -- y `"no"`.' }], {
    title: "",
    authorName: "",
    titleSource: "ninguno",
    typographyConfiguration: configuration,
  });
  const paragraph = book.chapters[0].blocks[0];
  assert.ok(paragraph.kind === "paragraph");
  assert.equal(plainTextOf(paragraph.textRuns), 'Dijo «hola»… — y "no".');
});

test("textos de la portada del manuscrito", () => {
  assert.equal(authorSurname("Agustín Rojas"), "Rojas");
  assert.equal(manuscriptHeader("Agustín Rojas", "La colonia"), "Rojas / La colonia / ");
  assert.equal(manuscriptHeader("", "La colonia"), "La colonia / ");
  assert.equal(roundedWordsForTitlePage(40), 100);
  assert.equal(roundedWordsForTitlePage(12_345), 12_300);
  assert.equal(roundedWordsForTitlePage(82_499), 82_000);
});

test("CRC-32 y ZIP: el contenido se recupera tal cual", async () => {
  assert.equal(computeCrc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  const zip = await createZip([{ name: "hola.txt", content: "hola hormiga ".repeat(50) }]);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(view.getUint32(0, true), 0x04034b50, "empieza con un encabezado local");
  const nameLength = view.getUint16(26, true);
  const compressedLength = view.getUint32(18, true);
  const contentStart = 30 + nameLength;
  const content = inflateRawSync(zip.subarray(contentStart, contentStart + compressedLength));
  assert.equal(content.toString(), "hola hormiga ".repeat(50));
});

test("el PDF y el Word salen bien armados, en los dos estilos", async () => {
  const book = compileBook(
    [
      { fileName: "01 - Inicio.md", text: chapterText },
      { fileName: "02 - Final.md", text: "Fin de la historia. ".repeat(300) },
    ],
    { title: "La colonia", authorName: "Agustín Rojas", titleSource: "titulo", typographyConfiguration: null },
  );
  for (const style of ["manuscrito", "libro"] as const) {
    const options = { style, pageSize: "a4" as const, language: "es" as const };
    const pdf = Buffer.from(await createPdf(book, options)).toString("latin1");
    assert.ok(pdf.startsWith("%PDF-1.4"), style);
    assert.ok(pdf.trimEnd().endsWith("%%EOF"), style);
    const pageCount = Number(/\/Count (\d+)/.exec(pdf)?.[1]);
    assert.ok(pageCount >= 3, `${style}: portada y al menos dos capítulos (${pageCount} páginas)`);
    const docx = Buffer.from(await createDocx(book, options));
    assert.equal(docx.readUInt32LE(0), 0x04034b50, `${style}: el .docx es un ZIP`);
    assert.ok(docx.includes("word/document.xml"), `${style}: el .docx tiene su documento`);
  }
});

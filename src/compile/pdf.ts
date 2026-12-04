// Exportación a PDF, escrita a mano y sin librerías. Usa las fuentes Times (y Courier para el
// código) que todo lector de PDF trae incluidas, así no hace falta incrustar fuentes: el PDF
// queda liviano y se ve igual en cualquier sistema. Este archivo hace la maquetación completa:
// mide cada palabra con las métricas de `metrics.ts`, corta las líneas, justifica (estilo
// libro), reparte en páginas evitando dejar la primera línea de un párrafo sola al pie, y dibuja
// la portada, los títulos de capítulo, el encabezado del manuscrito o el número de página.
//
// Límite conocido: estas fuentes solo cubren la codificación WinAnsi (alfabeto latino, con
// acentos, ñ, ¿ ¡ « » “ ” — …). Otros caracteres se reemplazan por uno parecido o por «?».

import { CHARACTER_WIDTHS_BY_FONT } from "./metrics.ts";
import type { ChapterBlock, Book, TextRun } from "./model.ts";
import {
  manuscriptHeader,
  bookPageSize,
  wordCountText,
  exportAddedTexts,
  type ExportOptions,
} from "./format.ts";
import { compressBytes, joinBytes } from "./zip.ts";

type PdfFont = "normal" | "cursiva" | "negrita" | "negritaCursiva" | "mono";

/** Nombre de cada fuente en el PDF y su identificador en las páginas. */
const PDF_FONTS: Record<PdfFont, { nombreEnElPdf: string; identificador: string }> = {
  normal: { nombreEnElPdf: "Times-Roman", identificador: "F1" },
  cursiva: { nombreEnElPdf: "Times-Italic", identificador: "F2" },
  negrita: { nombreEnElPdf: "Times-Bold", identificador: "F3" },
  negritaCursiva: { nombreEnElPdf: "Times-BoldItalic", identificador: "F4" },
  mono: { nombreEnElPdf: "Courier", identificador: "F5" },
};

/** Caracteres de WinAnsi entre 128 y 159 (los que no coinciden con Unicode). */
const SPECIAL_WINANSI_CODES: Record<string, number> = {
  "€": 128, "‚": 130, "ƒ": 131, "„": 132, "…": 133, "†": 134, "‡": 135, "ˆ": 136, "‰": 137, "Š": 138, "‹": 139,
  "Œ": 140, "Ž": 142, "‘": 145, "’": 146, "“": 147, "”": 148, "•": 149, "–": 150, "—": 151, "˜": 152, "™": 153,
  "š": 154, "›": 155, "œ": 156, "ž": 158, "Ÿ": 159,
};

/** Reemplazos para caracteres que WinAnsi no tiene. */
const NON_WINANSI_SUBSTITUTES: Record<string, string> = {
  "→": "->", "←": "<-", "⁂": "* * *", "≤": "<=", "≥": ">=", "≠": "!=", "−": "-", "‐": "-", "‑": "-",
  "′": "'", "″": '"', "\t": "    ", "\u2009": " ", "\u202f": " ", "\u200b": "",
};

/** Código WinAnsi del signo «?», para lo que no se puede representar. */
const QUESTION_MARK_CODE = 63;

/** Convierte texto a códigos WinAnsi (un byte por carácter). */
function winAnsiCodes(text: string): number[] {
  const codes: number[] = [];
  for (const caracter of text.normalize("NFC")) {
    const substitute = NON_WINANSI_SUBSTITUTES[caracter];
    if (substitute !== undefined) {
      for (const substituteCharacter of substitute) codes.push(substituteCharacter.charCodeAt(0));
      continue;
    }
    const codePoint = caracter.codePointAt(0)!;
    if ((codePoint >= 32 && codePoint <= 126) || (codePoint >= 160 && codePoint <= 255)) codes.push(codePoint);
    else codes.push(SPECIAL_WINANSI_CODES[caracter] ?? QUESTION_MARK_CODE);
  }
  return codes;
}

/** Ancho en puntos de unos códigos en una fuente y tamaño. */
function widthInPoints(codes: number[], font: PdfFont, fontSize: number): number {
  if (font === "mono") return (codes.length * 600 * fontSize) / 1000;
  const fontWidths = CHARACTER_WIDTHS_BY_FONT[font];
  let widthSum = 0;
  for (const codigo of codes) widthSum += fontWidths[codigo - 32] || 500;
  return (widthSum * fontSize) / 1000;
}

/** Cadena de texto de PDF: `(…)` con paréntesis y barras escapados y los bytes altos en octal. */
function toPdfString(codes: number[]): string {
  let pdfString = "(";
  for (const codigo of codes) {
    if (codigo === 40 || codigo === 41 || codigo === 92) pdfString += "\\" + String.fromCharCode(codigo);
    else if (codigo < 32 || codigo > 126) pdfString += "\\" + codigo.toString(8).padStart(3, "0");
    else pdfString += String.fromCharCode(codigo);
  }
  return pdfString + ")";
}

/** Número con dos decimales como máximo, como los escribe un PDF. */
const numeroDelPdf = (numero: number) => String(Math.round(numero * 100) / 100);

/** Fuente de un tramo según su estilo. */
const runFont = (textRun: TextRun): PdfFont =>
  textRun.esCodigo
    ? "mono"
    : textRun.enNegrita && textRun.enCursiva
      ? "negritaCursiva"
      : textRun.enNegrita
        ? "negrita"
        : textRun.enCursiva
          ? "cursiva"
          : "normal";

/** Un trozo de palabra con una misma fuente. */
interface WordChunk {
  codes: number[];
  font: PdfFont;
  width: number;
  isStrikethrough?: boolean;
}

/** Una palabra (puede mezclar estilos, como «*hola*,») y el ancho del espacio que la sigue. */
interface MeasuredWord {
  chunks: WordChunk[];
  width: number;
  followingSpaceWidth: number;
}

interface TextLine {
  words: MeasuredWord[];
  /** Ancho natural de la línea (palabras y espacios normales). */
  width: number;
}

/** Parte unos tramos en palabras medidas. */
function measuredWords(textRuns: TextRun[], fontSize: number, forcedFont?: PdfFont): MeasuredWord[] {
  const words: MeasuredWord[] = [];
  let currentWord: MeasuredWord | null = null;
  for (const textRun of textRuns) {
    const font = forcedFont ?? runFont(textRun);
    for (const piece of textRun.texto.split(/(\s+)/)) {
      if (!piece) continue;
      if (/^\s+$/.test(piece)) {
        if (currentWord) {
          currentWord.followingSpaceWidth = widthInPoints([32], font, fontSize);
          words.push(currentWord);
          currentWord = null;
        }
        continue;
      }
      const codes = winAnsiCodes(piece);
      const chunk = { codes: codes, font: font, width: widthInPoints(codes, font, fontSize), isStrikethrough: textRun.estaTachado };
      currentWord ??= { chunks: [], width: 0, followingSpaceWidth: 0 };
      currentWord.chunks.push(chunk);
      currentWord.width += chunk.width;
    }
  }
  if (currentWord) words.push(currentWord);
  return words;
}

/** Corta las palabras en líneas que quepan en `anchoDisponible` (la primera, menos la sangría). */
function breakIntoLines(palabras: MeasuredWord[], availableWidth: number, firstLineIndent: number): TextLine[] {
  const lines: TextLine[] = [];
  let lineWords: MeasuredWord[] = [];
  let lineWidth = 0;
  for (const word of palabras) {
    const widthForThisLine = availableWidth - (lines.length === 0 ? firstLineIndent : 0);
    const addedWidth = lineWords.length
      ? lineWords[lineWords.length - 1].followingSpaceWidth + word.width
      : word.width;
    if (lineWords.length && lineWidth + addedWidth > widthForThisLine) {
      lines.push({ words: lineWords, width: lineWidth });
      lineWords = [word];
      lineWidth = word.width;
    } else {
      lineWords.push(word);
      lineWidth += addedWidth;
    }
  }
  if (lineWords.length) lines.push({ words: lineWords, width: lineWidth });
  return lines;
}

/** Medidas de la página y del texto para cada estilo (en puntos). */
function pageLayout(options: ExportOptions) {
  const pageSize = bookPageSize(options);
  if (options.style === "manuscrito") {
    return {
      ...pageSize,
      margins: { superior: 72, inferior: 72, left: 72, right: 72 },
      fontSize: 12,
      lineSpacing: 24,
      firstLineIndentation: 36,
      justifyText: false,
      quoteIndent: 36,
      chapterTitleDrop: (pageSize.alto - 144) / 3,
      chapterTitleSize: 12,
      spaceAfterChapterTitle: 24,
      sceneBreakMark: "#",
      firstParagraphUnindented: false,
    };
  }
  return {
    ...pageSize,
    margins: { superior: 56, inferior: 60, left: 51, right: 51 },
    fontSize: 10.5,
    lineSpacing: 14.5,
    firstLineIndentation: 15,
    justifyText: true,
    quoteIndent: 20,
    chapterTitleDrop: 85,
    chapterTitleSize: 16,
    spaceAfterChapterTitle: 30,
    sceneBreakMark: "*   *   *",
    firstParagraphUnindented: true,
  };
}

type PageLayout = ReturnType<typeof pageLayout>;
type Alignment = "izquierda" | "centro" | "derecha" | "justificado";

/** Opciones para dibujar un párrafo. */
interface ParagraphOptions {
  fontSize: number;
  altoDeLinea: number;
  firstLineIndentation?: number;
  extraLeftMargin?: number;
  extraRightMargin?: number;
  alignment: Alignment;
  forcedFont?: PdfFont;
}

/** Lleva la cuenta de las páginas y de dónde va el texto mientras se maqueta. */
class Typesetter {
  /** Operaciones de dibujo de cada página. */
  operationsByPage: string[][] = [];
  /** Altura de la próxima línea, desde abajo de la página (así mide el PDF). */
  cursorY = 0;
  private layout: PageLayout;

  constructor(layout: PageLayout) {
    this.layout = layout;
  }

  get textWidth() {
    return this.layout.ancho - this.layout.margins.left - this.layout.margins.right;
  }

  /** Empieza una página nueva, con el cursor arriba del todo. */
  startNewPage() {
    this.operationsByPage.push([]);
    this.cursorY = this.layout.alto - this.layout.margins.superior;
  }

  /** Indica si caben `alto` puntos más en la página actual. */
  fits(alto: number) {
    return this.cursorY - alto >= this.layout.margins.inferior - 0.01;
  }

  /** Baja el cursor (un espacio en blanco); si no cabe, no pasa a la página siguiente. */
  leaveSpace(alto: number) {
    this.cursorY = Math.max(this.cursorY - alto, this.layout.margins.inferior);
  }

  /** Dibuja una línea con su alineación; `bordeIzquierdo` y `anchoDisponible` delimitan dónde va. */
  drawLine(
    linea: TextLine,
    leftEdge: number,
    availableWidth: number,
    alignment: Alignment,
    fontSize: number,
    altoDeLinea: number,
  ) {
    const operations = this.operationsByPage[this.operationsByPage.length - 1];
    const lineaBase = this.cursorY - fontSize;
    let horizontalPosition = leftEdge;
    let extraWordSpacing = 0;
    if (alignment === "centro") horizontalPosition += (availableWidth - linea.width) / 2;
    else if (alignment === "derecha") horizontalPosition += availableWidth - linea.width;
    else if (alignment === "justificado" && linea.words.length > 1) {
      extraWordSpacing = (availableWidth - linea.width) / (linea.words.length - 1);
      // Si la línea quedaría demasiado estirada (palabras muy largas), mejor no justificarla.
      if (extraWordSpacing > fontSize * 1.2) extraWordSpacing = 0;
    }
    const strikeLines: string[] = [];
    operations.push("BT");
    let currentFont = "";
    linea.words.forEach((word, wordPosition) => {
      for (const chunk of word.chunks) {
        const fontChange = `/${PDF_FONTS[chunk.font].identificador} ${numeroDelPdf(fontSize)} Tf`;
        if (fontChange !== currentFont) {
          operations.push(fontChange);
          currentFont = fontChange;
        }
        operations.push(`1 0 0 1 ${numeroDelPdf(horizontalPosition)} ${numeroDelPdf(lineaBase)} Tm ${toPdfString(chunk.codes)} Tj`);
        if (chunk.isStrikethrough) {
          const strikeY = numeroDelPdf(lineaBase + fontSize * 0.28);
          strikeLines.push(
            `${numeroDelPdf(horizontalPosition)} ${strikeY} m ${numeroDelPdf(horizontalPosition + chunk.width)} ${strikeY} l S`,
          );
        }
        horizontalPosition += chunk.width;
      }
      if (wordPosition < linea.words.length - 1) {
        horizontalPosition += word.followingSpaceWidth + extraWordSpacing;
      }
    });
    operations.push("ET");
    if (strikeLines.length) operations.push(`${numeroDelPdf(fontSize / 20)} w`, ...strikeLines);
    this.cursorY -= altoDeLinea;
  }

  /**
   * Dibuja un párrafo. Evita que su primera línea quede sola al pie de una página y que su
   * última quede sola arriba de la siguiente, cuando se puede.
   */
  drawParagraph(textRuns: TextRun[], options: ParagraphOptions) {
    const words = measuredWords(textRuns, options.fontSize, options.forcedFont);
    if (!words.length) return;
    const leftEdge = this.layout.margins.left + (options.extraLeftMargin ?? 0);
    const availableWidth = this.textWidth - (options.extraLeftMargin ?? 0) - (options.extraRightMargin ?? 0);
    const indent = options.firstLineIndentation ?? 0;
    const lines = breakIntoLines(words, availableWidth, indent);
    const alto = options.altoDeLinea;
    if (!this.fits(alto) || (lines.length > 1 && !this.fits(2 * alto))) this.startNewPage();
    lines.forEach((linea, linePosition) => {
      const remainingLines = lines.length - linePosition;
      if (!this.fits(alto) || (remainingLines === 2 && linePosition >= 2 && !this.fits(2 * alto))) this.startNewPage();
      const thisLineIndent = linePosition === 0 ? indent : 0;
      const esLaUltimaLinea = linePosition === lines.length - 1;
      const alignment = options.alignment === "justificado" && esLaUltimaLinea ? "izquierda" : options.alignment;
      this.drawLine(linea, leftEdge + thisLineIndent, availableWidth - thisLineIndent, alignment, options.fontSize, alto);
    });
  }
}

/** Dibuja los bloques de un capítulo. */
function drawChapterBlocks(typesetter: Typesetter, blocks: ChapterBlock[], layout: PageLayout) {
  let isSectionStart = true;
  const normalTextOptions = { fontSize: layout.fontSize, altoDeLinea: layout.lineSpacing };
  for (const block of blocks) {
    if (block.tipo === "parrafo") {
      const isUnindented = block.sinSangria || block.esCita || (isSectionStart && layout.firstParagraphUnindented);
      typesetter.drawParagraph(block.tramos, {
        ...normalTextOptions,
        firstLineIndentation: isUnindented ? 0 : layout.firstLineIndentation,
        extraLeftMargin: block.esCita ? layout.quoteIndent : 0,
        extraRightMargin: block.esCita ? layout.quoteIndent : 0,
        alignment: layout.justifyText ? "justificado" : "izquierda",
      });
      isSectionStart = false;
    } else if (block.tipo === "titulo") {
      // Un título dentro del capítulo no queda solo al pie: necesita lugar para unas líneas más.
      if (!typesetter.fits(layout.lineSpacing * 3)) typesetter.startNewPage();
      else typesetter.leaveSpace(layout.lineSpacing * 0.5);
      const titleFont: PdfFont = block.nivel <= 2 ? "negrita" : "negritaCursiva";
      const titleRuns = block.tramos.map((textRun) => ({
        ...textRun,
        enNegrita: true,
        enCursiva: titleFont === "negritaCursiva" || textRun.enCursiva,
      }));
      typesetter.drawParagraph(titleRuns, { ...normalTextOptions, alignment: "izquierda" });
      isSectionStart = true;
    } else if (block.tipo === "escena") {
      if (!typesetter.fits(layout.lineSpacing * 3)) typesetter.startNewPage();
      else if (layout.justifyText) typesetter.leaveSpace(layout.lineSpacing * 0.5);
      typesetter.drawParagraph([{ texto: layout.sceneBreakMark }], { ...normalTextOptions, alignment: "centro" });
      if (layout.justifyText) typesetter.leaveSpace(layout.lineSpacing * 0.5);
      isSectionStart = true;
    } else {
      const codeSize = layout.fontSize - 2;
      for (const codeLine of block.lineas) {
        typesetter.drawParagraph([{ texto: codeLine || " ", esCodigo: true }], {
          fontSize: codeSize,
          altoDeLinea: codeSize * 1.25,
          alignment: "izquierda",
          forcedFont: "mono",
        });
      }
      isSectionStart = false;
    }
  }
}

/** Texto para el diccionario de información del PDF: ASCII tal cual, o UTF-16 si tiene acentos. */
function pdfInfoText(text: string): string {
  if (/^[\x20-\x7e]*$/.test(text)) return "(" + text.replace(/[()\\]/g, "\\$&") + ")";
  let hexadecimal = "<FEFF";
  for (let i = 0; i < text.length; i++) hexadecimal += text.charCodeAt(i).toString(16).padStart(4, "0").toUpperCase();
  return hexadecimal + ">";
}

/** Genera el PDF del libro. */
export async function createPdf(book: Book, options: ExportOptions): Promise<Uint8Array> {
  const layout = pageLayout(options);
  const exportTexts = exportAddedTexts(options.language);
  const typesetter = new Typesetter(layout);
  const normalTextOptions = { fontSize: layout.fontSize, altoDeLinea: layout.lineSpacing };

  // Portada.
  typesetter.startNewPage();
  if (options.style === "manuscrito") {
    // Autor arriba a la izquierda y el conteo de palabras a la derecha, en la misma línea.
    const wordCountLabel = wordCountText(book.wordCount, exportTexts);
    const firstLineHeight = typesetter.cursorY;
    if (book.authorName) {
      typesetter.drawParagraph([{ texto: book.authorName }], { ...normalTextOptions, alignment: "izquierda" });
    }
    typesetter.cursorY = firstLineHeight;
    typesetter.drawParagraph([{ texto: wordCountLabel }], { ...normalTextOptions, alignment: "derecha" });
    typesetter.cursorY = layout.alto / 2 + layout.lineSpacing;
    typesetter.drawParagraph([{ texto: book.title }], { ...normalTextOptions, alignment: "centro" });
    if (book.authorName) {
      typesetter.drawParagraph([{ texto: `${exportTexts.beforeAuthor} ${book.authorName}` }], {
        ...normalTextOptions,
        alignment: "centro",
      });
    }
  } else {
    typesetter.leaveSpace((layout.alto - layout.margins.superior - layout.margins.inferior) / 3);
    typesetter.drawParagraph([{ texto: book.title }], { fontSize: 22, altoDeLinea: 28, alignment: "centro" });
    typesetter.leaveSpace(14);
    if (book.authorName) {
      typesetter.drawParagraph([{ texto: book.authorName }], { fontSize: 13, altoDeLinea: 18, alignment: "centro" });
    }
  }

  // Capítulos, cada uno en página nueva y con el título a un tercio de la página (manuscrito)
  // o un poco más abajo del margen (libro).
  for (const chapter of book.chapters) {
    if (!chapter.title && !chapter.blocks.length) continue;
    typesetter.startNewPage();
    if (chapter.title) {
      typesetter.leaveSpace(layout.chapterTitleDrop);
      typesetter.drawParagraph([{ texto: chapter.title }], {
        fontSize: layout.chapterTitleSize,
        altoDeLinea: Math.max(layout.lineSpacing, layout.chapterTitleSize * 1.3),
        alignment: "centro",
      });
      typesetter.leaveSpace(layout.spaceAfterChapterTitle);
    }
    drawChapterBlocks(typesetter, chapter.blocks, layout);
  }
  if (options.style === "manuscrito") {
    if (!typesetter.fits(layout.lineSpacing * 2)) typesetter.startNewPage();
    else typesetter.leaveSpace(layout.lineSpacing);
    typesetter.drawParagraph([{ texto: exportTexts.alFinal }], { ...normalTextOptions, alignment: "centro" });
  }

  // Encabezado (manuscrito) o número de página al pie (libro), en todas menos la portada.
  const header = manuscriptHeader(book.authorName, book.title);
  typesetter.operationsByPage.forEach((operations, pagePosition) => {
    if (pagePosition === 0) return;
    const numeroDePagina = String(pagePosition + 1);
    if (options.style === "manuscrito") {
      const codes = winAnsiCodes(header + numeroDePagina);
      const horizontalPosition = layout.ancho - layout.margins.right - widthInPoints(codes, "normal", 12);
      operations.push(
        `BT /F1 12 Tf 1 0 0 1 ${numeroDelPdf(horizontalPosition)} ${numeroDelPdf(layout.alto - 36 - 12)} Tm ${toPdfString(codes)} Tj ET`,
      );
    } else {
      const codes = winAnsiCodes(numeroDePagina);
      const horizontalPosition = (layout.ancho - widthInPoints(codes, "normal", 9)) / 2;
      operations.push(`BT /F1 9 Tf 1 0 0 1 ${numeroDelPdf(horizontalPosition)} 32 Tm ${toPdfString(codes)} Tj ET`);
    }
  });

  // Armado del archivo: catálogo (1), árbol de páginas (2), fuentes (3–7), información (8) y,
  // por cada página, su objeto y su contenido.
  const utf8Encoder = new TextEncoder();
  const fonts = Object.values(PDF_FONTS);
  const firstPageObjectNumber = 3 + fonts.length + 1;
  const objects: (string | Uint8Array)[] = [];
  const languageCode = options.language === "es" ? "es-ES" : "en-US";
  const pages = typesetter.operationsByPage;
  objects.push(`<< /Type /Catalog /Pages 2 0 R /Lang (${languageCode}) >>`);
  objects.push(
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, position) => `${firstPageObjectNumber + position * 2} 0 R`).join(" ")}] >>`,
  );
  for (const font of fonts) {
    const encoding = font.nombreEnElPdf === "Courier" ? "" : " /Encoding /WinAnsiEncoding";
    objects.push(`<< /Type /Font /Subtype /Type1 /BaseFont /${font.nombreEnElPdf}${encoding} >>`);
  }
  objects.push(
    `<< /Title ${pdfInfoText(book.title)} /Author ${pdfInfoText(book.authorName)} /Creator (Ant) /Producer (Ant) >>`,
  );
  const pageResources = `<< /Font << ${fonts.map((font, position) => `/${font.identificador} ${3 + position} 0 R`).join(" ")} >> >>`;
  for (let posicion = 0; posicion < pages.length; posicion++) {
    const content = utf8Encoder.encode(pages[posicion].join("\n"));
    const compressedContent = await compressBytes(content, "deflate");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${numeroDelPdf(layout.ancho)} ${numeroDelPdf(layout.alto)}] /Resources ${pageResources} /Contents ${firstPageObjectNumber + posicion * 2 + 1} 0 R >>`,
    );
    const contentBytes = compressedContent ?? content;
    objects.push(
      joinBytes([
        utf8Encoder.encode(`<< /Length ${contentBytes.length}${compressedContent ? " /Filter /FlateDecode" : ""} >>\nstream\n`),
        contentBytes,
        utf8Encoder.encode("\nendstream"),
      ]),
    );
  }

  const fileChunks: Uint8Array[] = [utf8Encoder.encode("%PDF-1.4\n"), new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])];
  let fileOffset = fileChunks[0].length + fileChunks[1].length;
  const objectOffsets: number[] = [];
  objects.forEach((object, position) => {
    objectOffsets.push(fileOffset);
    const body = typeof object === "string" ? utf8Encoder.encode(object) : object;
    const fullObject = joinBytes([utf8Encoder.encode(`${position + 1} 0 obj\n`), body, utf8Encoder.encode("\nendobj\n")]);
    fileChunks.push(fullObject);
    fileOffset += fullObject.length;
  });
  const crossReferenceTable =
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    objectOffsets.map((position) => `${String(position).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${3 + fonts.length} 0 R >>\nstartxref\n${fileOffset}\n%%EOF\n`;
  fileChunks.push(utf8Encoder.encode(crossReferenceTable));
  return joinBytes(fileChunks);
}

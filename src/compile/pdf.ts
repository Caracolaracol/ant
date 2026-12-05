// Export to PDF, written by hand and without libraries. It uses the Times fonts (and Courier for
// code) that every PDF reader includes, so no fonts need embedding: the PDF stays light and looks
// the same on any system. This file does the whole layout: it measures each word with the
// metrics in `metrics.ts`, breaks lines, justifies (book style), splits into pages avoiding a
// paragraph's first line alone at the bottom, and draws the cover, the chapter titles, the
// manuscript header or the page number.
//
// Known limit: these fonts only cover the WinAnsi encoding (Latin alphabet, with accents, ñ,
// ¿ ¡ « » “ ” — …). Other characters are replaced by a similar one or by «?».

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

type PdfFont = "regular" | "italic" | "bold" | "boldItalic" | "mono";

/** Each font's name in the PDF and its identifier in the pages. */
const PDF_FONTS: Record<PdfFont, { pdfName: string; identificador: string }> = {
  regular: { pdfName: "Times-Roman", identificador: "F1" },
  italic: { pdfName: "Times-Italic", identificador: "F2" },
  bold: { pdfName: "Times-Bold", identificador: "F3" },
  boldItalic: { pdfName: "Times-BoldItalic", identificador: "F4" },
  mono: { pdfName: "Courier", identificador: "F5" },
};

/** WinAnsi characters between 128 and 159 (the ones that don't match Unicode). */
const SPECIAL_WINANSI_CODES: Record<string, number> = {
  "€": 128, "‚": 130, "ƒ": 131, "„": 132, "…": 133, "†": 134, "‡": 135, "ˆ": 136, "‰": 137, "Š": 138, "‹": 139,
  "Œ": 140, "Ž": 142, "‘": 145, "’": 146, "“": 147, "”": 148, "•": 149, "–": 150, "—": 151, "˜": 152, "™": 153,
  "š": 154, "›": 155, "œ": 156, "ž": 158, "Ÿ": 159,
};

/** Replacements for characters WinAnsi doesn't have. */
const NON_WINANSI_SUBSTITUTES: Record<string, string> = {
  "→": "->", "←": "<-", "⁂": "* * *", "≤": "<=", "≥": ">=", "≠": "!=", "−": "-", "‐": "-", "‑": "-",
  "′": "'", "″": '"', "\t": "    ", "\u2009": " ", "\u202f": " ", "\u200b": "",
};

/** WinAnsi code of the «?» sign, for what can't be represented. */
const QUESTION_MARK_CODE = 63;

/** Converts text to WinAnsi codes (one byte per character). */
function winAnsiCodes(text: string): number[] {
  const codes: number[] = [];
  for (const character of text.normalize("NFC")) {
    const substitute = NON_WINANSI_SUBSTITUTES[character];
    if (substitute !== undefined) {
      for (const substituteCharacter of substitute) codes.push(substituteCharacter.charCodeAt(0));
      continue;
    }
    const codePoint = character.codePointAt(0)!;
    if ((codePoint >= 32 && codePoint <= 126) || (codePoint >= 160 && codePoint <= 255)) codes.push(codePoint);
    else codes.push(SPECIAL_WINANSI_CODES[character] ?? QUESTION_MARK_CODE);
  }
  return codes;
}

/** Width in points of some codes in a font and size. */
function widthInPoints(codes: number[], font: PdfFont, fontSize: number): number {
  if (font === "mono") return (codes.length * 600 * fontSize) / 1000;
  const fontWidths = CHARACTER_WIDTHS_BY_FONT[font];
  let widthSum = 0;
  for (const code of codes) widthSum += fontWidths[code - 32] || 500;
  return (widthSum * fontSize) / 1000;
}

/** PDF text string: `(…)` with escaped parentheses and backslashes and high bytes in octal. */
function toPdfString(codes: number[]): string {
  let pdfString = "(";
  for (const code of codes) {
    if (code === 40 || code === 41 || code === 92) pdfString += "\\" + String.fromCharCode(code);
    else if (code < 32 || code > 126) pdfString += "\\" + code.toString(8).padStart(3, "0");
    else pdfString += String.fromCharCode(code);
  }
  return pdfString + ")";
}

/** A number with at most two decimals, as a PDF writes them. */
const pdfNumber = (value: number) => String(Math.round(value * 100) / 100);

/** Font of a run according to its style. */
const runFont = (textRun: TextRun): PdfFont =>
  textRun.isCode
    ? "mono"
    : textRun.bold && textRun.italic
      ? "boldItalic"
      : textRun.bold
        ? "bold"
        : textRun.italic
          ? "italic"
          : "regular";

/** A piece of a word with a single font. */
interface WordChunk {
  codes: number[];
  font: PdfFont;
  width: number;
  isStrikethrough?: boolean;
}

/** A word (it may mix styles, like «*hola*,») and the width of the space after it. */
interface MeasuredWord {
  chunks: WordChunk[];
  width: number;
  followingSpaceWidth: number;
}

interface TextLine {
  words: MeasuredWord[];
  /** Natural width of the line (words and normal spaces). */
  width: number;
}

/** Splits some runs into measured words. */
function measuredWords(textRuns: TextRun[], fontSize: number, forcedFont?: PdfFont): MeasuredWord[] {
  const words: MeasuredWord[] = [];
  let currentWord: MeasuredWord | null = null;
  for (const textRun of textRuns) {
    const font = forcedFont ?? runFont(textRun);
    for (const piece of textRun.text.split(/(\s+)/)) {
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
      const chunk = { codes, font, width: widthInPoints(codes, font, fontSize), isStrikethrough: textRun.strikethrough };
      currentWord ??= { chunks: [], width: 0, followingSpaceWidth: 0 };
      currentWord.chunks.push(chunk);
      currentWord.width += chunk.width;
    }
  }
  if (currentWord) words.push(currentWord);
  return words;
}

/** Breaks the words into lines that fit in `availableWidth` (the first, minus the indent). */
function breakIntoLines(words: MeasuredWord[], availableWidth: number, firstLineIndent: number): TextLine[] {
  const lines: TextLine[] = [];
  let lineWords: MeasuredWord[] = [];
  let lineWidth = 0;
  for (const word of words) {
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

/** Page and text measures for each style (in points). */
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
type Alignment = "left" | "center" | "right" | "justified";

/** Options to draw a paragraph. */
interface ParagraphOptions {
  fontSize: number;
  lineHeight: number;
  firstLineIndentation?: number;
  extraLeftMargin?: number;
  extraRightMargin?: number;
  alignment: Alignment;
  forcedFont?: PdfFont;
}

/** Keeps count of the pages and where the text goes while laying out. */
class Typesetter {
  /** Drawing operations of each page. */
  operationsByPage: string[][] = [];
  /** Height of the next line, from the bottom of the page (that's how PDF measures). */
  cursorY = 0;
  private layout: PageLayout;

  constructor(layout: PageLayout) {
    this.layout = layout;
  }

  get textWidth() {
    return this.layout.ancho - this.layout.margins.left - this.layout.margins.right;
  }

  /** Starts a new page, with the cursor at the very top. */
  startNewPage() {
    this.operationsByPage.push([]);
    this.cursorY = this.layout.alto - this.layout.margins.superior;
  }

  /** Whether `height` more points fit on the current page. */
  fits(height: number) {
    return this.cursorY - height >= this.layout.margins.inferior - 0.01;
  }

  /** Moves the cursor down (a blank space); if it doesn't fit, it doesn't go to the next page. */
  leaveSpace(height: number) {
    this.cursorY = Math.max(this.cursorY - height, this.layout.margins.inferior);
  }

  /** Draws a line with its alignment; `leftEdge` and `availableWidth` bound where it goes. */
  drawLine(
    line: TextLine,
    leftEdge: number,
    availableWidth: number,
    alignment: Alignment,
    fontSize: number,
    lineHeight: number,
  ) {
    const operations = this.operationsByPage[this.operationsByPage.length - 1];
    const baseline = this.cursorY - fontSize;
    let horizontalPosition = leftEdge;
    let extraWordSpacing = 0;
    if (alignment === "center") horizontalPosition += (availableWidth - line.width) / 2;
    else if (alignment === "right") horizontalPosition += availableWidth - line.width;
    else if (alignment === "justified" && line.words.length > 1) {
      extraWordSpacing = (availableWidth - line.width) / (line.words.length - 1);
      // If the line would be stretched too much (very long words), better not justify it.
      if (extraWordSpacing > fontSize * 1.2) extraWordSpacing = 0;
    }
    const strikeLines: string[] = [];
    operations.push("BT");
    let currentFont = "";
    line.words.forEach((word, wordPosition) => {
      for (const chunk of word.chunks) {
        const fontChange = `/${PDF_FONTS[chunk.font].identificador} ${pdfNumber(fontSize)} Tf`;
        if (fontChange !== currentFont) {
          operations.push(fontChange);
          currentFont = fontChange;
        }
        operations.push(`1 0 0 1 ${pdfNumber(horizontalPosition)} ${pdfNumber(baseline)} Tm ${toPdfString(chunk.codes)} Tj`);
        if (chunk.isStrikethrough) {
          const strikeY = pdfNumber(baseline + fontSize * 0.28);
          strikeLines.push(
            `${pdfNumber(horizontalPosition)} ${strikeY} m ${pdfNumber(horizontalPosition + chunk.width)} ${strikeY} l S`,
          );
        }
        horizontalPosition += chunk.width;
      }
      if (wordPosition < line.words.length - 1) {
        horizontalPosition += word.followingSpaceWidth + extraWordSpacing;
      }
    });
    operations.push("ET");
    if (strikeLines.length) operations.push(`${pdfNumber(fontSize / 20)} w`, ...strikeLines);
    this.cursorY -= lineHeight;
  }

  /**
   * Draws a paragraph. Avoids its first line being alone at the bottom of a page and its last
   * alone at the top of the next, when possible.
   */
  drawParagraph(textRuns: TextRun[], options: ParagraphOptions) {
    const words = measuredWords(textRuns, options.fontSize, options.forcedFont);
    if (!words.length) return;
    const leftEdge = this.layout.margins.left + (options.extraLeftMargin ?? 0);
    const availableWidth = this.textWidth - (options.extraLeftMargin ?? 0) - (options.extraRightMargin ?? 0);
    const indent = options.firstLineIndentation ?? 0;
    const lines = breakIntoLines(words, availableWidth, indent);
    const height = options.lineHeight;
    if (!this.fits(height) || (lines.length > 1 && !this.fits(2 * height))) this.startNewPage();
    lines.forEach((line, linePosition) => {
      const remainingLines = lines.length - linePosition;
      if (!this.fits(height) || (remainingLines === 2 && linePosition >= 2 && !this.fits(2 * height))) this.startNewPage();
      const thisLineIndent = linePosition === 0 ? indent : 0;
      const isLastLine = linePosition === lines.length - 1;
      const alignment = options.alignment === "justified" && isLastLine ? "left" : options.alignment;
      this.drawLine(line, leftEdge + thisLineIndent, availableWidth - thisLineIndent, alignment, options.fontSize, height);
    });
  }
}

/** Draws a chapter's blocks. */
function drawChapterBlocks(typesetter: Typesetter, blocks: ChapterBlock[], layout: PageLayout) {
  let isSectionStart = true;
  const normalTextOptions = { fontSize: layout.fontSize, lineHeight: layout.lineSpacing };
  for (const block of blocks) {
    if (block.kind === "paragraph") {
      const isUnindented = block.noIndent || block.isQuote || (isSectionStart && layout.firstParagraphUnindented);
      typesetter.drawParagraph(block.textRuns, {
        ...normalTextOptions,
        firstLineIndentation: isUnindented ? 0 : layout.firstLineIndentation,
        extraLeftMargin: block.isQuote ? layout.quoteIndent : 0,
        extraRightMargin: block.isQuote ? layout.quoteIndent : 0,
        alignment: layout.justifyText ? "justified" : "left",
      });
      isSectionStart = false;
    } else if (block.kind === "heading") {
      // A heading inside the chapter isn't left alone at the bottom: it needs room for a few more lines.
      if (!typesetter.fits(layout.lineSpacing * 3)) typesetter.startNewPage();
      else typesetter.leaveSpace(layout.lineSpacing * 0.5);
      const titleFont: PdfFont = block.level <= 2 ? "bold" : "boldItalic";
      const titleRuns = block.textRuns.map((textRun) => ({
        ...textRun,
        bold: true,
        italic: titleFont === "boldItalic" || textRun.italic,
      }));
      typesetter.drawParagraph(titleRuns, { ...normalTextOptions, alignment: "left" });
      isSectionStart = true;
    } else if (block.kind === "sceneBreak") {
      if (!typesetter.fits(layout.lineSpacing * 3)) typesetter.startNewPage();
      else if (layout.justifyText) typesetter.leaveSpace(layout.lineSpacing * 0.5);
      typesetter.drawParagraph([{ text: layout.sceneBreakMark }], { ...normalTextOptions, alignment: "center" });
      if (layout.justifyText) typesetter.leaveSpace(layout.lineSpacing * 0.5);
      isSectionStart = true;
    } else {
      const codeSize = layout.fontSize - 2;
      for (const codeLine of block.lines) {
        typesetter.drawParagraph([{ text: codeLine || " ", isCode: true }], {
          fontSize: codeSize,
          lineHeight: codeSize * 1.25,
          alignment: "left",
          forcedFont: "mono",
        });
      }
      isSectionStart = false;
    }
  }
}

/** Text for the PDF's information dictionary: ASCII as is, or UTF-16 if it has accents. */
function pdfInfoText(text: string): string {
  if (/^[\x20-\x7e]*$/.test(text)) return "(" + text.replace(/[()\\]/g, "\\$&") + ")";
  let hexadecimal = "<FEFF";
  for (let i = 0; i < text.length; i++) hexadecimal += text.charCodeAt(i).toString(16).padStart(4, "0").toUpperCase();
  return hexadecimal + ">";
}

/** Generates the book's PDF. */
export async function createPdf(book: Book, options: ExportOptions): Promise<Uint8Array> {
  const layout = pageLayout(options);
  const exportTexts = exportAddedTexts(options.language);
  const typesetter = new Typesetter(layout);
  const normalTextOptions = { fontSize: layout.fontSize, lineHeight: layout.lineSpacing };

  // Cover.
  typesetter.startNewPage();
  if (options.style === "manuscrito") {
    // Author at the top left and the word count on the right, on the same line.
    const wordCountLabel = wordCountText(book.wordCount, exportTexts);
    const firstLineHeight = typesetter.cursorY;
    if (book.authorName) {
      typesetter.drawParagraph([{ text: book.authorName }], { ...normalTextOptions, alignment: "left" });
    }
    typesetter.cursorY = firstLineHeight;
    typesetter.drawParagraph([{ text: wordCountLabel }], { ...normalTextOptions, alignment: "right" });
    typesetter.cursorY = layout.alto / 2 + layout.lineSpacing;
    typesetter.drawParagraph([{ text: book.title }], { ...normalTextOptions, alignment: "center" });
    if (book.authorName) {
      typesetter.drawParagraph([{ text: `${exportTexts.beforeAuthor} ${book.authorName}` }], {
        ...normalTextOptions,
        alignment: "center",
      });
    }
  } else {
    typesetter.leaveSpace((layout.alto - layout.margins.superior - layout.margins.inferior) / 3);
    typesetter.drawParagraph([{ text: book.title }], { fontSize: 22, lineHeight: 28, alignment: "center" });
    typesetter.leaveSpace(14);
    if (book.authorName) {
      typesetter.drawParagraph([{ text: book.authorName }], { fontSize: 13, lineHeight: 18, alignment: "center" });
    }
  }

  // Chapters, each on a new page and with the title at a third of the page (manuscript)
  // or a bit below the margin (book).
  for (const chapter of book.chapters) {
    if (!chapter.title && !chapter.blocks.length) continue;
    typesetter.startNewPage();
    if (chapter.title) {
      typesetter.leaveSpace(layout.chapterTitleDrop);
      typesetter.drawParagraph([{ text: chapter.title }], {
        fontSize: layout.chapterTitleSize,
        lineHeight: Math.max(layout.lineSpacing, layout.chapterTitleSize * 1.3),
        alignment: "center",
      });
      typesetter.leaveSpace(layout.spaceAfterChapterTitle);
    }
    drawChapterBlocks(typesetter, chapter.blocks, layout);
  }
  if (options.style === "manuscrito") {
    if (!typesetter.fits(layout.lineSpacing * 2)) typesetter.startNewPage();
    else typesetter.leaveSpace(layout.lineSpacing);
    typesetter.drawParagraph([{ text: exportTexts.atEnd }], { ...normalTextOptions, alignment: "center" });
  }

  // Header (manuscript) or page number at the bottom (book), on all but the cover.
  const header = manuscriptHeader(book.authorName, book.title);
  typesetter.operationsByPage.forEach((operations, pagePosition) => {
    if (pagePosition === 0) return;
    const pageNumber = String(pagePosition + 1);
    if (options.style === "manuscrito") {
      const codes = winAnsiCodes(header + pageNumber);
      const horizontalPosition = layout.ancho - layout.margins.right - widthInPoints(codes, "regular", 12);
      operations.push(
        `BT /F1 12 Tf 1 0 0 1 ${pdfNumber(horizontalPosition)} ${pdfNumber(layout.alto - 36 - 12)} Tm ${toPdfString(codes)} Tj ET`,
      );
    } else {
      const codes = winAnsiCodes(pageNumber);
      const horizontalPosition = (layout.ancho - widthInPoints(codes, "regular", 9)) / 2;
      operations.push(`BT /F1 9 Tf 1 0 0 1 ${pdfNumber(horizontalPosition)} 32 Tm ${toPdfString(codes)} Tj ET`);
    }
  });

  // Building the file: catalog (1), page tree (2), fonts (3–7), information (8) and, for each
  // page, its object and its content.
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
    const encoding = font.pdfName === "Courier" ? "" : " /Encoding /WinAnsiEncoding";
    objects.push(`<< /Type /Font /Subtype /Type1 /BaseFont /${font.pdfName}${encoding} >>`);
  }
  objects.push(
    `<< /Title ${pdfInfoText(book.title)} /Author ${pdfInfoText(book.authorName)} /Creator (Ant) /Producer (Ant) >>`,
  );
  const pageResources = `<< /Font << ${fonts.map((font, position) => `/${font.identificador} ${3 + position} 0 R`).join(" ")} >> >>`;
  for (let position = 0; position < pages.length; position++) {
    const content = utf8Encoder.encode(pages[position].join("\n"));
    const compressedContent = await compressBytes(content, "deflate");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pdfNumber(layout.ancho)} ${pdfNumber(layout.alto)}] /Resources ${pageResources} /Contents ${firstPageObjectNumber + position * 2 + 1} 0 R >>`,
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

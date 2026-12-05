// Export to Word (.docx). Writes WordprocessingML's XML (Word's format) by hand and packs it with
// `zip.ts`, without libraries. It uses Word's named styles («Title», «Heading 1», «Heading 2»…),
// so the book stays comfortable to edit: Word's navigation pane shows the chapters and changing a
// style changes the whole book.
//
// Measures in «twips» (1/20 of a point) and font sizes in half points, as Word expects them.

import type { ChapterBlock, Book, TextRun } from "./model.ts";
import {
  manuscriptHeader,
  bookPageSize,
  wordCountText,
  exportAddedTexts,
  type ExportOptions,
} from "./format.ts";
import { createZip } from "./zip.ts";

/** Measures of each book style, in Word units. */
interface StyleMeasures {
  fontName: string;
  /** Font size in half points. */
  fontSize: number;
  /** Line spacing: 240 = single, 480 = double. */
  lineSpacing: number;
  firstLineIndentation: number;
  justifyText: boolean;
  margins: { superior: number; inferior: number; left: number; right: number };
  /** Space before each chapter's title (to lower it on the page). */
  spaceBeforeChapter: number;
  spaceAfterChapter: number;
  chapterTitleSize: number;
  bookTitleSize: number;
  sceneBreakMark: string;
  /** The first paragraph of each chapter or scene goes without indent (a printed-book custom). */
  firstParagraphUnindented: boolean;
}

/** Measures of the standard manuscript and of the book. */
function styleMeasures(options: ExportOptions): StyleMeasures {
  if (options.style === "manuscrito") {
    return {
      fontName: "Times New Roman",
      fontSize: 24,
      lineSpacing: 480,
      firstLineIndentation: 720,
      justifyText: false,
      margins: { superior: 1440, inferior: 1440, left: 1440, right: 1440 },
      spaceBeforeChapter: 3600,
      spaceAfterChapter: 480,
      chapterTitleSize: 24,
      bookTitleSize: 24,
      sceneBreakMark: "#",
      firstParagraphUnindented: false,
    };
  }
  return {
    fontName: "Georgia",
    fontSize: 21,
    lineSpacing: 300,
    firstLineIndentation: 340,
    justifyText: true,
    margins: { superior: 1134, inferior: 1134, left: 1020, right: 1020 },
    spaceBeforeChapter: 1700,
    spaceAfterChapter: 700,
    chapterTitleSize: 32,
    bookTitleSize: 44,
    sceneBreakMark: "*   *   *",
    firstParagraphUnindented: true,
  };
}

/** Escapes text for XML and removes the control characters XML doesn't allow. */
const escapeXml = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** A run of text as a Word «run», with its italic, bold, strikethrough or code font. */
function runAsWordRun(textRun: TextRun): string {
  const runProperties =
    (textRun.isCode ? '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>' : "") +
    (textRun.bold ? "<w:b/>" : "") +
    (textRun.italic ? "<w:i/>" : "") +
    (textRun.strikethrough ? "<w:strike/>" : "");
  return `<w:r>${runProperties ? `<w:rPr>${runProperties}</w:rPr>` : ""}<w:t xml:space="preserve">${escapeXml(textRun.text)}</w:t></w:r>`;
}

/** A paragraph with a style and, if needed, a page break before. */
function wordParagraph(styleName: string, content: string, withPageBreakBefore = false, extraProperties = ""): string {
  return `<w:p><w:pPr><w:pStyle w:val="${styleName}"/>${withPageBreakBefore ? "<w:pageBreakBefore/>" : ""}${extraProperties}</w:pPr>${content}</w:p>`;
}

/** A chapter's blocks as Word paragraphs. */
function blocksAsWordParagraphs(blocks: ChapterBlock[], measures: StyleMeasures, pageBreakOnFirst: boolean): string {
  let paragraphs = "";
  let hasPageBreak = pageBreakOnFirst;
  // After a heading or a scene break, the next paragraph may go without indent.
  let isSectionStart = true;
  for (const block of blocks) {
    if (block.kind === "paragraph") {
      const styleName = block.isQuote
        ? "Cita"
        : block.noIndent || (isSectionStart && measures.firstParagraphUnindented)
          ? "SinSangria"
          : "Normal";
      paragraphs += wordParagraph(styleName, block.textRuns.map(runAsWordRun).join(""), hasPageBreak);
      isSectionStart = false;
    } else if (block.kind === "heading") {
      paragraphs += wordParagraph(block.level <= 2 ? "Heading2" : "Heading3", block.textRuns.map(runAsWordRun).join(""), hasPageBreak);
      isSectionStart = true;
    } else if (block.kind === "sceneBreak") {
      paragraphs += wordParagraph("Escena", runAsWordRun({ text: measures.sceneBreakMark }), hasPageBreak);
      isSectionStart = true;
    } else {
      for (const codeLine of block.lines) {
        paragraphs += wordParagraph("Codigo", runAsWordRun({ text: codeLine || " " }), hasPageBreak);
      }
      isSectionStart = false;
    }
    hasPageBreak = false;
  }
  return paragraphs;
}

/** The document's style sheet. */
function stylesheet(measures: StyleMeasures, languageCode: string): string {
  const font = measures.fontName;
  const wordFont = `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/>`;
  const justification = measures.justifyText ? '<w:jc w:val="both"/>' : "";
  const paragraphStyle = (styleId: string, displayName: string, paragraphProperties: string, textProperties = "", extra = "") =>
    `<w:style w:type="paragraph" w:styleId="${styleId}"><w:name w:val="${displayName}"/><w:basedOn w:val="Normal"/>${extra}<w:qFormat/><w:pPr>${paragraphProperties}</w:pPr>${textProperties ? `<w:rPr>${textProperties}</w:rPr>` : ""}</w:style>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr>${wordFont}<w:sz w:val="${measures.fontSize}"/><w:szCs w:val="${measures.fontSize}"/><w:lang w:val="${languageCode}"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:widowControl/><w:spacing w:before="0" w:after="0" w:line="${measures.lineSpacing}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:ind w:firstLine="${measures.firstLineIndentation}"/>${justification}</w:pPr></w:style>
${paragraphStyle("SinSangria", "No Indent", '<w:ind w:firstLine="0"/>')}
${paragraphStyle("Title", "Title", '<w:spacing w:after="240"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>', `<w:sz w:val="${measures.bookTitleSize}"/><w:szCs w:val="${measures.bookTitleSize}"/>`)}
${paragraphStyle("Autor", "Author", '<w:ind w:firstLine="0"/><w:jc w:val="center"/>')}
${paragraphStyle("Heading1", "heading 1", `<w:keepNext/><w:pageBreakBefore/><w:spacing w:before="${measures.spaceBeforeChapter}" w:after="${measures.spaceAfterChapter}"/><w:ind w:firstLine="0"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/>`, `<w:sz w:val="${measures.chapterTitleSize}"/><w:szCs w:val="${measures.chapterTitleSize}"/>`, '<w:next w:val="SinSangria"/>')}
${paragraphStyle("Heading2", "heading 2", `<w:keepNext/><w:spacing w:before="${measures.lineSpacing}" w:after="120"/><w:ind w:firstLine="0"/><w:outlineLvl w:val="1"/>`, "<w:b/>", '<w:next w:val="SinSangria"/>')}
${paragraphStyle("Heading3", "heading 3", `<w:keepNext/><w:spacing w:before="240"/><w:ind w:firstLine="0"/><w:outlineLvl w:val="2"/>`, "<w:b/><w:i/>", '<w:next w:val="SinSangria"/>')}
${paragraphStyle("Escena", "Scene Break", '<w:keepNext/><w:ind w:firstLine="0"/><w:jc w:val="center"/>')}
${paragraphStyle("Cita", "Quote", '<w:ind w:left="720" w:right="720" w:firstLine="0"/>')}
${paragraphStyle("Codigo", "Code", '<w:spacing w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc w:val="left"/>', '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/><w:sz w:val="20"/>')}
${paragraphStyle("Encabezado", "header", '<w:spacing w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/>')}
</w:styles>`;
}

/** XML namespaces of Word documents. */
const WORD_NAMESPACES =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

/** Page number as a Word field (it updates itself). */
const PAGE_NUMBER_FIELD = '<w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple>';

/** Generates the book's .docx. */
export async function createDocx(book: Book, options: ExportOptions): Promise<Uint8Array> {
  const measures = styleMeasures(options);
  const exportTexts = exportAddedTexts(options.language);
  const pageSize = bookPageSize(options);
  const pointsToTwips = (dots: number) => Math.round(dots * 20);
  const pageWidth = pointsToTwips(pageSize.ancho);
  const pageHeight = pointsToTwips(pageSize.alto);
  const textHeight = pageHeight - measures.margins.superior - measures.margins.inferior;
  const textWidth = pageWidth - measures.margins.left - measures.margins.right;
  const languageCode = options.language === "es" ? "es-ES" : "en-US";

  // Cover. Manuscript: author at the top left and words on the right; title and author in the
  // middle of the page. Book: title and author at a third of the page.
  let titlePage = "";
  if (options.style === "manuscrito") {
    titlePage += wordParagraph(
      "SinSangria",
      runAsWordRun({ text: book.authorName }) +
        "<w:r><w:tab/></w:r>" +
        runAsWordRun({ text: wordCountText(book.wordCount, exportTexts) }),
      false,
      `<w:tabs><w:tab w:val="right" w:pos="${textWidth}"/></w:tabs>`,
    );
    titlePage += wordParagraph(
      "Title",
      runAsWordRun({ text: book.title }),
      false,
      `<w:spacing w:before="${Math.round(textHeight / 2 - 2 * measures.lineSpacing)}"/>`,
    );
  } else {
    titlePage += wordParagraph("Title", runAsWordRun({ text: book.title }), false, `<w:spacing w:before="${Math.round(textHeight / 3)}"/>`);
  }
  if (book.authorName) {
    const authorLine = options.style === "manuscrito" ? `${exportTexts.beforeAuthor} ${book.authorName}` : book.authorName;
    titlePage += wordParagraph("Autor", runAsWordRun({ text: authorLine }));
  }

  // Chapters: the title («Heading 1» style) starts a new page; without a title, the break goes in the first paragraph.
  let chapters = "";
  for (const chapter of book.chapters) {
    if (!chapter.title && !chapter.blocks.length) continue;
    if (chapter.title) chapters += wordParagraph("Heading1", runAsWordRun({ text: chapter.title }));
    chapters += blocksAsWordParagraphs(chapter.blocks, measures, !chapter.title);
  }
  if (options.style === "manuscrito") {
    chapters += wordParagraph("Escena", runAsWordRun({ text: exportTexts.atEnd }), false, `<w:spacing w:before="${measures.lineSpacing}"/>`);
  }

  // Manuscript: «Surname / Title / page» header at the top right.
  // Book: page number at the bottom, centered. In both, the cover goes without either (`titlePg`).
  const headerOrFooterReference =
    options.style === "manuscrito" ? '<w:headerReference w:type="default" r:id="rId3"/>' : '<w:footerReference w:type="default" r:id="rId4"/>';
  const sectionProperties = `<w:sectPr>${headerOrFooterReference}<w:pgSz w:w="${pageWidth}" w:h="${pageHeight}"/><w:pgMar w:top="${measures.margins.superior}" w:right="${measures.margins.right}" w:bottom="${measures.margins.inferior}" w:left="${measures.margins.left}" w:header="720" w:footer="567" w:gutter="0"/><w:titlePg/></w:sectPr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${WORD_NAMESPACES}><w:body>${titlePage}${chapters}${sectionProperties}</w:body></w:document>`;
  const headerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:hdr ${WORD_NAMESPACES}>${wordParagraph("Encabezado", runAsWordRun({ text: manuscriptHeader(book.authorName, book.title) }) + PAGE_NUMBER_FIELD, false, '<w:jc w:val="right"/>')}</w:hdr>`;
  const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr ${WORD_NAMESPACES}>${wordParagraph("Encabezado", PAGE_NUMBER_FIELD, false, '<w:jc w:val="center"/>')}</w:ftr>`;
  const creationDate = new Date().toISOString().replace(/\.\d+Z$/, "Z");

  return createZip([
    {
      name: "[Content_Types].xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    },
    {
      name: "_rels/.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    },
    {
      name: "word/_rels/document.xml.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>`,
    },
    { name: "word/document.xml", content: documentXml },
    { name: "word/styles.xml", content: stylesheet(measures, languageCode) },
    {
      name: "word/settings.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`,
    },
    { name: "word/header1.xml", content: headerXml },
    { name: "word/footer1.xml", content: footerXml },
    {
      name: "docProps/core.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escapeXml(book.title)}</dc:title><dc:creator>${escapeXml(book.authorName)}</dc:creator><dc:language>${languageCode}</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${creationDate}</dcterms:created></cp:coreProperties>`,
    },
  ]);
}

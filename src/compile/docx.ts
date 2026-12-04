// Exportación a Word (.docx). Escribe a mano el XML de WordprocessingML (el formato de Word) y lo
// empaqueta con `zip.ts`, sin librerías. Usa los estilos con nombre de Word («Title»,
// «Heading 1», «Heading 2»…), así el libro se puede seguir editando cómodo: el panel de
// navegación de Word muestra los capítulos y cambiar un estilo cambia todo el libro.
//
// Medidas en «twips» (1/20 de punto) y tamaños de letra en medios puntos, como los pide Word.

import type { ChapterBlock, Book, TextRun } from "./model.ts";
import {
  manuscriptHeader,
  bookPageSize,
  wordCountText,
  exportAddedTexts,
  type ExportOptions,
} from "./format.ts";
import { createZip } from "./zip.ts";

/** Medidas de cada estilo de libro, en las unidades de Word. */
interface StyleMeasures {
  fontName: string;
  /** Tamaño de letra en medios puntos. */
  fontSize: number;
  /** Interlineado: 240 = sencillo, 480 = doble. */
  lineSpacing: number;
  firstLineIndentation: number;
  justifyText: boolean;
  margins: { superior: number; inferior: number; left: number; right: number };
  /** Espacio antes del título de cada capítulo (para bajarlo en la página). */
  spaceBeforeChapter: number;
  spaceAfterChapter: number;
  chapterTitleSize: number;
  bookTitleSize: number;
  sceneBreakMark: string;
  /** El primer párrafo de cada capítulo o escena va sin sangría (costumbre de los libros impresos). */
  firstParagraphUnindented: boolean;
}

/** Medidas del manuscrito estándar y del libro. */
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

/** Escapa el texto para XML y quita los caracteres de control que XML no admite. */
const escapeXml = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Un tramo de texto como «run» de Word, con su cursiva, negrita, tachado o letra de código. */
function runAsWordRun(textRun: TextRun): string {
  const runProperties =
    (textRun.esCodigo ? '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>' : "") +
    (textRun.enNegrita ? "<w:b/>" : "") +
    (textRun.enCursiva ? "<w:i/>" : "") +
    (textRun.estaTachado ? "<w:strike/>" : "");
  return `<w:r>${runProperties ? `<w:rPr>${runProperties}</w:rPr>` : ""}<w:t xml:space="preserve">${escapeXml(textRun.texto)}</w:t></w:r>`;
}

/** Un párrafo con estilo y, si hace falta, salto de página antes. */
function wordParagraph(styleName: string, content: string, withPageBreakBefore = false, extraProperties = ""): string {
  return `<w:p><w:pPr><w:pStyle w:val="${styleName}"/>${withPageBreakBefore ? "<w:pageBreakBefore/>" : ""}${extraProperties}</w:pPr>${content}</w:p>`;
}

/** Los bloques de un capítulo como párrafos de Word. */
function blocksAsWordParagraphs(blocks: ChapterBlock[], measures: StyleMeasures, pageBreakOnFirst: boolean): string {
  let paragraphs = "";
  let hasPageBreak = pageBreakOnFirst;
  // Tras un título o un cambio de escena, el párrafo siguiente puede ir sin sangría.
  let isSectionStart = true;
  for (const block of blocks) {
    if (block.tipo === "parrafo") {
      const styleName = block.esCita
        ? "Cita"
        : block.sinSangria || (isSectionStart && measures.firstParagraphUnindented)
          ? "SinSangria"
          : "Normal";
      paragraphs += wordParagraph(styleName, block.tramos.map(runAsWordRun).join(""), hasPageBreak);
      isSectionStart = false;
    } else if (block.tipo === "titulo") {
      paragraphs += wordParagraph(block.nivel <= 2 ? "Heading2" : "Heading3", block.tramos.map(runAsWordRun).join(""), hasPageBreak);
      isSectionStart = true;
    } else if (block.tipo === "escena") {
      paragraphs += wordParagraph("Escena", runAsWordRun({ texto: measures.sceneBreakMark }), hasPageBreak);
      isSectionStart = true;
    } else {
      for (const codeLine of block.lineas) {
        paragraphs += wordParagraph("Codigo", runAsWordRun({ texto: codeLine || " " }), hasPageBreak);
      }
      isSectionStart = false;
    }
    hasPageBreak = false;
  }
  return paragraphs;
}

/** Hoja de estilos del documento. */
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

/** Espacios de nombres XML de los documentos de Word. */
const WORD_NAMESPACES =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

/** Número de página como campo de Word (se actualiza solo). */
const CAMPO_NUMERO_DE_PAGINA = '<w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple>';

/** Genera el .docx del libro. */
export async function createDocx(book: Book, options: ExportOptions): Promise<Uint8Array> {
  const measures = styleMeasures(options);
  const exportTexts = exportAddedTexts(options.language);
  const pageSize = bookPageSize(options);
  const pointsToTwips = (dots: number) => Math.round(dots * 20);
  const pageWidth = pointsToTwips(pageSize.ancho);
  const altoDePagina = pointsToTwips(pageSize.alto);
  const textHeight = altoDePagina - measures.margins.superior - measures.margins.inferior;
  const textWidth = pageWidth - measures.margins.left - measures.margins.right;
  const languageCode = options.language === "es" ? "es-ES" : "en-US";

  // Portada. Manuscrito: autor arriba a la izquierda y palabras a la derecha; título y autor al
  // centro de la página. Libro: título y autor a un tercio de la página.
  let titlePage = "";
  if (options.style === "manuscrito") {
    titlePage += wordParagraph(
      "SinSangria",
      runAsWordRun({ texto: book.authorName }) +
        "<w:r><w:tab/></w:r>" +
        runAsWordRun({ texto: wordCountText(book.wordCount, exportTexts) }),
      false,
      `<w:tabs><w:tab w:val="right" w:pos="${textWidth}"/></w:tabs>`,
    );
    titlePage += wordParagraph(
      "Title",
      runAsWordRun({ texto: book.title }),
      false,
      `<w:spacing w:before="${Math.round(textHeight / 2 - 2 * measures.lineSpacing)}"/>`,
    );
  } else {
    titlePage += wordParagraph("Title", runAsWordRun({ texto: book.title }), false, `<w:spacing w:before="${Math.round(textHeight / 3)}"/>`);
  }
  if (book.authorName) {
    const authorLine = options.style === "manuscrito" ? `${exportTexts.beforeAuthor} ${book.authorName}` : book.authorName;
    titlePage += wordParagraph("Autor", runAsWordRun({ texto: authorLine }));
  }

  // Capítulos: el título (estilo «Heading 1») empieza página nueva; sin título, el salto va en el primer párrafo.
  let chapters = "";
  for (const chapter of book.chapters) {
    if (!chapter.title && !chapter.blocks.length) continue;
    if (chapter.title) chapters += wordParagraph("Heading1", runAsWordRun({ texto: chapter.title }));
    chapters += blocksAsWordParagraphs(chapter.blocks, measures, !chapter.title);
  }
  if (options.style === "manuscrito") {
    chapters += wordParagraph("Escena", runAsWordRun({ texto: exportTexts.alFinal }), false, `<w:spacing w:before="${measures.lineSpacing}"/>`);
  }

  // Manuscrito: encabezado «Apellido / Título / página» arriba a la derecha.
  // Libro: número de página al pie, centrado. En los dos, la portada va sin ninguno (`titlePg`).
  const headerOrFooterReference =
    options.style === "manuscrito" ? '<w:headerReference w:type="default" r:id="rId3"/>' : '<w:footerReference w:type="default" r:id="rId4"/>';
  const sectionProperties = `<w:sectPr>${headerOrFooterReference}<w:pgSz w:w="${pageWidth}" w:h="${altoDePagina}"/><w:pgMar w:top="${measures.margins.superior}" w:right="${measures.margins.right}" w:bottom="${measures.margins.inferior}" w:left="${measures.margins.left}" w:header="720" w:footer="567" w:gutter="0"/><w:titlePg/></w:sectPr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${WORD_NAMESPACES}><w:body>${titlePage}${chapters}${sectionProperties}</w:body></w:document>`;
  const headerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:hdr ${WORD_NAMESPACES}>${wordParagraph("Encabezado", runAsWordRun({ texto: manuscriptHeader(book.authorName, book.title) }) + CAMPO_NUMERO_DE_PAGINA, false, '<w:jc w:val="right"/>')}</w:hdr>`;
  const pieXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr ${WORD_NAMESPACES}>${wordParagraph("Encabezado", CAMPO_NUMERO_DE_PAGINA, false, '<w:jc w:val="center"/>')}</w:ftr>`;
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
    { name: "word/footer1.xml", content: pieXml },
    {
      name: "docProps/core.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escapeXml(book.title)}</dc:title><dc:creator>${escapeXml(book.authorName)}</dc:creator><dc:language>${languageCode}</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${creationDate}</dcterms:created></cp:coreProperties>`,
    },
  ]);
}

// Compilación de un libro: convierte las notas de una carpeta (Markdown) en un modelo simple de
// libro —capítulos, párrafos, títulos, cambios de escena— que después `docx.ts` y `pdf.ts`
// convierten en Word y PDF. Usa el mismo analizador de Markdown que el editor (Lezer, vía
// @codemirror/lang-markdown), así que no suma peso a la app.
//
// Pensado para prosa:
//   · Cada línea es un párrafo (como en Obsidian): no hace falta dejar una línea en blanco.
//   · `***`, `* * *`, `---` solo, `#` solo o `⁂` marcan un cambio de escena.
//   · Lo que está entre `%% … %%` (notas para uno mismo) no se exporta, ni el encabezado YAML.
//   · Los enlaces de Obsidian `[[Nota|texto]]` dejan solo el texto; las imágenes se omiten.
//   · Opcionalmente corrige la tipografía (comillas, rayas, puntos suspensivos) de todo el
//     texto con las mismas reglas del modo escritor, sin tocar los archivos.

import { markdownLanguage } from "@codemirror/lang-markdown";
import { typographicReplacement, type WriterModeConfiguration } from "../editor/writer.ts";

/** Un trozo de texto con un mismo estilo. */
export interface TextRun {
  texto: string;
  enCursiva?: boolean;
  enNegrita?: boolean;
  estaTachado?: boolean;
  esCodigo?: boolean;
}

/** Estilo de un tramo (todo menos el texto). */
type RunStyle = Omit<TextRun, "texto">;

/** Un bloque del texto de un capítulo. */
export type ChapterBlock =
  | { tipo: "parrafo"; tramos: TextRun[]; esCita?: boolean; sinSangria?: boolean }
  | { tipo: "titulo"; nivel: number; tramos: TextRun[] }
  | { tipo: "escena" }
  | { tipo: "codigo"; lineas: string[] };

export interface Chapter {
  /** Título del capítulo, o `null` si no lleva. */
  title: string | null;
  blocks: ChapterBlock[];
}

export interface Book {
  title: string;
  authorName: string;
  chapters: Chapter[];
  /** Palabras de todo el libro (sin contar títulos de capítulo). */
  wordCount: number;
}

/**
 * De dónde sale el título de cada capítulo: el primer título de la nota, el nombre del archivo o
 * ninguno. (Los valores se guardan en las opciones de compilación de cada carpeta.)
 */
export type ChapterTitleSource = "titulo" | "archivo" | "ninguno";

/** Una nota a compilar: su nombre de archivo y su texto. */
export interface NoteToCompile {
  fileName: string;
  text: string;
}

/** Nodo del árbol de sintaxis (el tipo viene de @lezer/common, que no es dependencia directa). */
type MarkdownNode = ReturnType<typeof markdownLanguage.parser.parse>["topNode"];

/** Marcas de sintaxis que no forman parte del texto. */
const NON_TEXT_SYNTAX_MARKS = new Set([
  "EmphasisMark", "StrikethroughMark", "CodeMark", "LinkMark", "QuoteMark", "HeaderMark", "ListMark",
  "LinkTitle", "LinkLabel", "HTMLTag", "Comment", "Image", "TaskMarker", "CodeInfo",
]);

/** Entidades HTML más comunes, por si el texto trae alguna. */
const HTML_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…", laquo: "«", raquo: "»",
};

/** Una línea que, sola, marca un cambio de escena. */
const SCENE_BREAK_LINE = /^\s*((\*\s*){3,}|(-\s*){3,}|(_\s*){3,}|(#\s*)+|⁂|~{3,})\s*$/;

/** Quita lo que nunca se exporta: encabezado YAML, comentarios `%% %%`, imágenes y enlaces de Obsidian. */
function removeNonExported(noteText: string): string {
  return noteText
    .replace(/\r\n?/g, "\n")
    .replace(/^---\n[\s\S]*?\n---[ \t]*(\n|$)/, "")
    .replace(/%%[\s\S]*?%%/g, "")
    .replace(/!\[\[[^\]]*\]\]/g, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1");
}

/** Recorre el contenido en línea de `nodo` y devuelve sus tramos con estilo. */
function styledRuns(node: MarkdownNode, sourceText: string, inheritedStyle: RunStyle = {}): TextRun[] {
  const textRuns: TextRun[] = [];
  const addText = (text: string, style = inheritedStyle) => {
    if (!text) return;
    const lastRun = textRuns[textRuns.length - 1];
    // Une tramos seguidos del mismo estilo, para no partir palabras sin necesidad.
    const hasSameStyle =
      lastRun &&
      lastRun.enCursiva === style.enCursiva &&
      lastRun.enNegrita === style.enNegrita &&
      lastRun.estaTachado === style.estaTachado &&
      lastRun.esCodigo === style.esCodigo;
    if (hasSameStyle) lastRun.texto += text;
    else textRuns.push({ texto: text, ...style });
  };
  let readPosition = node.from;
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.from > readPosition) addText(sourceText.slice(readPosition, child.from));
    readPosition = child.to;
    const nodeType = child.name;
    // Una URL suelta en el texto se deja; la de un enlace `[texto](url)` no.
    if (nodeType === "URL") {
      if (node.name !== "Link") addText(sourceText.slice(child.from, child.to));
    } else if (nodeType === "Autolink") {
      const direction = child.getChild("URL");
      if (direction) addText(sourceText.slice(direction.from, direction.to));
    } else if (NON_TEXT_SYNTAX_MARKS.has(nodeType)) {
      continue;
    } else if (nodeType === "Escape") {
      addText(sourceText.slice(child.from + 1, child.to));
    } else if (nodeType === "HardBreak") {
      addText("\n");
    } else if (nodeType === "Entity") {
      const entityName = sourceText.slice(child.from + 1, child.to - 1);
      const numericEntity = /^#x([0-9a-f]+)$/i.exec(entityName) ?? /^#(\d+)$/.exec(entityName);
      addText(
        numericEntity
          ? String.fromCodePoint(parseInt(numericEntity[1], numericEntity[0].startsWith("#x") ? 16 : 10))
          : (HTML_ENTITIES[entityName] ?? sourceText.slice(child.from, child.to)),
      );
    } else {
      const childStyle =
        nodeType === "Emphasis" ? { ...inheritedStyle, enCursiva: true } :
        nodeType === "StrongEmphasis" ? { ...inheritedStyle, enNegrita: true } :
        nodeType === "Strikethrough" ? { ...inheritedStyle, estaTachado: true } :
        nodeType === "InlineCode" ? { ...inheritedStyle, esCodigo: true } :
        inheritedStyle;
      for (const textRun of styledRuns(child, sourceText, childStyle)) addText(textRun.texto, textRun);
    }
  }
  if (node.to > readPosition) addText(sourceText.slice(readPosition, node.to));
  return textRuns;
}

/** Parte los tramos en líneas (cada salto de línea empieza un párrafo nuevo) y recorta los espacios de los bordes. */
function splitIntoLines(textRuns: TextRun[]): TextRun[][] {
  const lines: TextRun[][] = [[]];
  for (const textRun of textRuns) {
    textRun.texto.split("\n").forEach((runPart, partNumber) => {
      if (partNumber > 0) lines.push([]);
      if (runPart) lines[lines.length - 1].push({ ...textRun, texto: runPart });
    });
  }
  return lines
    .map((linea) => {
      if (linea.length) {
        linea[0] = { ...linea[0], texto: linea[0].texto.trimStart() };
        linea[linea.length - 1] = { ...linea[linea.length - 1], texto: linea[linea.length - 1].texto.trimEnd() };
      }
      return linea.filter((textRun) => textRun.texto);
    })
    .filter((linea) => linea.length);
}

/** Texto plano de unos tramos. */
export const plainTextOf = (textRuns: TextRun[]) => textRuns.map((textRun) => textRun.texto).join("");

/** Convierte un bloque de Markdown (y sus hijos) en bloques del libro. */
function nodeBlocks(node: MarkdownNode, sourceText: string, isInQuote = false): ChapterBlock[] {
  const nodeType = node.name;
  const markdownHeading = /^(ATXHeading|SetextHeading)(\d)$/.exec(nodeType);
  if (markdownHeading) {
    const textRuns = splitIntoLines(styledRuns(node, sourceText)).flat();
    // `#` o `# # #` solos son un cambio de escena, no un título vacío.
    if (!plainTextOf(textRuns).replace(/[#\s]/g, "")) return [{ tipo: "escena" }];
    return [{ tipo: "titulo", nivel: Number(markdownHeading[2]), tramos: textRuns }];
  }
  switch (nodeType) {
    case "Paragraph":
      return splitIntoLines(styledRuns(node, sourceText)).map((textRuns): ChapterBlock =>
        SCENE_BREAK_LINE.test(plainTextOf(textRuns)) ? { tipo: "escena" } : { tipo: "parrafo", tramos: textRuns, esCita: isInQuote },
      );
    case "HorizontalRule":
      return [{ tipo: "escena" }];
    case "Blockquote": {
      const blocks: ChapterBlock[] = [];
      for (let child = node.firstChild; child; child = child.nextSibling) {
        if (child.name !== "QuoteMark") blocks.push(...nodeBlocks(child, sourceText, true));
      }
      return blocks;
    }
    case "BulletList":
    case "OrderedList": {
      const blocks: ChapterBlock[] = [];
      let numeroDeItem = 0;
      for (let item = node.firstChild; item; item = item.nextSibling) {
        if (item.name !== "ListItem") continue;
        numeroDeItem++;
        const itemMark = item.getChild("ListMark");
        const bullet =
          nodeType === "OrderedList"
            ? `${itemMark ? sourceText.slice(itemMark.from, itemMark.to) : `${numeroDeItem}.`} `
            : "• ";
        let isFirstItemBlock = true;
        for (let child = item.firstChild; child; child = child.nextSibling) {
          if (child.name === "ListMark") continue;
          blocks.push(...withListBullet(nodeBlocks(child, sourceText, isInQuote), isFirstItemBlock ? bullet : ""));
          isFirstItemBlock = false;
        }
      }
      return blocks;
    }
    case "Task":
      return splitIntoLines(styledRuns(node, sourceText)).map((textRuns): ChapterBlock => ({ tipo: "parrafo", tramos: textRuns, esCita: isInQuote }));
    case "FencedCode":
    case "CodeBlock": {
      const codeLines: string[] = [];
      for (let child = node.firstChild; child; child = child.nextSibling) {
        if (child.name === "CodeText") codeLines.push(...sourceText.slice(child.from, child.to).split("\n"));
      }
      return codeLines.length ? [{ tipo: "codigo", lineas: codeLines }] : [];
    }
    case "Table":
      // Cada fila como un párrafo, con las celdas separadas; la fila de guiones se omite.
      return sourceText
        .slice(node.from, node.to)
        .split("\n")
        .filter((row) => row.trim() && !/^\s*\|?[\s:|-]+\|?\s*$/.test(row))
        .map((row): ChapterBlock => ({
          tipo: "parrafo",
          sinSangria: true,
          tramos: [{ texto: row.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim()).join("  ·  ") }],
        }));
    case "HTMLBlock":
    case "CommentBlock":
    case "LinkReference":
    case "ProcessingInstructionBlock":
      return [];
    default:
      return splitIntoLines(styledRuns(node, sourceText)).map((textRuns): ChapterBlock => ({ tipo: "parrafo", tramos: textRuns, esCita: isInQuote }));
  }
}

/** Pone la viñeta de una lista delante del primer párrafo de un ítem (sin sangría). */
function withListBullet(blocks: ChapterBlock[], bullet: string): ChapterBlock[] {
  return blocks.map((block, position) =>
    block.tipo === "parrafo"
      ? { ...block, sinSangria: true, tramos: position === 0 && bullet ? [{ texto: bullet }, ...block.tramos] : block.tramos }
      : block,
  );
}

/** Convierte el texto de una nota en bloques. */
export function parseNoteIntoBlocks(noteText: string): ChapterBlock[] {
  const sourceText = removeNonExported(noteText);
  const markdownTree = markdownLanguage.parser.parse(sourceText);
  const blocks: ChapterBlock[] = [];
  for (let child = markdownTree.topNode.firstChild; child; child = child.nextSibling) blocks.push(...nodeBlocks(child, sourceText));
  return blocks;
}

/** Corrige la tipografía de unos tramos simulando que se teclean con el modo escritor (el código no se toca). */
function fixRunTypography(textRuns: TextRun[], configuration: WriterModeConfiguration): TextRun[] {
  let lineSoFar = "";
  return textRuns.map((textRun) => {
    if (textRun.esCodigo) {
      lineSoFar += textRun.texto;
      return textRun;
    }
    let fixedText = "";
    for (const caracter of textRun.texto) {
      const replacement = typographicReplacement(lineSoFar, caracter, configuration);
      // Si el reemplazo tendría que borrar texto de un tramo anterior (otro estilo), se omite.
      if (replacement && replacement.deletedCharacters <= fixedText.length) {
        fixedText = fixedText.slice(0, fixedText.length - replacement.deletedCharacters) + replacement.insertedText;
        lineSoFar = lineSoFar.slice(0, lineSoFar.length - replacement.deletedCharacters) + replacement.insertedText;
      } else {
        fixedText += caracter;
        lineSoFar += caracter;
      }
    }
    return { ...textRun, texto: fixedText };
  });
}

/** Corrige la tipografía de todos los párrafos y títulos de unos bloques. */
function fixBlockTypography(blocks: ChapterBlock[], configuration: WriterModeConfiguration): ChapterBlock[] {
  return blocks.map((block) =>
    block.tipo === "parrafo" || block.tipo === "titulo" ? { ...block, tramos: fixRunTypography(block.tramos, configuration) } : block,
  );
}

/** Nombre de archivo como título: sin extensión ni la numeración del principio («01 - El viaje» → «El viaje»). */
export function titleFromFileName(fileName: string): string {
  const nameWithoutExtension = fileName.replace(/\.(md|markdown|txt)$/i, "");
  return nameWithoutExtension.replace(/^\d+[\s._)-]*/, "").trim() || nameWithoutExtension;
}

/** Cuenta las palabras de unos bloques (las rayas y signos sueltos no cuentan). */
export function countBlockWords(blocks: ChapterBlock[]): number {
  let wordCount = 0;
  for (const block of blocks) {
    if (block.tipo !== "parrafo" && block.tipo !== "titulo") continue;
    for (const word of plainTextOf(block.tramos).split(/\s+/)) if (/[\p{L}\p{N}]/u.test(word)) wordCount++;
  }
  return wordCount;
}

/** Quita los cambios de escena del principio y del final, y los repetidos seguidos. */
function cleanSceneBreaks(blocks: ChapterBlock[]): ChapterBlock[] {
  const cleanBlocks: ChapterBlock[] = [];
  for (const block of blocks) {
    const isSceneBreakExtra =
      block.tipo === "escena" && (!cleanBlocks.length || cleanBlocks[cleanBlocks.length - 1].tipo === "escena");
    if (!isSceneBreakExtra) cleanBlocks.push(block);
  }
  while (cleanBlocks.length && cleanBlocks[cleanBlocks.length - 1].tipo === "escena") cleanBlocks.pop();
  return cleanBlocks;
}

/**
 * Compila un libro con las notas en el orden dado. El título de cada capítulo sale del primer
 * título de la nota (si la nota empieza con uno), del nombre del archivo, o no lleva.
 * Con `configuracionTipografica`, corrige comillas, rayas y puntos suspensivos de todo el texto.
 */
export function compileBook(
  notes: NoteToCompile[],
  options: {
    title: string;
    authorName: string;
    titleSource: ChapterTitleSource;
    typographyConfiguration: WriterModeConfiguration | null;
  },
): Book {
  const capitulos: Chapter[] = notes.map((note) => {
    let blocks = parseNoteIntoBlocks(note.text);
    if (options.typographyConfiguration) blocks = fixBlockTypography(blocks, options.typographyConfiguration);
    let chapterTitle: string | null = null;
    if (options.titleSource === "titulo") {
      const firstBlock = blocks[0];
      if (firstBlock?.tipo === "titulo") {
        chapterTitle = plainTextOf(firstBlock.tramos);
        blocks = blocks.slice(1);
      } else chapterTitle = titleFromFileName(note.fileName);
    } else if (options.titleSource === "archivo") {
      chapterTitle = titleFromFileName(note.fileName);
    }
    return { title: chapterTitle, blocks: cleanSceneBreaks(blocks) };
  });
  const cantidadDePalabras = capitulos.reduce((total, chapter) => total + countBlockWords(chapter.blocks), 0);
  return { title: options.title, authorName: options.authorName, chapters: capitulos, wordCount: cantidadDePalabras };
}

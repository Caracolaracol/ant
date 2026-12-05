// Compiling a book: turns the notes of a folder (Markdown) into a simple book model —chapters,
// paragraphs, headings, scene breaks— which `docx.ts` and `pdf.ts` then turn into Word and PDF.
// It uses the same Markdown parser as the editor (Lezer, via @codemirror/lang-markdown), so it
// adds no weight to the app.
//
// Meant for prose:
//   · Each line is a paragraph (as in Obsidian): no blank line is needed.
//   · `***`, `* * *`, `---` alone, `#` alone or `⁂` mark a scene break.
//   · What's between `%% … %%` (notes to oneself) isn't exported, nor the YAML front matter.
//   · Obsidian links `[[Note|text]]` keep only the text; images are left out.
//   · Optionally it corrects the typography (quotes, dashes, ellipses) of all the text with the
//     same rules as writer mode, without touching the files.

import { markdownLanguage } from "@codemirror/lang-markdown";
import { typographicReplacement, type WriterModeConfiguration } from "../editor/writer.ts";

/** A piece of text with a single style. */
export interface TextRun {
  text: string;
  italic?: boolean;
  bold?: boolean;
  strikethrough?: boolean;
  isCode?: boolean;
}

/** Style of a run (everything but the text). */
type RunStyle = Omit<TextRun, "text">;

/** A block of a chapter's text. */
export type ChapterBlock =
  | { kind: "paragraph"; textRuns: TextRun[]; isQuote?: boolean; noIndent?: boolean }
  | { kind: "heading"; level: number; textRuns: TextRun[] }
  | { kind: "sceneBreak" }
  | { kind: "code"; lines: string[] };

export interface Chapter {
  /** The chapter's title, or `null` if it has none. */
  title: string | null;
  blocks: ChapterBlock[];
}

export interface Book {
  title: string;
  authorName: string;
  chapters: Chapter[];
  /** Words of the whole book (not counting chapter titles). */
  wordCount: number;
}

/**
 * Where each chapter's title comes from: the note's first heading, the file name or none.
 * (The values are saved in each folder's compile options.)
 */
export type ChapterTitleSource = "titulo" | "archivo" | "ninguno";

/** A note to compile: its file name and its text. */
export interface NoteToCompile {
  fileName: string;
  text: string;
}

/** Syntax tree node (the type comes from @lezer/common, which isn't a direct dependency). */
type MarkdownNode = ReturnType<typeof markdownLanguage.parser.parse>["topNode"];

/** Syntax marks that aren't part of the text. */
const NON_TEXT_SYNTAX_MARKS = new Set([
  "EmphasisMark", "StrikethroughMark", "CodeMark", "LinkMark", "QuoteMark", "HeaderMark", "ListMark",
  "LinkTitle", "LinkLabel", "HTMLTag", "Comment", "Image", "TaskMarker", "CodeInfo",
]);

/** The most common HTML entities, in case the text has any. */
const HTML_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…", laquo: "«", raquo: "»",
};

/** A line that, alone, marks a scene break. */
const SCENE_BREAK_LINE = /^\s*((\*\s*){3,}|(-\s*){3,}|(_\s*){3,}|(#\s*)+|⁂|~{3,})\s*$/;

/** Removes what's never exported: YAML front matter, `%% %%` comments, images and Obsidian links. */
function removeNonExported(noteText: string): string {
  return noteText
    .replace(/\r\n?/g, "\n")
    .replace(/^---\n[\s\S]*?\n---[ \t]*(\n|$)/, "")
    .replace(/%%[\s\S]*?%%/g, "")
    .replace(/!\[\[[^\]]*\]\]/g, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1");
}

/** Goes through the inline content of `node` and returns its styled runs. */
function styledRuns(node: MarkdownNode, sourceText: string, inheritedStyle: RunStyle = {}): TextRun[] {
  const textRuns: TextRun[] = [];
  const addText = (text: string, style = inheritedStyle) => {
    if (!text) return;
    const lastRun = textRuns[textRuns.length - 1];
    // Joins consecutive runs of the same style, so words aren't split needlessly.
    const hasSameStyle =
      lastRun &&
      lastRun.italic === style.italic &&
      lastRun.bold === style.bold &&
      lastRun.strikethrough === style.strikethrough &&
      lastRun.isCode === style.isCode;
    if (hasSameStyle) lastRun.text += text;
    else textRuns.push({ text, ...style });
  };
  let readPosition = node.from;
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.from > readPosition) addText(sourceText.slice(readPosition, child.from));
    readPosition = child.to;
    const nodeType = child.name;
    // A bare URL in the text is kept; the one of a `[text](url)` link isn't.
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
        nodeType === "Emphasis" ? { ...inheritedStyle, italic: true } :
        nodeType === "StrongEmphasis" ? { ...inheritedStyle, bold: true } :
        nodeType === "Strikethrough" ? { ...inheritedStyle, strikethrough: true } :
        nodeType === "InlineCode" ? { ...inheritedStyle, isCode: true } :
        inheritedStyle;
      for (const textRun of styledRuns(child, sourceText, childStyle)) addText(textRun.text, textRun);
    }
  }
  if (node.to > readPosition) addText(sourceText.slice(readPosition, node.to));
  return textRuns;
}

/** Splits the runs into lines (each line break starts a new paragraph) and trims the edges' spaces. */
function splitIntoLines(textRuns: TextRun[]): TextRun[][] {
  const lines: TextRun[][] = [[]];
  for (const textRun of textRuns) {
    textRun.text.split("\n").forEach((runPart, partNumber) => {
      if (partNumber > 0) lines.push([]);
      if (runPart) lines[lines.length - 1].push({ ...textRun, text: runPart });
    });
  }
  return lines
    .map((line) => {
      if (line.length) {
        line[0] = { ...line[0], text: line[0].text.trimStart() };
        line[line.length - 1] = { ...line[line.length - 1], text: line[line.length - 1].text.trimEnd() };
      }
      return line.filter((textRun) => textRun.text);
    })
    .filter((line) => line.length);
}

/** Plain text of some runs. */
export const plainTextOf = (textRuns: TextRun[]) => textRuns.map((textRun) => textRun.text).join("");

/** Turns a Markdown block (and its children) into book blocks. */
function nodeBlocks(node: MarkdownNode, sourceText: string, isInQuote = false): ChapterBlock[] {
  const nodeType = node.name;
  const markdownHeading = /^(ATXHeading|SetextHeading)(\d)$/.exec(nodeType);
  if (markdownHeading) {
    const textRuns = splitIntoLines(styledRuns(node, sourceText)).flat();
    // `#` or `# # #` alone are a scene break, not an empty heading.
    if (!plainTextOf(textRuns).replace(/[#\s]/g, "")) return [{ kind: "sceneBreak" }];
    return [{ kind: "heading", level: Number(markdownHeading[2]), textRuns }];
  }
  switch (nodeType) {
    case "Paragraph":
      return splitIntoLines(styledRuns(node, sourceText)).map((textRuns): ChapterBlock =>
        SCENE_BREAK_LINE.test(plainTextOf(textRuns)) ? { kind: "sceneBreak" } : { kind: "paragraph", textRuns, isQuote: isInQuote },
      );
    case "HorizontalRule":
      return [{ kind: "sceneBreak" }];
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
      let itemNumber = 0;
      for (let item = node.firstChild; item; item = item.nextSibling) {
        if (item.name !== "ListItem") continue;
        itemNumber++;
        const itemMark = item.getChild("ListMark");
        const bullet =
          nodeType === "OrderedList"
            ? `${itemMark ? sourceText.slice(itemMark.from, itemMark.to) : `${itemNumber}.`} `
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
      return splitIntoLines(styledRuns(node, sourceText)).map((textRuns): ChapterBlock => ({ kind: "paragraph", textRuns, isQuote: isInQuote }));
    case "FencedCode":
    case "CodeBlock": {
      const codeLines: string[] = [];
      for (let child = node.firstChild; child; child = child.nextSibling) {
        if (child.name === "CodeText") codeLines.push(...sourceText.slice(child.from, child.to).split("\n"));
      }
      return codeLines.length ? [{ kind: "code", lines: codeLines }] : [];
    }
    case "Table":
      // Each row as a paragraph, with the cells separated; the dashes row is left out.
      return sourceText
        .slice(node.from, node.to)
        .split("\n")
        .filter((row) => row.trim() && !/^\s*\|?[\s:|-]+\|?\s*$/.test(row))
        .map((row): ChapterBlock => ({
          kind: "paragraph",
          noIndent: true,
          textRuns: [{ text: row.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim()).join("  ·  ") }],
        }));
    case "HTMLBlock":
    case "CommentBlock":
    case "LinkReference":
    case "ProcessingInstructionBlock":
      return [];
    default:
      return splitIntoLines(styledRuns(node, sourceText)).map((textRuns): ChapterBlock => ({ kind: "paragraph", textRuns, isQuote: isInQuote }));
  }
}

/** Puts a list's bullet before the first paragraph of an item (without indent). */
function withListBullet(blocks: ChapterBlock[], bullet: string): ChapterBlock[] {
  return blocks.map((block, position) =>
    block.kind === "paragraph"
      ? { ...block, noIndent: true, textRuns: position === 0 && bullet ? [{ text: bullet }, ...block.textRuns] : block.textRuns }
      : block,
  );
}

/** Turns a note's text into blocks. */
export function parseNoteIntoBlocks(noteText: string): ChapterBlock[] {
  const sourceText = removeNonExported(noteText);
  const markdownTree = markdownLanguage.parser.parse(sourceText);
  const blocks: ChapterBlock[] = [];
  for (let child = markdownTree.topNode.firstChild; child; child = child.nextSibling) blocks.push(...nodeBlocks(child, sourceText));
  return blocks;
}

/** Corrects the typography of some runs by simulating they're typed in writer mode (code isn't touched). */
function fixRunTypography(textRuns: TextRun[], configuration: WriterModeConfiguration): TextRun[] {
  let lineSoFar = "";
  return textRuns.map((textRun) => {
    if (textRun.isCode) {
      lineSoFar += textRun.text;
      return textRun;
    }
    let fixedText = "";
    for (const character of textRun.text) {
      const replacement = typographicReplacement(lineSoFar, character, configuration);
      // If the replacement would have to delete text from a previous run (another style), it's skipped.
      if (replacement && replacement.deletedCharacters <= fixedText.length) {
        fixedText = fixedText.slice(0, fixedText.length - replacement.deletedCharacters) + replacement.insertedText;
        lineSoFar = lineSoFar.slice(0, lineSoFar.length - replacement.deletedCharacters) + replacement.insertedText;
      } else {
        fixedText += character;
        lineSoFar += character;
      }
    }
    return { ...textRun, text: fixedText };
  });
}

/** Corrects the typography of all the paragraphs and headings of some blocks. */
function fixBlockTypography(blocks: ChapterBlock[], configuration: WriterModeConfiguration): ChapterBlock[] {
  return blocks.map((block) =>
    block.kind === "paragraph" || block.kind === "heading" ? { ...block, textRuns: fixRunTypography(block.textRuns, configuration) } : block,
  );
}

/** File name as a title: without extension nor the leading numbering («01 - The trip» → «The trip»). */
export function titleFromFileName(fileName: string): string {
  const nameWithoutExtension = fileName.replace(/\.(md|markdown|txt)$/i, "");
  return nameWithoutExtension.replace(/^\d+[\s._)-]*/, "").trim() || nameWithoutExtension;
}

/** Counts the words of some blocks (lone dashes and signs don't count). */
export function countBlockWords(blocks: ChapterBlock[]): number {
  let wordCount = 0;
  for (const block of blocks) {
    if (block.kind !== "paragraph" && block.kind !== "heading") continue;
    for (const word of plainTextOf(block.textRuns).split(/\s+/)) if (/[\p{L}\p{N}]/u.test(word)) wordCount++;
  }
  return wordCount;
}

/** Removes scene breaks at the start and end, and repeated consecutive ones. */
function cleanSceneBreaks(blocks: ChapterBlock[]): ChapterBlock[] {
  const cleanBlocks: ChapterBlock[] = [];
  for (const block of blocks) {
    const isSceneBreakExtra =
      block.kind === "sceneBreak" && (!cleanBlocks.length || cleanBlocks[cleanBlocks.length - 1].kind === "sceneBreak");
    if (!isSceneBreakExtra) cleanBlocks.push(block);
  }
  while (cleanBlocks.length && cleanBlocks[cleanBlocks.length - 1].kind === "sceneBreak") cleanBlocks.pop();
  return cleanBlocks;
}

/**
 * Compiles a book with the notes in the given order. Each chapter's title comes from the note's
 * first heading (if the note starts with one), from the file name, or there's none.
 * With `typographyConfiguration`, it corrects quotes, dashes and ellipses in the whole text.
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
  const chapters: Chapter[] = notes.map((note) => {
    let blocks = parseNoteIntoBlocks(note.text);
    if (options.typographyConfiguration) blocks = fixBlockTypography(blocks, options.typographyConfiguration);
    let chapterTitle: string | null = null;
    if (options.titleSource === "titulo") {
      const firstBlock = blocks[0];
      if (firstBlock?.kind === "heading") {
        chapterTitle = plainTextOf(firstBlock.textRuns);
        blocks = blocks.slice(1);
      } else chapterTitle = titleFromFileName(note.fileName);
    } else if (options.titleSource === "archivo") {
      chapterTitle = titleFromFileName(note.fileName);
    }
    return { title: chapterTitle, blocks: cleanSceneBreaks(blocks) };
  });
  const wordCount = chapters.reduce((total, chapter) => total + countBlockWords(chapter.blocks), 0);
  return { title: options.title, authorName: options.authorName, chapters, wordCount };
}

// What the Word (`docx.ts`) and PDF (`pdf.ts`) exports share: the two book styles, the page size
// and the few texts that get printed (cover, «THE END»).
//   · Standard manuscript: the format publishers, agents and contests ask for. Times 12, double
//     spacing, one-inch margins, first-line indent, «Surname / Title / page» header, a cover with
//     the word count and each chapter on a new page.
//   · Book: for reading or printing. A5 page, serif font, justified text, the first paragraph of
//     each chapter and scene without indent and the page number at the bottom.

/** Style of the exported book (saved in each folder's compile options). */
export type BookStyle = "manuscrito" | "libro";
/** Page size of the manuscript (saved in each folder's compile options). */
export type PageSize = "carta" | "a4";

export interface ExportOptions {
  style: BookStyle;
  /** Page size of the manuscript (the book style always uses A5). */
  pageSize: PageSize;
  /** Language of the texts the export adds and of Word's spellchecker. */
  language: "en" | "es";
}

/** Page sizes in points (1/72 of an inch). */
export const PAGE_SIZES_IN_POINTS = {
  carta: { ancho: 612, alto: 792 },
  a4: { ancho: 595.28, alto: 841.89 },
  a5: { ancho: 419.53, alto: 595.28 },
} as const;

/** Page size for the options: A5 for the book style, the chosen one for the manuscript. */
export const bookPageSize = (options: ExportOptions) =>
  options.style === "libro" ? PAGE_SIZES_IN_POINTS.a5 : PAGE_SIZES_IN_POINTS[options.pageSize];

/** Texts the export adds (cover and ending), in the book's language. */
export function exportAddedTexts(language: "en" | "es") {
  return language === "es"
    ? { beforeAuthor: "por", atEnd: "FIN", wordCountLabel: (amount: number) => `aprox. ${amount.toLocaleString("es")} palabras` }
    : { beforeAuthor: "by", atEnd: "END", wordCountLabel: (amount: number) => `about ${amount.toLocaleString("en-US")} words` };
}

/** The author's surname for the manuscript header (the last word of the name). */
export const authorSurname = (authorName: string) => authorName.trim().split(/\s+/).pop() ?? "";

/** Manuscript header without the page number: «Surname / Title / ». */
export const manuscriptHeader = (authorName: string, bookTitle: string) =>
  [authorSurname(authorName), bookTitle].filter(Boolean).join(" / ") + " / ";

/** Words rounded for the manuscript cover: to the hundred in short texts, to the thousand in novels. */
export function roundedWordsForTitlePage(wordCount: number): number {
  if (wordCount < 1000) return Math.max(100, Math.round(wordCount / 100) * 100);
  return wordCount < 17500 ? Math.round(wordCount / 100) * 100 : Math.round(wordCount / 1000) * 1000;
}

/** Text of the cover count, for example «about 82,000 words». */
export const wordCountText = (wordCount: number, texts: ReturnType<typeof exportAddedTexts>) =>
  texts.wordCountLabel(roundedWordsForTitlePage(wordCount));

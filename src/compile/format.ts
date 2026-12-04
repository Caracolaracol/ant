// Lo que comparten la exportación a Word (`docx.ts`) y a PDF (`pdf.ts`): los dos estilos de
// libro, el tamaño de página y los pocos textos que se imprimen (portada, «FIN»).
//   · Manuscrito estándar: el formato que piden editoriales, agentes y concursos. Times 12, doble
//     espacio, márgenes de una pulgada, sangría de primera línea, encabezado «Apellido / Título /
//     página», portada con el conteo de palabras y cada capítulo en página nueva.
//   · Libro: para leer o imprimir. Página A5, letra con serifa, texto justificado, el primer
//     párrafo de cada capítulo y escena sin sangría y número de página al pie.

/** Estilo del libro exportado (se guarda en las opciones de compilación de cada carpeta). */
export type BookStyle = "manuscrito" | "libro";
/** Tamaño de página del manuscrito (se guarda en las opciones de compilación de cada carpeta). */
export type PageSize = "carta" | "a4";

export interface ExportOptions {
  style: BookStyle;
  /** Tamaño de página del manuscrito (el estilo libro siempre usa A5). */
  pageSize: PageSize;
  /** Idioma de los textos que agrega la exportación y del corrector de Word. */
  language: "en" | "es";
}

/** Tamaños de página en puntos (1/72 de pulgada). */
export const PAGE_SIZES_IN_POINTS = {
  carta: { ancho: 612, alto: 792 },
  a4: { ancho: 595.28, alto: 841.89 },
  a5: { ancho: 419.53, alto: 595.28 },
} as const;

/** Tamaño de página que corresponde a las opciones: A5 para el estilo libro, el elegido para el manuscrito. */
export const bookPageSize = (options: ExportOptions) =>
  options.style === "libro" ? PAGE_SIZES_IN_POINTS.a5 : PAGE_SIZES_IN_POINTS[options.pageSize];

/** Textos que agrega la exportación (portada y final), en el idioma del libro. */
export function exportAddedTexts(language: "en" | "es") {
  return language === "es"
    ? { beforeAuthor: "por", alFinal: "FIN", wordCountLabel: (amount: number) => `aprox. ${amount.toLocaleString("es")} palabras` }
    : { beforeAuthor: "by", alFinal: "END", wordCountLabel: (amount: number) => `about ${amount.toLocaleString("en-US")} words` };
}

/** Apellido del autor para el encabezado del manuscrito (la última palabra del nombre). */
export const authorSurname = (authorName: string) => authorName.trim().split(/\s+/).pop() ?? "";

/** Encabezado del manuscrito sin el número de página: «Apellido / Título / ». */
export const manuscriptHeader = (authorName: string, bookTitle: string) =>
  [authorSurname(authorName), bookTitle].filter(Boolean).join(" / ") + " / ";

/** Palabras redondeadas para la portada del manuscrito: a la centena en textos cortos, al millar en novelas. */
export function roundedWordsForTitlePage(wordCount: number): number {
  if (wordCount < 1000) return Math.max(100, Math.round(wordCount / 100) * 100);
  return wordCount < 17500 ? Math.round(wordCount / 100) * 100 : Math.round(wordCount / 1000) * 1000;
}

/** Texto del conteo de la portada, por ejemplo «aprox. 82.000 palabras». */
export const wordCountText = (wordCount: number, texts: ReturnType<typeof exportAddedTexts>) =>
  texts.wordCountLabel(roundedWordsForTitlePage(wordCount));

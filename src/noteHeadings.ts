// Títulos de una nota: las líneas de título de Markdown (`#`, `##`, …), que la barra lateral
// muestra bajo la nota visible como índice para saltar dentro del documento, igual que en Left.

export interface NoteHeading {
  /** Texto del título sin los `#`. */
  text: string;
  /** Nivel del título: 1 para `#`, 2 para `##`, etc. */
  level: number;
  /** Posición (en caracteres) del inicio de su línea dentro de la nota. */
  position: number;
}

/**
 * Recorre la nota línea por línea y devuelve sus títulos en orden. Ignora lo que esté dentro de
 * bloques de código (```), donde `#` suele ser un comentario.
 */
export function extractNoteHeadings(noteText: string): NoteHeading[] {
  const headings: NoteHeading[] = [];
  let linePosition = 0;
  let isInsideCodeBlock = false;
  for (const linea of noteText.split("\n")) {
    if (/^\s*(```|~~~)/.test(linea)) isInsideCodeBlock = !isInsideCodeBlock;
    else if (!isInsideCodeBlock) {
      const headingParts = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(linea);
      if (headingParts) {
        headings.push({ text: headingParts[2], level: headingParts[1].length, position: linePosition });
      }
    }
    linePosition += linea.length + 1;
  }
  return headings;
}

/** Índice del título en el que está `posicionDelCursor` (el último título antes de ella), o -1. */
export function headingIndexAtPosition(headings: NoteHeading[], cursorPosition: number): number {
  let foundIndex = -1;
  for (let i = 0; i < headings.length && headings[i].position <= cursorPosition; i++) foundIndex = i;
  return foundIndex;
}

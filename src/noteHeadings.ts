// A note's headings: the Markdown heading lines (`#`, `##`, …), which the sidebar shows under the
// visible note as an index to jump within the document, as in Left.

export interface NoteHeading {
  /** Heading text without the `#`s. */
  text: string;
  /** Heading level: 1 for `#`, 2 for `##`, etc. */
  level: number;
  /** Position (in characters) of the start of its line in the note. */
  position: number;
}

/**
 * Goes through the note line by line and returns its headings in order. Ignores what's inside
 * code blocks (```), where `#` is usually a comment.
 */
export function extractNoteHeadings(noteText: string): NoteHeading[] {
  const headings: NoteHeading[] = [];
  let linePosition = 0;
  let isInsideCodeBlock = false;
  for (const line of noteText.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) isInsideCodeBlock = !isInsideCodeBlock;
    else if (!isInsideCodeBlock) {
      const headingParts = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
      if (headingParts) {
        headings.push({ text: headingParts[2], level: headingParts[1].length, position: linePosition });
      }
    }
    linePosition += line.length + 1;
  }
  return headings;
}

/** Index of the heading `cursorPosition` is in (the last heading before it), or -1. */
export function headingIndexAtPosition(headings: NoteHeading[], cursorPosition: number): number {
  let foundIndex = -1;
  for (let i = 0; i < headings.length && headings[i].position <= cursorPosition; i++) foundIndex = i;
  return foundIndex;
}

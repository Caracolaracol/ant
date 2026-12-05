// What's known about each note open in the window. The note's live text is held by the editor
// (CodeMirror); here goes what the rest of the interface needs: its file, whether it has unsaved
// changes, the last known text (to count words and find headings, updated after a pause) and
// what's in its file (to notice if it changed outside Ant).

/** An open note. */
export interface OpenNote {
  /**
   * The note's identifier in the editor. Notes with a file always use the same one for the same
   * path (`fileNoteId`), so the editor recognizes them when they open again.
   */
  id: string;
  /** Path of its file, or `null` if it's a new note not saved yet. */
  filePath: string | null;
  /**
   * The note's last known text. It isn't updated on every keystroke (that would make typing slow
   * in long notes) but after a pause; the exact text is asked from the editor.
   */
  lastKnownText: string;
  /** Whether it has changes that aren't in its file yet. */
  hasUnsavedChanges: boolean;
  /**
   * What's in its file as of the last time Ant read or saved it (`null` if it has no file). Used
   * to notice whether the file changed outside Ant and not overwrite those changes.
   */
  textOnDisk: string | null;
}

let newNoteCounter = 0;

/** A new blank note, without a file: Cmd+N's when no chamber is open. */
export const createBlankNote = (): OpenNote => ({
  id: `new-note-${++newNoteCounter}`,
  filePath: null,
  lastKnownText: "",
  hasUnsavedChanges: false,
  textOnDisk: null,
});

/**
 * Identifier of a file's note: always the same for the same path, so the editor recognizes it
 * when it opens again and recovers its cursor and undo history.
 */
export const fileNoteId = (filePath: string) => `archivo:${filePath}`;

/**
 * Whether a note is a blank note (without file or text). That one isn't listed in the sidebar and
 * is discarded by itself when another opens.
 */
export const isBlankNote = (note: OpenNote) =>
  !note.filePath && !note.lastKnownText && !note.hasUnsavedChanges;

/**
 * Whether a note waits for the user to save it: only new ones (without a file) with something
 * written. The rest save themselves, so they aren't marked (the mark would flicker while typing).
 */
export const waitsToBeSaved = (note: OpenNote) => note.hasUnsavedChanges && !note.filePath;

/**
 * With tabs: the open notes after opening `openingNote`. Blank notes (without file or text) are
 * discarded; if the note was already open it stays in its place, with its data updated, and if
 * not, it's added right after the visible one (or at the end, if none is visible).
 */
export function notesWithOpened(openNotes: OpenNote[], openingNote: OpenNote, visibleNoteId: string | null): OpenNote[] {
  const remainingNotes = openNotes.filter((note) => note.id === openingNote.id || !isBlankNote(note));
  if (remainingNotes.some((note) => note.id === openingNote.id)) {
    return remainingNotes.map((note) => (note.id === openingNote.id ? openingNote : note));
  }
  const visiblePosition = remainingNotes.findIndex((note) => note.id === visibleNoteId);
  const newNotes = [...remainingNotes];
  newNotes.splice(visiblePosition === -1 ? newNotes.length : visiblePosition + 1, 0, openingNote);
  return newNotes;
}

/**
 * Which note shows after closing the one at `closingPosition`: the one that takes its place (the
 * one on the right) or, if it was the last, the one on the left; `null` if none is left.
 */
export function noteShownAfterClose(remainingNotes: OpenNote[], closingPosition: number): OpenNote | null {
  return remainingNotes[Math.min(closingPosition, remainingNotes.length - 1)] ?? null;
}

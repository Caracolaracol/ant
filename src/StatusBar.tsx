// Status bar, at the bottom of the window: on the left the name of the visible note (with `*` if
// it's a new unsaved note) and on the right the count of words, lines and characters, or the
// last error if there is one (permissions, full disk, a file changed outside Ant…). With no note
// open, it stays empty (except for an error).

import { useMemo } from "react";
import { countWordsLinesAndCharacters } from "./textCount";
import { useUiText } from "./language";

interface Props {
  /** Name of the visible note, or `null` if none is open. */
  noteName: string | null;
  /** Whether the note waits for the user to save it (a new note with something written). */
  waitsToBeSaved: boolean;
  /** Text to count: the note's last known text (updated after a typing pause), or `null` without a note. */
  textToCount: string | null;
  /** Error to show instead of the count, or `null`. */
  errorMessage: string | null;
}

export function StatusBar({ noteName, waitsToBeSaved, textToCount, errorMessage }: Props) {
  const uiText = useUiText();
  // Counting goes through the whole note: it's only recomputed when the text to count changes.
  const { wordCount, lineCount, characterCount } = useMemo(
    () => countWordsLinesAndCharacters(textToCount ?? ""),
    [textToCount],
  );
  return (
    <footer className="status-bar">
      <span>{noteName && (waitsToBeSaved ? `${noteName} *` : noteName)}</span>
      {errorMessage ? (
        <span className="status-bar-error">{errorMessage}</span>
      ) : (
        textToCount !== null && <span>{uiText.count(wordCount, lineCount, characterCount)}</span>
      )}
    </footer>
  );
}

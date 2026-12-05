// Count of words, lines and characters of a text, for the status bar. It's separate (and not in
// `StatusBar.tsx`) so it can be tested with `node --test` (see `test/unit/`).

/** Counts the words, lines and characters of a text. */
export function countWordsLinesAndCharacters(text: string) {
  const trimmedText = text.trim();
  return {
    wordCount: trimmedText ? trimmedText.split(/\s+/).length : 0,
    lineCount: text.split("\n").length,
    characterCount: text.length,
  };
}

// Conteo de palabras, líneas y caracteres de un texto, para la barra de estado. Está aparte (y no
// en `StatusBar.tsx`) para poder probarlo con `node --test` (ver `test/unit/`).

/** Cuenta palabras, líneas y caracteres de un texto. */
export function countWordsLinesAndCharacters(text: string) {
  const trimmedText = text.trim();
  return {
    wordCount: trimmedText ? trimmedText.split(/\s+/).length : 0,
    lineCount: text.split("\n").length,
    characterCount: text.length,
  };
}

// Barra de estado, al pie de la ventana: a la izquierda el nombre de la nota visible (con `*` si
// es una nota nueva sin guardar) y a la derecha el conteo de palabras, líneas y caracteres, o el
// último error si lo hay (permisos, disco lleno, un archivo cambiado fuera de Ant…). Sin ninguna
// nota abierta, queda vacía (salvo un error).

import { useMemo } from "react";
import { countWordsLinesAndCharacters } from "./textCount";
import { useUiText } from "./language";

interface Props {
  /** Nombre de la nota visible, o `null` si no hay ninguna abierta. */
  noteName: string | null;
  /** Si la nota espera que el usuario la guarde (nota nueva con algo escrito). */
  waitsToBeSaved: boolean;
  /** Texto con que se cuenta: el último conocido de la nota (al día tras una pausa al escribir), o `null` sin nota. */
  textToCount: string | null;
  /** Error que mostrar en vez del conteo, o `null`. */
  errorMessage: string | null;
}

export function StatusBar({ noteName, waitsToBeSaved, textToCount, errorMessage }: Props) {
  const uiText = useUiText();
  // El conteo recorre la nota entera: solo se recalcula cuando cambia el texto para contar.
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

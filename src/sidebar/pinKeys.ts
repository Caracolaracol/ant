// Fijados de la barra lateral: qué es cada uno y con qué icono se dibuja. En los ajustes cada
// fijado es un texto (su clave): la ruta de una nota o carpeta, o `ruta#título` para un capítulo
// (un título `#` dentro de una nota). El icono elegido se guarda aparte, en `Ajustes.iconos`.

/** Un fijado ya interpretado: su clave, la ruta de su nota o carpeta y, si es un capítulo, su título. */
export interface Pin {
  clave: string;
  ruta: string;
  chapterTitle: string | null;
}

/** `ruta-de-una-nota.md#Título`: lo que sigue al primer `#` después de la extensión es el título. */
const CHAPTER_KEY_PATTERN = /^(.*?\.(?:md|markdown|txt))#(.+)$/i;

/** Interpreta la clave de un fijado. */
export function parsePinKey(clave: string): Pin {
  const chapterParts = CHAPTER_KEY_PATTERN.exec(clave);
  return chapterParts
    ? { clave, ruta: chapterParts[1], chapterTitle: chapterParts[2] }
    : { clave, ruta: clave, chapterTitle: null };
}

/** Clave con la que se fija un capítulo de una nota. */
export const chapterKey = (notePath: string, chapterTitle: string) => `${notePath}#${chapterTitle}`;

/** Tipo de un fijado, que decide su icono por defecto. */
export type PinKind = "carpeta" | "nota" | "capitulo";

/** Icono de cada tipo de fijado mientras el usuario no elija otro (nombres de `icons.ts`). */
export const DEFAULT_ICON_BY_KIND: Record<PinKind, string> = {
  carpeta: "folder",
  nota: "file-text",
  capitulo: "bookmark",
};

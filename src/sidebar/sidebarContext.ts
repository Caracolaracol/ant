// Lo que comparten las piezas de la barra lateral (`FilasDelArbol`, `Fijados`): la nota visible y
// sus títulos, qué carpetas están desplegadas, qué está fijado, el menú de clic
// derecho (y sus opciones) y lo que se hace al elegir algo. `BarraLateral` lo provee y cada fila lo lee con
// `useBarraLateral()`, así no hay que pasarlo de componente en componente.

import { createContext, useContext } from "react";
import type { NoteHeading } from "../noteHeadings";
import type { MenuOption } from "../ContextMenu";
import type { OpenNote } from "../openNotes/openNote";

export interface SidebarData {
  /** Nota del editor si pertenece a la cámara abierta. */
  visibleNote: OpenNote | undefined;
  /** Ruta en la cámara, para resaltar la fila o fijar sus títulos como capítulos. */
  visibleNotePath: string | null;
  /** Con pestañas, las rutas de las notas abiertas (se resaltan en el árbol); si no, vacío. */
  openNotePaths: Set<string>;
  /** Títulos (`#`…) de la nota visible. */
  visibleNoteHeadings: NoteHeading[];
  /** Índice del título donde está el cursor, o -1. */
  cursorHeadingIndex: number;
  /** Notas que muestran sus títulos debajo (se despliegan con el botón de la nota activa). */
  notesWithExpandedHeadings: Set<string>;
  toggleHeadings(notePath: string): void;
  /** Carpetas desplegadas, en el árbol o bajo una carpeta fijada. */
  expandedFolders: Set<string>;
  toggleFolder(folderPath: string): void;
  /** Claves de lo fijado en la cámara abierta (lo fijado no se repite en el árbol). */
  visiblePinnedKeys: Set<string>;
  /** Abre el menú de clic derecho con `opciones` donde se hizo el clic. */
  openContextMenu(evento: React.MouseEvent, options: MenuOption[]): void;
  /** Opciones del clic derecho para fijar algo, o para quitarlo si ya está fijado. */
  pinOrUnpinOptions(clave: string): MenuOption[];
  /** Opciones del clic derecho de una nota o carpeta del árbol: crear junto a ella o dentro, fijar y mostrarla en su carpeta. */
  entryOptions(ruta: string, isFolder: boolean): MenuOption[];
  onOpenNoteFromFile(filePath: string): void;
  onJumpToHeading(headingPosition: number): void;
}

export const SidebarContext = createContext<SidebarData | null>(null);

/** Datos compartidos de la barra lateral; solo se puede usar dentro de `BarraLateral`. */
export function useBarraLateral(): SidebarData {
  const data = useContext(SidebarContext);
  if (!data) throw new Error("useBarraLateral se usó fuera de BarraLateral");
  return data;
}

// Filas de la barra lateral: una nota (resaltada si está abierta en una pestaña, con su `*` si espera guardarse y, si es la visible, un
// botoncito al final que despliega o pliega sus títulos debajo), una carpeta (con su flecha y su contenido si está desplegada) y
// el árbol de entradas, que se dibuja recursivamente saltándose lo fijado (ya está arriba).
// Leen lo compartido de `useBarraLateral()`.

import type { TreeEntry } from "../folderTree";
import { waitsToBeSaved } from "../openNotes/openNote";
import { Icon } from "../Icon";
import { useUiText } from "../language";
import { useSidebar } from "./sidebarContext";
import { chapterKey } from "./pinKeys";

/** Sangría en píxeles para un nivel de profundidad del árbol. */
export const indentInPixels = (depthLevel: number) => 4 + depthLevel * 12;

/**
 * Lo que ocupan la flecha de una carpeta y su espacio (`.barra-flecha` de 10 px y 4 px de
 * separación): las notas se corren eso, así su nombre empieza donde empieza el de las carpetas de
 * su mismo nivel (una nota dentro de `_Knowledge` queda alineada con `Moodle`, no con la carpeta).
 */
const ARROW_WIDTH = 14;

/** Nombre de una nota sin su extensión, para mostrarlo en la barra. */
export const nameWithoutExtension = (fileName: string) => fileName.replace(/\.(md|markdown|txt)$/i, "");

/** Títulos de la nota visible, con el título donde está el cursor resaltado. */
function VisibleNoteHeadings({ depthLevel }: { depthLevel: number }) {
  const bar = useSidebar();
  const pinnablePath = bar.visibleNotePath;
  return (
    <>
      {bar.visibleNoteHeadings.map((title, index) => (
        <div
          key={`${title.position}-${title.text}`}
          className={`barra-marcador${index === bar.cursorHeadingIndex ? " actual" : ""}`}
          style={{ paddingLeft: indentInPixels(depthLevel) + ARROW_WIDTH + (title.level - 1) * 10 }}
          onClick={() => bar.onJumpToHeading(title.position)}
          // Clic derecho: fijar el título como capítulo (si la nota está en la cámara).
          onContextMenu={
            pinnablePath
              ? (event) => bar.openContextMenu(event, bar.pinOrUnpinOptions(chapterKey(pinnablePath, title.text)))
              : undefined
          }
        >
          {title.text}
        </div>
      ))}
    </>
  );
}

interface NoteRowProps {
  displayName: string;
  depthLevel: number;
  filePath: string;
  onClick(): void;
  /** El calendario no ofrece el menú contextual que tienen las filas del árbol. */
  hasContextMenu?: boolean;
}

/**
 * Fila de una nota. La visible (activa) lleva al final un botoncito si tiene títulos: los muestra
 * debajo o los esconde. Empiezan escondidos, así abrir una nota no despliega todo de una vez.
 */
export function NoteRow({ displayName, depthLevel, filePath, onClick, hasContextMenu = false }: NoteRowProps) {
  const bar = useSidebar();
  const uiText = useUiText();
  const isVisibleNote = filePath === bar.visibleNotePath;
  // Con pestañas, las notas abiertas se resaltan con un fondo (la visible, además, en negrita).
  const isInATab = bar.openNotePaths.has(filePath);
  const hasHeadings = isVisibleNote && bar.visibleNoteHeadings.length > 0;
  const areHeadingsShown = hasHeadings && bar.notesWithExpandedHeadings.has(filePath);
  return (
    <>
      <div
        className={`barra-nota${isVisibleNote ? " activa" : ""}${isInATab ? " en-pestana" : ""}`}
        style={{ paddingLeft: indentInPixels(depthLevel) + ARROW_WIDTH }}
        onClick={onClick}
        onContextMenu={hasContextMenu ? (event) => bar.openContextMenu(event, bar.entryOptions(filePath, false)) : undefined}
      >
        <span className="barra-nombre">
          {displayName}
          {isVisibleNote && bar.visibleNote && waitsToBeSaved(bar.visibleNote) && " *"}
        </span>
        {hasHeadings && (
          <button
            type="button"
            className={`barra-titulos-boton${areHeadingsShown ? " desplegado" : ""}`}
            aria-expanded={areHeadingsShown}
            title={areHeadingsShown ? uiText.hideHeadings : uiText.showHeadings}
            aria-label={areHeadingsShown ? uiText.hideHeadings : uiText.showHeadings}
            onClick={(event) => {
              event.stopPropagation();
              bar.toggleHeadings(filePath);
            }}
          >
            <Icon iconName="chevron-right" sizeInPixels={13} />
          </button>
        )}
      </div>
      {areHeadingsShown && <VisibleNoteHeadings depthLevel={depthLevel + 1} />}
    </>
  );
}

/** Fila de una carpeta con su flecha y, si está desplegada, su contenido. */
function FolderRow({ folder, depthLevel }: { folder: TreeEntry; depthLevel: number }) {
  const bar = useSidebar();
  const isExpanded = bar.expandedFolders.has(folder.ruta);
  return (
    <div>
      <div
        className="barra-carpeta"
        style={{ paddingLeft: indentInPixels(depthLevel) }}
        onClick={() => bar.toggleFolder(folder.ruta)}
        onContextMenu={(event) => bar.openContextMenu(event, bar.entryOptions(folder.ruta, true))}
      >
        <span className="barra-flecha">{isExpanded ? "▾" : "▸"}</span>
        <span className="barra-nombre">{folder.nombre}</span>
      </div>
      {isExpanded && <TreeEntries entries={folder.hijos} depthLevel={depthLevel + 1} />}
    </div>
  );
}

/** Dibuja las entradas del árbol (carpetas y notas), saltándose las fijadas (ya están arriba). */
export function TreeEntries({ entries, depthLevel }: { entries: TreeEntry[]; depthLevel: number }) {
  const bar = useSidebar();
  return (
    <>
      {entries
        .filter((entry) => !bar.visiblePinnedKeys.has(entry.ruta))
        .map((entry) =>
          entry.esCarpeta ? (
            <FolderRow key={entry.ruta} folder={entry} depthLevel={depthLevel} />
          ) : (
            <NoteRow
              key={entry.ruta}
              displayName={nameWithoutExtension(entry.nombre)}
              depthLevel={depthLevel}
              filePath={entry.ruta}
              onClick={() => bar.onOpenNoteFromFile(entry.ruta)}
              hasContextMenu
            />
          ),
        )}
    </>
  );
}

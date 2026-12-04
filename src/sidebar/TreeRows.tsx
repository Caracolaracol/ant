// Filas de la barra lateral: una nota (resaltada si está abierta en una pestaña, con su `*` si espera guardarse y, si es la visible, un
// botoncito al final que despliega o pliega sus títulos debajo), una carpeta (con su flecha y su contenido si está desplegada) y
// el árbol de entradas, que se dibuja recursivamente saltándose lo fijado (ya está arriba).
// Leen lo compartido de `useBarraLateral()`.

import type { TreeEntry } from "../folderTree";
import { waitsToBeSaved } from "../openNotes/openNote";
import { Icon } from "../Icon";
import { useUiText } from "../language";
import { useBarraLateral } from "./sidebarContext";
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
function VisibleNoteHeadings({ depthLevel: depthLevel }: { depthLevel: number }) {
  const barra = useBarraLateral();
  const pinnablePath = barra.visibleNotePath;
  return (
    <>
      {barra.visibleNoteHeadings.map((title, index) => (
        <div
          key={`${title.position}-${title.text}`}
          className={`barra-marcador${index === barra.cursorHeadingIndex ? " actual" : ""}`}
          style={{ paddingLeft: indentInPixels(depthLevel) + ARROW_WIDTH + (title.level - 1) * 10 }}
          onClick={() => barra.onJumpToHeading(title.position)}
          // Clic derecho: fijar el título como capítulo (si la nota está en la cámara).
          onContextMenu={
            pinnablePath
              ? (evento) => barra.openContextMenu(evento, barra.pinOrUnpinOptions(chapterKey(pinnablePath, title.text)))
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
export function NoteRow({ displayName: nombreVisible, depthLevel: nivelDeProfundidad, filePath: rutaDelArchivo, onClick: alHacerClic, hasContextMenu: tieneMenuContextual = false }: NoteRowProps) {
  const barra = useBarraLateral();
  const uiText = useUiText();
  const isVisibleNote = rutaDelArchivo === barra.visibleNotePath;
  // Con pestañas, las notas abiertas se resaltan con un fondo (la visible, además, en negrita).
  const isInATab = barra.openNotePaths.has(rutaDelArchivo);
  const hasHeadings = isVisibleNote && barra.visibleNoteHeadings.length > 0;
  const areHeadingsShown = hasHeadings && barra.notesWithExpandedHeadings.has(rutaDelArchivo);
  return (
    <>
      <div
        className={`barra-nota${isVisibleNote ? " activa" : ""}${isInATab ? " en-pestana" : ""}`}
        style={{ paddingLeft: indentInPixels(nivelDeProfundidad) + ARROW_WIDTH }}
        onClick={alHacerClic}
        onContextMenu={tieneMenuContextual ? (evento) => barra.openContextMenu(evento, barra.entryOptions(rutaDelArchivo, false)) : undefined}
      >
        <span className="barra-nombre">
          {nombreVisible}
          {isVisibleNote && barra.visibleNote && waitsToBeSaved(barra.visibleNote) && " *"}
        </span>
        {hasHeadings && (
          <button
            type="button"
            className={`barra-titulos-boton${areHeadingsShown ? " desplegado" : ""}`}
            aria-expanded={areHeadingsShown}
            title={areHeadingsShown ? uiText.hideHeadings : uiText.showHeadings}
            aria-label={areHeadingsShown ? uiText.hideHeadings : uiText.showHeadings}
            onClick={(evento) => {
              evento.stopPropagation();
              barra.toggleHeadings(rutaDelArchivo);
            }}
          >
            <Icon iconName="chevron-right" sizeInPixels={13} />
          </button>
        )}
      </div>
      {areHeadingsShown && <VisibleNoteHeadings depthLevel={nivelDeProfundidad + 1} />}
    </>
  );
}

/** Fila de una carpeta con su flecha y, si está desplegada, su contenido. */
function FolderRow({ folder: folder, depthLevel: depthLevel }: { folder: TreeEntry; depthLevel: number }) {
  const barra = useBarraLateral();
  const isExpanded = barra.expandedFolders.has(folder.ruta);
  return (
    <div>
      <div
        className="barra-carpeta"
        style={{ paddingLeft: indentInPixels(depthLevel) }}
        onClick={() => barra.toggleFolder(folder.ruta)}
        onContextMenu={(evento) => barra.openContextMenu(evento, barra.entryOptions(folder.ruta, true))}
      >
        <span className="barra-flecha">{isExpanded ? "▾" : "▸"}</span>
        <span className="barra-nombre">{folder.nombre}</span>
      </div>
      {isExpanded && <TreeEntries entries={folder.hijos} depthLevel={depthLevel + 1} />}
    </div>
  );
}

/** Dibuja las entradas del árbol (carpetas y notas), saltándose las fijadas (ya están arriba). */
export function TreeEntries({ entries: entries, depthLevel: nivelDeProfundidad }: { entries: TreeEntry[]; depthLevel: number }) {
  const barra = useBarraLateral();
  return (
    <>
      {entries
        .filter((entry) => !barra.visiblePinnedKeys.has(entry.ruta))
        .map((entry) =>
          entry.esCarpeta ? (
            <FolderRow key={entry.ruta} folder={entry} depthLevel={nivelDeProfundidad} />
          ) : (
            <NoteRow
              key={entry.ruta}
              displayName={nameWithoutExtension(entry.nombre)}
              depthLevel={nivelDeProfundidad}
              filePath={entry.ruta}
              onClick={() => barra.onOpenNoteFromFile(entry.ruta)}
              hasContextMenu
            />
          ),
        )}
    </>
  );
}

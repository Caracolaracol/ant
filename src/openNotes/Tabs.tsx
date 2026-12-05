// Pestañas de las notas abiertas (Ajustes → Editor → «Notas en pestañas»). Van dentro de la franja
// de arriba de la ventana (`.arrastre`, la que reemplaza la barra de título), sobre la columna del
// editor: esa franja está siempre, así que abrir o cerrar pestañas no mueve el texto. Cada pestaña
// muestra el nombre de la nota (con `*` si es nueva y espera guardarse) y una × para cerrarla; la
// × se ve en la visible y al pasar el mouse. Clic con la rueda también cierra. El espacio libre
// entre pestañas sigue sirviendo para arrastrar la ventana.

import { useEffect, useRef } from "react";
import { Icon } from "../Icon";
import { useUiText } from "../language";
import { fileName } from "../noteFiles";
import { nameWithoutExtension } from "../sidebar/TreeRows";
import { waitsToBeSaved, type OpenNote } from "./openNote";

interface Props {
  openNotes: OpenNote[];
  visibleNoteId: string | null;
  onShowNote(noteId: string): void;
  onCloseNote(noteId: string): void;
}

export function Tabs({ openNotes, visibleNoteId, onShowNote, onCloseNote }: Props) {
  const uiText = useUiText();
  const tabsContainer = useRef<HTMLDivElement>(null);

  // La pestaña visible siempre a la vista (si hay más de las que caben, la fila se desplaza).
  useEffect(() => {
    tabsContainer.current?.querySelector(".pestana.visible")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [visibleNoteId, openNotes.length]);

  return (
    <div className="pestanas" ref={tabsContainer} role="tablist" data-tauri-drag-region>
      {openNotes.map((note) => {
        const esLaVisible = note.id === visibleNoteId;
        const noteName = note.filePath ? nameWithoutExtension(fileName(note.filePath)) : uiText.untitled;
        return (
          <div
            key={note.id}
            role="tab"
            aria-selected={esLaVisible}
            className={`pestana${esLaVisible ? " visible" : ""}`}
            title={note.filePath ?? noteName}
            onMouseDown={(event) => {
              // Rueda del mouse: cerrar; botón principal: mostrarla.
              if (event.button === 1) {
                event.preventDefault();
                onCloseNote(note.id);
              } else if (event.button === 0) onShowNote(note.id);
            }}
          >
            <span className="pestana-nombre">
              {noteName}
              {waitsToBeSaved(note) && " *"}
            </span>
            <button
              type="button"
              className="pestana-cerrar"
              aria-label={uiText.closeTab(noteName)}
              // Sin mousedown: así tocar la × no muestra antes la nota que se cierra.
              onMouseDown={(event) => event.stopPropagation()}
              onClick={() => onCloseNote(note.id)}
            >
              <Icon iconName="x" sizeInPixels={12} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

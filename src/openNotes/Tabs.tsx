// Tabs of the open notes (Settings → Editor → «Notes in tabs»). They go inside the window's top
// strip (`.drag-strip`, the one replacing the title bar), over the editor column: that strip is
// always there, so opening or closing tabs doesn't move the text. Each tab shows the note's name
// (with `*` if it's new and waiting to be saved) and a × to close it; the × shows on the visible
// one and on hover. A middle click also closes. The free space between tabs still works for
// dragging the window.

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

  // The visible tab always in view (if there are more than fit, the row scrolls).
  useEffect(() => {
    tabsContainer.current?.querySelector(".tab.visible")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [visibleNoteId, openNotes.length]);

  return (
    <div className="tabs" ref={tabsContainer} role="tablist" data-tauri-drag-region>
      {openNotes.map((note) => {
        const isVisible = note.id === visibleNoteId;
        const noteName = note.filePath ? nameWithoutExtension(fileName(note.filePath)) : uiText.untitled;
        return (
          <div
            key={note.id}
            role="tab"
            aria-selected={isVisible}
            className={`tab${isVisible ? " visible" : ""}`}
            title={note.filePath ?? noteName}
            onMouseDown={(event) => {
              // Mouse wheel button: close; main button: show it.
              if (event.button === 1) {
                event.preventDefault();
                onCloseNote(note.id);
              } else if (event.button === 0) onShowNote(note.id);
            }}
          >
            <span className="tab-name">
              {noteName}
              {waitsToBeSaved(note) && " *"}
            </span>
            <button
              type="button"
              className="tab-close"
              aria-label={uiText.closeTab(noteName)}
              // No mousedown: that way touching the × doesn't first show the note being closed.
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

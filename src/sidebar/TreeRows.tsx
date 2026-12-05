// Rows of the sidebar: a note (highlighted if it's open in a tab, with its `*` if it waits to be saved and, if it's the visible one, a
// little button at the end that expands or collapses its headings below), a folder (with its arrow and its contents if expanded) and
// the tree of entries, drawn recursively skipping what's pinned (it's already at the top).
// They read what's shared from `useSidebar()`.

import type { TreeEntry } from "../folderTree";
import { waitsToBeSaved } from "../openNotes/openNote";
import { Icon } from "../Icon";
import { useUiText } from "../language";
import { useSidebar } from "./sidebarContext";
import { chapterKey } from "./pinKeys";

/** Indent in pixels for one depth level of the tree. */
export const indentInPixels = (depthLevel: number) => 4 + depthLevel * 12;

/**
 * What a folder's arrow and its gap take (`.sidebar-arrow` of 10 px and 4 px of spacing): notes
 * shift by that, so their name starts where the names of the folders at the same level start (a
 * note inside `_Knowledge` lines up with `Moodle`, not with the folder).
 */
const ARROW_WIDTH = 14;

/** A note's name without its extension, to show it in the sidebar. */
export const nameWithoutExtension = (fileName: string) => fileName.replace(/\.(md|markdown|txt)$/i, "");

/** Headings of the visible note, with the heading where the cursor is highlighted. */
function VisibleNoteHeadings({ depthLevel }: { depthLevel: number }) {
  const bar = useSidebar();
  const pinnablePath = bar.visibleNotePath;
  return (
    <>
      {bar.visibleNoteHeadings.map((title, index) => (
        <div
          key={`${title.position}-${title.text}`}
          className={`sidebar-marker${index === bar.cursorHeadingIndex ? " current" : ""}`}
          style={{ paddingLeft: indentInPixels(depthLevel) + ARROW_WIDTH + (title.level - 1) * 10 }}
          onClick={() => bar.onJumpToHeading(title.position)}
          // Right click: pin the heading as a chapter (if the note is in the chamber).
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
  /** The calendar doesn't offer the context menu the tree rows have. */
  hasContextMenu?: boolean;
}

/**
 * A note's row. The visible (active) one carries a little button at the end if it has headings: it
 * shows them below or hides them. They start hidden, so opening a note doesn't expand everything at once.
 */
export function NoteRow({ displayName, depthLevel, filePath, onClick, hasContextMenu = false }: NoteRowProps) {
  const bar = useSidebar();
  const uiText = useUiText();
  const isVisibleNote = filePath === bar.visibleNotePath;
  // With tabs, the open notes are highlighted with a background (the visible one, also in bold).
  const isInATab = bar.openNotePaths.has(filePath);
  const hasHeadings = isVisibleNote && bar.visibleNoteHeadings.length > 0;
  const areHeadingsShown = hasHeadings && bar.notesWithExpandedHeadings.has(filePath);
  return (
    <>
      <div
        className={`sidebar-note${isVisibleNote ? " active" : ""}${isInATab ? " in-tab" : ""}`}
        style={{ paddingLeft: indentInPixels(depthLevel) + ARROW_WIDTH }}
        onClick={onClick}
        onContextMenu={hasContextMenu ? (event) => bar.openContextMenu(event, bar.entryOptions(filePath, false)) : undefined}
      >
        <span className="sidebar-name">
          {displayName}
          {isVisibleNote && bar.visibleNote && waitsToBeSaved(bar.visibleNote) && " *"}
        </span>
        {hasHeadings && (
          <button
            type="button"
            className={`sidebar-headings-button${areHeadingsShown ? " expanded" : ""}`}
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

/** A folder's row with its arrow and, if expanded, its contents. */
function FolderRow({ folder, depthLevel }: { folder: TreeEntry; depthLevel: number }) {
  const bar = useSidebar();
  const isExpanded = bar.expandedFolders.has(folder.path);
  return (
    <div>
      <div
        className="sidebar-folder"
        style={{ paddingLeft: indentInPixels(depthLevel) }}
        onClick={() => bar.toggleFolder(folder.path)}
        onContextMenu={(event) => bar.openContextMenu(event, bar.entryOptions(folder.path, true))}
      >
        <span className="sidebar-arrow">{isExpanded ? "▾" : "▸"}</span>
        <span className="sidebar-name">{folder.name}</span>
      </div>
      {isExpanded && <TreeEntries entries={folder.children} depthLevel={depthLevel + 1} />}
    </div>
  );
}

/** Draws the tree entries (folders and notes), skipping the pinned ones (already at the top). */
export function TreeEntries({ entries, depthLevel }: { entries: TreeEntry[]; depthLevel: number }) {
  const bar = useSidebar();
  return (
    <>
      {entries
        .filter((entry) => !bar.visiblePinnedKeys.has(entry.path))
        .map((entry) =>
          entry.isFolder ? (
            <FolderRow key={entry.path} folder={entry} depthLevel={depthLevel} />
          ) : (
            <NoteRow
              key={entry.path}
              displayName={nameWithoutExtension(entry.name)}
              depthLevel={depthLevel}
              filePath={entry.path}
              onClick={() => bar.onOpenNoteFromFile(entry.path)}
              hasContextMenu
            />
          ),
        )}
    </>
  );
}

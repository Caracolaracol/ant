// What the sidebar pieces share (`TreeEntries`, `Pinned`): the visible note and its headings,
// which folders are expanded, what's pinned, the right-click menu (and its options) and what's
// done when something is chosen. `Sidebar` provides it and each row reads it with `useSidebar()`,
// so it doesn't have to be passed from component to component.

import { createContext, useContext } from "react";
import type { NoteHeading } from "../noteHeadings";
import type { MenuOption } from "../ContextMenu";
import type { OpenNote } from "../openNotes/openNote";

export interface SidebarData {
  /** The editor's note if it belongs to the open chamber. */
  visibleNote: OpenNote | undefined;
  /** Path in the chamber, to highlight the row or pin its headings as chapters. */
  visibleNotePath: string | null;
  /** With tabs, the paths of the open notes (highlighted in the tree); otherwise, empty. */
  openNotePaths: Set<string>;
  /** Headings (`#`…) of the visible note. */
  visibleNoteHeadings: NoteHeading[];
  /** Index of the heading where the cursor is, or -1. */
  cursorHeadingIndex: number;
  /** Notes that show their headings below (expanded with the active note's button). */
  notesWithExpandedHeadings: Set<string>;
  toggleHeadings(notePath: string): void;
  /** Expanded folders, in the tree or under a pinned folder. */
  expandedFolders: Set<string>;
  toggleFolder(folderPath: string): void;
  /** Keys of what's pinned in the open chamber (what's pinned isn't repeated in the tree). */
  visiblePinnedKeys: Set<string>;
  /** Opens the right-click menu with `options` where the click happened. */
  openContextMenu(event: React.MouseEvent, options: MenuOption[]): void;
  /** Right-click options to pin something, or to unpin it if it's already pinned. */
  pinOrUnpinOptions(key: string): MenuOption[];
  /** Right-click options of a tree note or folder: create next to it or inside, pin and show it in its folder. */
  entryOptions(path: string, isFolder: boolean): MenuOption[];
  onOpenNoteFromFile(filePath: string): void;
  onJumpToHeading(headingPosition: number): void;
}

export const SidebarContext = createContext<SidebarData | null>(null);

/** Shared sidebar data; it can only be used inside `Sidebar`. */
export function useSidebar(): SidebarData {
  const data = useContext(SidebarContext);
  if (!data) throw new Error("useSidebar was used outside Sidebar");
  return data;
}

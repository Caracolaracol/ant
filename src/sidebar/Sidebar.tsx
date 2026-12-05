// Sidebar of the main window (the «panel»). Simple on purpose: it has no separator lines, sections
// are separated only by space. From top to bottom:
//   0. In one row, the chamber selector, «Tasks» if there's a task list (the chamber's or the
//      whole anthill's; it swaps the editor for the list, and its `Tasks` folder doesn't show in the
//      tree) and the Settings gear (`TopButtons.tsx`). The chamber selector (`ChamberSelector.tsx`): the open chamber's name, which
//      when touched opens the others to switch chambers (and «New chamber…»). If the chamber is
//      encrypted and locked, the sidebar shows only this.
//   1. The diary mode calendar if the chamber has it, or always if the diary is one for the whole
//      anthill (Settings → Editor; `Calendar.tsx`): the open daily note shows as its marked day (its
//      name isn't repeated below). When switching to a chamber without a diary it collapses with an
//      animation (`CollapsibleSection.tsx`). In that mode the `Daily` folder doesn't show in the tree:
//      daily notes are reached from the calendar.
//   2. The pins (`Pinned.tsx`): folders, notes and chapters pinned with right click → Pin to the
//      top, as a grid of icons.
//   3. The open chamber as a tree of subfolders and notes (`TreeRows.tsx`). In the «Entrance» it's
//      only the loose notes at the anthill's root, and there's no diary (its `Daily` folder would
//      be another chamber).
// Under the visible note its headings (`#`, `##`, …) appear to jump to them, as in Left.
// The right edge isn't visible, but on hover the pointer turns into ↔ and dragging it widens or
// narrows the sidebar (`useEdgeDrag`; a double click goes back to the default width).
// Right click (own menu, `ContextMenu`): on a note or folder, create a note or folder next to it
// or inside, pin it and show it in its folder; on the empty space, create in the chamber.
// What the rows share (visible note, expanded folders, menu…) goes through
// `SidebarContext`.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TreeEntry, folderContaining, foldersContaining, isInside, isInChamber } from "../folderTree";
import { dailyNoteDay, daysWithNoteInDiaryFolder, daysWithNote, findDiaryFolder, diaryFolderPath } from "../diary";
import { useUiText } from "../language";
import { CollapsibleSection } from "./CollapsibleSection";
import type { NoteHeading } from "../noteHeadings";
import { ContextMenu, MenuOption } from "../ContextMenu";
import { showFileInFolder } from "../noteFiles";
import type { WhatIsCreated } from "../anthill/NewNoteOrFolder";
import type { OpenNote } from "../openNotes/openNote";
import { Calendar } from "./Calendar";
import { SidebarContext, SidebarData } from "./sidebarContext";
import { TreeEntries } from "./TreeRows";
import { Pinned } from "./Pinned";
import { ChamberSelector } from "./ChamberSelector";
import { SettingsButton, TasksButton, type TasksState } from "./TopButtons";
import { parsePinKey } from "./pinKeys";
import { useEdgeDrag } from "./useEdgeDrag";

interface Props {
  /** Folder of the open chamber, or `null` if there's none. */
  chamberFolder: string | null;
  /** Name of the open chamber (`ENTRANCE_CHAMBER` for the «Entrance»), or `null`. */
  openChamberName: string | null;
  /** Whether the open chamber is the «Entrance»: only the loose notes at the anthill's root are its own. */
  isChamberEntrance: boolean;
  /**
   * Whether the open chamber is encrypted and locked (or it isn't known yet): the sidebar shows
   * only the chamber selector, nothing of what's inside.
   */
  isChamberLocked: boolean;
  /** The anthill's chambers, for the selector, and which are encrypted (they carry a padlock). */
  anthillChambers: string[];
  encryptedChambers: string[];
  /** Locks the open chamber (if it's encrypted and unlocked; otherwise, `null`). */
  onLockChamber: (() => void) | null;
  chamberTree: TreeEntry[];
  /** Keys of everything pinned (from the data); only the open chamber's show. */
  pinKeys: string[];
  /** Icon chosen for each pin, by its key. */
  chosenIconsByPin: Record<string, string>;
  /** Whether the open chamber has diary mode (shows the calendar). */
  isDiaryModeOn: boolean;
  /**
   * Diary for the whole anthill (overrides `isDiaryModeOn`): the `Daily` folder at the root and
   * what's inside it. With it, the calendar is in every chamber, also in the «Entrance».
   */
  diaryForWholeAnthill: { folder: string; entries: TreeEntry[] } | null;
  /** The editor's note; the sidebar only highlights it if it belongs to the open chamber. */
  visibleNote: OpenNote | null;
  /** With tabs, the paths of the open notes, highlighted in the tree; without them, `null`. */
  openNotePaths: Set<string> | null;
  /** Headings of the visible note (App computes them after a typing pause). */
  visibleNoteHeadings: NoteHeading[];
  /** Index of the heading where the cursor is, or -1. */
  cursorHeadingIndex: number;
  /** Width of the sidebar in pixels. */
  widthInPixels: number;
  /** Called when releasing the edge after dragging it, with the new width (or `null` for the default). */
  onChangeWidth(widthInPixels: number | null): void;
  onOpenNoteFromFile(filePath: string): void;
  /** Opens a note and takes the cursor to its heading `chapterTitle` (a pinned chapter). */
  onOpenChapter(notePath: string, chapterTitle: string): void;
  /** Opens (or creates) the daily note of `chosenDay`. */
  onOpenDailyNote(chosenDay: Date): void;
  onJumpToHeading(headingPosition: number): void;
  onPin(key: string): void;
  onUnpin(key: string): void;
  /** Changes a pin's icon (`null` goes back to the default). */
  onChangePinIcon(key: string, icon: string | null): void;
  onOpenChamber(chamberName: string): void;
  onRequestNewChamber(): void;
  /** Asks to create a note or folder inside `parentFolder` (opens the name dialog). */
  onRequestCreate(whatIsCreated: WhatIsCreated, parentFolder: string): void;
  /** Just-created folder: it's expanded (with those containing it) so it shows. */
  justCreatedFolder: string | null;
  /**
   * The open chamber's tasks (if it has a list): whether they show now, how many remain open and
   * what to do when its button is touched; `null` if it has none. Their files aren't shown in the tree.
   */
  tasks: (TasksState & { hiddenPaths: string[] }) | null;
  onOpenSettings(): void;
}

export function Sidebar(props: Props) {
  const { chamberFolder, isChamberEntrance, chamberTree } = props;
  /** Whether a path belongs to the open chamber (in the «Entrance», only what's loose at the root). */
  const isFromChamber = (path: string) => chamberFolder !== null && isInChamber(path, chamberFolder, isChamberEntrance);
  const uiText = useUiText();
  const visibleNote = props.visibleNote?.filePath && isFromChamber(props.visibleNote.filePath) ? props.visibleNote : undefined;
  const visibleNotePath = visibleNote?.filePath ?? null;

  const sidebarElement = useRef<HTMLElement>(null);
  const onEdgePress = useEdgeDrag(sidebarElement, props.onChangeWidth);

  // Days with a note in `Daily/` (the chamber's or the whole anthill's), to mark them in the
  // calendar (only recomputed if the tree changes).
  const { diaryForWholeAnthill } = props;
  const daysWithDiaryNote = useMemo(
    () => (diaryForWholeAnthill ? daysWithNoteInDiaryFolder(diaryForWholeAnthill.entries) : daysWithNote(chamberTree)),
    [diaryForWholeAnthill, chamberTree],
  );

  // Expanded folders. When a note opens, those containing it expand.
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!chamberFolder || !visibleNotePath) return;
    const containingFolders = foldersContaining(visibleNotePath, chamberFolder);
    setExpandedFolders((expandedSet) =>
      containingFolders.every((folder) => expandedSet.has(folder)) ? expandedSet : new Set([...expandedSet, ...containingFolders]),
    );
  }, [chamberFolder, visibleNotePath]);

  // Notes showing their headings: they start collapsed and the user expands them with the button
  // that appears on the active note. They're remembered while the app is open.
  const [notesWithExpandedHeadings, setNotesWithExpandedHeadings] = useState<Set<string>>(new Set());
  /** Shows or hides a note's headings. */
  const toggleHeadings = (notePath: string) =>
    setNotesWithExpandedHeadings((expandedSet) => {
      const newOnes = new Set(expandedSet);
      if (!newOnes.delete(notePath)) newOnes.add(notePath);
      return newOnes;
    });

  // When a folder is created, it and those containing it expand, so it shows in the tree.
  const { justCreatedFolder } = props;
  useEffect(() => {
    if (!chamberFolder || !justCreatedFolder) return;
    const foldersToExpand = [justCreatedFolder, ...foldersContaining(justCreatedFolder, chamberFolder)];
    setExpandedFolders((expandedSet) => new Set([...expandedSet, ...foldersToExpand]));
  }, [chamberFolder, justCreatedFolder]);

  /** Expands or collapses a folder. */
  const toggleFolder = useCallback((folderPath: string) => {
    setExpandedFolders((expandedSet) => {
      const newOnes = new Set(expandedSet);
      if (!newOnes.delete(folderPath)) newOnes.add(folderPath);
      return newOnes;
    });
  }, []);

  // Right-click menu open (position and options), or null.
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; options: MenuOption[] } | null>(null);
  const closeContextMenu = useCallback(() => setContextMenu(null), []);

  // Only the pins inside the open chamber count: when changing chambers, each one shows its own.
  const visiblePinned = chamberFolder
    ? props.pinKeys.map(parsePinKey).filter((pinnedItem) => isFromChamber(pinnedItem.path))
    : [];

  // With diary mode on, the `Daily` folder is hidden from the tree and its open note shows under
  // the calendar. The existing `Daily` folder is used (even if lowercase) or, if not, where it will
  // be created. With a diary per chamber, the «Entrance» has none: its `Daily` would be another
  // chamber. The diary for the whole anthill is outside the chambers, so it isn't in the tree.
  const diaryFolder = diaryForWholeAnthill
    ? diaryForWholeAnthill.folder
    : props.isDiaryModeOn && chamberFolder && !isChamberEntrance
      ? (findDiaryFolder(chamberTree)?.path ?? diaryFolderPath(chamberFolder))
      : null;
  // With a task list, its `todo.txt` and `done.txt` don't show either: they're seen with the Tasks button.
  const hiddenPathSet = new Set([...(diaryFolder ? [diaryFolder] : []), ...(props.tasks?.hiddenPaths ?? [])]);
  const treeWithoutHidden = hiddenPathSet.size ? chamberTree.filter((entry) => !hiddenPathSet.has(entry.path)) : chamberTree;
  // The editor's daily note (also the shared diary's, which isn't the open chamber's).
  const editorPath = props.visibleNote?.filePath ?? null;
  const visibleDailyNotePath = diaryFolder && editorPath && isInside(editorPath, diaryFolder)
    ? editorPath : null;

  /** Right-click options to pin something, or to unpin it if it's already pinned. */
  function pinOrUnpinOptions(key: string): MenuOption[] {
    return props.pinKeys.includes(key)
      ? [{ text: uiText.unpin, icon: "pin-off", onChoose: () => props.onUnpin(key) }]
      : [{ text: uiText.pinToTop, icon: "pin", onChoose: () => props.onPin(key) }];
  }

  /**
   * Right-click options to create a note or folder in `createFolderTarget`. In the «Entrance»
   * folders aren't created: a folder at the anthill's root would be another chamber.
   */
  function createOptionsIn(createFolderTarget: string): MenuOption[] {
    const options: MenuOption[] = [
      { text: uiText.newNoteMenu, icon: "file-plus", onChoose: () => props.onRequestCreate("note", createFolderTarget) },
    ];
    if (!isChamberEntrance) {
      options.push({ text: uiText.newFolderMenu, icon: "folder-plus", onChoose: () => props.onRequestCreate("folder", createFolderTarget) });
    }
    return options;
  }

  // What the tree rows and the pins share. The open daily note isn't repeated under the calendar:
  // the marked day is enough there.
  const sharedData: SidebarData = {
    visibleNote,
    visibleNotePath,
    openNotePaths: props.openNotePaths ?? new Set(),
    visibleNoteHeadings: props.visibleNoteHeadings,
    cursorHeadingIndex: props.cursorHeadingIndex,
    notesWithExpandedHeadings,
    toggleHeadings,
    expandedFolders,
    toggleFolder,
    visiblePinnedKeys: new Set(visiblePinned.map((pinnedItem) => pinnedItem.key)),
    openContextMenu(event, options) {
      event.preventDefault();
      event.stopPropagation();
      setContextMenu({ x: event.clientX, y: event.clientY, options });
    },
    pinOrUnpinOptions,
    entryOptions: (path, isFolder) => [
      // Inside the folder, or next to the note.
      ...createOptionsIn(isFolder ? path : folderContaining(path)),
      ...pinOrUnpinOptions(path).map((option, i) => (i === 0 ? { ...option, isSeparatedFromPrevious: true } : option)),
      { text: uiText.showInFinder, icon: "folder-open", onChoose: () => void showFileInFolder(path).catch(() => {}) },
    ],
    onOpenNoteFromFile: props.onOpenNoteFromFile,
    onJumpToHeading: props.onJumpToHeading,
  };

  return (
    <SidebarContext.Provider value={sharedData}>
      <nav className="sidebar" ref={sidebarElement} style={{ width: props.widthInPixels }}>
        {/* Right click on the empty space: create a note or folder in the chamber. The rows have
            their own menu (and stop the event). */}
        <div
          className="sidebar-content"
          onContextMenu={(event) =>
            chamberFolder && !props.isChamberLocked && sharedData.openContextMenu(event, createOptionsIn(chamberFolder))
          }
        >
          {/* In one row: the chamber selector, the Tasks button (if there's a list) and the gear. */}
          <div className="sidebar-header">
            {chamberFolder && props.openChamberName && (
              <ChamberSelector
                openChamberName={props.openChamberName}
                chamberFolder={chamberFolder}
                anthillChambers={props.anthillChambers}
                encryptedChambers={props.encryptedChambers}
                onOpenChamber={props.onOpenChamber}
                onRequestNewChamber={props.onRequestNewChamber}
                onLockChamber={props.onLockChamber}
              />
            )}
            {props.tasks && <TasksButton tasks={props.tasks} />}
            <SettingsButton onOpenSettings={props.onOpenSettings} />
          </div>
          {!props.isChamberLocked && (
          <>
          {/* The calendar collapses when switching to a chamber without diary mode (and expands when
              coming back to one with a diary): what's below moves up smoothly instead of jumping. */}
          <CollapsibleSection isVisible={diaryFolder !== null}>
            <section className="sidebar-diary">
              <Calendar
                daysWithNote={daysWithDiaryNote}
                visibleNoteDay={dailyNoteDay(visibleDailyNotePath)}
                onChooseDay={props.onOpenDailyNote}
              />
            </section>
          </CollapsibleSection>
          {visiblePinned.length > 0 && (
            <Pinned
              visiblePinned={visiblePinned}
              chamberTree={chamberTree}
              chosenIconsByPin={props.chosenIconsByPin}
              onOpenChapter={props.onOpenChapter}
              onUnpin={props.onUnpin}
              onChangePinIcon={props.onChangePinIcon}
            />
          )}
          {chamberFolder && (
            // No header: the chamber's name is already at the top, in the selector.
            <section className="sidebar-section">
              {treeWithoutHidden.length ? (
                <TreeEntries entries={treeWithoutHidden} depthLevel={0} />
              ) : (
                <div className="sidebar-empty">{uiText.emptyFolder}</div>
              )}
            </section>
          )}
          </>
          )}
        </div>
        {/* Invisible edge to change the width; a double click goes back to the default width. */}
        <div
          className="sidebar-handle"
          title={uiText.barBorder}
          onPointerDown={onEdgePress}
          onDoubleClick={() => props.onChangeWidth(null)}
        />
        {contextMenu && (
          <ContextMenu x={contextMenu.x} y={contextMenu.y} onClose={closeContextMenu} options={contextMenu.options} />
        )}
      </nav>
    </SidebarContext.Provider>
  );
}

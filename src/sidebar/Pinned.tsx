// Sidebar pins: a grid of icons without text, like Zen's or Arc's pinned tabs, with the name in a
// tooltip on hover. Each pin has its kind's icon (folder, note or chapter) until another is
// chosen (right click → Change icon…).
//   · A pinned note opens with a click; a chapter opens its note at that heading.
//   · A pinned folder expands under the grid (one at a time). It expands by itself if it contains
//     the visible note, because what's pinned isn't in the tree and the note wouldn't show elsewhere.
//   · If the visible note is pinned, its row and its headings go under the grid, for the same reason.
//   · What no longer exists in the chamber (deleted or moved) shows dimmed and does nothing.

import { useCallback, useEffect, useState } from "react";
import { TreeEntry, findEntryByPath, isInside } from "../folderTree";
import { useTooltip } from "../Tooltip";
import { Icon } from "../Icon";
import { useUiText } from "../language";
import { fileName } from "../noteFiles";
import { useSidebar } from "./sidebarContext";
import { ChoosePinIcon } from "./ChoosePinIcon";
import { TreeEntries, NoteRow, nameWithoutExtension } from "./TreeRows";
import { Pin, DEFAULT_ICON_BY_KIND, type PinKind } from "./pinKeys";

interface Props {
  /** Pins of the open chamber, already parsed. */
  visiblePinned: Pin[];
  chamberTree: TreeEntry[];
  /** Icon chosen for each pin, by its key. */
  chosenIconsByPin: Record<string, string>;
  onOpenChapter(notePath: string, chapterTitle: string): void;
  onUnpin(key: string): void;
  /** Changes a pin's icon (`null` goes back to its kind's). */
  onChangePinIcon(key: string, icon: string | null): void;
}

export function Pinned({
  visiblePinned,
  chamberTree,
  chosenIconsByPin,
  onOpenChapter,
  onUnpin,
  onChangePinIcon,
}: Props) {
  const bar = useSidebar();
  const uiText = useUiText();
  const nameTooltip = useTooltip();

  // Pinned folder expanded under the grid (one at a time), or null.
  const [expandedPinnedFolder, setExpandedPinnedFolder] = useState<string | null>(null);
  // Icon picker open for a pin (next to the right click), or null.
  const [iconChoice, setIconChoice] = useState<{ x: number; y: number; key: string; currentIcon: string } | null>(null);
  const closeIconChoice = useCallback(() => setIconChoice(null), []);

  // When opening a note inside a pinned folder, that folder expands under the grid.
  const visibleNotePath = bar.visibleNotePath;
  const pinnedKeysAsText = visiblePinned.map((pinnedItem) => pinnedItem.key).join("\n");
  useEffect(() => {
    if (!visibleNotePath || bar.visiblePinnedKeys.has(visibleNotePath)) return;
    const containingFolderOf = visiblePinned.find(
      (pinnedItem) => !pinnedItem.chapterTitle && pinnedItem.path !== visibleNotePath && isInside(visibleNotePath, pinnedItem.path),
    );
    if (containingFolderOf) setExpandedPinnedFolder(containingFolderOf.path);
  }, [visibleNotePath, pinnedKeysAsText]);

  /**
   * Draws a pin's button: its icon, its tooltip with the name and its right-click menu. It's a
   * function and not a component inside another: that way React doesn't recreate it on every
   * render (it would lose the hover state).
   */
  function drawPinButton(pinnedItem: Pin) {
    const treeEntry = findEntryByPath(chamberTree, pinnedItem.path);
    const type: PinKind = pinnedItem.chapterTitle ? "chapter" : treeEntry?.isFolder ? "folder" : "note";
    const pinIcon = chosenIconsByPin[pinnedItem.key] ?? DEFAULT_ICON_BY_KIND[type];
    const noteName = nameWithoutExtension(fileName(pinnedItem.path));
    const displayName = pinnedItem.chapterTitle
      ? `${pinnedItem.chapterTitle} · ${noteName}`
      : treeEntry?.isFolder
        ? treeEntry.name
        : noteName;
    const isVisibleNote = pinnedItem.path === visibleNotePath;
    // A chapter is active if its note is the visible one and the cursor is at its heading.
    const isActive = pinnedItem.chapterTitle
      ? isVisibleNote && bar.visibleNoteHeadings[bar.cursorHeadingIndex]?.text === pinnedItem.chapterTitle
      : type === "note" && isVisibleNote;
    const classes = [
      "pinned",
      isActive && "active",
      !treeEntry && "lost",
      type === "folder" && expandedPinnedFolder === pinnedItem.path && "expanded",
    ].filter(Boolean).join(" ");

    /** Opens the note or chapter, or expands the folder. */
    const onClick = () => {
      nameTooltip.hideTooltip();
      if (!treeEntry) return;
      if (pinnedItem.chapterTitle) onOpenChapter(pinnedItem.path, pinnedItem.chapterTitle);
      else if (treeEntry.isFolder) setExpandedPinnedFolder((expanded) => (expanded === pinnedItem.path ? null : pinnedItem.path));
      else bar.onOpenNoteFromFile(pinnedItem.path);
    };

    return (
      <button
        key={pinnedItem.key}
        className={classes}
        aria-label={displayName}
        onClick={onClick}
        onMouseEnter={(event) =>
          nameTooltip.showTooltip(event.currentTarget, treeEntry ? displayName : `${displayName} — ${uiText.noLongerThere}`)
        }
        onMouseLeave={nameTooltip.hideTooltip}
        onContextMenu={(event) => {
          nameTooltip.hideTooltip();
          const { clientX: x, clientY: y } = event;
          bar.openContextMenu(event, [
            { text: uiText.changeIcon, icon: "palette", onChoose: () => setIconChoice({ x, y, key: pinnedItem.key, currentIcon: pinIcon }) },
            { text: uiText.unpin, icon: "pin-off", onChoose: () => onUnpin(pinnedItem.key) },
          ]);
        }}
      >
        <Icon iconName={pinIcon} sizeInPixels={18} />
      </button>
    );
  }

  const expandedFolder =
    expandedPinnedFolder && bar.visiblePinnedKeys.has(expandedPinnedFolder)
      ? findEntryByPath(chamberTree, expandedPinnedFolder)
      : undefined;
  return (
    <section className="sidebar-section sidebar-pinned" aria-label={uiText.pinned}>
      <div className="pinned-grid">
        {visiblePinned.map(drawPinButton)}
      </div>
      {visibleNotePath && bar.visiblePinnedKeys.has(visibleNotePath) && (
        <div className="pinned-folder">
          <NoteRow
            displayName={nameWithoutExtension(fileName(visibleNotePath))}
            depthLevel={0}
            filePath={visibleNotePath}
            onClick={() => bar.onOpenNoteFromFile(visibleNotePath)}
            hasContextMenu
          />
        </div>
      )}
      {expandedFolder && (
        <div className="pinned-folder">
          <div className="sidebar-heading">{expandedFolder.name}</div>
          <TreeEntries entries={expandedFolder.children} depthLevel={0} />
        </div>
      )}
      {iconChoice && (
        <ChoosePinIcon
          x={iconChoice.x}
          y={iconChoice.y}
          currentIcon={iconChoice.currentIcon}
          onChooseIcon={(chosenIcon) => onChangePinIcon(iconChoice.key, chosenIcon)}
          onClose={closeIconChoice}
        />
      )}
      {nameTooltip.tooltipToRender}
    </section>
  );
}

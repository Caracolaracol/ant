// Chamber selector, at the top of the sidebar: the open chamber's name inside a dug chamber, like
// the website's (`DugHollow`), and, when clicked, it opens the list of the anthill's chambers (the open one with ✓, the «Entrance»
// first if there are loose notes, the encrypted ones with a padlock) to switch to another,
// «Lock now» if the open one is encrypted and unlocked, and at the end «New chamber…».

import { useCallback, useState } from "react";
import { isEntrance, chamberDisplayName } from "../anthill/anthill";
import { DugHollow } from "../DugHollow";
import { Icon } from "../Icon";
import { useUiText } from "../language";
import { ContextMenu, type MenuOption } from "../ContextMenu";

interface Props {
  /** (Folder) name of the open chamber, or `ENTRANCE_CHAMBER`. */
  openChamberName: string;
  /** Path of the open chamber, to show it on hover. */
  chamberFolder: string;
  anthillChambers: string[];
  /** Encrypted chambers (they carry a padlock). */
  encryptedChambers: string[];
  onOpenChamber(chamberName: string): void;
  onRequestNewChamber(): void;
  /** Locks the open chamber, if it's encrypted and unlocked (otherwise, `null`). */
  onLockChamber: (() => void) | null;
}

export function ChamberSelector(props: Props) {
  const { openChamberName, anthillChambers } = props;
  const uiText = useUiText();
  // Position of the open list (under the button), or null if it's closed.
  const [listPosition, setListPosition] = useState<{ x: number; y: number } | null>(null);
  const closeList = useCallback(() => setListPosition(null), []);

  /** Opens the list under the button, or closes it if it was open. */
  const toggleList = (selectorButton: HTMLElement) => {
    if (listPosition) return closeList();
    const buttonRect = selectorButton.getBoundingClientRect();
    setListPosition({ x: buttonRect.left, y: buttonRect.bottom + 8 });
  };

  const listOptions: MenuOption[] = [
    ...anthillChambers.map((chamberName) => ({
      text: chamberDisplayName(chamberName, uiText.entry),
      isChecked: chamberName === openChamberName,
      icon: props.encryptedChambers.includes(chamberName) ? "lock" : undefined,
      onChoose: () => chamberName !== openChamberName && props.onOpenChamber(chamberName),
    })),
    ...(props.onLockChamber
      ? [{ text: uiText.lockNow, icon: "lock", isSeparatedFromPrevious: true, onChoose: props.onLockChamber }]
      : []),
    { text: uiText.newChamberButton, icon: "folder-plus", isSeparatedFromPrevious: true, onChoose: props.onRequestNewChamber },
  ];

  return (
    <>
      <DugHollow shape="chamber" irregularity={3.2} className={`chamber-selector-hollow${listPosition ? " open" : ""}`}>
      <button
        className="chamber-selector"
        title={isEntrance(openChamberName) ? uiText.entranceHelp : props.chamberFolder}
        aria-label={uiText.switchToChamber}
        aria-expanded={Boolean(listPosition)}
        // Without this, mousedown would close the open list and the click would open it again.
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => toggleList(event.currentTarget)}
      >
        <span className="chamber-selector-name">{chamberDisplayName(openChamberName, uiText.entry)}</span>
        {props.encryptedChambers.includes(openChamberName) && (
          <span className="chamber-selector-lock" title={uiText.encryptedChamberLock}>
            <Icon iconName={props.onLockChamber ? "lock-open" : "lock"} sizeInPixels={12} />
          </span>
        )}
        <Icon iconName="chevrons-up-down" sizeInPixels={13} />
      </button>
      </DugHollow>
      {listPosition && (
        <ContextMenu x={listPosition.x} y={listPosition.y} options={listOptions} onClose={closeList} />
      )}
    </>
  );
}

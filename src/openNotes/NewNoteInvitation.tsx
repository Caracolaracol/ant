// What shows in place of the editor when no note is open (on the first start, or after closing
// the last one): an invitation to start a new note, with a button that creates it at the open
// chamber's root (asking for its name, like Cmd+N), or to open one from the panel.

import { Icon } from "../Icon";
import { useUiText } from "../language";

interface Props {
  /** Display name of the open chamber, where the note will be created. */
  chamberName: string;
  /** «New note» shortcut as it reads (`⌘N`, or the one the user chose). */
  newNoteShortcut: string;
  onCreateNewNote(): void;
}

export function NewNoteInvitation({ chamberName, newNoteShortcut, onCreateNewNote }: Props) {
  const uiText = useUiText();
  return (
    <div className="invitation">
      <div className="invitation-icon">
        <Icon iconName="file-plus" sizeInPixels={26} />
      </div>
      <h1>{uiText.noOpenNoteTitle}</h1>
      <p>{uiText.noOpenNoteText(chamberName)}</p>
      <button className="invitation-button" onClick={onCreateNewNote}>
        {uiText.newNoteTitle}
        <kbd>{newNoteShortcut}</kbd>
      </button>
    </div>
  );
}

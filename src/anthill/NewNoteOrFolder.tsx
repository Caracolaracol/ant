// «New note» or «New folder» dialog. The note is requested with Cmd+N or right click → New
// note…; the folder, with right click → New folder… in the chamber's tree. It asks for the name
// (proposes «Untitled» or «New folder», already selected to type over it) and says where it'll be
// created. On confirming, Rust creates the empty note (`create_new_note`) or the folder
// (`create_new_folder`), never overwriting an existing one, and whoever asked receives its path.
// Closes with Escape, the × or a click outside.

import { FormEvent, useEffect, useState } from "react";
import { createNewNote } from "../noteFiles";
import { useUiText } from "../language";
import { createNewFolder } from "./anthill";
import "./Anthill.css";

/** What's created: a note (`.md`) or a folder. */
export type WhatIsCreated = "note" | "folder";

interface Props {
  whatIsCreated: WhatIsCreated;
  parentFolder: string;
  /** Where it's created, as shown («Novel / Book I»). */
  visiblePlace: string;
  /** Receives the path of the just-created note or folder. */
  onCreate(createdPath: string): void | Promise<void>;
  onClose(): void;
}

export function NewNoteOrFolder({ whatIsCreated, parentFolder, visiblePlace, onCreate, onClose }: Props) {
  const uiText = useUiText();
  const isFolder = whatIsCreated === "folder";
  const [name, setName] = useState(isFolder ? uiText.proposedFolderName : uiText.proposedNoteName);
  const [isWorking, setIsWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const trimmedName = name.trim();
  const title = isFolder ? uiText.newFolderTitle : uiText.newNoteTitle;

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [onClose]);

  /** Creates the note or folder and hands it over; if it fails (one with that name exists), shows the error. */
  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!trimmedName) return;
    setIsWorking(true);
    setErrorMessage(null);
    try {
      const createdPath = isFolder
        ? await createNewFolder(parentFolder, trimmedName)
        : await createNewNote(parentFolder, trimmedName);
      await onCreate(createdPath);
    } catch (error) {
      setErrorMessage(String(error));
      setIsWorking(false);
    }
  };

  return (
    <div className="modal-backdrop modal-on-top" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal new-anthill" role="dialog" aria-label={title}>
        <button className="modal-close" aria-label={uiText.close} onClick={onClose}>×</button>
        <h1>{title}</h1>
        <p className="new-anthill-help">
          {uiText.willBeCreatedIn} <b>{visiblePlace}</b>
        </p>
        <form className="choose-anthill choose-anthill-new" onSubmit={create}>
          <label className="choose-anthill-field">
            <span>{uiText.noteName}</span>
            <input
              value={name}
              autoFocus
              // Selected when it appears: the name is typed over, or Enter keeps the proposed one.
              onFocus={(event) => event.currentTarget.select()}
              spellCheck={false}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <button type="submit" className="choose-anthill-dig" disabled={isWorking || !trimmedName}>
            {isFolder ? uiText.createFolder : uiText.createNote}
          </button>
          {errorMessage && <p className="choose-anthill-error">{errorMessage}</p>}
        </form>
      </div>
    </div>
  );
}

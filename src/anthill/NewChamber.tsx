// «New chamber» dialog over the main window (File → New Chamber… menu or Settings → General).
// Explains in one line what a chamber is and shows the form to dig it inside the anthill. Closes
// with Escape, the × or a click outside.

import { useEffect } from "react";
import { useUiText } from "../language";
import { ChooseChamber } from "./ChooseChamber";

interface Props {
  anthillFolder: string;
  /** Chambers that already exist, so their names aren't proposed as examples. */
  anthillChambers: string[];
  /** Receives the name of the just-dug chamber. */
  onDigChamber(chamberName: string): void | Promise<void>;
  onClose(): void;
}

export function NewChamber({ anthillFolder, anthillChambers, onDigChamber, onClose }: Props) {
  const uiText = useUiText();

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [onClose]);

  return (
    <div className="modal-backdrop modal-on-top" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal new-anthill" role="dialog" aria-label={uiText.newChamber}>
        <button className="modal-close" aria-label={uiText.close} onClick={onClose}>×</button>
        <h1>{uiText.newChamber}</h1>
        <p className="new-anthill-help">{uiText.newChamberHelp}</p>
        <ChooseChamber
          anthillFolder={anthillFolder}
          existingChambers={anthillChambers}
          onChooseChamber={onDigChamber}
          focusNameOnMount
        />
      </div>
    </div>
  );
}

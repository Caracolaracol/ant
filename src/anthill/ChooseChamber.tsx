// Form to dig a chamber inside the anthill: its name (with examples that can be clicked to use
// them) and, in the welcome, the list of existing ones to open one of them (with the
// «Entrance» if there are loose notes at the root). Used by the last chamber of the welcome and
// the «New chamber» dialog (chamber selector, File menu or Settings → General). It hands over the name with `onChooseChamber` when the folder exists;
// saving it in the settings is up to the caller.

import { FormEvent, useState } from "react";
import { useUiText } from "../language";
import { createNewFolder, chamberDisplayName } from "./anthill";
import "./Anthill.css";

interface Props {
  anthillFolder: string;
  /** Chambers the anthill already has: they aren't proposed as examples and, if asked, opening one is offered. */
  existingChambers?: string[];
  /** Shows the existing chambers to open one (in the welcome yes; in «New chamber», no). */
  offerToOpenExisting?: boolean;
  /** Receives the name of the dug or chosen chamber (its folder already exists). */
  onChooseChamber(chamberName: string): void | Promise<void>;
  /** Focuses the name when it appears (in the dialog yes; in the welcome, no). */
  focusNameOnMount?: boolean;
}

export function ChooseChamber(props: Props) {
  const { anthillFolder, existingChambers = [], offerToOpenExisting, onChooseChamber, focusNameOnMount } = props;
  const uiText = useUiText();
  const [chamberName, setChamberName] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const trimmedName = chamberName.trim();
  /** Example names that aren't chambers yet (digging an existing one isn't proposed). */
  const nonExistingExamples = uiText.chamberExamples.filter((example) => !existingChambers.includes(example));

  /** Creates the chamber's folder and hands it over; shows the error if it fails (for example, if it exists). */
  const digNewChamber = async (event: FormEvent) => {
    event.preventDefault();
    if (!trimmedName) return;
    setIsWorking(true);
    setErrorMessage(null);
    try {
      await createNewFolder(anthillFolder, trimmedName);
      await onChooseChamber(trimmedName);
    } catch (error) {
      setErrorMessage(String(error));
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="choose-anthill">
      <form className="choose-anthill-new" onSubmit={digNewChamber}>
        <label className="choose-anthill-field">
          <span>{uiText.folderName}</span>
          <input
            value={chamberName}
            autoFocus={focusNameOnMount}
            spellCheck={false}
            placeholder={nonExistingExamples[0] ?? ""}
            onChange={(event) => setChamberName(event.target.value)}
          />
        </label>
        <div className="choose-chamber-examples" aria-label={uiText.examples}>
          {nonExistingExamples.map((example) => (
            <button key={example} type="button" onClick={() => setChamberName(example)}>{example}</button>
          ))}
        </div>
        <button type="submit" className="choose-anthill-dig" disabled={isWorking || !trimmedName}>
          {uiText.digChamber}
        </button>
      </form>
      {offerToOpenExisting && existingChambers.length > 0 && (
        <>
          <div className="choose-anthill-or"><span>{uiText.existingChambers}</span></div>
          <div className="choose-chamber-existing">
            {existingChambers.map((existingChamber) => (
              <button key={existingChamber} disabled={isWorking} onClick={() => onChooseChamber(existingChamber)}>
                {chamberDisplayName(existingChamber, uiText.entry)}
              </button>
            ))}
          </div>
        </>
      )}
      {errorMessage && <p className="choose-anthill-error">{errorMessage}</p>}
    </div>
  );
}

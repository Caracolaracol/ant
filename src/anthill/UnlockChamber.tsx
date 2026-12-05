// What shows in place of the editor when the open chamber is encrypted and locked: a padlock, its
// name and the password field. With the right password the chamber unlocks (its tree, pins and
// notes show again); otherwise, it says so.

import { FormEvent, useState } from "react";
import { Icon } from "../Icon";
import { useUiText } from "../language";
import { errorText } from "./encryptedChambers";

interface Props {
  chamberName: string;
  /** Unlocks with the password; fails if it's wrong. */
  onUnlock(password: string): Promise<void>;
}

export function UnlockChamber({ chamberName, onUnlock }: Props) {
  const uiText = useUiText();
  const [password, setPassword] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  /** Tries to unlock; if the password is wrong, leaves it selected to type it again. */
  const unlock = async (event: FormEvent) => {
    event.preventDefault();
    if (!password || isWorking) return;
    setIsWorking(true);
    setErrorMessage(null);
    try {
      await onUnlock(password);
    } catch (error) {
      setErrorMessage(errorText(error, uiText));
      setIsWorking(false);
      setPassword("");
    }
  };

  return (
    <div className="invitation">
      <div className="invitation-icon">
        <Icon iconName="lock" sizeInPixels={26} />
      </div>
      <h1>{uiText.unlockTitle(chamberName)}</h1>
      <p>{uiText.unlockText}</p>
      <form className="unlock" onSubmit={unlock}>
        <input
          type="password"
          value={password}
          autoFocus
          placeholder={uiText.password}
          aria-label={uiText.password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <button type="submit" className="invitation-button" disabled={!password || isWorking}>
          {isWorking ? uiText.unlocking : uiText.unlock}
        </button>
      </form>
      {errorMessage && <p className="unlock-error">{errorMessage}</p>}
    </div>
  );
}

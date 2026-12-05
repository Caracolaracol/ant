// Dialog to encrypt a chamber or remove its encryption (Settings → General → Chambers).
//   · Encrypt: explains what it protects, warns in large type that forgetting the password means
//     losing everything in the chamber (nobody can recover it), tells what changes (names stay
//     visible, other apps don't open it, it locks by itself) and asks for the password twice and
//     to check that the risk is understood. Without those three, the button isn't enabled.
//   · Remove encryption: warns that everything becomes readable again and asks for the password.
// Encrypting or decrypting all the files can take a while: meanwhile the button says «Encrypting…».

import { FormEvent, useEffect, useState } from "react";
import { useUiText } from "../language";
import { Icon } from "../Icon";
import { errorText } from "./encryptedChambers";
import "./Anthill.css";

/** Minimum password length (the same Rust requires). */
const MIN_PASSWORD_LENGTH = 8;

interface Props {
  /** Encrypt the chamber, or remove its encryption. */
  whatIsDone: "encrypt" | "removeEncryption";
  /** The chamber's display name. */
  chamberName: string;
  /** Encrypts (or decrypts) with the password; if it fails (wrong password…), the error is shown. */
  onConfirm(password: string): Promise<void>;
  onClose(): void;
}

export function EncryptChamber({ whatIsDone, chamberName, onConfirm, onClose }: Props) {
  const uiText = useUiText();
  const isEncrypting = whatIsDone === "encrypt";
  const [password, setPassword] = useState("");
  const [repeatedPassword, setRepeatedPassword] = useState("");
  const [understandsRisk, setUnderstandsRisk] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Escape closes, except while encrypting (it can't be left halfway from here).
  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => event.key === "Escape" && !isWorking && onClose();
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [onClose, isWorking]);

  const isPasswordShort = password.length > 0 && password.length < MIN_PASSWORD_LENGTH;
  const passwordsDiffer = repeatedPassword.length > 0 && password !== repeatedPassword;
  const canConfirm = isEncrypting
    ? password.length >= MIN_PASSWORD_LENGTH && password === repeatedPassword && understandsRisk
    : password.length > 0;

  /** Encrypts or decrypts; if it works, whoever opened it closes it. */
  const confirm = async (event: FormEvent) => {
    event.preventDefault();
    if (!canConfirm || isWorking) return;
    setIsWorking(true);
    setErrorMessage(null);
    try {
      await onConfirm(password);
    } catch (error) {
      setErrorMessage(errorText(error, uiText));
      setIsWorking(false);
    }
  };

  return (
    <div className="modal-backdrop modal-on-top" onMouseDown={(event) => event.target === event.currentTarget && !isWorking && onClose()}>
      <div className="modal new-anthill encrypt-chamber" role="dialog" aria-label={isEncrypting ? uiText.encryptChamberTitle(chamberName) : uiText.removeEncryptionTitle(chamberName)}>
        <button className="modal-close" aria-label={uiText.close} onClick={onClose} disabled={isWorking}>×</button>
        <h1>{isEncrypting ? uiText.encryptChamberTitle(chamberName) : uiText.removeEncryptionTitle(chamberName)}</h1>
        <p className="new-anthill-help">{isEncrypting ? uiText.encryptChamberText : uiText.removeEncryptionText}</p>
        {isEncrypting && (
          <>
            <div className="encrypt-chamber-warning" role="alert">
              <Icon iconName="triangle-exclamation-point" sizeInPixels={18} />
              <span>{uiText.encryptWarning}</span>
            </div>
            <p className="new-anthill-help">{uiText.encryptDetails}</p>
          </>
        )}
        <form className="choose-anthill choose-anthill-new" onSubmit={confirm}>
          <label className="choose-anthill-field">
            <span>{uiText.password}</span>
            <input type="password" value={password} autoFocus autoComplete="new-password" onChange={(event) => setPassword(event.target.value)} />
            {isEncrypting && isPasswordShort && <small className="encrypt-chamber-hint">{uiText.passwordTooShort}</small>}
          </label>
          {isEncrypting && (
            <label className="choose-anthill-field">
              <span>{uiText.repeatPassword}</span>
              <input type="password" value={repeatedPassword} autoComplete="new-password" onChange={(event) => setRepeatedPassword(event.target.value)} />
              {passwordsDiffer && <small className="encrypt-chamber-hint">{uiText.passwordsDiffer}</small>}
            </label>
          )}
          {isEncrypting && (
            <label className="encrypt-chamber-understand">
              <input type="checkbox" checked={understandsRisk} onChange={(event) => setUnderstandsRisk(event.target.checked)} />
              <span>{uiText.iUnderstandILoseEverything}</span>
            </label>
          )}
          <button type="submit" className="choose-anthill-dig" disabled={!canConfirm || isWorking}>
            {isWorking
              ? isEncrypting ? uiText.encrypting : uiText.removingEncryption
              : isEncrypting ? uiText.encryptTheChamber : uiText.removeTheEncryption}
          </button>
          {errorMessage && <p className="choose-anthill-error">{errorMessage}</p>}
        </form>
      </div>
    </div>
  );
}

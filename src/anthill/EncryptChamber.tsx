// Ventanita para cifrar una cámara o quitarle el cifrado (Ajustes → General → Cámaras).
//   · Cifrar: explica qué protege, avisa en grande que olvidar la contraseña es perder todo lo de
//     la cámara (nadie puede recuperarla), cuenta lo que cambia (los nombres siguen visibles, otras
//     apps no la abren, se bloquea sola) y pide la contraseña dos veces y marcar que se entiende el
//     riesgo. Sin esas tres cosas, el botón no se activa.
//   · Quitar el cifrado: avisa que todo vuelve a quedar legible y pide la contraseña.
// Cifrar o descifrar todos los archivos puede tardar: mientras tanto el botón dice «Cifrando…».

import { FormEvent, useEffect, useState } from "react";
import { useUiText } from "../language";
import { Icon } from "../Icon";
import { errorText } from "./encryptedChambers";
import "./Anthill.css";

/** Largo mínimo de la contraseña (el mismo que pide Rust). */
const MIN_PASSWORD_LENGTH = 8;

interface Props {
  /** Cifrar la cámara, o quitarle el cifrado. */
  whatIsDone: "encrypt" | "removeEncryption";
  /** Nombre visible de la cámara. */
  chamberName: string;
  /** Cifra (o descifra) con la contraseña; si falla (contraseña incorrecta…), se muestra el error. */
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

  // Escape cierra, salvo mientras se cifra (no se puede dejar a medias desde aquí).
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

  /** Cifra o descifra; si sale bien, quien la abrió la cierra. */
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

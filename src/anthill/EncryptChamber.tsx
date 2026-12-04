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
  whatIsDone: "cifrar" | "quitar_cifrado";
  /** Nombre visible de la cámara. */
  chamberName: string;
  /** Cifra (o descifra) con la contraseña; si falla (contraseña incorrecta…), se muestra el error. */
  onConfirm(password: string): Promise<void>;
  onClose(): void;
}

export function EncryptChamber({ whatIsDone: queSeHace, chamberName: nombreDeLaCamara, onConfirm: alConfirmar, onClose: alCerrar }: Props) {
  const uiText = useUiText();
  const isEncrypting = queSeHace === "cifrar";
  const [password, setPassword] = useState("");
  const [repeatedPassword, setRepeatedPassword] = useState("");
  const [understandsRisk, setUnderstandsRisk] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Escape cierra, salvo mientras se cifra (no se puede dejar a medias desde aquí).
  useEffect(() => {
    const onEscape = (evento: KeyboardEvent) => evento.key === "Escape" && !isWorking && alCerrar();
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [alCerrar, isWorking]);

  const isPasswordShort = password.length > 0 && password.length < MIN_PASSWORD_LENGTH;
  const passwordsDiffer = repeatedPassword.length > 0 && password !== repeatedPassword;
  const canConfirm = isEncrypting
    ? password.length >= MIN_PASSWORD_LENGTH && password === repeatedPassword && understandsRisk
    : password.length > 0;

  /** Cifra o descifra; si sale bien, quien la abrió la cierra. */
  const confirmar = async (evento: FormEvent) => {
    evento.preventDefault();
    if (!canConfirm || isWorking) return;
    setIsWorking(true);
    setErrorMessage(null);
    try {
      await alConfirmar(password);
    } catch (error) {
      setErrorMessage(errorText(error, uiText));
      setIsWorking(false);
    }
  };

  return (
    <div className="modal-fondo modal-encima" onMouseDown={(evento) => evento.target === evento.currentTarget && !isWorking && alCerrar()}>
      <div className="modal nuevo-hormiguero cifrar-camara" role="dialog" aria-label={isEncrypting ? uiText.encryptChamberTitle(nombreDeLaCamara) : uiText.removeEncryptionTitle(nombreDeLaCamara)}>
        <button className="modal-cerrar" aria-label={uiText.close} onClick={alCerrar} disabled={isWorking}>×</button>
        <h1>{isEncrypting ? uiText.encryptChamberTitle(nombreDeLaCamara) : uiText.removeEncryptionTitle(nombreDeLaCamara)}</h1>
        <p className="nuevo-hormiguero-ayuda">{isEncrypting ? uiText.encryptChamberText : uiText.removeEncryptionText}</p>
        {isEncrypting && (
          <>
            <div className="cifrar-camara-advertencia" role="alert">
              <Icon iconName="triangle-exclamation-point" sizeInPixels={18} />
              <span>{uiText.encryptWarning}</span>
            </div>
            <p className="nuevo-hormiguero-ayuda">{uiText.encryptDetails}</p>
          </>
        )}
        <form className="elegir-hormiguero elegir-hormiguero-nuevo" onSubmit={confirmar}>
          <label className="elegir-hormiguero-campo">
            <span>{uiText.password}</span>
            <input type="password" value={password} autoFocus autoComplete="new-password" onChange={(evento) => setPassword(evento.target.value)} />
            {isEncrypting && isPasswordShort && <small className="cifrar-camara-pista">{uiText.passwordTooShort}</small>}
          </label>
          {isEncrypting && (
            <label className="elegir-hormiguero-campo">
              <span>{uiText.repeatPassword}</span>
              <input type="password" value={repeatedPassword} autoComplete="new-password" onChange={(evento) => setRepeatedPassword(evento.target.value)} />
              {passwordsDiffer && <small className="cifrar-camara-pista">{uiText.passwordsDiffer}</small>}
            </label>
          )}
          {isEncrypting && (
            <label className="cifrar-camara-entiendo">
              <input type="checkbox" checked={understandsRisk} onChange={(evento) => setUnderstandsRisk(evento.target.checked)} />
              <span>{uiText.iUnderstandILoseEverything}</span>
            </label>
          )}
          <button type="submit" className="elegir-hormiguero-cavar" disabled={!canConfirm || isWorking}>
            {isWorking
              ? isEncrypting ? uiText.encrypting : uiText.removingEncryption
              : isEncrypting ? uiText.encryptTheChamber : uiText.removeTheEncryption}
          </button>
          {errorMessage && <p className="elegir-hormiguero-error">{errorMessage}</p>}
        </form>
      </div>
    </div>
  );
}

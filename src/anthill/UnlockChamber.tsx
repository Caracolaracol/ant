// Lo que se ve en el lugar del editor cuando la cámara abierta está cifrada y bloqueada: un
// candado, su nombre y el campo para la contraseña. Con la contraseña correcta la cámara se
// desbloquea (su árbol, sus fijados y sus notas vuelven a verse); si no, avisa.

import { FormEvent, useState } from "react";
import { Icon } from "../Icon";
import { useUiText } from "../language";
import { errorText } from "./encryptedChambers";

interface Props {
  chamberName: string;
  /** Desbloquea con la contraseña; falla si es incorrecta. */
  onUnlock(password: string): Promise<void>;
}

export function UnlockChamber({ chamberName, onUnlock }: Props) {
  const uiText = useUiText();
  const [password, setPassword] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  /** Intenta desbloquear; si la contraseña es incorrecta, la deja seleccionada para escribirla de nuevo. */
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
    <div className="invitacion">
      <div className="invitacion-icono">
        <Icon iconName="lock" sizeInPixels={26} />
      </div>
      <h1>{uiText.unlockTitle(chamberName)}</h1>
      <p>{uiText.unlockText}</p>
      <form className="desbloquear" onSubmit={unlock}>
        <input
          type="password"
          value={password}
          autoFocus
          placeholder={uiText.password}
          aria-label={uiText.password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <button type="submit" className="invitacion-boton" disabled={!password || isWorking}>
          {isWorking ? uiText.unlocking : uiText.unlock}
        </button>
      </form>
      {errorMessage && <p className="desbloquear-error">{errorMessage}</p>}
    </div>
  );
}

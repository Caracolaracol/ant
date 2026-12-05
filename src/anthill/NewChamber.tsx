// Ventanita «Cámara nueva» sobre la ventana principal (menú File → New Chamber… o Ajustes →
// General). Explica en una línea qué es una cámara y muestra el formulario para cavarla dentro del
// hormiguero. Se cierra con Escape, la × o un clic fuera.

import { useEffect } from "react";
import { useUiText } from "../language";
import { ChooseChamber } from "./ChooseChamber";

interface Props {
  anthillFolder: string;
  /** Cámaras que ya existen, para no proponer sus nombres como ejemplo. */
  anthillChambers: string[];
  /** Recibe el nombre de la cámara recién cavada. */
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
    <div className="modal-fondo modal-encima" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal nuevo-hormiguero" role="dialog" aria-label={uiText.newChamber}>
        <button className="modal-cerrar" aria-label={uiText.close} onClick={onClose}>×</button>
        <h1>{uiText.newChamber}</h1>
        <p className="nuevo-hormiguero-ayuda">{uiText.newChamberHelp}</p>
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

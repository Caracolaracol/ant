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

export function NewChamber({ anthillFolder: carpetaDelHormiguero, anthillChambers: camarasDelHormiguero, onDigChamber: alCavarCamara, onClose: alCerrar }: Props) {
  const uiText = useUiText();

  useEffect(() => {
    const onEscape = (evento: KeyboardEvent) => evento.key === "Escape" && alCerrar();
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [alCerrar]);

  return (
    <div className="modal-fondo modal-encima" onMouseDown={(evento) => evento.target === evento.currentTarget && alCerrar()}>
      <div className="modal nuevo-hormiguero" role="dialog" aria-label={uiText.newChamber}>
        <button className="modal-cerrar" aria-label={uiText.close} onClick={alCerrar}>×</button>
        <h1>{uiText.newChamber}</h1>
        <p className="nuevo-hormiguero-ayuda">{uiText.newChamberHelp}</p>
        <ChooseChamber
          anthillFolder={carpetaDelHormiguero}
          existingChambers={camarasDelHormiguero}
          onChooseChamber={alCavarCamara}
          focusNameOnMount
        />
      </div>
    </div>
  );
}

// Formulario para cavar una cámara dentro del hormiguero: su nombre (con ejemplos que se pueden
// tocar para usarlos) y, en la bienvenida, la lista de las que ya hay para abrir una de ellas (con
// la «Entrada» si hay notas sueltas en la raíz). Lo usan la última cámara de la bienvenida y la
// ventanita «Cámara nueva» (selector de cámaras, menú File o Ajustes → General). Entrega el nombre con `alElegirCamara` cuando la carpeta ya existe;
// guardarlo en los ajustes le toca a quien lo usa.

import { FormEvent, useState } from "react";
import { useUiText } from "../language";
import { createNewFolder, chamberDisplayName } from "./anthill";
import "./Anthill.css";

interface Props {
  anthillFolder: string;
  /** Cámaras que ya tiene el hormiguero: no se proponen como ejemplo y, si se pide, se ofrece abrir una. */
  existingChambers?: string[];
  /** Muestra las cámaras que ya existen para abrir una (en la bienvenida sí; en «Cámara nueva», no). */
  offerToOpenExisting?: boolean;
  /** Recibe el nombre de la cámara cavada o elegida (su carpeta ya existe). */
  onChooseChamber(chamberName: string): void | Promise<void>;
  /** Pone el foco en el nombre al aparecer (en la ventanita sí; en la bienvenida, no). */
  focusNameOnMount?: boolean;
}

export function ChooseChamber(props: Props) {
  const { anthillFolder: carpetaDelHormiguero, existingChambers: camarasQueYaExisten = [], offerToOpenExisting: ofrecerAbrirUnaQueYaExiste, onChooseChamber: alElegirCamara, focusNameOnMount: enfocarElNombreAlAparecer } = props;
  const uiText = useUiText();
  const [chamberName, setChamberName] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const trimmedName = chamberName.trim();
  /** Ejemplos de nombres que todavía no son cámaras (no se propone cavar una que ya existe). */
  const nonExistingExamples = uiText.chamberExamples.filter((example) => !camarasQueYaExisten.includes(example));

  /** Crea la carpeta de la cámara y la entrega; muestra el error si falla (por ejemplo, si ya existe). */
  const digNewChamber = async (evento: FormEvent) => {
    evento.preventDefault();
    if (!trimmedName) return;
    setIsWorking(true);
    setErrorMessage(null);
    try {
      await createNewFolder(carpetaDelHormiguero, trimmedName);
      await alElegirCamara(trimmedName);
    } catch (error) {
      setErrorMessage(String(error));
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="elegir-hormiguero">
      <form className="elegir-hormiguero-nuevo" onSubmit={digNewChamber}>
        <label className="elegir-hormiguero-campo">
          <span>{uiText.folderName}</span>
          <input
            value={chamberName}
            autoFocus={enfocarElNombreAlAparecer}
            spellCheck={false}
            placeholder={nonExistingExamples[0] ?? ""}
            onChange={(evento) => setChamberName(evento.target.value)}
          />
        </label>
        <div className="elegir-camara-ejemplos" aria-label={uiText.examples}>
          {nonExistingExamples.map((example) => (
            <button key={example} type="button" onClick={() => setChamberName(example)}>{example}</button>
          ))}
        </div>
        <button type="submit" className="elegir-hormiguero-cavar" disabled={isWorking || !trimmedName}>
          {uiText.digChamber}
        </button>
      </form>
      {ofrecerAbrirUnaQueYaExiste && camarasQueYaExisten.length > 0 && (
        <>
          <div className="elegir-hormiguero-o"><span>{uiText.existingChambers}</span></div>
          <div className="elegir-camara-existentes">
            {camarasQueYaExisten.map((existingChamber) => (
              <button key={existingChamber} disabled={isWorking} onClick={() => alElegirCamara(existingChamber)}>
                {chamberDisplayName(existingChamber, uiText.entry)}
              </button>
            ))}
          </div>
        </>
      )}
      {errorMessage && <p className="elegir-hormiguero-error">{errorMessage}</p>}
    </div>
  );
}

// Diálogo de Ajustes → General para cambiar el nombre de una cámara sin moverla de hormiguero.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useUiText } from "../language";
import { errorText } from "./encryptedChambers";
import "./Anthill.css";

interface Props {
  previousName: string;
  onRename(newName: string): Promise<void>;
  onClose(): void;
}

/** Pide el nombre de la carpeta y muestra cualquier error sin perder el nombre escrito. */
export function RenameChamber({ previousName: nombreAnterior, onRename: alRenombrar, onClose: alCerrar }: Props) {
  const uiText = useUiText();
  const [nombre, setName] = useState(nombreAnterior);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const nameField = useRef<HTMLInputElement>(null);
  // Al abrir, se puede escribir encima del nombre o mover el cursor para editar una parte.
  useEffect(() => {
    nameField.current?.focus();
    nameField.current?.select();
  }, []);
  const newName = nombre.trim();
  const canSave = !isSaving && newName !== "" && newName !== nombreAnterior;
  const title = uiText.renameChamberTitle(nombreAnterior);

  /** Solo cierra el diálogo cuando terminó el cambio en disco. */
  const saveName = async (evento: FormEvent) => {
    evento.preventDefault();
    if (!canSave) return;
    setIsSaving(true);
    setErrorMessage(null);
    try {
      await alRenombrar(newName);
      alCerrar();
    } catch (error) {
      setErrorMessage(errorText(error, uiText));
      setIsSaving(false);
    }
  };

  return (
    <div
      className="modal-fondo modal-encima"
      onMouseDown={(evento) => !isSaving && evento.target === evento.currentTarget && alCerrar()}
      onKeyDown={(evento) => {
        if (evento.key === "Escape") {
          evento.stopPropagation();
          if (!isSaving) alCerrar();
        }
      }}
    >
      <div className="modal nuevo-hormiguero" role="dialog" aria-modal="true" aria-label={title}>
        <button className="modal-cerrar" aria-label={uiText.close} disabled={isSaving} onClick={alCerrar}>×</button>
        <h1>{title}</h1>
        <form className="elegir-hormiguero elegir-hormiguero-nuevo" onSubmit={saveName}>
          <label className="elegir-hormiguero-campo">
            <span>{uiText.noteName}</span>
            <input
              ref={nameField}
              value={nombre}
              readOnly={isSaving}
              spellCheck={false}
              onChange={(evento) => setName(evento.target.value)}
            />
          </label>
          <button type="submit" className="elegir-hormiguero-cavar" disabled={!canSave}>{uiText.renameChamberSave}</button>
          {errorMessage && <p className="elegir-hormiguero-error" role="alert">{errorMessage}</p>}
        </form>
      </div>
    </div>
  );
}

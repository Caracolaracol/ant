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
export function RenameChamber({ previousName, onRename, onClose }: Props) {
  const uiText = useUiText();
  const [name, setName] = useState(previousName);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const nameField = useRef<HTMLInputElement>(null);
  // Al abrir, se puede escribir encima del nombre o mover el cursor para editar una parte.
  useEffect(() => {
    nameField.current?.focus();
    nameField.current?.select();
  }, []);
  const newName = name.trim();
  const canSave = !isSaving && newName !== "" && newName !== previousName;
  const title = uiText.renameChamberTitle(previousName);

  /** Solo cierra el diálogo cuando terminó el cambio en disco. */
  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    setIsSaving(true);
    setErrorMessage(null);
    try {
      await onRename(newName);
      onClose();
    } catch (error) {
      setErrorMessage(errorText(error, uiText));
      setIsSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop modal-on-top"
      onMouseDown={(event) => !isSaving && event.target === event.currentTarget && onClose()}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          if (!isSaving) onClose();
        }
      }}
    >
      <div className="modal new-anthill" role="dialog" aria-modal="true" aria-label={title}>
        <button className="modal-close" aria-label={uiText.close} disabled={isSaving} onClick={onClose}>×</button>
        <h1>{title}</h1>
        <form className="choose-anthill choose-anthill-new" onSubmit={saveName}>
          <label className="choose-anthill-field">
            <span>{uiText.noteName}</span>
            <input
              ref={nameField}
              value={name}
              readOnly={isSaving}
              spellCheck={false}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <button type="submit" className="choose-anthill-dig" disabled={!canSave}>{uiText.renameChamberSave}</button>
          {errorMessage && <p className="choose-anthill-error" role="alert">{errorMessage}</p>}
        </form>
      </div>
    </div>
  );
}

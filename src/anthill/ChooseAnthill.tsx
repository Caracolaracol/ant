// Formulario para cavar el hormiguero: crear una carpeta nueva (nombre y dónde, por defecto
// «Hormiguero» en Documentos) o usar una carpeta que ya existe. Lo usa la cámara «Tu hormiguero»
// de la bienvenida. Entrega la carpeta con `alElegirCarpeta`; guardarla en los ajustes le toca a
// quien lo usa. Al crear uno nuevo, una casilla (sin marcar) lo llena con el hormiguero de ejemplo
// (`exampleAnthill.ts`); una carpeta que ya existe nunca se toca.

import { FormEvent, useEffect, useState } from "react";
import { type Language, useUiText } from "../language";
import { markAsLeftToRight } from "../folderTree";
import { proposedAnthillParent, createNewFolder, chooseFolderWithDialog, fillExampleAnthill } from "./anthill";
import "./Anthill.css";

interface Props {
  /** Idioma de la interfaz: el del hormiguero de ejemplo. */
  language: Language;
  /** Recibe la carpeta del hormiguero, creada o elegida. */
  onChooseFolder(anthillFolder: string): void | Promise<void>;
}

export function ChooseAnthill({ language: idioma, onChooseFolder: alElegirCarpeta }: Props) {
  const uiText = useUiText();
  const [anthillName, setAnthillName] = useState(uiText.defaultAnthill);
  const [parentFolderForAnthill, setParentFolderForAnthill] = useState<string | null>(null);
  const [shouldFillWithExample, setShouldFillWithExample] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Propone crear el hormiguero en Documentos.
  useEffect(() => {
    proposedAnthillParent().then(setParentFolderForAnthill, () => {});
  }, []);

  /** Corre una acción que entrega una carpeta, mostrando el error si falla y sin dejar pulsar dos veces. */
  async function obtainAndDeliverFolder(obtainFolder: () => Promise<string | null>) {
    setIsWorking(true);
    setErrorMessage(null);
    try {
      const obtainedFolder = await obtainFolder();
      if (obtainedFolder) await alElegirCarpeta(obtainedFolder);
    } catch (error) {
      setErrorMessage(String(error));
    } finally {
      setIsWorking(false);
    }
  }

  /** Crea la carpeta nueva y, si se pidió, le escribe el hormiguero de ejemplo. */
  const digNewAnthill = (evento: FormEvent) => {
    evento.preventDefault();
    if (parentFolderForAnthill && anthillName.trim()) {
      obtainAndDeliverFolder(async () => {
        const createdFolder = await createNewFolder(parentFolderForAnthill, anthillName);
        if (shouldFillWithExample) await fillExampleAnthill(createdFolder, idioma);
        return createdFolder;
      });
    }
  };

  /** Cambia dónde se creará la carpeta. */
  const changeParentFolder = () =>
    chooseFolderWithDialog(parentFolderForAnthill).then(
      (chosenFolder) => chosenFolder && setParentFolderForAnthill(chosenFolder),
      (error) => setErrorMessage(String(error)),
    );

  return (
    <div className="elegir-hormiguero">
      <form className="elegir-hormiguero-nuevo" onSubmit={digNewAnthill}>
        <label className="elegir-hormiguero-campo">
          <span>{uiText.folderName}</span>
          <input
            value={anthillName}
            spellCheck={false}
            placeholder={uiText.defaultAnthill}
            onChange={(evento) => setAnthillName(evento.target.value)}
          />
        </label>
        <div className="elegir-hormiguero-campo">
          <span>{uiText.inside}</span>
          <div className="elegir-hormiguero-donde">
            <code title={parentFolderForAnthill ?? undefined}>
              {parentFolderForAnthill ? markAsLeftToRight(parentFolderForAnthill) : "…"}
            </code>
            <button type="button" onClick={changeParentFolder}>
              {uiText.change}
            </button>
          </div>
        </div>
        <label className="elegir-hormiguero-ejemplo">
          <input type="checkbox" checked={shouldFillWithExample} onChange={(evento) => setShouldFillWithExample(evento.target.checked)} />
          <span>
            {uiText.fillWithExample}
            <small>{uiText.fillWithExampleHelp}</small>
          </span>
        </label>
        <button
          type="submit"
          className="elegir-hormiguero-cavar"
          disabled={isWorking || !parentFolderForAnthill || !anthillName.trim()}
        >
          {uiText.digAnthill}
        </button>
      </form>
      <div className="elegir-hormiguero-o"><span>{uiText.o}</span></div>
      <button
        className="elegir-hormiguero-existente"
        disabled={isWorking}
        onClick={() => obtainAndDeliverFolder(() => chooseFolderWithDialog(parentFolderForAnthill))}
      >
        {uiText.useFolder}
      </button>
      {errorMessage && <p className="elegir-hormiguero-error">{errorMessage}</p>}
    </div>
  );
}

// Form to dig the anthill: create a new folder (name and where, by default «Anthill» in
// Documents) or use an existing folder. The «Your anthill» chamber of the welcome uses it. It
// hands over the folder with `onChooseFolder`; saving it in the settings is up to the caller.
// When creating a new one, a checkbox (unchecked) fills it with the example anthill
// (`exampleAnthill.ts`); an existing folder is never touched.

import { FormEvent, useEffect, useState } from "react";
import { type Language, useUiText } from "../language";
import { markAsLeftToRight } from "../folderTree";
import { proposedAnthillParent, createNewFolder, chooseFolderWithDialog, fillExampleAnthill } from "./anthill";
import "./Anthill.css";

interface Props {
  /** Interface language: the example anthill's. */
  language: Language;
  /** Receives the anthill folder, created or chosen. */
  onChooseFolder(anthillFolder: string): void | Promise<void>;
}

export function ChooseAnthill({ language, onChooseFolder }: Props) {
  const uiText = useUiText();
  const [anthillName, setAnthillName] = useState(uiText.defaultAnthill);
  const [anthillParentFolder, setAnthillParentFolder] = useState<string | null>(null);
  const [shouldFillWithExample, setShouldFillWithExample] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Proposes creating the anthill in Documents.
  useEffect(() => {
    proposedAnthillParent().then(setAnthillParentFolder, () => {});
  }, []);

  /** Runs an action that hands over a folder, showing the error if it fails and not allowing a double press. */
  async function obtainAndDeliverFolder(obtainFolder: () => Promise<string | null>) {
    setIsWorking(true);
    setErrorMessage(null);
    try {
      const obtainedFolder = await obtainFolder();
      if (obtainedFolder) await onChooseFolder(obtainedFolder);
    } catch (error) {
      setErrorMessage(String(error));
    } finally {
      setIsWorking(false);
    }
  }

  /** Creates the new folder and, if asked, writes the example anthill into it. */
  const digNewAnthill = (event: FormEvent) => {
    event.preventDefault();
    if (anthillParentFolder && anthillName.trim()) {
      obtainAndDeliverFolder(async () => {
        const createdFolder = await createNewFolder(anthillParentFolder, anthillName);
        if (shouldFillWithExample) await fillExampleAnthill(createdFolder, language);
        return createdFolder;
      });
    }
  };

  /** Changes where the folder will be created. */
  const changeParentFolder = () =>
    chooseFolderWithDialog(anthillParentFolder).then(
      (chosenFolder) => chosenFolder && setAnthillParentFolder(chosenFolder),
      (error) => setErrorMessage(String(error)),
    );

  return (
    <div className="choose-anthill">
      <form className="choose-anthill-new" onSubmit={digNewAnthill}>
        <label className="choose-anthill-field">
          <span>{uiText.folderName}</span>
          <input
            value={anthillName}
            spellCheck={false}
            placeholder={uiText.defaultAnthill}
            onChange={(event) => setAnthillName(event.target.value)}
          />
        </label>
        <div className="choose-anthill-field">
          <span>{uiText.inside}</span>
          <div className="choose-anthill-where">
            <code title={anthillParentFolder ?? undefined}>
              {anthillParentFolder ? markAsLeftToRight(anthillParentFolder) : "…"}
            </code>
            <button type="button" onClick={changeParentFolder}>
              {uiText.change}
            </button>
          </div>
        </div>
        <label className="choose-anthill-example">
          <input type="checkbox" checked={shouldFillWithExample} onChange={(event) => setShouldFillWithExample(event.target.checked)} />
          <span>
            {uiText.fillWithExample}
            <small>{uiText.fillWithExampleHelp}</small>
          </span>
        </label>
        <button
          type="submit"
          className="choose-anthill-dig"
          disabled={isWorking || !anthillParentFolder || !anthillName.trim()}
        >
          {uiText.digAnthill}
        </button>
      </form>
      <div className="choose-anthill-or"><span>{uiText.o}</span></div>
      <button
        className="choose-anthill-existing"
        disabled={isWorking}
        onClick={() => obtainAndDeliverFolder(() => chooseFolderWithDialog(anthillParentFolder))}
      >
        {uiText.useFolder}
      </button>
      {errorMessage && <p className="choose-anthill-error">{errorMessage}</p>}
    </div>
  );
}

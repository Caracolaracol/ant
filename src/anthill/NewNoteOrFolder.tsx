// Ventanita «Nota nueva» o «Carpeta nueva». La nota se pide con Cmd+N o clic
// derecho → Nota nueva…; la carpeta, con clic derecho → Carpeta nueva… en el árbol de la cámara.
// Pide el nombre (propone «Sin título» o «Carpeta nueva», ya seleccionado para escribir encima)
// y dice dónde se va a crear. Al confirmar, Rust crea la nota vacía (`crear_nota_nueva`) o la
// carpeta (`crear_carpeta_nueva`), sin pisar nunca una que ya exista, y quien la pidió recibe su
// ruta. Se cierra con Escape, la × o un clic fuera.

import { FormEvent, useEffect, useState } from "react";
import { createNewNote } from "../noteFiles";
import { useUiText } from "../language";
import { createNewFolder } from "./anthill";
import "./Anthill.css";

/** Qué se crea: una nota (`.md`) o una carpeta. */
export type WhatIsCreated = "nota" | "carpeta";

interface Props {
  whatIsCreated: WhatIsCreated;
  parentFolder: string;
  /** Lugar donde se crea, como se muestra («Novela / Libro I»). */
  visiblePlace: string;
  /** Recibe la ruta de la nota o carpeta recién creada. */
  onCreate(createdPath: string): void | Promise<void>;
  onClose(): void;
}

export function NewNoteOrFolder({ whatIsCreated: queSeCrea, parentFolder: carpetaDondeCrearla, visiblePlace: lugarVisible, onCreate: alCrear, onClose: alCerrar }: Props) {
  const uiText = useUiText();
  const isFolder = queSeCrea === "carpeta";
  const [nombre, setName] = useState(isFolder ? uiText.proposedFolderName : uiText.proposedNoteName);
  const [isWorking, setIsWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const trimmedName = nombre.trim();
  const title = isFolder ? uiText.newFolderTitle : uiText.newNoteTitle;

  useEffect(() => {
    const onEscape = (evento: KeyboardEvent) => evento.key === "Escape" && alCerrar();
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [alCerrar]);

  /** Crea la nota o la carpeta y la entrega; si falla (ya hay una con ese nombre), muestra el error. */
  const create = async (evento: FormEvent) => {
    evento.preventDefault();
    if (!trimmedName) return;
    setIsWorking(true);
    setErrorMessage(null);
    try {
      const createdPath = isFolder
        ? await createNewFolder(carpetaDondeCrearla, trimmedName)
        : await createNewNote(carpetaDondeCrearla, trimmedName);
      await alCrear(createdPath);
    } catch (error) {
      setErrorMessage(String(error));
      setIsWorking(false);
    }
  };

  return (
    <div className="modal-fondo modal-encima" onMouseDown={(evento) => evento.target === evento.currentTarget && alCerrar()}>
      <div className="modal nuevo-hormiguero" role="dialog" aria-label={title}>
        <button className="modal-cerrar" aria-label={uiText.close} onClick={alCerrar}>×</button>
        <h1>{title}</h1>
        <p className="nuevo-hormiguero-ayuda">
          {uiText.willBeCreatedIn} <b>{lugarVisible}</b>
        </p>
        <form className="elegir-hormiguero elegir-hormiguero-nuevo" onSubmit={create}>
          <label className="elegir-hormiguero-campo">
            <span>{uiText.noteName}</span>
            <input
              value={nombre}
              autoFocus
              // Seleccionado al aparecer: se escribe el nombre encima, o Enter deja el propuesto.
              onFocus={(evento) => evento.currentTarget.select()}
              spellCheck={false}
              onChange={(evento) => setName(evento.target.value)}
            />
          </label>
          <button type="submit" className="elegir-hormiguero-cavar" disabled={isWorking || !trimmedName}>
            {isFolder ? uiText.createFolder : uiText.createNote}
          </button>
          {errorMessage && <p className="elegir-hormiguero-error">{errorMessage}</p>}
        </form>
      </div>
    </div>
  );
}

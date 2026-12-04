// Lo que se ve en el lugar del editor cuando no hay ninguna nota abierta (al entrar por primera
// vez, o al cerrar la última): una invitación a empezar una nota nueva, con un botón que la crea en
// la raíz de la cámara abierta (pidiendo su nombre, como Cmd+N), o a abrir una desde el panel.

import { Icon } from "../Icon";
import { useUiText } from "../language";

interface Props {
  /** Nombre visible de la cámara abierta, donde se creará la nota. */
  chamberName: string;
  /** Atajo de «Nota nueva» como se lee (`⌘N`, o el que eligió el usuario). */
  newNoteShortcut: string;
  onCreateNewNote(): void;
}

export function NewNoteInvitation({ chamberName: nombreDeLaCamara, newNoteShortcut: atajoDeNotaNueva, onCreateNewNote: alCrearNotaNueva }: Props) {
  const uiText = useUiText();
  return (
    <div className="invitacion">
      <div className="invitacion-icono">
        <Icon iconName="file-plus" sizeInPixels={26} />
      </div>
      <h1>{uiText.noOpenNoteTitle}</h1>
      <p>{uiText.noOpenNoteText(nombreDeLaCamara)}</p>
      <button className="invitacion-boton" onClick={alCrearNotaNueva}>
        {uiText.newNoteTitle}
        <kbd>{atajoDeNotaNueva}</kbd>
      </button>
    </div>
  );
}

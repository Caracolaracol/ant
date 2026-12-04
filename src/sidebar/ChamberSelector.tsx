// Selector de cámaras, arriba de la barra lateral: el nombre de la cámara abierta dentro de una
// cámara cavada, como las del sitio (`HuecoCavado`), y, al hacer clic, despliega la lista de las cámaras del hormiguero (la abierta con ✓, la «Entrada»
// primero si hay notas sueltas, las cifradas con candado) para cambiar a otra, «Bloquear ahora»
// si la abierta es cifrada y está desbloqueada, y al final «Cámara nueva…».

import { useCallback, useState } from "react";
import { isEntrance, chamberDisplayName } from "../anthill/anthill";
import { DugHollow } from "../DugHollow";
import { Icon } from "../Icon";
import { useUiText } from "../language";
import { MenuContextual, type MenuOption } from "../ContextMenu";

interface Props {
  /** Nombre (de carpeta) de la cámara abierta, o `CAMARA_DE_ENTRADA`. */
  openChamberName: string;
  /** Ruta de la cámara abierta, para mostrarla al pasar el mouse. */
  chamberFolder: string;
  anthillChambers: string[];
  /** Cámaras cifradas (llevan un candado). */
  encryptedChambers: string[];
  onOpenChamber(chamberName: string): void;
  onRequestNewChamber(): void;
  /** Bloquea la cámara abierta, si es cifrada y está desbloqueada (si no, `null`). */
  onLockChamber: (() => void) | null;
}

export function ChamberSelector(props: Props) {
  const { openChamberName: nombreDeLaCamaraAbierta, anthillChambers: camarasDelHormiguero } = props;
  const uiText = useUiText();
  // Posición de la lista desplegada (bajo el botón), o null si está cerrada.
  const [listPosition, setListPosition] = useState<{ x: number; y: number } | null>(null);
  const closeList = useCallback(() => setListPosition(null), []);

  /** Abre la lista bajo el botón, o la cierra si ya estaba abierta. */
  const toggleList = (selectorButton: HTMLElement) => {
    if (listPosition) return closeList();
    const buttonRect = selectorButton.getBoundingClientRect();
    setListPosition({ x: buttonRect.left, y: buttonRect.bottom + 8 });
  };

  const listOptions: MenuOption[] = [
    ...camarasDelHormiguero.map((chamberName) => ({
      text: chamberDisplayName(chamberName, uiText.entry),
      isChecked: chamberName === nombreDeLaCamaraAbierta,
      icon: props.encryptedChambers.includes(chamberName) ? "lock" : undefined,
      onChoose: () => chamberName !== nombreDeLaCamaraAbierta && props.onOpenChamber(chamberName),
    })),
    ...(props.onLockChamber
      ? [{ text: uiText.lockNow, icon: "lock", isSeparatedFromPrevious: true, onChoose: props.onLockChamber }]
      : []),
    { text: uiText.newChamberButton, icon: "folder-plus", isSeparatedFromPrevious: true, onChoose: props.onRequestNewChamber },
  ];

  return (
    <>
      <DugHollow shape="camara" irregularity={3.2} className={`selector-de-camara-hueco${listPosition ? " abierto" : ""}`}>
      <button
        className="selector-de-camara"
        title={isEntrance(nombreDeLaCamaraAbierta) ? uiText.entranceHelp : props.chamberFolder}
        aria-label={uiText.switchToChamber}
        aria-expanded={Boolean(listPosition)}
        // Sin esto, el mousedown cerraría la lista abierta y el clic la volvería a abrir.
        onMouseDown={(evento) => evento.stopPropagation()}
        onClick={(evento) => toggleList(evento.currentTarget)}
      >
        <span className="selector-de-camara-nombre">{chamberDisplayName(nombreDeLaCamaraAbierta, uiText.entry)}</span>
        {props.encryptedChambers.includes(nombreDeLaCamaraAbierta) && (
          <span className="selector-de-camara-candado" title={uiText.encryptedChamberLock}>
            <Icon iconName={props.onLockChamber ? "lock-open" : "lock"} sizeInPixels={12} />
          </span>
        )}
        <Icon iconName="chevrons-up-down" sizeInPixels={13} />
      </button>
      </DugHollow>
      {listPosition && (
        <MenuContextual x={listPosition.x} y={listPosition.y} options={listOptions} onClose={closeList} />
      )}
    </>
  );
}

// Fijados de la barra lateral: una grilla de iconos sin texto, como las pestañas fijadas de Zen o
// Arc, con el nombre en un globo al pasar el mouse. Cada fijado tiene el icono de su tipo
// (carpeta, nota o capítulo) hasta que se elige otro (clic derecho → Cambiar icono…).
//   · Una nota fijada se abre con un clic; un capítulo abre su nota en ese título.
//   · Una carpeta fijada se despliega bajo la grilla (una a la vez). Se despliega sola si contiene
//     la nota visible, porque lo fijado no está en el árbol y la nota no se vería en otro lado.
//   · Si la nota visible está fijada, su fila y sus títulos van bajo la grilla, por lo mismo.
//   · Lo que ya no existe en la cámara (se borró o movió) se ve atenuado y no hace nada.

import { useCallback, useEffect, useState } from "react";
import { TreeEntry, findEntryByPath, isInside } from "../folderTree";
import { useTooltip } from "../Tooltip";
import { Icon } from "../Icon";
import { useUiText } from "../language";
import { fileName } from "../noteFiles";
import { useBarraLateral } from "./sidebarContext";
import { ChoosePinIcon } from "./ChoosePinIcon";
import { TreeEntries, NoteRow, nameWithoutExtension } from "./TreeRows";
import { Pin, DEFAULT_ICON_BY_KIND } from "./pinKeys";

interface Props {
  /** Fijados de la cámara abierta, ya interpretados. */
  visiblePinned: Pin[];
  chamberTree: TreeEntry[];
  /** Icono elegido para cada fijado, por su clave. */
  chosenIconsByPin: Record<string, string>;
  onOpenChapter(notePath: string, chapterTitle: string): void;
  onUnpin(clave: string): void;
  /** Cambia el icono de un fijado (`null` vuelve al de su tipo). */
  onChangePinIcon(clave: string, icono: string | null): void;
}

export function Pinned({
  visiblePinned: fijadosVisibles,
  chamberTree: arbolDeLaCamara,
  chosenIconsByPin: iconosElegidosPorFijado,
  onOpenChapter: alAbrirCapitulo,
  onUnpin: alQuitarFijado,
  onChangePinIcon: alCambiarIconoDeFijado,
}: Props) {
  const barra = useBarraLateral();
  const uiText = useUiText();
  const nameTooltip = useTooltip();

  // Carpeta fijada desplegada bajo la grilla (una a la vez), o null.
  const [expandedPinnedFolder, setExpandedPinnedFolder] = useState<string | null>(null);
  // Selector de iconos abierto para un fijado (junto al clic derecho), o null.
  const [iconChoice, setIconChoice] = useState<{ x: number; y: number; clave: string; currentIcon: string } | null>(null);
  const closeIconChoice = useCallback(() => setIconChoice(null), []);

  // Al abrir una nota que está dentro de una carpeta fijada, esa carpeta se despliega bajo la grilla.
  const visibleNotePath = barra.visibleNotePath;
  const pinnedKeysAsText = fijadosVisibles.map((pinnedItem) => pinnedItem.clave).join("\n");
  useEffect(() => {
    if (!visibleNotePath || barra.visiblePinnedKeys.has(visibleNotePath)) return;
    const containingFolderOf = fijadosVisibles.find(
      (pinnedItem) => !pinnedItem.chapterTitle && pinnedItem.ruta !== visibleNotePath && isInside(visibleNotePath, pinnedItem.ruta),
    );
    if (containingFolderOf) setExpandedPinnedFolder(containingFolderOf.ruta);
  }, [visibleNotePath, pinnedKeysAsText]);

  /**
   * Dibuja el botón de un fijado: su icono, su globo con el nombre y su menú de clic derecho. Es
   * una función y no un componente dentro de otro: así React no lo vuelve a crear en cada dibujo
   * (perdería el estado del mouse encima).
   */
  function drawPinButton(pinnedItem: Pin) {
    const treeEntry = findEntryByPath(arbolDeLaCamara, pinnedItem.ruta);
    const type = pinnedItem.chapterTitle ? "capitulo" : treeEntry?.esCarpeta ? "carpeta" : "nota";
    const pinIcon = iconosElegidosPorFijado[pinnedItem.clave] ?? DEFAULT_ICON_BY_KIND[type];
    const noteName = nameWithoutExtension(fileName(pinnedItem.ruta));
    const displayName = pinnedItem.chapterTitle
      ? `${pinnedItem.chapterTitle} · ${noteName}`
      : treeEntry?.esCarpeta
        ? treeEntry.nombre
        : noteName;
    const isVisibleNote = pinnedItem.ruta === visibleNotePath;
    // Un capítulo está activo si su nota es la visible y el cursor está en su título.
    const isActive = pinnedItem.chapterTitle
      ? isVisibleNote && barra.visibleNoteHeadings[barra.cursorHeadingIndex]?.text === pinnedItem.chapterTitle
      : type === "nota" && isVisibleNote;
    const classes = [
      "fijado",
      isActive && "activo",
      !treeEntry && "perdido",
      type === "carpeta" && expandedPinnedFolder === pinnedItem.ruta && "desplegado",
    ].filter(Boolean).join(" ");

    /** Abre la nota o el capítulo, o despliega la carpeta. */
    const alHacerClic = () => {
      nameTooltip.hideTooltip();
      if (!treeEntry) return;
      if (pinnedItem.chapterTitle) alAbrirCapitulo(pinnedItem.ruta, pinnedItem.chapterTitle);
      else if (treeEntry.esCarpeta) setExpandedPinnedFolder((expanded) => (expanded === pinnedItem.ruta ? null : pinnedItem.ruta));
      else barra.onOpenNoteFromFile(pinnedItem.ruta);
    };

    return (
      <button
        key={pinnedItem.clave}
        className={classes}
        aria-label={displayName}
        onClick={alHacerClic}
        onMouseEnter={(evento) =>
          nameTooltip.showTooltip(evento.currentTarget, treeEntry ? displayName : `${displayName} — ${uiText.noLongerThere}`)
        }
        onMouseLeave={nameTooltip.hideTooltip}
        onContextMenu={(evento) => {
          nameTooltip.hideTooltip();
          const { clientX: x, clientY: y } = evento;
          barra.openContextMenu(evento, [
            { text: uiText.changeIcon, icon: "palette", onChoose: () => setIconChoice({ x, y, clave: pinnedItem.clave, currentIcon: pinIcon }) },
            { text: uiText.unpin, icon: "pin-off", onChoose: () => alQuitarFijado(pinnedItem.clave) },
          ]);
        }}
      >
        <Icon iconName={pinIcon} sizeInPixels={18} />
      </button>
    );
  }

  const expandedFolder =
    expandedPinnedFolder && barra.visiblePinnedKeys.has(expandedPinnedFolder)
      ? findEntryByPath(arbolDeLaCamara, expandedPinnedFolder)
      : undefined;
  return (
    <section className="barra-seccion barra-fijados" aria-label={uiText.pinned}>
      <div className="fijados-grilla">
        {fijadosVisibles.map(drawPinButton)}
      </div>
      {visibleNotePath && barra.visiblePinnedKeys.has(visibleNotePath) && (
        <div className="fijados-carpeta">
          <NoteRow
            displayName={nameWithoutExtension(fileName(visibleNotePath))}
            depthLevel={0}
            filePath={visibleNotePath}
            onClick={() => barra.onOpenNoteFromFile(visibleNotePath)}
            hasContextMenu
          />
        </div>
      )}
      {expandedFolder && (
        <div className="fijados-carpeta">
          <div className="barra-encabezado">{expandedFolder.nombre}</div>
          <TreeEntries entries={expandedFolder.hijos} depthLevel={0} />
        </div>
      )}
      {iconChoice && (
        <ChoosePinIcon
          x={iconChoice.x}
          y={iconChoice.y}
          currentIcon={iconChoice.currentIcon}
          onChooseIcon={(chosenIcon) => alCambiarIconoDeFijado(iconChoice.clave, chosenIcon)}
          onClose={closeIconChoice}
        />
      )}
      {nameTooltip.tooltipToRender}
    </section>
  );
}

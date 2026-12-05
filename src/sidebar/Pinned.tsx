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
import { useSidebar } from "./sidebarContext";
import { ChoosePinIcon } from "./ChoosePinIcon";
import { TreeEntries, NoteRow, nameWithoutExtension } from "./TreeRows";
import { Pin, DEFAULT_ICON_BY_KIND, type PinKind } from "./pinKeys";

interface Props {
  /** Fijados de la cámara abierta, ya interpretados. */
  visiblePinned: Pin[];
  chamberTree: TreeEntry[];
  /** Icono elegido para cada fijado, por su clave. */
  chosenIconsByPin: Record<string, string>;
  onOpenChapter(notePath: string, chapterTitle: string): void;
  onUnpin(key: string): void;
  /** Cambia el icono de un fijado (`null` vuelve al de su tipo). */
  onChangePinIcon(key: string, icon: string | null): void;
}

export function Pinned({
  visiblePinned,
  chamberTree,
  chosenIconsByPin,
  onOpenChapter,
  onUnpin,
  onChangePinIcon,
}: Props) {
  const bar = useSidebar();
  const uiText = useUiText();
  const nameTooltip = useTooltip();

  // Carpeta fijada desplegada bajo la grilla (una a la vez), o null.
  const [expandedPinnedFolder, setExpandedPinnedFolder] = useState<string | null>(null);
  // Selector de iconos abierto para un fijado (junto al clic derecho), o null.
  const [iconChoice, setIconChoice] = useState<{ x: number; y: number; key: string; currentIcon: string } | null>(null);
  const closeIconChoice = useCallback(() => setIconChoice(null), []);

  // Al abrir una nota que está dentro de una carpeta fijada, esa carpeta se despliega bajo la grilla.
  const visibleNotePath = bar.visibleNotePath;
  const pinnedKeysAsText = visiblePinned.map((pinnedItem) => pinnedItem.key).join("\n");
  useEffect(() => {
    if (!visibleNotePath || bar.visiblePinnedKeys.has(visibleNotePath)) return;
    const containingFolderOf = visiblePinned.find(
      (pinnedItem) => !pinnedItem.chapterTitle && pinnedItem.path !== visibleNotePath && isInside(visibleNotePath, pinnedItem.path),
    );
    if (containingFolderOf) setExpandedPinnedFolder(containingFolderOf.path);
  }, [visibleNotePath, pinnedKeysAsText]);

  /**
   * Dibuja el botón de un fijado: su icono, su globo con el nombre y su menú de clic derecho. Es
   * una función y no un componente dentro de otro: así React no lo vuelve a crear en cada dibujo
   * (perdería el estado del mouse encima).
   */
  function drawPinButton(pinnedItem: Pin) {
    const treeEntry = findEntryByPath(chamberTree, pinnedItem.path);
    const type: PinKind = pinnedItem.chapterTitle ? "chapter" : treeEntry?.esCarpeta ? "folder" : "note";
    const pinIcon = chosenIconsByPin[pinnedItem.key] ?? DEFAULT_ICON_BY_KIND[type];
    const noteName = nameWithoutExtension(fileName(pinnedItem.path));
    const displayName = pinnedItem.chapterTitle
      ? `${pinnedItem.chapterTitle} · ${noteName}`
      : treeEntry?.esCarpeta
        ? treeEntry.nombre
        : noteName;
    const isVisibleNote = pinnedItem.path === visibleNotePath;
    // Un capítulo está activo si su nota es la visible y el cursor está en su título.
    const isActive = pinnedItem.chapterTitle
      ? isVisibleNote && bar.visibleNoteHeadings[bar.cursorHeadingIndex]?.text === pinnedItem.chapterTitle
      : type === "note" && isVisibleNote;
    const classes = [
      "fijado",
      isActive && "activo",
      !treeEntry && "perdido",
      type === "folder" && expandedPinnedFolder === pinnedItem.path && "desplegado",
    ].filter(Boolean).join(" ");

    /** Abre la nota o el capítulo, o despliega la carpeta. */
    const onClick = () => {
      nameTooltip.hideTooltip();
      if (!treeEntry) return;
      if (pinnedItem.chapterTitle) onOpenChapter(pinnedItem.path, pinnedItem.chapterTitle);
      else if (treeEntry.esCarpeta) setExpandedPinnedFolder((expanded) => (expanded === pinnedItem.path ? null : pinnedItem.path));
      else bar.onOpenNoteFromFile(pinnedItem.path);
    };

    return (
      <button
        key={pinnedItem.key}
        className={classes}
        aria-label={displayName}
        onClick={onClick}
        onMouseEnter={(event) =>
          nameTooltip.showTooltip(event.currentTarget, treeEntry ? displayName : `${displayName} — ${uiText.noLongerThere}`)
        }
        onMouseLeave={nameTooltip.hideTooltip}
        onContextMenu={(event) => {
          nameTooltip.hideTooltip();
          const { clientX: x, clientY: y } = event;
          bar.openContextMenu(event, [
            { text: uiText.changeIcon, icon: "palette", onChoose: () => setIconChoice({ x, y, key: pinnedItem.key, currentIcon: pinIcon }) },
            { text: uiText.unpin, icon: "pin-off", onChoose: () => onUnpin(pinnedItem.key) },
          ]);
        }}
      >
        <Icon iconName={pinIcon} sizeInPixels={18} />
      </button>
    );
  }

  const expandedFolder =
    expandedPinnedFolder && bar.visiblePinnedKeys.has(expandedPinnedFolder)
      ? findEntryByPath(chamberTree, expandedPinnedFolder)
      : undefined;
  return (
    <section className="barra-seccion barra-fijados" aria-label={uiText.pinned}>
      <div className="fijados-grilla">
        {visiblePinned.map(drawPinButton)}
      </div>
      {visibleNotePath && bar.visiblePinnedKeys.has(visibleNotePath) && (
        <div className="fijados-carpeta">
          <NoteRow
            displayName={nameWithoutExtension(fileName(visibleNotePath))}
            depthLevel={0}
            filePath={visibleNotePath}
            onClick={() => bar.onOpenNoteFromFile(visibleNotePath)}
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
          onChooseIcon={(chosenIcon) => onChangePinIcon(iconChoice.key, chosenIcon)}
          onClose={closeIconChoice}
        />
      )}
      {nameTooltip.tooltipToRender}
    </section>
  );
}

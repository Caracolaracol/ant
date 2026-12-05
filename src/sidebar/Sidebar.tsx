// Barra lateral de la ventana principal (el «panel»). Simple a propósito: no tiene líneas
// separadoras, las secciones se separan solo con espacio. De arriba hacia abajo:
//   0. En una fila, el selector de cámaras, «Tareas» si hay lista de tareas (la de la cámara o la
//      de todo el hormiguero; cambia el editor por la lista, y su carpeta `Tasks` no aparece en el
//      árbol) y el engranaje de los Ajustes (`TopButtons.tsx`). El selector de cámaras (`ChamberSelector.tsx`): el nombre de la cámara abierta, que al
//      tocarlo despliega las otras para cambiar de cámara (y «Cámara nueva…»). Si la cámara es
//      cifrada y está bloqueada, la barra muestra solo esto.
//   1. El calendario del modo diario si la cámara lo tiene, o siempre si el diario es uno para
//      todo el hormiguero (Ajustes → Editor; `Calendar.tsx`): la nota diaria abierta se ve como su día
//      marcado (no se repite su nombre debajo). Al cambiar a una cámara sin diario se pliega con una
//      animación (`CollapsibleSection.tsx`). En ese modo la carpeta `Daily` no aparece en el árbol: a las notas
//      diarias se llega desde el calendario.
//   2. Los fijados (`Pinned.tsx`): carpetas, notas y capítulos fijados con clic derecho → Fijar
//      arriba, como una grilla de iconos.
//   3. La cámara abierta como árbol de subcarpetas y notas (`TreeRows.tsx`). En la «Entrada»
//      son solo las notas sueltas de la raíz del hormiguero, y no hay diario (su carpeta `Daily`
//      sería otra cámara).
// Bajo la nota visible aparecen sus títulos (`#`, `##`, …) para saltar a ellos, como en Left.
// El borde derecho no se ve, pero al pasar el mouse el puntero cambia a ↔ y arrastrándolo se
// ensancha o achica la barra (`useArrastreDelBorde`; doble clic vuelve al ancho por defecto).
// Clic derecho (menú propio, `MenuContextual`): en una nota o carpeta, crear una nota o carpeta
// junto a ella o dentro, fijarla y mostrarla en su carpeta; en el espacio libre, crear en la cámara.
// Lo que comparten las filas (nota visible, carpetas desplegadas, menú…) va por
// `ContextoDeLaBarraLateral`.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TreeEntry, folderContaining, foldersContaining, isInside, isInChamber } from "../folderTree";
import { dailyNoteDay, daysWithNoteInDiaryFolder, daysWithNote, findDiaryFolder, diaryFolderPath } from "../diary";
import { useUiText } from "../language";
import { CollapsibleSection } from "./CollapsibleSection";
import type { NoteHeading } from "../noteHeadings";
import { ContextMenu, MenuOption } from "../ContextMenu";
import { showFileInFolder } from "../noteFiles";
import type { WhatIsCreated } from "../anthill/NewNoteOrFolder";
import type { OpenNote } from "../openNotes/openNote";
import { Calendar } from "./Calendar";
import { SidebarContext, SidebarData } from "./sidebarContext";
import { TreeEntries } from "./TreeRows";
import { Pinned } from "./Pinned";
import { ChamberSelector } from "./ChamberSelector";
import { SettingsButton, TasksButton, type TasksState } from "./TopButtons";
import { parsePinKey } from "./pinKeys";
import { useEdgeDrag } from "./useEdgeDrag";

interface Props {
  /** Carpeta de la cámara abierta, o `null` si no hay ninguna. */
  chamberFolder: string | null;
  /** Nombre de la cámara abierta (`ENTRANCE_CHAMBER` para la «Entrada»), o `null`. */
  openChamberName: string | null;
  /** Si la cámara abierta es la «Entrada»: solo son suyas las notas sueltas de la raíz del hormiguero. */
  isChamberEntrance: boolean;
  /**
   * Si la cámara abierta es cifrada y está bloqueada (o todavía no se sabe): la barra muestra solo
   * el selector de cámaras, nada de lo que hay dentro.
   */
  isChamberLocked: boolean;
  /** Las cámaras del hormiguero, para el selector, y cuáles están cifradas (llevan candado). */
  anthillChambers: string[];
  encryptedChambers: string[];
  /** Bloquea la cámara abierta (si es cifrada y está desbloqueada; si no, `null`). */
  onLockChamber: (() => void) | null;
  chamberTree: TreeEntry[];
  /** Claves de todo lo fijado (de los ajustes); solo se muestran las de la cámara abierta. */
  pinKeys: string[];
  /** Icono elegido para cada fijado, por su clave. */
  chosenIconsByPin: Record<string, string>;
  /** Si la cámara abierta tiene el modo diario (muestra el calendario). */
  isDiaryModeOn: boolean;
  /**
   * Diario para todo el hormiguero (pisa a `modoDiarioActivo`): la carpeta `Daily` de la raíz y lo
   * que tiene adentro. Con él, el calendario está en todas las cámaras, también en la «Entrada».
   */
  diaryForWholeAnthill: { folder: string; entries: TreeEntry[] } | null;
  /** Nota del editor; la barra solo la resalta si pertenece a la cámara abierta. */
  visibleNote: OpenNote | null;
  /** Con pestañas, las rutas de las notas abiertas, que se resaltan en el árbol; sin ellas, `null`. */
  openNotePaths: Set<string> | null;
  /** Títulos de la nota visible (los calcula App tras una pausa al escribir). */
  visibleNoteHeadings: NoteHeading[];
  /** Índice del título donde está el cursor, o -1. */
  cursorHeadingIndex: number;
  /** Ancho de la barra en píxeles. */
  widthInPixels: number;
  /** Se llama al soltar el borde tras arrastrarlo, con el ancho nuevo (o `null` para el de por defecto). */
  onChangeWidth(widthInPixels: number | null): void;
  onOpenNoteFromFile(filePath: string): void;
  /** Abre una nota y lleva el cursor a su título `tituloDelCapitulo` (un capítulo fijado). */
  onOpenChapter(notePath: string, chapterTitle: string): void;
  /** Abre (o crea) la nota diaria de `diaElegido`. */
  onOpenDailyNote(chosenDay: Date): void;
  onJumpToHeading(headingPosition: number): void;
  onPin(key: string): void;
  onUnpin(key: string): void;
  /** Cambia el icono de un fijado (`null` vuelve al de por defecto). */
  onChangePinIcon(key: string, icon: string | null): void;
  onOpenChamber(chamberName: string): void;
  onRequestNewChamber(): void;
  /** Pide crear una nota o carpeta dentro de `carpetaDondeCrearla` (abre la ventanita del nombre). */
  onRequestCreate(whatIsCreated: WhatIsCreated, parentFolder: string): void;
  /** Carpeta recién creada: se despliega (y las que la contienen) para que se vea. */
  justCreatedFolder: string | null;
  /**
   * Las tareas de la cámara abierta (si tiene lista): si se ven ahora, cuántas quedan abiertas y
   * qué hacer al tocar su botón; `null` si no tiene. Sus archivos no se muestran en el árbol.
   */
  tasks: (TasksState & { hiddenPaths: string[] }) | null;
  onOpenSettings(): void;
}

export function Sidebar(props: Props) {
  const { chamberFolder, isChamberEntrance, chamberTree } = props;
  /** Si una ruta es de la cámara abierta (en la «Entrada», solo lo que está suelto en la raíz). */
  const isFromChamber = (path: string) => chamberFolder !== null && isInChamber(path, chamberFolder, isChamberEntrance);
  const uiText = useUiText();
  const visibleNote = props.visibleNote?.filePath && isFromChamber(props.visibleNote.filePath) ? props.visibleNote : undefined;
  const visibleNotePath = visibleNote?.filePath ?? null;

  const sidebarElement = useRef<HTMLElement>(null);
  const onEdgePress = useEdgeDrag(sidebarElement, props.onChangeWidth);

  // Días con nota en `Daily/` (el de la cámara o el de todo el hormiguero), para marcarlos en el
  // calendario (solo se recalcula si cambia el árbol).
  const { diaryForWholeAnthill } = props;
  const daysWithDiaryNote = useMemo(
    () => (diaryForWholeAnthill ? daysWithNoteInDiaryFolder(diaryForWholeAnthill.entries) : daysWithNote(chamberTree)),
    [diaryForWholeAnthill, chamberTree],
  );

  // Carpetas desplegadas. Al abrir una nota se despliegan las que la contienen.
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!chamberFolder || !visibleNotePath) return;
    const containingFolders = foldersContaining(visibleNotePath, chamberFolder);
    setExpandedFolders((expandedSet) =>
      containingFolders.every((folder) => expandedSet.has(folder)) ? expandedSet : new Set([...expandedSet, ...containingFolders]),
    );
  }, [chamberFolder, visibleNotePath]);

  // Notas que muestran sus títulos: empiezan plegadas y el usuario las despliega con el botón que
  // aparece en la nota activa. Se recuerdan mientras la app esté abierta.
  const [notesWithExpandedHeadings, setNotesWithExpandedHeadings] = useState<Set<string>>(new Set());
  /** Muestra u oculta los títulos de una nota. */
  const toggleHeadings = (notePath: string) =>
    setNotesWithExpandedHeadings((expandedSet) => {
      const newOnes = new Set(expandedSet);
      if (!newOnes.delete(notePath)) newOnes.add(notePath);
      return newOnes;
    });

  // Al crear una carpeta, se despliegan ella y las que la contienen, para que se vea en el árbol.
  const { justCreatedFolder } = props;
  useEffect(() => {
    if (!chamberFolder || !justCreatedFolder) return;
    const foldersToExpand = [justCreatedFolder, ...foldersContaining(justCreatedFolder, chamberFolder)];
    setExpandedFolders((expandedSet) => new Set([...expandedSet, ...foldersToExpand]));
  }, [chamberFolder, justCreatedFolder]);

  /** Despliega o pliega una carpeta. */
  const toggleFolder = useCallback((folderPath: string) => {
    setExpandedFolders((expandedSet) => {
      const newOnes = new Set(expandedSet);
      if (!newOnes.delete(folderPath)) newOnes.add(folderPath);
      return newOnes;
    });
  }, []);

  // Menú de clic derecho abierto (posición y opciones), o null.
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; options: MenuOption[] } | null>(null);
  const closeContextMenu = useCallback(() => setContextMenu(null), []);

  // Solo cuentan los fijados que están dentro de la cámara abierta: al cambiar de cámara,
  // cada uno muestra los suyos.
  const visiblePinned = chamberFolder
    ? props.pinKeys.map(parsePinKey).filter((pinnedItem) => isFromChamber(pinnedItem.path))
    : [];

  // Con el modo diario activo, la carpeta `Daily` se esconde del árbol y su nota abierta se muestra
  // bajo el calendario. Se usa la carpeta `Daily` que ya exista (aunque esté en minúsculas) o, si
  // no, donde se creará. Con un diario por cámara, la «Entrada» no tiene: su `Daily` sería otra
  // cámara. El diario para todo el hormiguero está fuera de las cámaras, así que no está en el árbol.
  const diaryFolder = diaryForWholeAnthill
    ? diaryForWholeAnthill.folder
    : props.isDiaryModeOn && chamberFolder && !isChamberEntrance
      ? (findDiaryFolder(chamberTree)?.path ?? diaryFolderPath(chamberFolder))
      : null;
  // Con lista de tareas, su `todo.txt` y `done.txt` tampoco aparecen: se ven con el botón Tareas.
  const hiddenPathSet = new Set([...(diaryFolder ? [diaryFolder] : []), ...(props.tasks?.hiddenPaths ?? [])]);
  const treeWithoutHidden = hiddenPathSet.size ? chamberTree.filter((entry) => !hiddenPathSet.has(entry.path)) : chamberTree;
  // La nota diaria del editor (también la del diario para todo, que no es de la cámara abierta).
  const editorPath = props.visibleNote?.filePath ?? null;
  const visibleDailyNotePath = diaryFolder && editorPath && isInside(editorPath, diaryFolder)
    ? editorPath : null;

  /** Opciones del clic derecho para fijar algo, o para quitarlo si ya está fijado. */
  function pinOrUnpinOptions(key: string): MenuOption[] {
    return props.pinKeys.includes(key)
      ? [{ text: uiText.unpin, icon: "pin-off", onChoose: () => props.onUnpin(key) }]
      : [{ text: uiText.pinToTop, icon: "pin", onChoose: () => props.onPin(key) }];
  }

  /**
   * Opciones del clic derecho para crear una nota o carpeta en `carpetaDondeCrear`. En la
   * «Entrada» no se crean carpetas: una carpeta en la raíz del hormiguero sería otra cámara.
   */
  function createOptionsIn(createFolderTarget: string): MenuOption[] {
    const options: MenuOption[] = [
      { text: uiText.newNoteMenu, icon: "file-plus", onChoose: () => props.onRequestCreate("note", createFolderTarget) },
    ];
    if (!isChamberEntrance) {
      options.push({ text: uiText.newFolderMenu, icon: "folder-plus", onChoose: () => props.onRequestCreate("folder", createFolderTarget) });
    }
    return options;
  }

  // Lo que comparten las filas del árbol y los fijados. La nota diaria abierta no se repite bajo el
  // calendario: ahí basta con el día marcado.
  const sharedData: SidebarData = {
    visibleNote,
    visibleNotePath,
    openNotePaths: props.openNotePaths ?? new Set(),
    visibleNoteHeadings: props.visibleNoteHeadings,
    cursorHeadingIndex: props.cursorHeadingIndex,
    notesWithExpandedHeadings,
    toggleHeadings,
    expandedFolders,
    toggleFolder,
    visiblePinnedKeys: new Set(visiblePinned.map((pinnedItem) => pinnedItem.key)),
    openContextMenu(event, options) {
      event.preventDefault();
      event.stopPropagation();
      setContextMenu({ x: event.clientX, y: event.clientY, options });
    },
    pinOrUnpinOptions,
    entryOptions: (path, isFolder) => [
      // Dentro de la carpeta, o junto a la nota.
      ...createOptionsIn(isFolder ? path : folderContaining(path)),
      ...pinOrUnpinOptions(path).map((option, i) => (i === 0 ? { ...option, isSeparatedFromPrevious: true } : option)),
      { text: uiText.showInFinder, icon: "folder-open", onChoose: () => void showFileInFolder(path).catch(() => {}) },
    ],
    onOpenNoteFromFile: props.onOpenNoteFromFile,
    onJumpToHeading: props.onJumpToHeading,
  };

  return (
    <SidebarContext.Provider value={sharedData}>
      <nav className="sidebar" ref={sidebarElement} style={{ width: props.widthInPixels }}>
        {/* Clic derecho en el espacio libre: crear una nota o carpeta en la cámara. Las filas
            tienen su propio menú (y detienen el evento). */}
        <div
          className="sidebar-content"
          onContextMenu={(event) =>
            chamberFolder && !props.isChamberLocked && sharedData.openContextMenu(event, createOptionsIn(chamberFolder))
          }
        >
          {/* En una fila: el selector de cámaras, el botón Tareas (si hay lista) y el engranaje. */}
          <div className="sidebar-header">
            {chamberFolder && props.openChamberName && (
              <ChamberSelector
                openChamberName={props.openChamberName}
                chamberFolder={chamberFolder}
                anthillChambers={props.anthillChambers}
                encryptedChambers={props.encryptedChambers}
                onOpenChamber={props.onOpenChamber}
                onRequestNewChamber={props.onRequestNewChamber}
                onLockChamber={props.onLockChamber}
              />
            )}
            {props.tasks && <TasksButton tasks={props.tasks} />}
            <SettingsButton onOpenSettings={props.onOpenSettings} />
          </div>
          {!props.isChamberLocked && (
          <>
          {/* El calendario se pliega al cambiar a una cámara sin modo diario (y se despliega al
              volver a una con diario): lo de abajo sube suave en vez de saltar. */}
          <CollapsibleSection isVisible={diaryFolder !== null}>
            <section className="sidebar-diary">
              <Calendar
                daysWithNote={daysWithDiaryNote}
                visibleNoteDay={dailyNoteDay(visibleDailyNotePath)}
                onChooseDay={props.onOpenDailyNote}
              />
            </section>
          </CollapsibleSection>
          {visiblePinned.length > 0 && (
            <Pinned
              visiblePinned={visiblePinned}
              chamberTree={chamberTree}
              chosenIconsByPin={props.chosenIconsByPin}
              onOpenChapter={props.onOpenChapter}
              onUnpin={props.onUnpin}
              onChangePinIcon={props.onChangePinIcon}
            />
          )}
          {chamberFolder && (
            // Sin encabezado: el nombre de la cámara ya está arriba, en el selector.
            <section className="sidebar-section">
              {treeWithoutHidden.length ? (
                <TreeEntries entries={treeWithoutHidden} depthLevel={0} />
              ) : (
                <div className="sidebar-empty">{uiText.emptyFolder}</div>
              )}
            </section>
          )}
          </>
          )}
        </div>
        {/* Borde invisible para cambiar el ancho; doble clic vuelve al ancho por defecto. */}
        <div
          className="sidebar-handle"
          title={uiText.barBorder}
          onPointerDown={onEdgePress}
          onDoubleClick={() => props.onChangeWidth(null)}
        />
        {contextMenu && (
          <ContextMenu x={contextMenu.x} y={contextMenu.y} onClose={closeContextMenu} options={contextMenu.options} />
        )}
      </nav>
    </SidebarContext.Provider>
  );
}

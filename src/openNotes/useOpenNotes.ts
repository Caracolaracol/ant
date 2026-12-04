// Las notas abiertas de la ventana y todo lo que les pasa: abrirlas, mostrarlas en el editor,
// guardarlas solas, cerrarlas y no pisar cambios hechos fuera de Ant.
//
// Reglas:
//   · Puede no haber ninguna nota abierta: así arranca la app (salvo que vuelva a abrir la última,
//     ver `App`) y así queda al salir de una cámara. Nunca se crea una nota de la nada.
//   · Sin pestañas (por defecto), una sola nota con archivo abierta a la vez: abrir otra guarda y
//     cierra la anterior. Solo siguen abiertas las notas nuevas (sin archivo) que ya tienen algo
//     escrito, para no perderlas. Con pestañas (`Ajustes.notas_en_pestanas`), abrir otra la suma a
//     las abiertas, junto a la visible, y cada una se cierra con su × (`cerrarNota`). Cambiar de
//     cámara guarda y cierra todas las que tienen archivo, con o sin pestañas.
//   · Guardado automático: una nota con archivo se guarda `PAUSA_ANTES_DE_GUARDAR` después de la
//     última tecla, al abrir otra, al salir de la ventana, al cerrarla y al salir de la app (Rust
//     avisa con `antes-de-salir` y espera a que la interfaz llame a `salir`). Una nota nueva se
//     guarda con Cmd+S la primera vez (pregunta dónde).
//   · Antes de guardar se relee el archivo: si cambió fuera de Ant, no se pisa (avisa; Cmd+S
//     fuerza). Al volver a la ventana, las notas cuyo archivo cambió fuera se recargan.
//   · En cada tecla no se copia el texto: el editor lo tiene. El último texto conocido (para
//     contar palabras y títulos) se pone al día tras `PAUSA_ANTES_DE_CONTAR`.

import { RefObject, useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { ControlDelEditor } from "../editor/Editor";
import { openOrCreateDailyNote } from "../diary";
import { useUiText } from "../language";
import { extractNoteHeadings } from "../noteHeadings";
import { chooseNoteWithDialog, chooseSaveLocationWithDialog, saveNoteToDisk, readNoteFromDisk, fileName } from "../noteFiles";
import { useRustEvent } from "../useRustEvent";
import { OpenNote, createBlankNote, isBlankNote, fileNoteId, noteShownAfterClose, notesWithOpened } from "./openNote";
import { isInside } from "../folderTree";

/** Cuánto se espera tras la última tecla para guardar la nota sola, en milisegundos. */
const SAVE_DELAY = 600;

/**
 * Cuánto se espera tras la última tecla para poner al día el texto con que se cuentan palabras y
 * se buscan títulos. Hacerlo en cada tecla recorrería la nota entera cada vez, y con una novela
 * en una sola nota escribir se volvería lento.
 */
const COUNT_DELAY = 250;

/** Une una carpeta y un nombre de archivo con el separador que use la carpeta. */
const joinFolderAndName = (folder: string, nombreDelArchivo: string) =>
  `${folder.replace(/[\\/]+$/, "")}${folder.includes("\\") ? "\\" : "/"}${nombreDelArchivo}`;

interface OpenNotesParams {
  controlDelEditor: RefObject<ControlDelEditor | null>;
  /** Cámara abierta: allí se propone guardar las notas nuevas y van las notas diarias. */
  openChamberFolder: string | null;
  /** Vuelve a leer el árbol de la cámara (tras crear una nota). */
  rereadChamberTree(): void;
  /** Muestra en la barra de estado un error que pasó sin que el usuario hiciera nada (al guardar solo). */
  showError(error: unknown): void;
  /** Si abrir una nota la suma a las abiertas (pestañas) en vez de cerrar la anterior. */
  withTabs: boolean;
}

export function useOpenNotes({
  controlDelEditor,
  openChamberFolder: carpetaDeLaCamaraAbierta,
  rereadChamberTree: releerArbolDeLaCamara,
  showError: mostrarError,
  withTabs: conPestanas,
}: OpenNotesParams) {
  const uiText = useUiText();
  const [openNotes, setOpenNotes] = useState<OpenNote[]>([]);
  // Nota que se ve en el editor, o `null` si no hay ninguna abierta.
  const [visibleNoteIdNow, setVisibleNoteId] = useState<string | null>(null);

  // Copias en refs para que los callbacks, que no se vuelven a crear, lean siempre lo último.
  const latestOpenNotes = useRef(openNotes);
  latestOpenNotes.current = openNotes;
  const latestVisibleNoteId = useRef(visibleNoteIdNow);
  latestVisibleNoteId.current = visibleNoteIdNow;
  const latestUiText = useRef(uiText);
  latestUiText.current = uiText;
  const latestChamberFolder = useRef(carpetaDeLaCamaraAbierta);
  latestChamberFolder.current = carpetaDeLaCamaraAbierta;
  const latestWithTabs = useRef(conPestanas);
  latestWithTabs.current = conPestanas;

  // Un temporizador de guardado por nota con cambios.
  const saveTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  // Espera una escritura que ya empezó antes de guardar y cerrar la misma nota.
  const writesInProgress = useRef(new Map<string, Promise<void>>());
  // Cuántos cambios lleva cada nota: al terminar de guardar, si cambió el número es que se siguió
  // escribiendo, y la nota sigue con cambios sin guardar.
  const changeCountByNote = useRef(new Map<string, number>());
  // Temporizador para poner al día el último texto conocido tras una pausa.
  const countTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Adónde llevar el cursor apenas se muestre la nota que se está abriendo: a un título (al abrir
  // un capítulo fijado) o a una línea, contando desde 0 (al abrir una tarea de la lista de tareas).
  const locationToShow = useRef<{ title: string } | { linea: number } | null>(null);

  /** Cambia algunos datos de una nota abierta. */
  const changeNoteData = useCallback((noteId: string, changes: Partial<OpenNote>) => {
    setOpenNotes((notes) => notes.map((note) => (note.id === noteId ? { ...note, ...changes } : note)));
  }, []);

  /** Texto actual de una nota: el del editor (al día) o, si el editor no la tiene, el último conocido. */
  const currentNoteText = useCallback(
    (note: OpenNote) => controlDelEditor.current?.getNoteText(note.id) ?? note.lastKnownText,
    [controlDelEditor],
  );

  /** Mensaje de error para un archivo que cambió fuera de Ant y no se quiso pisar. */
  const changedOutsideAntError = (filePath: string) =>
    new Error(latestUiText.current.changedOutsideAnt(fileName(filePath)));

  /**
   * Guarda ya en su archivo una nota con cambios. Antes mira el archivo: si cambió fuera de Ant
   * desde la última vez que se leyó o guardó, no lo pisa y falla con un aviso. Con
   * `aunqueHayaCambiadoFueraDeAnt` (Cmd+S) se guarda igual, quedándose con la versión de Ant.
   */
  const saveNoteToDiskNow = useCallback(async (noteId: string, evenIfChangedOutsideAnt = false) => {
    clearTimeout(saveTimers.current.get(noteId));
    saveTimers.current.delete(noteId);
    for (let escritura = writesInProgress.current.get(noteId); escritura; escritura = writesInProgress.current.get(noteId)) {
      try {
        await escritura;
      } catch (error) {
        if (!evenIfChangedOutsideAnt) throw error;
      }
    }
    const noteToSave = latestOpenNotes.current.find((note) => note.id === noteId);
    if (!noteToSave?.filePath || !noteToSave.hasUnsavedChanges) return;
    const filePath = noteToSave.filePath;
    const textToSave = currentNoteText(noteToSave);
    const changesWhenSaveStarted = changeCountByNote.current.get(noteId) ?? 0;
    /** Comprueba el archivo antes de escribir y pone al día la versión guardada. */
    const save = async () => {
      if (!evenIfChangedOutsideAnt) {
        // Si el archivo ya no existe (se borró o movió), se vuelve a crear con lo que hay en Ant.
        const currentTextOnDisk = await readNoteFromDisk(filePath).catch(() => null);
        const changedOutsideAntNow =
          currentTextOnDisk !== null &&
          currentTextOnDisk !== noteToSave.textOnDisk &&
          currentTextOnDisk !== textToSave;
        if (changedOutsideAntNow) throw changedOutsideAntError(filePath);
      }
      await saveNoteToDisk(filePath, textToSave);
      const keptTyping = (changeCountByNote.current.get(noteId) ?? 0) !== changesWhenSaveStarted;
      const changes = { textOnDisk: textToSave, hasUnsavedChanges: keptTyping };
      // Quien espera esta escritura puede leer la ref antes de que React actualice la vista.
      latestOpenNotes.current = latestOpenNotes.current.map((note) => note.id === noteId ? { ...note, ...changes } : note);
      changeNoteData(noteId, changes);
    };
    const escritura = save();
    writesInProgress.current.set(noteId, escritura);
    try {
      await escritura;
    } finally {
      writesInProgress.current.delete(noteId);
    }
  }, [currentNoteText, changeNoteData]);

  /** Guarda ya todas las notas con archivo que tienen cambios (al salir de la ventana o de la app). */
  const saveAllChangedNotes = useCallback(
    () =>
      Promise.all(
        latestOpenNotes.current
          .filter((note) => note.filePath && note.hasUnsavedChanges)
          .map((note) => saveNoteToDiskNow(note.id)),
      ),
    [saveNoteToDiskNow],
  );

  /**
   * Pone al día las notas abiertas cuyo archivo cambió fuera de Ant (en Obsidian, por una
   * sincronización…). Si además tenían cambios sin guardar en Ant, no se tocan y se avisa del
   * conflicto (Cmd+S se queda con la versión de Ant).
   */
  const reloadNotesChangedOutsideAnt = useCallback(async () => {
    for (const openNote of latestOpenNotes.current) {
      if (!openNote.filePath) continue;
      const diskText = await readNoteFromDisk(openNote.filePath).catch(() => null);
      if (diskText === null || diskText === openNote.textOnDisk) continue;
      if (openNote.hasUnsavedChanges && diskText !== currentNoteText(openNote)) {
        throw changedOutsideAntError(openNote.filePath);
      }
      controlDelEditor.current?.replaceTextFromDisk(openNote.id, diskText);
      changeNoteData(openNote.id, {
        lastKnownText: diskText,
        textOnDisk: diskText,
        hasUnsavedChanges: false,
      });
    }
  }, [controlDelEditor, currentNoteText, changeNoteData]);

  // Al salir de la ventana se guarda lo pendiente; al volver, se recargan las notas que
  // cambiaron fuera de Ant.
  useEffect(() => {
    const stopListening = getCurrentWindow().onFocusChanged(({ payload: windowHasFocus }) => {
      if (windowHasFocus) reloadNotesChangedOutsideAnt().catch(mostrarError);
      else saveAllChangedNotes().catch(mostrarError);
    });
    return () => void stopListening.then((dejar) => dejar());
  }, [reloadNotesChangedOutsideAnt, saveAllChangedNotes, mostrarError]);

  // Antes de cerrar la ventana (botón rojo) se guarda lo pendiente; si falla, la ventana se
  // cierra igual, para no dejarla trabada.
  useEffect(() => {
    const stopListening = getCurrentWindow().onCloseRequested(() =>
      saveAllChangedNotes().then(() => {}, () => {}),
    );
    return () => void stopListening.then((dejar) => dejar());
  }, [saveAllChangedNotes]);

  // Al salir de la app (Cmd+Q, el Dock) Rust espera a que se guarde lo pendiente.
  useRustEvent(
    "antes-de-salir",
    useCallback(() => void saveAllChangedNotes().finally(() => invoke("salir")), [saveAllChangedNotes]),
  );

  /** Lleva el cursor al título `tituloBuscado` de la nota visible, cuyo texto es `textoDeLaNota`. */
  const moveCursorToHeading = useCallback((noteText: string, soughtHeading: string) => {
    const title = extractNoteHeadings(noteText).find((bookmark) => bookmark.text === soughtHeading);
    if (title) controlDelEditor.current?.moveCursorTo(title.position);
  }, [controlDelEditor]);

  /** Lleva el cursor al principio de una línea de la nota visible (contando desde 0). */
  const moveCursorToLine = useCallback((noteText: string, numeroDeLinea: number) => {
    const lines = noteText.split("\n");
    const position = lines.slice(0, Math.min(numeroDeLinea, lines.length)).reduce((sum, linea) => sum + linea.length + 1, 0);
    controlDelEditor.current?.moveCursorTo(Math.min(position, noteText.length));
  }, [controlDelEditor]);

  /** Lleva el cursor al lugar pedido (un título o una línea) de la nota visible. */
  const moveCursorToLocation = useCallback((noteText: string, lugar: { title: string } | { linea: number }) => {
    if ("title" in lugar) moveCursorToHeading(noteText, lugar.title);
    else moveCursorToLine(noteText, lugar.linea);
  }, [moveCursorToHeading, moveCursorToLine]);

  // Al cambiar la nota visible, el editor la muestra (o la crea con su texto la primera vez) y, si
  // se abrió desde un capítulo fijado o una tarea, lleva el cursor a ese título o línea.
  useEffect(() => {
    const noteToShow = latestOpenNotes.current.find((note) => note.id === visibleNoteIdNow);
    if (!noteToShow) return;
    controlDelEditor.current?.showNote(noteToShow.id, noteToShow.lastKnownText);
    if (locationToShow.current) moveCursorToLocation(noteToShow.lastKnownText, locationToShow.current);
    locationToShow.current = null;
  }, [visibleNoteIdNow, controlDelEditor, moveCursorToLocation]);

  /**
   * Cada tecla en el editor: la nota visible queda con cambios (eso vuelve a dibujar la ventana
   * solo con la primera tecla), se programa su guardado si tiene archivo, y tras una pausa se pone
   * al día su último texto conocido. Nada de esto crece con el largo de la nota.
   */
  const onChangeTextInEditor = useCallback(() => {
    const noteId = latestVisibleNoteId.current;
    if (!noteId) return;
    changeCountByNote.current.set(noteId, (changeCountByNote.current.get(noteId) ?? 0) + 1);
    const changedNote = latestOpenNotes.current.find((note) => note.id === noteId);
    if (changedNote && !changedNote.hasUnsavedChanges) changeNoteData(noteId, { hasUnsavedChanges: true });
    clearTimeout(countTimer.current);
    countTimer.current = setTimeout(() => {
      const noteText = controlDelEditor.current?.getNoteText(noteId);
      if (noteText !== undefined) changeNoteData(noteId, { lastKnownText: noteText });
    }, COUNT_DELAY);
    if (!changedNote?.filePath) return;
    clearTimeout(saveTimers.current.get(noteId));
    saveTimers.current.set(
      noteId,
      setTimeout(() => saveNoteToDiskNow(noteId).catch(mostrarError), SAVE_DELAY),
    );
  }, [controlDelEditor, changeNoteData, saveNoteToDiskNow, mostrarError]);

  /**
   * Deja visible `notaQueQueda` como la única nota con archivo abierta: las demás con archivo se
   * guardan y se cierran (el editor las recuerda, con su cursor y su historial, por si se vuelven
   * a abrir), y la nota en blanco se descarta. Solo siguen abiertas las notas nuevas que ya tienen
   * algo escrito.
   */
  const keepAsOnlyOpenNote = useCallback(async (remainingNote: OpenNote) => {
    const otherNotes = latestOpenNotes.current.filter((note) => note.id !== remainingNote.id);
    const closingNotes = otherNotes.filter(
      (note) => note.filePath || (!note.lastKnownText && !note.hasUnsavedChanges),
    );
    await Promise.all(closingNotes.map((note) => saveNoteToDiskNow(note.id)));
    for (const nota of closingNotes) {
      if (!nota.filePath) controlDelEditor.current?.forgetNote(nota.id);
    }
    setOpenNotes([...otherNotes.filter((note) => !closingNotes.includes(note)), remainingNote]);
    setVisibleNoteId(remainingNote.id);
  }, [controlDelEditor, saveNoteToDiskNow]);

  /**
   * Con pestañas: muestra `notaQueSeAbre` sin cerrar las demás. Si ya estaba abierta, queda en su
   * lugar (con sus datos al día); si no, se suma junto a la visible. La nota en blanco (sin
   * archivo ni texto) se descarta, como sin pestañas.
   */
  const addToOpenNotes = useCallback((openingNote: OpenNote) => {
    const newNotes = notesWithOpened(latestOpenNotes.current, openingNote, latestVisibleNoteId.current);
    for (const note of latestOpenNotes.current) {
      if (!newNotes.some((remainingNote) => remainingNote.id === note.id)) controlDelEditor.current?.forgetNote(note.id);
    }
    latestOpenNotes.current = newNotes;
    setOpenNotes(newNotes);
    setVisibleNoteId(openingNote.id);
  }, [controlDelEditor]);

  /** Muestra una nota que se abre: con pestañas se suma a las abiertas; sin ellas, queda sola. */
  const showOpeningNote = useCallback(
    async (openingNote: OpenNote) =>
      latestWithTabs.current ? addToOpenNotes(openingNote) : keepAsOnlyOpenNote(openingNote),
    [addToOpenNotes, keepAsOnlyOpenNote],
  );

  /**
   * Abre la nota de `rutaDelArchivo` en lugar de la que había. Siempre lee el archivo, así se
   * abre con lo que hay en el disco aunque haya cambiado fuera de Ant.
   */
  const openNoteFromFile = useCallback(async (rutaDelArchivo: string) => {
    const alreadyOpen = latestOpenNotes.current.find((note) => note.filePath === rutaDelArchivo);
    if (alreadyOpen?.hasUnsavedChanges) return showOpeningNote(alreadyOpen);
    const diskText = await readNoteFromDisk(rutaDelArchivo);
    const noteId = alreadyOpen?.id ?? fileNoteId(rutaDelArchivo);
    // Si el editor la recuerda de antes, se pone al día con el archivo (pudo cambiar fuera de Ant)
    // sin perder su cursor ni su historial.
    const editor = controlDelEditor.current;
    if (editor?.remembersNote(noteId)) editor.replaceTextFromDisk(noteId, diskText);
    await showOpeningNote({
      id: noteId,
      filePath: rutaDelArchivo,
      lastKnownText: diskText,
      textOnDisk: diskText,
      hasUnsavedChanges: false,
    });
  }, [controlDelEditor, showOpeningNote]);

  /** Abre la nota de un capítulo fijado y lleva el cursor a su título. */
  /** Abre una nota y lleva el cursor a un lugar (un título o una línea); si ya se ve, solo mueve el cursor. */
  const openNoteAtLocation = useCallback(async (filePath: string, lugar: { title: string } | { linea: number }) => {
    const alreadyOpen = latestOpenNotes.current.find((note) => note.filePath === filePath);
    if (alreadyOpen && alreadyOpen.id === latestVisibleNoteId.current) {
      return moveCursorToLocation(currentNoteText(alreadyOpen), lugar);
    }
    locationToShow.current = lugar;
    try {
      await openNoteFromFile(filePath);
    } catch (error) {
      locationToShow.current = null;
      throw error;
    }
  }, [openNoteFromFile, moveCursorToLocation, currentNoteText]);

  /** Abre una nota en un título (un capítulo fijado). */
  const openChapter = useCallback(
    (filePath: string, chapterTitle: string) => openNoteAtLocation(filePath, { title: chapterTitle }),
    [openNoteAtLocation],
  );

  /** Abre una nota en una línea (contando desde 0): la de una tarea escrita como casilla. */
  const openNoteAtLine = useCallback(
    (filePath: string, numeroDeLinea: number) => openNoteAtLocation(filePath, { linea: numeroDeLinea }),
    [openNoteAtLocation],
  );

  /**
   * Modo diario: abre la nota del día elegido en el calendario (`Daily/AAAA-MM-DD.md`). El diario
   * va en la cámara abierta, o en `carpetaDelDiarioParaTodo` (el hormiguero) si es uno para todo el
   * hormiguero. Rust crea la carpeta y la nota si no existen; luego se relee el árbol para que
   * aparezcan (el del diario para todo lo relee quien llama).
   */
  const openDailyNote = useCallback(async (chosenDay: Date, sharedDiaryFolder: string | null = null) => {
    const diaryParentFolder = sharedDiaryFolder ?? latestChamberFolder.current;
    if (!diaryParentFolder) throw new Error(latestUiText.current.diaryWithoutFolder);
    await openNoteFromFile(await openOrCreateDailyNote(diaryParentFolder, chosenDay, latestUiText.current.locale));
    releerArbolDeLaCamara();
  }, [openNoteFromFile, releerArbolDeLaCamara]);

  /** Muestra el diálogo «Abrir» (empezando en la cámara) y abre la nota elegida. */
  const openNoteWithDialog = useCallback(async () => {
    const chosenPath = await chooseNoteWithDialog(latestChamberFolder.current, latestUiText.current.notesFilter);
    if (chosenPath) await openNoteFromFile(chosenPath);
  }, [openNoteFromFile]);

  /** Abre una nota nueva en blanco, sin archivo (Cmd+N cuando no hay cámara): en lugar de la que había, o en otra pestaña. */
  const openBlankNote = useCallback(() => showOpeningNote(createBlankNote()), [showOpeningNote]);

  /**
   * Guarda una nota abierta (la visible con Cmd+S). Si tiene archivo, la guarda ya, aunque su archivo haya
   * cambiado fuera de Ant. Si todavía no tiene archivo, o `enOtroArchivo` (Cmd+Shift+S), pregunta
   * dónde, proponiendo la cámara abierta, y relee el árbol para que aparezca.
   */
  const saveNote = useCallback(async (noteId: string, inOtherFile = false) => {
    const savingNote = latestOpenNotes.current.find((note) => note.id === noteId);
    if (!savingNote) return;
    if (savingNote.filePath && !inOtherFile) return saveNoteToDiskNow(savingNote.id, true);
    const texts = latestUiText.current;
    const proposedName = savingNote.filePath ? fileName(savingNote.filePath) : texts.newNote;
    const chamberFolder = latestChamberFolder.current;
    const chosenPath = await chooseSaveLocationWithDialog(
      chamberFolder ? joinFolderAndName(chamberFolder, proposedName) : proposedName,
      texts.notesFilter,
    );
    if (!chosenPath) return;
    clearTimeout(saveTimers.current.get(savingNote.id));
    const savedText = currentNoteText(savingNote);
    await saveNoteToDisk(chosenPath, savedText);
    const changes = { filePath: chosenPath, hasUnsavedChanges: false, textOnDisk: savedText };
    // Quien espera este guardado (`cerrarNota`) puede leer la ref antes de que React actualice la vista.
    latestOpenNotes.current = latestOpenNotes.current.map((note) => (note.id === savingNote.id ? { ...note, ...changes } : note));
    changeNoteData(savingNote.id, changes);
    releerArbolDeLaCamara();
  }, [saveNoteToDiskNow, currentNoteText, changeNoteData, releerArbolDeLaCamara]);

  /** Guarda la nota visible (Cmd+S, o Cmd+Shift+S con `enOtroArchivo`). */
  const saveVisibleNote = useCallback(
    async (inOtherFile = false) => {
      if (latestVisibleNoteId.current) await saveNote(latestVisibleNoteId.current, inOtherFile);
    },
    [saveNote],
  );

  /**
   * Cierra una nota abierta (la × de su pestaña o Cmd+W): la guarda y la quita de las abiertas; si
   * era la visible, se ve la de al lado (o ninguna). El editor la sigue recordando, con su cursor
   * e historial, por si se vuelve a abrir. Una nota nueva con algo escrito primero pregunta dónde
   * guardarla: si se cancela, no se cierra (no se pierde lo escrito). Si no se puede guardar (el
   * archivo cambió fuera de Ant, por ejemplo), tampoco se cierra y el error sube a quien llama.
   */
  const closeNote = useCallback(async (noteId: string) => {
    const closingNote = latestOpenNotes.current.find((note) => note.id === noteId);
    if (!closingNote) return;
    if (!closingNote.filePath && !isBlankNote(closingNote)) {
      setVisibleNoteId(noteId);
      await saveNote(noteId);
      if (!latestOpenNotes.current.find((note) => note.id === noteId)?.filePath) return;
    }
    // Si se escribió mientras guardaba, espera también esos cambios antes de cerrarla.
    do {
      await saveNoteToDiskNow(noteId);
    } while (latestOpenNotes.current.some((note) => note.id === noteId && note.filePath && note.hasUnsavedChanges));
    const closingPosition = latestOpenNotes.current.findIndex((note) => note.id === noteId);
    const remainingNotes = latestOpenNotes.current.filter((note) => note.id !== noteId);
    latestOpenNotes.current = remainingNotes;
    setOpenNotes(remainingNotes);
    if (!closingNote.filePath && isBlankNote(closingNote)) controlDelEditor.current?.forgetNote(noteId);
    if (latestVisibleNoteId.current === noteId) {
      setVisibleNoteId(noteShownAfterClose(remainingNotes, closingPosition)?.id ?? null);
    }
  }, [saveNote, saveNoteToDiskNow, controlDelEditor]);

  /** Cierra la nota visible (Cmd+W con pestañas). */
  const closeVisibleNote = useCallback(async () => {
    if (latestVisibleNoteId.current) await closeNote(latestVisibleNoteId.current);
  }, [closeNote]);

  /** Al apagar las pestañas, queda abierta solo la nota visible (y las nuevas con algo escrito). */
  const keepOnlyVisibleNote = useCallback(async () => {
    const visibleNote = latestOpenNotes.current.find((note) => note.id === latestVisibleNoteId.current);
    if (visibleNote) await keepAsOnlyOpenNote(visibleNote);
  }, [keepAsOnlyOpenNote]);

  /**
   * Guarda y cierra notas de archivo al salir de una cámara, o solo las de la carpeta al bloquearla
   * o renombrarla. Si no se pueden guardar, quedan abiertas para no perder los cambios.
   */
  const closeNotesWithFile = useCallback(async (folder?: string) => {
    const closingNotes = latestOpenNotes.current.filter((note) =>
      note.filePath && (folder === undefined || isInside(note.filePath, folder)),
    );
    if (!closingNotes.length) return;
    const closingIds = new Set(closingNotes.map((note) => note.id));
    // Si se escribió mientras guardaba, espera también esos cambios antes de cerrar la nota.
    do {
      await Promise.all(closingNotes.map((note) => saveNoteToDiskNow(note.id)));
    } while (latestOpenNotes.current.some((note) => closingIds.has(note.id) && note.hasUnsavedChanges));
    const remainingNotes = latestOpenNotes.current.filter((note) => !closingIds.has(note.id));
    latestOpenNotes.current = remainingNotes;
    setOpenNotes(remainingNotes);
    if (latestVisibleNoteId.current && closingIds.has(latestVisibleNoteId.current)) setVisibleNoteId(null);
  }, [saveNoteToDiskNow]);

  /** Muestra una de las notas abiertas (al tocar su pestaña). */
  const showOpenNote = useCallback((noteId: string) => {
    if (latestOpenNotes.current.some((note) => note.id === noteId)) setVisibleNoteId(noteId);
  }, []);

  /** Pasa a la nota abierta siguiente (`paso` = 1) o anterior (`paso` = -1), dando la vuelta al llegar al final. */
  const goToNeighborNote = useCallback((step: 1 | -1) => {
    const notes = latestOpenNotes.current;
    if (!notes.length) return;
    const currentPosition = notes.findIndex((note) => note.id === latestVisibleNoteId.current);
    setVisibleNoteId(notes[(currentPosition + step + notes.length) % notes.length].id);
  }, []);

  /** Texto de una nota abierta, con sus cambios sin guardar (para compilarla tal como se ve). */
  const openNoteTextByPath = useCallback((filePath: string) => {
    const note = latestOpenNotes.current.find((openNote) => openNote.filePath === filePath);
    return note ? controlDelEditor.current?.getNoteText(note.id) : undefined;
  }, [controlDelEditor]);

  /** La nota que se ve en el editor, o `null` si no hay ninguna abierta. */
  const notaVisible = openNotes.find((note) => note.id === visibleNoteIdNow) ?? null;

  return {
    openNotes: openNotes,
    notaVisible,
    showOpenNote: showOpenNote,
    closeNote: closeNote,
    closeVisibleNote: closeVisibleNote,
    keepOnlyVisibleNote: keepOnlyVisibleNote,
    openNoteFromFile: openNoteFromFile,
    openChapter: openChapter,
    openNoteAtLine: openNoteAtLine,
    openDailyNote: openDailyNote,
    openNoteWithDialog: openNoteWithDialog,
    openBlankNote: openBlankNote,
    saveVisibleNote: saveVisibleNote,
    closeNotesWithFile: closeNotesWithFile,
    goToNeighborNote: goToNeighborNote,
    onChangeTextInEditor: onChangeTextInEditor,
    openNoteTextByPath: openNoteTextByPath,
    saveAllChangedNotes: saveAllChangedNotes,
    reloadNotesChangedOutsideAnt: reloadNotesChangedOutsideAnt,
  };
}

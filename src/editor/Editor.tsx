// Componente React que monta CodeMirror 6 y lo expone al resto de la app.
// CodeMirror maneja su propio DOM, así que React solo crea el contenedor y la vista se
// administra con una ref: React no vuelve a dibujar el texto en cada tecla, lo que mantiene
// el editor rápido incluso con notas largas.
//
// Hay una sola vista para todas las notas: cada nota guarda su propio EditorState (texto, cursor
// e historial de deshacer) y al cambiar de nota se intercambia el estado. Los estados se guardan
// en memoria aunque la nota se cierre (hasta `LIMITE_DE_NOTAS_RECORDADAS`), así al volver a
// abrirla siguen ahí el cursor y el deshacer. Si el archivo cambió fuera de Ant, el texto se pone
// al día sin perder el historial (`reemplazarTextoDesdeDisco`).
// En cada tecla solo se avisa *que* cambió el texto (`alCambiarTexto`), sin copiarlo: con una
// novela entera en una nota, copiar todo el texto en cada tecla haría lento escribir. Quien
// necesita el texto lo pide con `obtenerTextoDeNota`.
// Las opciones del editor de la cámara (ayudas del escritor, `writer.ts`, y del programador,
// `programmer.ts`, que se pueden sumar) van en un `Compartment`: se cambian en vivo, y cada nota
// guardada se pone al día al volver a mostrarse.
// Las imágenes de la nota se ven debajo de su línea (`images.ts`); para resolver sus rutas el
// editor sabe dónde está la nota visible (`rutaDeLaNotaVisible`). Las imágenes pegadas se pasan a
// la app (`alPegarImagenes`), que las guarda; las arrastradas llegan por Tauri a la app, que las
// inserta con `insertarEnLineaPropia`.

import { forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties } from "react";
import { Annotation, Compartment, EditorSelection, EditorState, Transaction } from "@codemirror/state";
import { EditorView, keymap, drawSelection, highlightActiveLine } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { temaDelEditor, markdownHighlight } from "./theme";
import { WriterModeConfiguration, writerModeExtensions } from "./writer";
import { programmerModeExtensions } from "./programmer";
import type { EditorOptions } from "../settings";
import { changeNoteLocation, visibleImages, editorNoteLocation, NoteLocation } from "./images";
import { markdownViewExtensions } from "./markdownView";

/** Opciones del editor de la cámara, ya resueltas para montarlas (las del escritor, con sus comillas según el idioma). */
export interface ResolvedEditorConfiguration {
  options: EditorOptions;
  writer: WriterModeConfiguration;
}

/**
 * Extensiones de CodeMirror de las opciones del editor: las del escritor, la vista del Markdown,
 * las imágenes y las del programador que estén activas.
 */
const modeExtensions = (configuration: ResolvedEditorConfiguration) => [
  writerModeExtensions(configuration.writer),
  markdownViewExtensions(configuration.options),
  configuration.options.mostrar_imagenes ? visibleImages : [],
  programmerModeExtensions(configuration.options),
];

/** Cuántas notas recuerda el editor (cursor e historial) después de cerrarlas. */
const REMEMBERED_NOTES_LIMIT = 30;

/**
 * Marca los cambios que vienen del disco (el archivo cambió fuera de Ant): no avisan a la app
 * como si el usuario hubiera escrito, así no se vuelven a guardar.
 */
const changeFromDisk = Annotation.define<boolean>();

/** Métodos que la app puede llamar sobre el editor desde fuera. */
export interface ControlDelEditor {
  /**
   * Muestra la nota `idNota`. Si el editor ya la recordaba, vuelve con su cursor y su historial;
   * si no, la crea con `textoInicial`. (Para poner al día una nota recordada con lo que hay en su
   * archivo, `reemplazarTextoDesdeDisco`.)
   */
  showNote(noteId: string, initialText: string): void;
  /** Indica si el editor recuerda el estado de una nota (aunque esté cerrada). */
  remembersNote(idNota: string): boolean;
  /** Olvida para siempre el estado de una nota (una nota en blanco que se descarta). */
  forgetNote(idNota: string): void;
  /**
   * Olvida el estado (texto, historial) de todas las notas de archivos dentro de `carpeta`, también
   * la visible: al bloquear una cámara cifrada, su texto no queda en memoria.
   */
  forgetNotesInside(folder: string): void;
  /** Devuelve el texto de una nota (la visible o una recordada en segundo plano). */
  getNoteText(idNota: string): string | undefined;
  /** Pone al día el texto de una nota con lo que hay en su archivo, sin perder cursor ni historial. */
  replaceTextFromDisk(idNota: string, diskText: string): void;
  /** Mueve el cursor a `posicion` en la nota visible y la muestra arriba de la pantalla. */
  moveCursorTo(position: number): void;
  /** Pone el foco en el editor. */
  focus(): void;
  /**
   * Agrega `texto` (por ejemplo, el enlace de una imagen) en una línea propia, debajo de la línea
   * del cursor o de la que está en `coordenadasEnLaVentana` (donde se soltó algo arrastrado).
   */
  insertOnOwnLine(text: string, windowCoordinates?: { x: number; y: number }): void;
}

interface Props {
  /** Se llama cada vez que el usuario cambia el texto de la nota visible (sin el texto, ver arriba). */
  onChangeText(): void;
  /** Se llama cuando el cursor se mueve, con su posición (para marcar el título actual). */
  alMoverCursor(posicion: number): void;
  /** Opciones del editor de la cámara abierta (escritor y programador, sumables). */
  editorConfiguration: ResolvedEditorConfiguration;
  /** Ancho local del texto: `null` lo deja a la tipografía y `0` usa todo el espacio. */
  textWidth: number | null;
  /** Archivo de la nota visible (o `null`) y el hormiguero, para encontrar sus imágenes. */
  visibleNotePath: string | null;
  anthillFolder: string | null;
  /** Se llama al pegar imágenes (por ejemplo, una captura de pantalla), con sus archivos. */
  onPasteImages(files: File[]): void;
  /** Sin ninguna nota abierta, el editor se esconde (la vista sigue creada, lista para la próxima). */
  isHidden: boolean;
}

/**
 * Cambio mínimo para pasar de `textoAnterior` a `textoNuevo`: solo el tramo del medio que es
 * distinto (lo que coincide al principio y al final se deja), así el cursor y el historial que
 * están fuera de ese tramo no se mueven.
 */
function minimalChangeBetweenTexts(previousText: string, newText: string) {
  let commonStart = 0;
  const minimumLength = Math.min(previousText.length, newText.length);
  while (commonStart < minimumLength && previousText[commonStart] === newText[commonStart]) commonStart++;
  let commonEnd = 0;
  while (
    commonEnd < minimumLength - commonStart &&
    previousText[previousText.length - 1 - commonEnd] === newText[newText.length - 1 - commonEnd]
  ) commonEnd++;
  return {
    from: commonStart,
    to: previousText.length - commonEnd,
    insert: newText.slice(commonStart, newText.length - commonEnd),
  };
}

/** Transacción que pone `textoNuevo` en un estado, marcada como cambio del disco y fuera del historial de deshacer. */
const transactionFromDisk = (estado: EditorState, newText: string) => ({
  changes: minimalChangeBetweenTexts(estado.doc.toString(), newText),
  annotations: [changeFromDisk.of(true), Transaction.addToHistory.of(false)],
});

export const Editor = forwardRef<ControlDelEditor, Props>(function Editor(
  { onChangeText: alCambiarTexto, alMoverCursor, editorConfiguration: configuracionDelEditor, textWidth: anchoDelTexto, visibleNotePath: rutaDeLaNotaVisible, anthillFolder: carpetaDelHormiguero, onPasteImages: alPegarImagenes, isHidden: estaOculto },
  controlRef,
) {
  const editorContainer = useRef<HTMLDivElement>(null);
  const vistaDelEditor = useRef<EditorView | null>(null);
  // Nota visible y estados recordados de las demás (el orden del Map es el de uso: la última
  // usada va al final, así se olvidan primero las más viejas).
  const visibleNoteIdNow = useRef<string | null>(null);
  const rememberedStatesByNote = useRef(new Map<string, EditorState>());
  // Últimos callbacks en refs: la vista se crea una sola vez y siempre llama a la versión vigente.
  const latestCallbacks = useRef({ alCambiarTexto, alMoverCursor, alPegarImagenes });
  latestCallbacks.current = { alCambiarTexto, alMoverCursor, alPegarImagenes };
  // Dónde está la nota visible, para pasárselo a cada nota que se muestra.
  const latestNoteLocation = useRef<NoteLocation>({ notePath: rutaDeLaNotaVisible, anthillFolder: carpetaDelHormiguero });
  latestNoteLocation.current = { notePath: rutaDeLaNotaVisible, anthillFolder: carpetaDelHormiguero };
  // Modo del editor: su compartimento (uno por editor) y la configuración vigente, comparada como
  // texto para no reconfigurar si los ajustes cambiaron en otra cosa (fijados, ancho…).
  const modeCompartment = useRef(new Compartment()).current;
  const latestEditorConfiguration = useRef(configuracionDelEditor);
  const editorConfigurationAsText = JSON.stringify(configuracionDelEditor);

  /** Extensiones de CodeMirror: historial, atajos, Markdown, tema y avisos a la app. */
  const createExtensions = () => [
    history(),
    drawSelection(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    EditorView.lineWrapping,
    keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
    // `codeLanguages` resalta los bloques de código según su lenguaje (se cargan bajo demanda).
    markdown({ base: markdownLanguage, codeLanguages: languages }),
    temaDelEditor,
    markdownHighlight,
    modeCompartment.of(modeExtensions(latestEditorConfiguration.current)),
    editorNoteLocation,
    // Pegar imágenes (una captura, una imagen copiada): la app las guarda junto a la nota y agrega su enlace.
    EditorView.domEventHandlers({
      paste(evento) {
        const pastedImages = [...(evento.clipboardData?.files ?? [])].filter((file) => file.type.startsWith("image/"));
        if (!pastedImages.length) return false;
        evento.preventDefault();
        latestCallbacks.current.alPegarImagenes(pastedImages);
        return true;
      },
    }),
    EditorView.updateListener.of((update) => {
      const comesFromDisk = update.transactions.some((transaction) => transaction.annotation(changeFromDisk));
      if (update.docChanged && !comesFromDisk) latestCallbacks.current.alCambiarTexto();
      if (update.selectionSet || update.docChanged) latestCallbacks.current.alMoverCursor(update.state.selection.main.head);
    }),
  ];

  /** Recuerda el estado de una nota, como la más reciente, y olvida las más viejas si sobran. */
  function rememberState(noteId: string, estado: EditorState) {
    const states = rememberedStatesByNote.current;
    states.delete(noteId);
    states.set(noteId, estado);
    for (const oldestId of states.keys()) {
      if (states.size <= REMEMBERED_NOTES_LIMIT) break;
      if (oldestId !== visibleNoteIdNow.current) states.delete(oldestId);
    }
  }

  // Crea la vista de CodeMirror al montar el componente y la destruye al desmontarlo.
  useEffect(() => {
    const vista = new EditorView({ parent: editorContainer.current!, state: EditorState.create({ extensions: createExtensions() }) });
    vistaDelEditor.current = vista;
    return () => vista.destroy();
  }, []);

  // Al cambiar dónde está la nota visible (otra nota, «Guardar como» u otro hormiguero), sus imágenes
  // se vuelven a buscar desde ahí.
  useEffect(() => {
    vistaDelEditor.current?.dispatch({ effects: changeNoteLocation.of(latestNoteLocation.current) });
  }, [rutaDeLaNotaVisible, carpetaDelHormiguero]);

  // Al cambiar el modo en Ajustes (o al pasar a una cámara con otro), la nota visible lo aplica al instante.
  useEffect(() => {
    latestEditorConfiguration.current = configuracionDelEditor;
    vistaDelEditor.current?.dispatch({ effects: modeCompartment.reconfigure(modeExtensions(configuracionDelEditor)) });
  }, [editorConfigurationAsText]);

  useImperativeHandle(controlRef, () => ({
    showNote(noteId, initialText) {
      const vista = vistaDelEditor.current;
      if (!vista) return;
      // Recuerda el estado de la nota que se deja, para volver a ella con su cursor y su historial.
      if (visibleNoteIdNow.current) rememberState(visibleNoteIdNow.current, vista.state);
      const rememberedState = rememberedStatesByNote.current.get(noteId);
      vista.setState(rememberedState ?? EditorState.create({ doc: initialText, extensions: createExtensions() }));
      visibleNoteIdNow.current = noteId;
      rememberState(noteId, vista.state);
      // Una nota recordada pudo quedar con otro modo del editor: se pone al día.
      // Y se le dice dónde está, para sus imágenes.
      vista.dispatch({
        effects: [
          modeCompartment.reconfigure(modeExtensions(latestEditorConfiguration.current)),
          changeNoteLocation.of(latestNoteLocation.current),
        ],
      });
      latestCallbacks.current.alMoverCursor(vista.state.selection.main.head);
      vista.focus();
    },
    remembersNote: (noteId) => noteId === visibleNoteIdNow.current || rememberedStatesByNote.current.has(noteId),
    forgetNote(noteId) {
      rememberedStatesByNote.current.delete(noteId);
      if (visibleNoteIdNow.current === noteId) visibleNoteIdNow.current = null;
    },
    forgetNotesInside(folder) {
      const folderWithoutTrailingSlash = folder.replace(/[\\/]+$/, "");
      const isFromFolder = (noteId: string) =>
        noteId.startsWith(`archivo:${folderWithoutTrailingSlash}/`) || noteId.startsWith(`archivo:${folderWithoutTrailingSlash}\\`);
      for (const idNota of [...rememberedStatesByNote.current.keys()]) {
        if (isFromFolder(idNota)) rememberedStatesByNote.current.delete(idNota);
      }
      // Si la visible era de ahí, el editor se vacía (queda escondido hasta mostrar otra nota).
      const vista = vistaDelEditor.current;
      if (vista && visibleNoteIdNow.current && isFromFolder(visibleNoteIdNow.current)) {
        visibleNoteIdNow.current = null;
        vista.setState(EditorState.create({ extensions: createExtensions() }));
      }
    },
    getNoteText(noteId) {
      if (noteId === visibleNoteIdNow.current) return vistaDelEditor.current?.state.doc.toString();
      return rememberedStatesByNote.current.get(noteId)?.doc.toString();
    },
    replaceTextFromDisk(noteId, diskText) {
      const vista = vistaDelEditor.current;
      if (vista && noteId === visibleNoteIdNow.current) {
        if (vista.state.doc.toString() !== diskText) vista.dispatch(transactionFromDisk(vista.state, diskText));
        return;
      }
      const rememberedState = rememberedStatesByNote.current.get(noteId);
      if (rememberedState && rememberedState.doc.toString() !== diskText) {
        rememberedStatesByNote.current.set(noteId, rememberedState.update(transactionFromDisk(rememberedState, diskText)).state);
      }
    },
    moveCursorTo(position) {
      const vista = vistaDelEditor.current;
      if (!vista) return;
      vista.dispatch({
        selection: EditorSelection.cursor(position),
        effects: EditorView.scrollIntoView(position, { y: "start", yMargin: 48 }),
      });
      vista.focus();
    },
    focus: () => vistaDelEditor.current?.focus(),
    insertOnOwnLine(text, windowCoordinates) {
      const vista = vistaDelEditor.current;
      if (!vista) return;
      const position = (windowCoordinates && vista.posAtCoords(windowCoordinates)) ?? vista.state.selection.main.head;
      const linea = vista.state.doc.lineAt(position);
      // En una línea vacía va ahí mismo; si no, en una línea nueva debajo.
      const addedText = linea.length === 0 ? text : `\n${text}`;
      const desde = linea.length === 0 ? linea.from : linea.to;
      vista.dispatch({
        changes: { from: desde, insert: addedText },
        selection: EditorSelection.cursor(desde + addedText.length),
        scrollIntoView: true,
      });
      vista.focus();
    },
  }));

  // Cambiar el ancho solo afecta a CSS: no reconfigura CodeMirror ni los estados de las notas.
  const widthStyle = anchoDelTexto == null ? undefined : {
    "--ancho-del-texto": anchoDelTexto === 0 ? "100%" : `${anchoDelTexto}px`,
  } as CSSProperties;
  return <div className={`editor${estaOculto ? " oculto" : ""}`} ref={editorContainer} style={widthStyle} />;
});

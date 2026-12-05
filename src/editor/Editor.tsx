// React component that mounts CodeMirror 6 and exposes it to the rest of the app.
// CodeMirror handles its own DOM, so React only creates the container and the view is managed
// through a ref: React doesn't redraw the text on every keystroke, which keeps the editor fast
// even with long notes.
//
// There's a single view for all notes: each note keeps its own EditorState (text, cursor and undo
// history) and switching notes swaps the state. States are kept in memory even after a note is
// closed (up to `REMEMBERED_NOTES_LIMIT`), so when it opens again the cursor and undo are still
// there. If the file changed outside Ant, the text is updated without losing the history
// (`replaceTextFromDisk`).
// On each keystroke it only says *that* the text changed (`onChangeText`), without copying it: with
// a whole novel in a note, copying all the text on each keystroke would make typing slow. Whoever
// needs the text asks for it with `getNoteText`.
// The chamber's editor options (writer helpers, `writer.ts`, and programmer helpers,
// `programmer.ts`, which can be combined) go in a `Compartment`: they change live, and each saved
// note is brought up to date when shown again.
// The note's images show below their line (`images.ts`); to resolve their paths the editor knows
// where the visible note is (`visibleNotePath`). Pasted images are passed to the app
// (`onPasteImages`), which saves them; dragged ones reach the app through Tauri, which inserts
// them with `insertOnOwnLine`.

import { forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties } from "react";
import { Annotation, Compartment, EditorSelection, EditorState, Transaction } from "@codemirror/state";
import { EditorView, keymap, drawSelection, highlightActiveLine } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { editorTheme, markdownHighlight } from "./theme";
import { WriterModeConfiguration, writerModeExtensions } from "./writer";
import { programmerModeExtensions } from "./programmer";
import type { EditorOptions } from "../settings";
import { changeNoteLocation, visibleImages, editorNoteLocation, NoteLocation } from "./images";
import { markdownViewExtensions } from "./markdownView";

/** The chamber's editor options, already resolved for mounting (the writer's, with its quotes by language). */
export interface ResolvedEditorConfiguration {
  options: EditorOptions;
  writer: WriterModeConfiguration;
}

/**
 * CodeMirror extensions for the editor options: the writer's, the Markdown view, images and the
 * programmer's that are on.
 */
const modeExtensions = (configuration: ResolvedEditorConfiguration) => [
  writerModeExtensions(configuration.writer),
  markdownViewExtensions(configuration.options),
  configuration.options.mostrar_imagenes ? visibleImages : [],
  programmerModeExtensions(configuration.options),
];

/** How many notes the editor remembers (cursor and history) after closing them. */
const REMEMBERED_NOTES_LIMIT = 30;

/**
 * Marks the changes that come from disk (the file changed outside Ant): they don't notify the app
 * as if the user had typed, so they aren't saved again.
 */
const changeFromDisk = Annotation.define<boolean>();

/** Methods the app can call on the editor from outside. */
export interface EditorControl {
  /**
   * Shows note `noteId`. If the editor already remembered it, it comes back with its cursor and
   * history; otherwise it's created with `initialText`. (To update a remembered note with what's
   * in its file, `replaceTextFromDisk`.)
   */
  showNote(noteId: string, initialText: string): void;
  /** Whether the editor remembers a note's state (even if it's closed). */
  remembersNote(noteId: string): boolean;
  /** Forgets a note's state for good (a blank note being discarded). */
  forgetNote(noteId: string): void;
  /**
   * Forgets the state (text, history) of all the notes of files inside `folder`, the visible one
   * too: when an encrypted chamber is locked, its text doesn't stay in memory.
   */
  forgetNotesInside(folder: string): void;
  /** Returns a note's text (the visible one or one remembered in the background). */
  getNoteText(noteId: string): string | undefined;
  /** Updates a note's text with what's in its file, without losing the cursor or history. */
  replaceTextFromDisk(noteId: string, diskText: string): void;
  /** Moves the cursor to `position` in the visible note and shows it at the top of the screen. */
  moveCursorTo(position: number): void;
  /** Focuses the editor. */
  focus(): void;
  /**
   * Adds `text` (for example, an image's link) on its own line, below the cursor's line or the
   * one at `windowCoordinates` (where something dragged was dropped).
   */
  insertOnOwnLine(text: string, windowCoordinates?: { x: number; y: number }): void;
}

interface Props {
  /** Called every time the user changes the visible note's text (without the text, see above). */
  onChangeText(): void;
  /** Called when the cursor moves, with its position (to mark the current heading). */
  onCursorMove(position: number): void;
  /** Editor options of the open chamber (writer and programmer, combinable). */
  editorConfiguration: ResolvedEditorConfiguration;
  /** Local text width: `null` leaves it to the typography and `0` uses all the room. */
  textWidth: number | null;
  /** File of the visible note (or `null`) and the anthill, to find its images. */
  visibleNotePath: string | null;
  anthillFolder: string | null;
  /** Called when pasting images (for example, a screenshot), with their files. */
  onPasteImages(files: File[]): void;
  /** With no note open, the editor hides (the view stays created, ready for the next one). */
  isHidden: boolean;
}

/**
 * Minimal change to go from `previousText` to `newText`: only the middle stretch that differs
 * (what matches at the start and end is kept), so the cursor and history outside that stretch
 * don't move.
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

/** Transaction that puts `newText` in a state, marked as a change from disk and outside the undo history. */
const transactionFromDisk = (state: EditorState, newText: string) => ({
  changes: minimalChangeBetweenTexts(state.doc.toString(), newText),
  annotations: [changeFromDisk.of(true), Transaction.addToHistory.of(false)],
});

export const Editor = forwardRef<EditorControl, Props>(function Editor(
  { onChangeText, onCursorMove, editorConfiguration, textWidth, visibleNotePath, anthillFolder, onPasteImages, isHidden },
  controlRef,
) {
  const editorContainer = useRef<HTMLDivElement>(null);
  const editorView = useRef<EditorView | null>(null);
  // Visible note and remembered states of the others (the Map's order is usage order: the last
  // used goes at the end, so the oldest are forgotten first).
  const visibleNoteIdNow = useRef<string | null>(null);
  const rememberedStatesByNote = useRef(new Map<string, EditorState>());
  // Latest callbacks in refs: the view is created only once and always calls the current version.
  const latestCallbacks = useRef({ onChangeText, onCursorMove, onPasteImages });
  latestCallbacks.current = { onChangeText, onCursorMove, onPasteImages };
  // Where the visible note is, to pass it to each note that's shown.
  const latestNoteLocation = useRef<NoteLocation>({ notePath: visibleNotePath, anthillFolder });
  latestNoteLocation.current = { notePath: visibleNotePath, anthillFolder };
  // Editor mode: its compartment (one per editor) and the current configuration, compared as
  // text so it isn't reconfigured if the settings changed in something else (pins, width…).
  const modeCompartment = useRef(new Compartment()).current;
  const latestEditorConfiguration = useRef(editorConfiguration);
  const editorConfigurationAsText = JSON.stringify(editorConfiguration);

  /** CodeMirror extensions: history, keymaps, Markdown, theme and notices to the app. */
  const createExtensions = () => [
    history(),
    drawSelection(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    EditorView.lineWrapping,
    keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
    // `codeLanguages` highlights code blocks by their language (loaded on demand).
    markdown({ base: markdownLanguage, codeLanguages: languages }),
    editorTheme,
    markdownHighlight,
    modeCompartment.of(modeExtensions(latestEditorConfiguration.current)),
    editorNoteLocation,
    // Pasting images (a screenshot, a copied image): the app saves them next to the note and adds their link.
    EditorView.domEventHandlers({
      paste(event) {
        const pastedImages = [...(event.clipboardData?.files ?? [])].filter((file) => file.type.startsWith("image/"));
        if (!pastedImages.length) return false;
        event.preventDefault();
        latestCallbacks.current.onPasteImages(pastedImages);
        return true;
      },
    }),
    EditorView.updateListener.of((update) => {
      const comesFromDisk = update.transactions.some((transaction) => transaction.annotation(changeFromDisk));
      if (update.docChanged && !comesFromDisk) latestCallbacks.current.onChangeText();
      if (update.selectionSet || update.docChanged) latestCallbacks.current.onCursorMove(update.state.selection.main.head);
    }),
  ];

  /** Remembers a note's state, as the most recent, and forgets the oldest if there are too many. */
  function rememberState(noteId: string, state: EditorState) {
    const states = rememberedStatesByNote.current;
    states.delete(noteId);
    states.set(noteId, state);
    for (const oldestId of states.keys()) {
      if (states.size <= REMEMBERED_NOTES_LIMIT) break;
      if (oldestId !== visibleNoteIdNow.current) states.delete(oldestId);
    }
  }

  // Creates the CodeMirror view when the component mounts and destroys it on unmount.
  useEffect(() => {
    const view = new EditorView({ parent: editorContainer.current!, state: EditorState.create({ extensions: createExtensions() }) });
    editorView.current = view;
    return () => view.destroy();
  }, []);

  // When the visible note's location changes (another note, «Save as» or another anthill), its
  // images are looked up again from there.
  useEffect(() => {
    editorView.current?.dispatch({ effects: changeNoteLocation.of(latestNoteLocation.current) });
  }, [visibleNotePath, anthillFolder]);

  // When the mode changes in Settings (or when moving to a chamber with another), the visible note applies it instantly.
  useEffect(() => {
    latestEditorConfiguration.current = editorConfiguration;
    editorView.current?.dispatch({ effects: modeCompartment.reconfigure(modeExtensions(editorConfiguration)) });
  }, [editorConfigurationAsText]);

  useImperativeHandle(controlRef, () => ({
    showNote(noteId, initialText) {
      const view = editorView.current;
      if (!view) return;
      // Remembers the state of the note being left, to come back to it with its cursor and history.
      if (visibleNoteIdNow.current) rememberState(visibleNoteIdNow.current, view.state);
      const rememberedState = rememberedStatesByNote.current.get(noteId);
      view.setState(rememberedState ?? EditorState.create({ doc: initialText, extensions: createExtensions() }));
      visibleNoteIdNow.current = noteId;
      rememberState(noteId, view.state);
      // A remembered note may have been left with another editor mode: it's brought up to date.
      // And it's told where it is, for its images.
      view.dispatch({
        effects: [
          modeCompartment.reconfigure(modeExtensions(latestEditorConfiguration.current)),
          changeNoteLocation.of(latestNoteLocation.current),
        ],
      });
      latestCallbacks.current.onCursorMove(view.state.selection.main.head);
      view.focus();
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
      for (const noteId of [...rememberedStatesByNote.current.keys()]) {
        if (isFromFolder(noteId)) rememberedStatesByNote.current.delete(noteId);
      }
      // If the visible one was from there, the editor empties (hidden until another note shows).
      const view = editorView.current;
      if (view && visibleNoteIdNow.current && isFromFolder(visibleNoteIdNow.current)) {
        visibleNoteIdNow.current = null;
        view.setState(EditorState.create({ extensions: createExtensions() }));
      }
    },
    getNoteText(noteId) {
      if (noteId === visibleNoteIdNow.current) return editorView.current?.state.doc.toString();
      return rememberedStatesByNote.current.get(noteId)?.doc.toString();
    },
    replaceTextFromDisk(noteId, diskText) {
      const view = editorView.current;
      if (view && noteId === visibleNoteIdNow.current) {
        if (view.state.doc.toString() !== diskText) view.dispatch(transactionFromDisk(view.state, diskText));
        return;
      }
      const rememberedState = rememberedStatesByNote.current.get(noteId);
      if (rememberedState && rememberedState.doc.toString() !== diskText) {
        rememberedStatesByNote.current.set(noteId, rememberedState.update(transactionFromDisk(rememberedState, diskText)).state);
      }
    },
    moveCursorTo(position) {
      const view = editorView.current;
      if (!view) return;
      view.dispatch({
        selection: EditorSelection.cursor(position),
        effects: EditorView.scrollIntoView(position, { y: "start", yMargin: 48 }),
      });
      view.focus();
    },
    focus: () => editorView.current?.focus(),
    insertOnOwnLine(text, windowCoordinates) {
      const view = editorView.current;
      if (!view) return;
      const position = (windowCoordinates && view.posAtCoords(windowCoordinates)) ?? view.state.selection.main.head;
      const line = view.state.doc.lineAt(position);
      // On an empty line it goes right there; otherwise, on a new line below.
      const addedText = line.length === 0 ? text : `\n${text}`;
      const from = line.length === 0 ? line.from : line.to;
      view.dispatch({
        changes: { from, insert: addedText },
        selection: EditorSelection.cursor(from + addedText.length),
        scrollIntoView: true,
      });
      view.focus();
    },
  }));

  // Changing the width only affects CSS: it doesn't reconfigure CodeMirror nor the notes' states.
  const widthStyle = textWidth == null ? undefined : {
    "--text-width": textWidth === 0 ? "100%" : `${textWidth}px`,
  } as CSSProperties;
  return <div className={`editor${isHidden ? " hidden" : ""}`} ref={editorContainer} style={widthStyle} />;
});

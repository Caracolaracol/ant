// «Compile and export» dialog (File → Compile and Export… menu, Cmd+Shift+E). Joins the notes of
// a folder, as chapters of a book, and exports it to Word or PDF:
//   · on the left, the folder and its notes: each with its checkbox (in the book or not), its
//     words and arrows to change the order;
//   · on the right, title, author, format, style (standard manuscript or book), page size, where
//     each chapter's title comes from and whether typography is corrected.
// What's chosen for each folder is remembered in the chamber's data, in the anthill's `.ant/`
// (`onRememberOptions`), and the author for all of them in the settings. Open notes are compiled with what they have in the editor, even if
// unsaved. Everything is built right here, without depending on external programs.

import { useEffect, useMemo, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { Settings, CompileOptions, WriterModeOptions, DEFAULT_WRITER_MODE_OPTIONS } from "../settings";
import { TreeEntry } from "../folderTree";
import { findDiaryFolder } from "../diary";
import { createWriterModeConfiguration } from "../editor/writer";
import { validLanguage, useUiText } from "../language";
import { saveBinaryFileToDisk, readNoteFromDisk, showFileInFolder, fileName } from "../noteFiles";
import { parseNoteIntoBlocks, compileBook, countBlockWords } from "./model";
import { createDocx } from "./docx";
import { createPdf } from "./pdf";
import "./Compile.css";

interface Props {
  /** Folder of the open chamber, or `null` if there's none. */
  chamberFolder: string | null;
  chamberTree: TreeEntry[];
  /** Path of the visible note: its folder is the one proposed for compiling. */
  visibleNotePath: string | null;
  settings: Settings;
  /** The chamber's writer mode options (to correct typography as when typing), or `null` if not used. */
  writerModeOptions: WriterModeOptions | null;
  /** What was chosen before for each folder of the chamber (from its `.ant/` data), by path. */
  savedOptionsByFolder: Record<string, CompileOptions>;
  /** Remembers what was chosen for a folder, after exporting. */
  onRememberOptions(folderPath: string, options: CompileOptions): void;
  /** Text of a note open in the editor (with its unsaved changes), or `undefined`. */
  openNoteTextByPath(filePath: string): string | undefined;
  changeSettings(changes: Partial<Settings>): void;
  onClose(): void;
}

/** A folder that can be compiled, with its depth to draw it indented. */
interface CompilableFolder {
  path: string;
  name: string;
  depthLevel: number;
  notes: TreeEntry[];
}

/** A note in the chapter list. */
interface ListChapter {
  path: string;
  /** Path relative to the compiled folder («Part I / 01 Start.md»). */
  displayName: string;
  isInBook: boolean;
}

/** State of the dialog while exporting. */
interface ExportState {
  stage: "ready" | "working" | "done" | "error";
  message?: string;
  exportedFilePath?: string;
}

/** Notes from some tree entries, in tree order and going into subfolders. */
function entryNotes(entries: TreeEntry[], skippedPath?: string): TreeEntry[] {
  return entries.flatMap((entry) =>
    entry.path === skippedPath ? [] : entry.isFolder ? entryNotes(entry.children, skippedPath) : [entry],
  );
}

/** Folders that can be compiled: the chamber's and all its subfolders (except `Daily`). */
function compilableFolders(chamberFolder: string, chamberTree: TreeEntry[]): CompilableFolder[] {
  const diaryPath = findDiaryFolder(chamberTree)?.path;
  const folders: CompilableFolder[] = [
    {
      path: chamberFolder,
      name: fileName(chamberFolder),
      depthLevel: 0,
      notes: entryNotes(chamberTree, diaryPath),
    },
  ];
  const walkSubfolders = (entries: TreeEntry[], depthLevel: number) => {
    for (const entry of entries) {
      if (!entry.isFolder || entry.path === diaryPath) continue;
      folders.push({ path: entry.path, name: entry.name, depthLevel, notes: entryNotes(entry.children) });
      walkSubfolders(entry.children, depthLevel + 1);
    }
  };
  walkSubfolders(chamberTree, 1);
  return folders;
}

/** Path of the folder containing `path`. */
const containingFolder = (path: string) => path.replace(/[\\/][^\\/]*$/, "");

/** Joins a folder and a file name with the separator the folder uses. */
const joinFolderAndName = (folder: string, name: string) =>
  `${folder}${folder.includes("\\") ? "\\" : "/"}${name}`;

/** Removes from a title what can't go in a file name. */
const safeFileName = (title: string) => title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Ant";

export function Compile({
  chamberFolder,
  chamberTree,
  visibleNotePath,
  settings,
  writerModeOptions,
  openNoteTextByPath,
  changeSettings,
  savedOptionsByFolder,
  onRememberOptions,
  onClose,
}: Props) {
  const uiText = useUiText();
  const language = validLanguage(settings.idioma);
  const folders = useMemo(
    () => (chamberFolder ? compilableFolders(chamberFolder, chamberTree) : []),
    [chamberFolder, chamberTree],
  );

  // Proposed folder: the visible note's (if it's one that can be compiled), otherwise the last one
  // compiled, and otherwise the chamber's.
  const [chosenFolderPath, setChosenFolderPath] = useState(() => {
    const visibleNoteFolder = visibleNotePath
      ? folders.find((folder) => folder.path === containingFolder(visibleNotePath))
      : undefined;
    const alreadyCompiledFolder = folders.find((folder) => savedOptionsByFolder[folder.path]);
    return (visibleNoteFolder ?? alreadyCompiledFolder ?? folders[0])?.path ?? "";
  });
  const chosenFolder = folders.find((folder) => folder.path === chosenFolderPath);
  const savedOptions: CompileOptions | undefined = savedOptionsByFolder[chosenFolderPath];

  const [chapters, setChapters] = useState<ListChapter[]>([]);
  const [bookTitle, setBookTitle] = useState("");
  const [authorName, setAuthorName] = useState(settings.nombre_del_autor);
  const [format, setFormat] = useState<CompileOptions["formato"]>("docx");
  const [style, setStyle] = useState<CompileOptions["estilo"]>("manuscrito");
  const [pageSize, setPageSize] = useState<CompileOptions["pagina"]>(language === "es" ? "a4" : "carta");
  const [titleSource, setTitleSource] = useState<CompileOptions["origenTitulo"]>("titulo");
  const [fixTypography, setFixTypography] = useState(true);
  const [textByPath, setTextByPath] = useState<Map<string, string>>(new Map());
  const [exportState, setExportState] = useState<ExportState>({ stage: "ready" });
  const isExporting = exportState.stage === "working";

  // On changing folders: builds the chapter list (with the saved order, and new notes at the end)
  // and recovers the other options used with that folder.
  useEffect(() => {
    if (!chosenFolder) return;
    const notePaths = chosenFolder.notes.map((note) => note.path);
    const orderedPaths = [
      ...(savedOptions?.orden.filter((path) => notePaths.includes(path)) ?? []),
      ...notePaths.filter((path) => !savedOptions?.orden.includes(path)),
    ];
    const folderPrefixLength = chosenFolder.path.length + 1;
    setChapters(
      orderedPaths.map((path) => ({
        path,
        displayName: path.slice(folderPrefixLength).split(/[\\/]/).join(" / "),
        isInBook: !savedOptions?.excluidas.includes(path),
      })),
    );
    setBookTitle(savedOptions?.titulo ?? chosenFolder.name);
    if (savedOptions) {
      setFormat(savedOptions.formato);
      setStyle(savedOptions.estilo);
      setPageSize(savedOptions.pagina);
      setTitleSource(savedOptions.origenTitulo);
      setFixTypography(savedOptions.tipografia);
    }
    setExportState({ stage: "ready" });
  }, [chosenFolderPath, chosenFolder?.notes]);

  // Reads each note's text (or the editor's, if open) to count words and compile.
  useEffect(() => {
    let isStillCurrent = true;
    Promise.all(
      (chosenFolder?.notes ?? []).map(
        async (note) => [note.path, openNoteTextByPath(note.path) ?? (await readNoteFromDisk(note.path).catch(() => ""))] as const,
      ),
    ).then((pathsAndTexts) => isStillCurrent && setTextByPath(new Map(pathsAndTexts)));
    return () => {
      isStillCurrent = false;
    };
  }, [chosenFolder?.notes]);

  // Words of each note (without Markdown marks or %% %% notes), computed once per text.
  const wordsByPath = useMemo(() => {
    const words = new Map<string, number>();
    for (const [path, text] of textByPath) words.set(path, countBlockWords(parseNoteIntoBlocks(text)));
    return words;
  }, [textByPath]);
  const chaptersInBook = chapters.filter((chapter) => chapter.isInBook);
  const bookWords = chaptersInBook.reduce((total, chapter) => total + (wordsByPath.get(chapter.path) ?? 0), 0);

  // Escape closes the dialog (unless it's exporting).
  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isExporting) onClose();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [isExporting, onClose]);

  /** Moves the chapter at `position` one place (−1 up, 1 down). */
  const moveChapter = (position: number, step: -1 | 1) =>
    setChapters((list) => {
      const newPosition = position + step;
      if (newPosition < 0 || newPosition >= list.length) return list;
      const newList = [...list];
      [newList[position], newList[newPosition]] = [newList[newPosition], newList[position]];
      return newList;
    });

  /** Asks where to save, compiles, generates the file and remembers this folder's options. */
  async function exportBook() {
    const extension = format;
    const destinationPath = await save({
      defaultPath: joinFolderAndName(chosenFolderPath, `${safeFileName(bookTitle)}.${extension}`),
      filters: [{ name: uiText.formats[extension], extensions: [extension] }],
    });
    if (!destinationPath) return;
    setExportState({ stage: "working" });
    try {
      const notesToCompile = chaptersInBook.map((chapter) => ({
        fileName: fileName(chapter.path),
        text: textByPath.get(chapter.path) ?? "",
      }));
      // The correction uses the writer mode's quotes and rules (or the defaults if it's off).
      const typographyConfiguration = fixTypography
        ? createWriterModeConfiguration(
            writerModeOptions ?? DEFAULT_WRITER_MODE_OPTIONS,
            language,
          )
        : null;
      const book = compileBook(notesToCompile, {
        title: bookTitle,
        authorName,
        titleSource,
        typographyConfiguration,
      });
      const exportOptions = { style, pageSize, language };
      const fileBytes = extension === "docx" ? await createDocx(book, exportOptions) : await createPdf(book, exportOptions);
      await saveBinaryFileToDisk(destinationPath, fileBytes);
      const optionsToRemember: CompileOptions = {
        orden: chapters.map((chapter) => chapter.path),
        excluidas: chapters.filter((chapter) => !chapter.isInBook).map((chapter) => chapter.path),
        titulo: bookTitle,
        formato: format,
        estilo: style,
        pagina: pageSize,
        origenTitulo: titleSource,
        tipografia: fixTypography,
      };
      changeSettings({ nombre_del_autor: authorName });
      onRememberOptions(chosenFolderPath, optionsToRemember);
      setExportState({
        stage: "done",
        message: uiText.exported(fileName(destinationPath)),
        exportedFilePath: destinationPath,
      });
    } catch (error) {
      setExportState({ stage: "error", message: String(error) });
    }
  }

  /** Buttons for an option with few alternatives (format, style). */
  function optionButtons<Value extends string>(
    chosenValue: Value,
    possibleValues: readonly Value[],
    displayNames: Record<string, string>,
    onChoose: (value: Value) => void,
  ) {
    return (
      <div className="segments">
        {possibleValues.map((value) => (
          <button key={value} className={value === chosenValue ? "chosen" : ""} onClick={() => onChoose(value)}>
            {displayNames[value]}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="compile-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !isExporting && onClose()}>
      <div className="compile" role="dialog" aria-label={uiText.compileTitle}>
        <h1>{uiText.compileTitle}</h1>
        {!chamberFolder ? (
          <p className="compile-help">{uiText.compileWithoutFolder}</p>
        ) : (
          <div className="compile-columns">
            <section className="compile-chapters">
              <label className="compile-field">
                <span>{uiText.bookFolder}</span>
                <select value={chosenFolderPath} onChange={(event) => setChosenFolderPath(event.target.value)}>
                  {folders.map((folder) => (
                    <option key={folder.path} value={folder.path}>
                      {"  ".repeat(folder.depthLevel) + folder.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="compile-subtitle">{uiText.chapters}</div>
              <p className="compile-help">{uiText.chaptersHelp}</p>
              <div className="compile-list">
                {chapters.length === 0 && <p className="compile-help">{uiText.noNotes}</p>}
                {chapters.map((chapter, position) => (
                  <div key={chapter.path} className={`compile-item${chapter.isInBook ? "" : " outside"}`}>
                    <input
                      type="checkbox"
                      checked={chapter.isInBook}
                      onChange={(event) =>
                        setChapters((list) =>
                          list.map((other) => (other.path === chapter.path ? { ...other, isInBook: event.target.checked } : other)),
                        )
                      }
                    />
                    <span className="compile-name" title={chapter.path}>{chapter.displayName.replace(/\.(md|markdown|txt)$/i, "")}</span>
                    <span className="compile-words">{(wordsByPath.get(chapter.path) ?? 0).toLocaleString(uiText.locale)}</span>
                    <button title={uiText.moveUp} disabled={position === 0} onClick={() => moveChapter(position, -1)}>↑</button>
                    <button title={uiText.moveDown} disabled={position === chapters.length - 1} onClick={() => moveChapter(position, 1)}>↓</button>
                  </div>
                ))}
              </div>
              <div className="compile-total">
                {uiText.chaptersCount(chaptersInBook.length, chapters.length)} · {uiText.wordsCount(bookWords)}
              </div>
            </section>

            <section className="compile-options">
              <label className="compile-field">
                <span>{uiText.bookTitle}</span>
                <input value={bookTitle} onChange={(event) => setBookTitle(event.target.value)} />
              </label>
              <label className="compile-field">
                <span>{uiText.author}</span>
                <input value={authorName} onChange={(event) => setAuthorName(event.target.value)} />
              </label>
              <div className="compile-field">
                <span>{uiText.format}</span>
                {optionButtons(format, ["docx", "pdf"] as const, uiText.formats, setFormat)}
              </div>
              <div className="compile-field">
                <span>{uiText.bookStyle}</span>
                {optionButtons(style, ["manuscrito", "libro"] as const, uiText.styles, setStyle)}
                <small>{uiText.stylesHelp[style]}</small>
              </div>
              {style === "manuscrito" && (
                <label className="compile-field">
                  <span>{uiText.bookPage}</span>
                  <select
                    value={pageSize}
                    onChange={(event) => setPageSize(event.target.value as CompileOptions["pagina"])}
                  >
                    {(["a4", "carta"] as const).map((size) => (
                      <option key={size} value={size}>{uiText.pages[size]}</option>
                    ))}
                  </select>
                </label>
              )}
              <label className="compile-field">
                <span>{uiText.chaptersTitle}</span>
                <select
                  value={titleSource}
                  onChange={(event) => setTitleSource(event.target.value as CompileOptions["origenTitulo"])}
                >
                  {(["titulo", "archivo", "ninguno"] as const).map((source) => (
                    <option key={source} value={source}>{uiText.titleSources[source]}</option>
                  ))}
                </select>
              </label>
              <label className="compile-checkbox">
                <input type="checkbox" checked={fixTypography} onChange={(event) => setFixTypography(event.target.checked)} />
                <span>{uiText.fixTypography}</span>
              </label>
              <p className="compile-help">{uiText.ownNotesHelp}</p>
            </section>
          </div>
        )}

        <footer className="compile-footer">
          <span className={`compile-status ${exportState.stage}`}>
            {isExporting ? uiText.exporting : exportState.message}
            {exportState.stage === "done" && exportState.exportedFilePath && (
              <button
                className="compile-link"
                onClick={() => showFileInFolder(exportState.exportedFilePath!)}
              >
                {uiText.showInFinder}
              </button>
            )}
          </span>
          <button onClick={onClose} disabled={isExporting}>{uiText.close}</button>
          <button
            className="main"
            onClick={exportBook}
            disabled={!chamberFolder || !chaptersInBook.length || isExporting || textByPath.size === 0}
          >
            {uiText.export}
          </button>
        </footer>
      </div>
    </div>
  );
}

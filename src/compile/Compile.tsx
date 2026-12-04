// Diálogo «Compilar y exportar» (menú File → Compile and Export…, Cmd+Shift+E). Une las notas
// de una carpeta, como capítulos de un libro, y lo exporta a Word o PDF:
//   · a la izquierda, la carpeta y sus notas: cada una con su casilla (va o no va en el libro),
//     sus palabras y flechas para cambiar el orden;
//   · a la derecha, título, autor, formato, estilo (manuscrito estándar o libro), tamaño de
//     página, de dónde sale el título de cada capítulo y si se corrige la tipografía.
// Lo elegido para cada carpeta se recuerda en los datos de la cámara, en `.ant/` del hormiguero
// (`alRecordarOpciones`), y el autor para todas en los ajustes. Las notas abiertas se compilan con lo que tienen en el editor, aunque no
// se hayan guardado. Todo se arma aquí mismo, sin depender de programas externos.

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
  /** Carpeta de la cámara abierta, o `null` si no hay ninguna. */
  chamberFolder: string | null;
  chamberTree: TreeEntry[];
  /** Ruta de la nota visible: su carpeta es la que se propone compilar. */
  visibleNotePath: string | null;
  settings: Settings;
  /** Opciones del modo escritor de la cámara (para corregir la tipografía como al escribir), o `null` si no lo usa. */
  writerModeOptions: WriterModeOptions | null;
  /** Lo elegido antes para cada carpeta de la cámara (de sus datos en `.ant/`), por ruta. */
  savedOptionsByFolder: Record<string, CompileOptions>;
  /** Recuerda lo elegido para una carpeta, tras exportar. */
  onRememberOptions(folderPath: string, options: CompileOptions): void;
  /** Texto de una nota abierta en el editor (con sus cambios sin guardar), o `undefined`. */
  openNoteTextByPath(filePath: string): string | undefined;
  changeSettings(changes: Partial<Settings>): void;
  onClose(): void;
}

/** Una carpeta que se puede compilar, con su profundidad para dibujarla con sangría. */
interface CompilableFolder {
  ruta: string;
  name: string;
  depthLevel: number;
  notes: TreeEntry[];
}

/** Una nota de la lista de capítulos. */
interface ListChapter {
  ruta: string;
  /** Ruta relativa a la carpeta compilada («Parte I / 01 Inicio.md»). */
  displayName: string;
  isInBook: boolean;
}

/** Estado del diálogo mientras exporta. */
interface ExportState {
  stage: "listo" | "trabajando" | "hecho" | "error";
  message?: string;
  exportedFilePath?: string;
}

/** Notas de unas entradas del árbol, en el orden del árbol y entrando en las subcarpetas. */
function entryNotes(entries: TreeEntry[], skippedPath?: string): TreeEntry[] {
  return entries.flatMap((entry) =>
    entry.ruta === skippedPath ? [] : entry.esCarpeta ? entryNotes(entry.hijos, skippedPath) : [entry],
  );
}

/** Carpetas que se pueden compilar: la de la cámara y todas sus subcarpetas (menos `Daily`). */
function compilableFolders(chamberFolder: string, chamberTree: TreeEntry[]): CompilableFolder[] {
  const diaryPath = findDiaryFolder(chamberTree)?.ruta;
  const folders: CompilableFolder[] = [
    {
      ruta: chamberFolder,
      name: fileName(chamberFolder),
      depthLevel: 0,
      notes: entryNotes(chamberTree, diaryPath),
    },
  ];
  const walkSubfolders = (entries: TreeEntry[], nivelDeProfundidad: number) => {
    for (const entry of entries) {
      if (!entry.esCarpeta || entry.ruta === diaryPath) continue;
      folders.push({ ruta: entry.ruta, name: entry.nombre, depthLevel: nivelDeProfundidad, notes: entryNotes(entry.hijos) });
      walkSubfolders(entry.hijos, nivelDeProfundidad + 1);
    }
  };
  walkSubfolders(chamberTree, 1);
  return folders;
}

/** Ruta de la carpeta que contiene `ruta`. */
const containingFolder = (ruta: string) => ruta.replace(/[\\/][^\\/]*$/, "");

/** Une una carpeta y un nombre de archivo con el separador que use la carpeta. */
const joinFolderAndName = (folder: string, nombreDelArchivo: string) =>
  `${folder}${folder.includes("\\") ? "\\" : "/"}${nombreDelArchivo}`;

/** Quita de un título lo que no puede ir en un nombre de archivo. */
const safeFileName = (title: string) => title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Ant";

export function Compile({
  chamberFolder: carpetaDeLaCamara,
  chamberTree: arbolDeLaCamara,
  visibleNotePath: rutaDeLaNotaVisible,
  settings: ajustes,
  writerModeOptions: opcionesDelModoEscritor,
  openNoteTextByPath: textoDeNotaAbiertaPorRuta,
  changeSettings: cambiarAjustes,
  savedOptionsByFolder: opcionesGuardadasPorCarpeta,
  onRememberOptions: alRecordarOpciones,
  onClose: alCerrar,
}: Props) {
  const uiText = useUiText();
  const language = validLanguage(ajustes.idioma);
  const folders = useMemo(
    () => (carpetaDeLaCamara ? compilableFolders(carpetaDeLaCamara, arbolDeLaCamara) : []),
    [carpetaDeLaCamara, arbolDeLaCamara],
  );

  // Carpeta propuesta: la de la nota visible (si es una de las que se pueden compilar), si no,
  // la última que se compiló, y si no, la de la cámara.
  const [chosenFolderPath, setChosenFolderPath] = useState(() => {
    const visibleNoteFolder = rutaDeLaNotaVisible
      ? folders.find((folder) => folder.ruta === containingFolder(rutaDeLaNotaVisible))
      : undefined;
    const alreadyCompiledFolder = folders.find((folder) => opcionesGuardadasPorCarpeta[folder.ruta]);
    return (visibleNoteFolder ?? alreadyCompiledFolder ?? folders[0])?.ruta ?? "";
  });
  const chosenFolder = folders.find((folder) => folder.ruta === chosenFolderPath);
  const savedOptions: CompileOptions | undefined = opcionesGuardadasPorCarpeta[chosenFolderPath];

  const [chapters, setChapters] = useState<ListChapter[]>([]);
  const [bookTitle, setBookTitle] = useState("");
  const [nombreDelAutor, setAuthorName] = useState(ajustes.nombre_del_autor);
  const [format, setFormat] = useState<CompileOptions["formato"]>("docx");
  const [style, setStyle] = useState<CompileOptions["estilo"]>("manuscrito");
  const [pageSize, setPageSize] = useState<CompileOptions["pagina"]>(language === "es" ? "a4" : "carta");
  const [origenDelTitulo, setTitleSource] = useState<CompileOptions["origenTitulo"]>("titulo");
  const [fixTypography, setFixTypography] = useState(true);
  const [textByPath, setTextByPath] = useState<Map<string, string>>(new Map());
  const [exportState, setExportState] = useState<ExportState>({ stage: "listo" });
  const isExporting = exportState.stage === "trabajando";

  // Al cambiar de carpeta: arma la lista de capítulos (con el orden guardado, y las notas nuevas
  // al final) y recupera las demás opciones que se usaron con esa carpeta.
  useEffect(() => {
    if (!chosenFolder) return;
    const notePaths = chosenFolder.notes.map((note) => note.ruta);
    const orderedPaths = [
      ...(savedOptions?.orden.filter((ruta) => notePaths.includes(ruta)) ?? []),
      ...notePaths.filter((ruta) => !savedOptions?.orden.includes(ruta)),
    ];
    const folderPrefixLength = chosenFolder.ruta.length + 1;
    setChapters(
      orderedPaths.map((ruta) => ({
        ruta,
        displayName: ruta.slice(folderPrefixLength).split(/[\\/]/).join(" / "),
        isInBook: !savedOptions?.excluidas.includes(ruta),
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
    setExportState({ stage: "listo" });
  }, [chosenFolderPath, chosenFolder?.notes]);

  // Lee el texto de cada nota (o el del editor, si está abierta) para contar palabras y compilar.
  useEffect(() => {
    let isStillCurrent = true;
    Promise.all(
      (chosenFolder?.notes ?? []).map(
        async (note) => [note.ruta, textoDeNotaAbiertaPorRuta(note.ruta) ?? (await readNoteFromDisk(note.ruta).catch(() => ""))] as const,
      ),
    ).then((pathsAndTexts) => isStillCurrent && setTextByPath(new Map(pathsAndTexts)));
    return () => {
      isStillCurrent = false;
    };
  }, [chosenFolder?.notes]);

  // Palabras de cada nota (sin marcas de Markdown ni notas %% %%), calculadas una vez por texto.
  const wordsByPath = useMemo(() => {
    const words = new Map<string, number>();
    for (const [ruta, text] of textByPath) words.set(ruta, countBlockWords(parseNoteIntoBlocks(text)));
    return words;
  }, [textByPath]);
  const chaptersInBook = chapters.filter((chapter) => chapter.isInBook);
  const bookWords = chaptersInBook.reduce((total, chapter) => total + (wordsByPath.get(chapter.ruta) ?? 0), 0);

  // Escape cierra el diálogo (si no está exportando).
  useEffect(() => {
    const onEscape = (evento: KeyboardEvent) => {
      if (evento.key === "Escape" && !isExporting) alCerrar();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [isExporting, alCerrar]);

  /** Mueve el capítulo de `posicion` un lugar (−1 sube, 1 baja). */
  const moveChapter = (position: number, step: -1 | 1) =>
    setChapters((list) => {
      const newPosition = position + step;
      if (newPosition < 0 || newPosition >= list.length) return list;
      const newList = [...list];
      [newList[position], newList[newPosition]] = [newList[newPosition], newList[position]];
      return newList;
    });

  /** Pide dónde guardar, compila, genera el archivo y recuerda las opciones de esta carpeta. */
  async function exportBook() {
    const extension = format;
    const destinationPath = await save({
      defaultPath: joinFolderAndName(chosenFolderPath, `${safeFileName(bookTitle)}.${extension}`),
      filters: [{ name: uiText.formats[extension], extensions: [extension] }],
    });
    if (!destinationPath) return;
    setExportState({ stage: "trabajando" });
    try {
      const notesToCompile = chaptersInBook.map((chapter) => ({
        fileName: fileName(chapter.ruta),
        text: textByPath.get(chapter.ruta) ?? "",
      }));
      // La corrección usa las comillas y reglas del modo escritor (o las de por defecto si está apagado).
      const configuracionTipografica = fixTypography
        ? createWriterModeConfiguration(
            opcionesDelModoEscritor ?? DEFAULT_WRITER_MODE_OPTIONS,
            language,
          )
        : null;
      const book = compileBook(notesToCompile, {
        title: bookTitle,
        authorName: nombreDelAutor,
        titleSource: origenDelTitulo,
        typographyConfiguration: configuracionTipografica,
      });
      const exportOptions = { style: style, pageSize: pageSize, language: language };
      const fileBytes = extension === "docx" ? await createDocx(book, exportOptions) : await createPdf(book, exportOptions);
      await saveBinaryFileToDisk(destinationPath, fileBytes);
      const optionsToRemember: CompileOptions = {
        orden: chapters.map((chapter) => chapter.ruta),
        excluidas: chapters.filter((chapter) => !chapter.isInBook).map((chapter) => chapter.ruta),
        titulo: bookTitle,
        formato: format,
        estilo: style,
        pagina: pageSize,
        origenTitulo: origenDelTitulo,
        tipografia: fixTypography,
      };
      cambiarAjustes({ nombre_del_autor: nombreDelAutor });
      alRecordarOpciones(chosenFolderPath, optionsToRemember);
      setExportState({
        stage: "hecho",
        message: uiText.exported(fileName(destinationPath)),
        exportedFilePath: destinationPath,
      });
    } catch (error) {
      setExportState({ stage: "error", message: String(error) });
    }
  }

  /** Botones de una opción con pocas alternativas (formato, estilo). */
  function optionButtons<Valor extends string>(
    chosenValue: Valor,
    possibleValues: readonly Valor[],
    displayNames: Record<string, string>,
    onChoose: (valor: Valor) => void,
  ) {
    return (
      <div className="segmentos">
        {possibleValues.map((valor) => (
          <button key={valor} className={valor === chosenValue ? "elegido" : ""} onClick={() => onChoose(valor)}>
            {displayNames[valor]}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="compilar-fondo" onMouseDown={(evento) => evento.target === evento.currentTarget && !isExporting && alCerrar()}>
      <div className="compilar" role="dialog" aria-label={uiText.compileTitle}>
        <h1>{uiText.compileTitle}</h1>
        {!carpetaDeLaCamara ? (
          <p className="compilar-ayuda">{uiText.compileWithoutFolder}</p>
        ) : (
          <div className="compilar-columnas">
            <section className="compilar-capitulos">
              <label className="compilar-campo">
                <span>{uiText.bookFolder}</span>
                <select value={chosenFolderPath} onChange={(evento) => setChosenFolderPath(evento.target.value)}>
                  {folders.map((folder) => (
                    <option key={folder.ruta} value={folder.ruta}>
                      {"  ".repeat(folder.depthLevel) + folder.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="compilar-subtitulo">{uiText.chapters}</div>
              <p className="compilar-ayuda">{uiText.chaptersHelp}</p>
              <div className="compilar-lista">
                {chapters.length === 0 && <p className="compilar-ayuda">{uiText.noNotes}</p>}
                {chapters.map((chapter, position) => (
                  <div key={chapter.ruta} className={`compilar-item${chapter.isInBook ? "" : " fuera"}`}>
                    <input
                      type="checkbox"
                      checked={chapter.isInBook}
                      onChange={(evento) =>
                        setChapters((list) =>
                          list.map((other) => (other.ruta === chapter.ruta ? { ...other, isInBook: evento.target.checked } : other)),
                        )
                      }
                    />
                    <span className="compilar-nombre" title={chapter.ruta}>{chapter.displayName.replace(/\.(md|markdown|txt)$/i, "")}</span>
                    <span className="compilar-palabras">{(wordsByPath.get(chapter.ruta) ?? 0).toLocaleString(uiText.locale)}</span>
                    <button title={uiText.moveUp} disabled={position === 0} onClick={() => moveChapter(position, -1)}>↑</button>
                    <button title={uiText.moveDown} disabled={position === chapters.length - 1} onClick={() => moveChapter(position, 1)}>↓</button>
                  </div>
                ))}
              </div>
              <div className="compilar-total">
                {uiText.chaptersCount(chaptersInBook.length, chapters.length)} · {uiText.wordsCount(bookWords)}
              </div>
            </section>

            <section className="compilar-opciones">
              <label className="compilar-campo">
                <span>{uiText.bookTitle}</span>
                <input value={bookTitle} onChange={(evento) => setBookTitle(evento.target.value)} />
              </label>
              <label className="compilar-campo">
                <span>{uiText.author}</span>
                <input value={nombreDelAutor} onChange={(evento) => setAuthorName(evento.target.value)} />
              </label>
              <div className="compilar-campo">
                <span>{uiText.format}</span>
                {optionButtons(format, ["docx", "pdf"] as const, uiText.formats, setFormat)}
              </div>
              <div className="compilar-campo">
                <span>{uiText.bookStyle}</span>
                {optionButtons(style, ["manuscrito", "libro"] as const, uiText.styles, setStyle)}
                <small>{uiText.stylesHelp[style]}</small>
              </div>
              {style === "manuscrito" && (
                <label className="compilar-campo">
                  <span>{uiText.bookPage}</span>
                  <select
                    value={pageSize}
                    onChange={(evento) => setPageSize(evento.target.value as CompileOptions["pagina"])}
                  >
                    {(["a4", "carta"] as const).map((size) => (
                      <option key={size} value={size}>{uiText.pages[size]}</option>
                    ))}
                  </select>
                </label>
              )}
              <label className="compilar-campo">
                <span>{uiText.chaptersTitle}</span>
                <select
                  value={origenDelTitulo}
                  onChange={(evento) => setTitleSource(evento.target.value as CompileOptions["origenTitulo"])}
                >
                  {(["titulo", "archivo", "ninguno"] as const).map((source) => (
                    <option key={source} value={source}>{uiText.titleSources[source]}</option>
                  ))}
                </select>
              </label>
              <label className="compilar-casilla">
                <input type="checkbox" checked={fixTypography} onChange={(evento) => setFixTypography(evento.target.checked)} />
                <span>{uiText.fixTypography}</span>
              </label>
              <p className="compilar-ayuda">{uiText.ownNotesHelp}</p>
            </section>
          </div>
        )}

        <footer className="compilar-pie">
          <span className={`compilar-estado ${exportState.stage}`}>
            {isExporting ? uiText.exporting : exportState.message}
            {exportState.stage === "hecho" && exportState.exportedFilePath && (
              <button
                className="compilar-enlace"
                onClick={() => showFileInFolder(exportState.exportedFilePath!)}
              >
                {uiText.showInFinder}
              </button>
            )}
          </span>
          <button onClick={alCerrar} disabled={isExporting}>{uiText.close}</button>
          <button
            className="principal"
            onClick={exportBook}
            disabled={!carpetaDeLaCamara || !chaptersInBook.length || isExporting || textByPath.size === 0}
          >
            {uiText.export}
          </button>
        </footer>
      </div>
    </div>
  );
}

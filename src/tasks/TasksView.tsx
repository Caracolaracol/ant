// La lista de tareas de la cámara abierta, en el lugar del editor y a todo su ancho (se abre con el
// botón Tareas de arriba de la barra lateral o con Cmd+T). Es Tuxedo Task dentro de Ant: el mismo
// `todo.txt`, las mismas teclas y los mismos paneles, con la estética de Ant.
//   · Arriba: Tareas / Archivo, la búsqueda, el orden y botones con lo mismo que las teclas.
//   · Tres cámaras cavadas: filtros (proyectos, contextos, personas y búsquedas guardadas), la
//     lista (familias con sangría, grupos según el orden) y los detalles de la tarea elegida con su
//     línea de todo.txt resaltada y sus acciones.
//   · Abajo: el modo (TAREAS, ARCHIVO, VISUAL o la tecla guía de un atajo de dos teclas), las teclas
//     más usadas, el último aviso y la fecha de hoy.
// El teclado se atiende en la ventana mientras la vista está abierta y no hay un campo ni una
// ventanita con el foco. Los cambios los guarda `useListaDeTareas` en el disco al instante.
// Con la opción `tareas_de_las_notas`, la lista suma las casillas (`- [ ]`) de las notas
// (`noteTasks.ts`): van después de las de `todo.txt` (sus índices siguen a los de ellas), se
// filtran y ordenan igual, y desde aquí solo se marcan o desmarcan; lo demás se cambia en la nota.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DugHollow } from "../DugHollow";
import { Icon } from "../Icon";
import { useUiText } from "../language";
import { ContextMenu } from "../ContextMenu";
import { fullPathInChamber } from "../anthill/chamberData";
import { TaskDraft, type DraftTool } from "./TaskDraft";
import { DENSITIES, type TaskOptions } from "./taskOptions";
import {
  addFamily,
  toggleTag,
  toggleDone,
  addTag,
  deleteMany,
  changeValue,
  matchesInOrder,
  completeMany,
  bodyWithoutPrefixes,
  daysBetween,
  isFuture,
  isValidNameFor,
  taskTags,
  todayDate,
  familyLines,
  shiftIndent,
  fileNameForTask,
  lineParts,
  setPriority,
  nextPriority,
  replaceFamily,
  canIndentInto,
  onlyText,
  initialNoteText,
  thresholdDay,
  type TagKind,
  type DraftLine,
  type Task,
} from "./todoTxt";
import { useTaskList, type TaskStore, type RejectionReason } from "./useTaskList";
import { isCheckboxChangedError, checkboxNoteName, tasksFromCheckboxes, type NoteCheckbox, type NoteTask } from "./noteTasks";
import { searchCount, tagsWithCount, listRows, SORTS, type ListRow, type ListFilters } from "./listView";
import {
  TasksHelp,
  Confirm,
  ChooseDate,
  ChoosePriority,
  ChooseRecurrence,
  ListOptions,
  CommandPalette,
  AskTag,
  AskText,
  FilterSelector,
  type PaletteCommand,
} from "./TaskDialogs";
import "./TasksView.css";

interface Props {
  /** Dónde están `todo.txt` y `done.txt`: la carpeta `Tasks` de la cámara o de la cámara de la reina. */
  tasksFolder: string;
  /** Desde dónde se leen las rutas de `note:` (la carpeta que contiene a `Tasks`). */
  linksFolder: string;
  /** Lo que se muestra junto al título: el nombre de la cámara o del hormiguero. */
  placeName: string;
  /** Subcarpeta (de `carpetaDeLosEnlaces`) donde `O` crea las notas de las tareas: la de `Tasks`. */
  newNotesSubfolder: string;
  /** Dónde se buscan las casillas de las notas (la cámara o el hormiguero) si la opción está activa. */
  notesWithCheckboxes: { folder: string; onlyLooseNotes: boolean };
  store: TaskStore;
  options: TaskOptions;
  changeOptions(changes: Partial<TaskOptions>): void;
  /** Abre una nota en el editor (en esa línea, si se dice; contando desde 0) y cierra la lista. */
  onOpenNote(notePath: string, lineNumber?: number): void;
  /** Antes de marcar una casilla en una nota: guarda lo que haya sin guardar en el editor. */
  prepareNoteChange?(): Promise<void>;
  /** Después de marcarla: el editor recarga la nota si está abierta. */
  onChangeNote?(): void;
  /** Vuelve a las notas. */
  onClose(): void;
  onError(error: unknown): void;
  /** Avisa cuántas tareas quedan abiertas cada vez que cambia (para el botón de la barra lateral). */
  onChangeOpenCount?(howMany: number): void;
}

/** La ventanita abierta sobre la lista, si hay una. */
type Dialog =
  | { kind: "borrador"; isNew: boolean; index: number | null; lines: DraftLine[]; mode: "insertar" | "normal"; tool?: DraftTool }
  | { kind: "fecha"; index: number; key: "due" | "t" }
  | { kind: "recurrencia"; index: number }
  | { kind: "prioridad"; index: number }
  | { kind: "etiqueta"; index: number; which: TagKind }
  | { kind: "selector"; which: TagKind | "busqueda"; before: string | null }
  | { kind: "guardar_busqueda" }
  | { kind: "confirmar"; title: string; text?: string; onConfirm(): void }
  | { kind: "paleta" }
  | { kind: "ayuda" }
  | { kind: "opciones" };

/** Teclas guía de los atajos de dos teclas (gg, dd, yy, yb, fp, fc, fm, ff, fs). */
type LeaderKey = "g" | "d" | "y" | "f";
/** Cuánto espera la segunda tecla de un atajo de dos, como en Tuxedo. */
const SECOND_KEY_DELAY = 600;

/** Si la ruta de una nota enlazada es un `.md` dentro de la cámara (sin `..` ni ruta absoluta). */
const isLinkInsideChamber = (link: string) => /\.md$/i.test(link) && !/^([\\/]|[A-Za-z]:)/.test(link) && !link.split(/[\\/]/).includes("..");

export function TasksView(props: Props) {
  const generalTexts = useUiText();
  const texts = generalTexts.tasks;
  const { options, changeOptions } = props;
  const list = useTaskList(props.tasksFolder, props.store, props.onError);
  const tasks = list.tasks ?? [];
  const archived = list.archived ?? [];

  // Las casillas de las notas, si se suman: se buscan al abrir, al volver el foco y después de marcar una.
  const [cells, setCheckboxes] = useState<NoteCheckbox[]>([]);
  const { store, onError } = props;
  const { folder: notesFolder, onlyLooseNotes } = props.notesWithCheckboxes;
  const withNoteTasks = options.tareas_de_las_notas;
  const findTheCheckboxes = useCallback(async () => {
    if (!withNoteTasks) return setCheckboxes([]);
    try {
      setCheckboxes(await store.findCheckboxes(notesFolder, onlyLooseNotes));
    } catch (error) {
      onError(error);
    }
  }, [withNoteTasks, store, notesFolder, onlyLooseNotes, onError]);
  useEffect(() => {
    void findTheCheckboxes();
    const onRefocus = () => void findTheCheckboxes();
    window.addEventListener("focus", onRefocus);
    return () => window.removeEventListener("focus", onRefocus);
  }, [findTheCheckboxes]);
  const noteTasks: NoteTask[] = useMemo(() => tasksFromCheckboxes(cells), [cells]);
  // Las de `todo.txt` y, detrás, las de las notas: lo que se muestra, se filtra y se cuenta.
  const all = useMemo(() => [...tasks, ...noteTasks.map((fromANote) => fromANote.task)], [tasks, noteTasks]);

  // Hoy, al día aunque la vista quede abierta pasada la medianoche.
  const [today, setToday] = useState(() => todayDate());
  useEffect(() => {
    const timer = setInterval(() => setToday(todayDate()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const [view, setView] = useState<"list" | "archive">("list");
  const [search, setSearch] = useState("");
  // La fila elegida: su tarea (índice en el archivo) y su posición en la lista (una tarea puede
  // aparecer más de una vez al ordenar por proyecto).
  const [cursor, setCursor] = useState<{ index: number; position: number } | null>(null);
  const [visualMode, setVisualMode] = useState(false);
  const [visualSelection, setVisualSelection] = useState<Set<number>>(new Set());
  const [message, setMessage] = useState<{ text: string; esError: boolean } | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [leaderKey, setLeaderKey] = useState<LeaderKey | null>(null);
  const [sortMenu, setSortMenu] = useState<{ x: number; y: number } | null>(null);
  const leaderTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const searchField = useRef<HTMLInputElement>(null);
  const listBody = useRef<HTMLDivElement>(null);

  const filters: ListFilters = {
    project: options.proyecto,
    context: options.contexto,
    persona: options.persona,
    search,
    showDone: options.mostrar_hechas,
    showFuture: options.mostrar_futuras,
  };
  const rows: ListRow[] = useMemo(() => {
    if (view === "archive") {
      return archived
        .map((task, index) => ({ task, index }))
        .filter(({ task }) => !search.trim() || matchesInOrder(bodyWithoutPrefixes(task.line), search.trim()) !== null)
        .map(({ index }) => ({ index, group: null }));
    }
    return listRows(all, filters, options.orden, today, options.semana_empieza_el_lunes);
  }, [view, all, archived, JSON.stringify(filters), options.orden, today, options.semana_empieza_el_lunes]);
  const viewTasks = view === "archive" ? archived : all;
  /** La tarea de una nota que está en ese índice de la lista, o `null` si es de `todo.txt` (o del archivo). */
  const fromANote = (index: number): NoteTask | null => (view === "list" && index >= tasks.length ? noteTasks[index - tasks.length] ?? null : null);

  // La posición elegida: la del cursor si sigue siendo esa tarea, si no la primera vez que aparece, o la primera fila.
  const chosenPosition = useMemo(() => {
    if (!rows.length) return -1;
    if (cursor && rows[cursor.position]?.index === cursor.index) return cursor.position;
    const where = cursor ? rows.findIndex((row) => row.index === cursor.index) : -1;
    return where >= 0 ? where : Math.min(cursor?.position ?? 0, rows.length - 1);
  }, [rows, cursor]);
  const chosenIndex = chosenPosition >= 0 ? rows[chosenPosition].index : null;
  const selectedTask = chosenIndex !== null ? viewTasks[chosenIndex] ?? null : null;

  const existingTags = useMemo(
    () => ({ proyecto: tagsWithCount(all, "proyecto"), contexto: tagsWithCount(all, "contexto"), persona: tagsWithCount(all, "persona") }),
    [all],
  );
  const daysWithTasks = useMemo(() => new Set(all.filter((task) => !task.done && task.due).map((task) => task.due!)), [all]);

  // La fila elegida siempre a la vista.
  useEffect(() => {
    listBody.current?.querySelector(`[data-posicion="${chosenPosition}"]`)?.scrollIntoView({ block: "nearest" });
  }, [chosenPosition, view]);

  /** Muestra un aviso en el pie. */
  const notify = useCallback((text: string, esError = false) => setMessage({ text, esError }), []);

  /** Explica por qué no se hizo un cambio (o nada, si se hizo). Devuelve si se hizo. */
  const result = (reason: RejectionReason | null, ifSucceeded?: string) => {
    if (reason === "changedOutside") notify(texts.changedOutside, true);
    else if (reason === null && ifSucceeded) notify(ifSucceeded);
    return reason === null;
  };

  /** Lleva el cursor a una posición de la lista. */
  const choosePosition = (position: number) => {
    if (!rows.length) return;
    const target = Math.max(0, Math.min(rows.length - 1, position));
    setCursor({ index: rows[target].index, position: target });
  };

  /** Deja elegida una tarea por su índice (después de agregarla o moverla). */
  const chooseTask = (index: number) => setCursor({ index, position: -1 });

  // ── Lo que se hace con las tareas ──

  const change = async (transform: (currentTasks: Task[]) => Task[], ifSucceeded?: string) => result(await list.changeTasks(transform), ifSucceeded);

  /** Marca o desmarca la casilla de una tarea de una nota, en la nota misma. */
  const toggleCheckbox = async (fromNote: NoteTask) => {
    try {
      await props.prepareNoteChange?.();
      await store.toggleCheckboxAt(fromNote.checkbox, !fromNote.checkbox.hecha);
      notify(fromNote.checkbox.hecha ? texts.reopened : texts.completed);
      props.onChangeNote?.();
    } catch (error) {
      if (isCheckboxChangedError(error)) notify(texts.changedOutside, true);
      else onError(error);
    }
    await findTheCheckboxes();
  };

  /** Lo que no se puede hacer desde aquí con una tarea de una nota: se avisa que se cambia en la nota. */
  const notifyItIsFromANote = () => notify(texts.taskFromANote);

  const completeOrReopen = async (index: number) => {
    const fromNote = fromANote(index);
    if (fromNote) return toggleCheckbox(fromNote);
    const wasDone = tasks[index]?.done;
    let next: string | null = null;
    const succeeded = await change((current) => {
      const { tasks: newOnes, nextIndex } = toggleDone(current, index, today);
      next = nextIndex !== null ? newOnes[nextIndex].due : null;
      return newOnes;
    });
    if (succeeded) notify(wasDone ? texts.reopened : next ? texts.completedWithNext(next) : texts.completed);
  };

  const changeATask = (index: number, transformTask: (task: Task) => Task, ifSucceeded?: string) =>
    change((current) => current.map((task, i) => (i === index ? transformTask(task) : task)), ifSucceeded);

  const undo = async () => {
    if (!list.canUndo) return notify(texts.nothingToUndo);
    result(await list.undo(), texts.undone);
  };

  const askToArchiveDone = () =>
    setDialog({
      kind: "confirmar",
      title: texts.archiveTitle,
      text: texts.archiveText,
      async onConfirm() {
        const archivedNow = await list.archiveTheDone();
        if (typeof archivedNow === "number") notify(archivedNow ? texts.archived(archivedNow) : texts.nothingToArchive);
        else result(archivedNow);
      },
    });

  const deleteFromArchive = (index: number) =>
    setDialog({
      kind: "confirmar",
      title: texts.deleteArchivedTitle,
      text: onlyText(archived[index]?.line ?? ""),
      async onConfirm() {
        result(await list.changeArchived(index, "delete"), texts.deletedFromFile);
      },
    });

  const restore = async (index: number) => result(await list.changeArchived(index, "restore"), texts.restored);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(texts.copied);
    } catch {
      notify(texts.noClipboard, true);
    }
  };

  /** `o` abre la nota enlazada; `O` (o `crear`) la crea si no tiene y la abre. */
  const openNote = async (index: number, create: boolean) => {
    const fromNote = fromANote(index);
    if (fromNote) return props.onOpenNote(fromNote.checkbox.ruta, fromNote.checkbox.numeroDeLinea);
    const task = viewTasks[index];
    if (!task) return;
    let link = task.noteLink;
    if (!link) {
      if (!create || view === "archive") return notify(texts.noLinkedNote);
      link = [props.newNotesSubfolder, fileNameForTask(task)].filter(Boolean).join("/");
    }
    if (!isLinkInsideChamber(link)) return notify(texts.noteOutsideChamber, true);
    const path = fullPathInChamber(link, props.linksFolder);
    try {
      if (create) await props.store.createIfMissing(path, initialNoteText(task, texts.data));
      if (!task.noteLink && !(await changeATask(index, (current) => changeValue(current, "note", link)))) return;
      props.onOpenNote(path);
    } catch (error) {
      props.onError(error);
    }
  };

  const saveDraft = async (draft: Extract<Dialog, { kind: "borrador" }>, lines: DraftLine[]) => {
    let newIndex: number | null = null;
    const seGuardo = await change((current) => {
      if (draft.index === null) {
        const added = addFamily(current, lines, today);
        newIndex = added.index;
        return added.tasks;
      }
      newIndex = draft.index;
      return replaceFamily(current, draft.index, lines, today);
    });
    if (seGuardo && newIndex !== null) {
      // Una tarea nueva tiene que verse: se quita la búsqueda (los filtros de etiquetas se dejan).
      if (draft.isNew) setSearch("");
      chooseTask(newIndex);
    }
    return seGuardo;
  };

  // ── Abrir ventanitas ──

  const openNewDraft = () => view === "list" && setDialog({ kind: "borrador", isNew: true, index: null, lines: [{ level: 0, text: "" }], mode: "insertar" });
  const openEditDraft = (index: number, mode: "insertar" | "normal", tool?: DraftTool) =>
    view === "list" && tasks[index] && setDialog({ kind: "borrador", isNew: false, index, lines: familyLines(tasks, index), mode, tool });

  /** Elige (o quita) un filtro de etiqueta y lo recuerda. */
  const changeFilter = (which: TagKind, name: string | null) => {
    changeOptions({ [which]: name } as Partial<TaskOptions>);
    setCursor(null);
  };

  const changeView = (newItem: "list" | "archive") => {
    setView(newItem);
    setCursor(null);
    setVisualMode(false);
    setVisualSelection(new Set());
  };

  const toggleVisualMode = () => {
    if (view !== "list") return;
    setVisualMode(!visualMode);
    setVisualSelection(new Set());
  };

  const toggleVisualSelection = (index: number) =>
    setVisualSelection((current) => {
      const newOnes = new Set(current);
      if (!newOnes.delete(index)) newOnes.add(index);
      return newOnes;
    });

  /** Completa las elegidas: las de `todo.txt` de una vez, y las de las notas, una por una en su nota. */
  const completeTheSelected = async () => {
    if (!visualSelection.size) return;
    const fromTheList = [...visualSelection].filter((index) => !fromANote(index));
    const fromNotes = [...visualSelection].map(fromANote).filter((fromNote): fromNote is NoteTask => fromNote !== null && !fromNote.checkbox.hecha);
    if (fromTheList.length && !(await change((current) => completeMany(current, fromTheList, today), texts.completed))) return;
    for (const fromNote of fromNotes) await toggleCheckbox(fromNote);
    setVisualSelection(new Set());
  };

  /** Borra las elegidas de `todo.txt` (las de las notas se borran en la nota). */
  const deleteTheSelected = () => {
    if ([...visualSelection].some((index) => fromANote(index))) return notifyItIsFromANote();
    if (!visualSelection.size) return;
    setDialog({
      kind: "confirmar",
      title: texts.deleteSelectedTitle(visualSelection.size),
      text: texts.deleteSelectedText,
      async onConfirm() {
        if (await change((current) => deleteMany(current, [...visualSelection]), texts.deleted)) setVisualSelection(new Set());
      },
    });
  };

  const nextSort = () => changeOptions({ orden: SORTS[(SORTS.indexOf(options.orden) + 1) % SORTS.length] });

  /** Todas las acciones con nombre y tecla: para la paleta de comandos. */
  const commands = (): PaletteCommand[] => {
    const withTask = (perform: (index: number) => void) => () => chosenIndex !== null && perform(chosenIndex);
    const fromList: PaletteCommand[] = view === "list" ? [
      { name: texts.newTask, key: "n", perform: openNewDraft },
      { name: texts.edit, key: "e", perform: withTask((index) => openEditDraft(index, "normal")) },
      { name: `${texts.complete} / ${texts.reopen}`, key: "x", perform: withTask((index) => void completeOrReopen(index)) },
      { name: texts.delete, key: "dd", perform: withTask((index) => void change((current) => deleteMany(current, [index]), texts.deleted)) },
      { name: texts.reschedule, key: "r", perform: withTask((index) => setDialog({ kind: "fecha", index, key: "due" })) },
      { name: texts.priorityButton, key: "p", perform: withTask((index) => setDialog({ kind: "prioridad", index })) },
      { name: texts.recurrenceButton, key: "", perform: withTask((index) => setDialog({ kind: "recurrencia", index })) },
      { name: texts.thresholdButton, key: "", perform: withTask((index) => setDialog({ kind: "fecha", index, key: "t" })) },
      { name: texts.projectButton, key: "+", perform: withTask((index) => setDialog({ kind: "etiqueta", index, which: "proyecto" })) },
      { name: texts.contextButton, key: "c", perform: withTask((index) => setDialog({ kind: "etiqueta", index, which: "contexto" })) },
      { name: texts.personaButton, key: "m", perform: withTask((index) => setDialog({ kind: "etiqueta", index, which: "persona" })) },
      { name: texts.indent, key: ">", perform: withTask((index) => void change((current) => shiftIndent(current, index, 1))) },
      { name: texts.outdent, key: "<", perform: withTask((index) => void change((current) => shiftIndent(current, index, -1))) },
      { name: texts.undo, key: "u", perform: () => void undo() },
      { name: texts.selectMany, key: "v", perform: toggleVisualMode },
      { name: texts.archiveDone, key: "A", perform: askToArchiveDone },
      { name: `${texts.sort}: ${texts.sorts[SORTS[(SORTS.indexOf(options.orden) + 1) % SORTS.length]]}`, key: "S", perform: nextSort },
    ] : [];
    return [
      ...fromList,
      { name: texts.copyLine, key: "yy", perform: withTask((index) => void copy(viewTasks[index].line)) },
      { name: texts.copyText, key: "yb", perform: withTask((index) => void copy(onlyText(viewTasks[index].line))) },
      { name: texts.openNote, key: "o", perform: withTask((index) => void openNote(index, false)) },
      { name: texts.createNote, key: "O", perform: withTask((index) => void openNote(index, true)) },
      { name: texts.search.replace("…", ""), key: "/", perform: () => searchField.current?.focus() },
      { name: texts.selectors.proyecto, key: "fp", perform: () => setDialog({ kind: "selector", which: "proyecto", before: options.proyecto }) },
      { name: texts.selectors.contexto, key: "fc", perform: () => setDialog({ kind: "selector", which: "contexto", before: options.contexto }) },
      { name: texts.selectors.persona, key: "fm", perform: () => setDialog({ kind: "selector", which: "persona", before: options.persona }) },
      { name: texts.selectors.busqueda, key: "ff", perform: () => setDialog({ kind: "selector", which: "busqueda", before: search }) },
      { name: texts.saveSearch, key: "fs", perform: () => search.trim() && setDialog({ kind: "guardar_busqueda" }) },
      { name: view === "list" ? texts.views.archive : texts.views.list, key: "a", perform: () => changeView(view === "list" ? "archive" : "list") },
      { name: texts.showDone, key: "H", perform: () => changeOptions({ mostrar_hechas: !options.mostrar_hechas }) },
      { name: texts.showFuture, key: "F", perform: () => changeOptions({ mostrar_futuras: !options.mostrar_futuras }) },
      { name: texts.filtersPanel, key: "[", perform: () => changeOptions({ panel_de_filtros: !options.panel_de_filtros }) },
      { name: texts.detailsPanel, key: "]", perform: () => changeOptions({ panel_de_detalles: !options.panel_de_detalles }) },
      { name: texts.density, key: "D", perform: () => changeOptions({ densidad: DENSITIES[(DENSITIES.indexOf(options.densidad) + 1) % DENSITIES.length] }) },
      { name: texts.lineNumbers, key: "L", perform: () => changeOptions({ numeros_de_linea: !options.numeros_de_linea }) },
      { name: texts.optionsTitle, key: ",", perform: () => setDialog({ kind: "opciones" }) },
      { name: texts.help, key: "?", perform: () => setDialog({ kind: "ayuda" }) },
      { name: texts.backToNotes, key: "q", perform: props.onClose },
    ];
  };

  // ── El teclado ──

  /** Atiende una tecla de la lista; devuelve si era un atajo. */
  const handleKey = (event: KeyboardEvent): boolean => {
    const key = event.key;
    const leader = leaderKey;
    if (leader) {
      setLeaderKey(null);
      clearTimeout(leaderTimer.current);
    }
    const index = chosenIndex;
    const inList = view === "list";
    const halfPage = Math.max(1, Math.floor((listBody.current?.clientHeight ?? 400) / 2 / 30));

    if (leader === "g" && key === "g") return choosePosition(0), true;
    if (leader === "d" && key === "d") {
      if (index === null) return true;
      if (!inList) deleteFromArchive(index);
      else if (visualMode) deleteTheSelected();
      else if (fromANote(index)) notifyItIsFromANote();
      else void change((current) => deleteMany(current, [index]), texts.deleted);
      return true;
    }
    if (leader === "y" && (key === "y" || key === "b")) {
      if (index !== null) void copy(key === "y" ? viewTasks[index].line : onlyText(viewTasks[index].line));
      return true;
    }
    if (leader === "f") {
      if (key === "p" || key === "c" || key === "m") {
        const which: TagKind = key === "p" ? "proyecto" : key === "c" ? "contexto" : "persona";
        setDialog({ kind: "selector", which, before: options[which] });
      } else if (key === "f") setDialog({ kind: "selector", which: "busqueda", before: search });
      else if (key === "s" && search.trim()) setDialog({ kind: "guardar_busqueda" });
      return true;
    }

    if (event.ctrlKey) {
      if (key === "d") choosePosition(chosenPosition + halfPage);
      else if (key === "u") choosePosition(chosenPosition - halfPage);
      else if (key === "p") setDialog({ kind: "paleta" });
      else return false;
      return true;
    }

    const startLeader = (newItem: LeaderKey) => {
      setLeaderKey(newItem);
      clearTimeout(leaderTimer.current);
      leaderTimer.current = setTimeout(() => setLeaderKey(null), SECOND_KEY_DELAY);
    };

    switch (key) {
      case "j": case "ArrowDown": choosePosition(chosenPosition + 1); break;
      case "k": case "ArrowUp": choosePosition(chosenPosition - 1); break;
      case "G": choosePosition(rows.length - 1); break;
      case "g": case "d": case "y": case "f": startLeader(key); break;
      case "/": searchField.current?.focus(); break;
      case ":": setDialog({ kind: "paleta" }); break;
      case "?": setDialog({ kind: "ayuda" }); break;
      case ",": setDialog({ kind: "opciones" }); break;
      case "a": changeView(inList ? "archive" : "list"); break;
      case "l": changeView("list"); break;
      case "S": if (inList) nextSort(); break;
      case "H": changeOptions({ mostrar_hechas: !options.mostrar_hechas }); break;
      case "F": changeOptions({ mostrar_futuras: !options.mostrar_futuras }); break;
      case "[": changeOptions({ panel_de_filtros: !options.panel_de_filtros }); break;
      case "]": changeOptions({ panel_de_detalles: !options.panel_de_detalles }); break;
      case "D": changeOptions({ densidad: DENSITIES[(DENSITIES.indexOf(options.densidad) + 1) % DENSITIES.length] }); break;
      case "L": changeOptions({ numeros_de_linea: !options.numeros_de_linea }); break;
      case "q": props.onClose(); break;
      case "Escape":
        if (visualMode) toggleVisualMode();
        else if (message) setMessage(null);
        else return false;
        break;
      case "n": openNewDraft(); break;
      case "u": if (inList) void undo(); break;
      case "A": if (inList) askToArchiveDone(); break;
      case "v": toggleVisualMode(); break;
      default: {
        if (index === null) return false;
        if (!inList) {
          if (key === "x") void restore(index);
          else if (key === "o") void openNote(index, false);
          else return false;
          break;
        }
        // Una tarea de una nota: se marca, se elige o se abre en su línea; lo demás se cambia en la nota.
        if (fromANote(index)) {
          if (key === " " && visualMode) toggleVisualSelection(index);
          else if (key === "x") visualMode ? void completeTheSelected() : void completeOrReopen(index);
          else if (["e", "i", "o", "O"].includes(key)) void openNote(index, false);
          else if (["r", "p", "+", "c", "m", ">", "<"].includes(key)) notifyItIsFromANote();
          else return false;
          break;
        }
        const task = tasks[index];
        if (key === " " && visualMode) toggleVisualSelection(index);
        else if (key === "x") visualMode ? void completeTheSelected() : void completeOrReopen(index);
        else if (key === "e" || key === "i") openEditDraft(index, key === "e" ? "normal" : "insertar");
        else if (key === "r") setDialog({ kind: "fecha", index, key: "due" });
        else if (key === "p") {
          const newItem = nextPriority(task.priority);
          void changeATask(index, (current) => setPriority(current, newItem), texts.priorityChanged(newItem));
        } else if (key === "+") setDialog({ kind: "etiqueta", index, which: "proyecto" });
        else if (key === "c") setDialog({ kind: "etiqueta", index, which: "contexto" });
        else if (key === "m") setDialog({ kind: "etiqueta", index, which: "persona" });
        else if (key === ">") void change((current) => shiftIndent(current, index, 1));
        else if (key === "<") void change((current) => shiftIndent(current, index, -1));
        else if (key === "o" || key === "O") void openNote(index, key === "O");
        else return false;
      }
    }
    return true;
  };

  // Un solo escucha en la ventana, que siempre usa la versión vigente de `atenderTecla`.
  const handleLatestKey = useRef(handleKey);
  handleLatestKey.current = handleKey;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.metaKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable]") || document.querySelector(".modal-fondo")) return;
      if (handleLatestKey.current(event)) event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // ── Dibujar ──

  const visibleMode = leaderKey ? `${leaderKey}…` : visualMode ? texts.modes.visual : view === "archive" ? texts.modes.file : texts.modes.list;
  const hints = visualMode ? texts.visualHints : view === "archive" ? texts.fileHints : texts.listHints;
  const openCount = all.filter((task) => !task.done).length;
  const { onChangeOpenCount } = props;
  useEffect(() => {
    if (list.tasks !== null) onChangeOpenCount?.(openCount);
  }, [openCount, list.tasks !== null, onChangeOpenCount]);
  const hasFilters = Boolean(options.proyecto || options.contexto || options.persona || search.trim());
  const loading = list.tasks === null;

  /** Un botón de icono de la barra de arriba, con su globo. */
  const iconButton = (icon: string, name: string, onPress: () => void, buttonOptions: { active?: boolean; disabled?: boolean; key?: string } = {}) => (
    <button
      type="button"
      className={`tareas-icono${buttonOptions.active ? " activo" : ""}`}
      title={buttonOptions.key ? `${name} (${buttonOptions.key})` : name}
      aria-label={name}
      aria-pressed={buttonOptions.active}
      disabled={buttonOptions.disabled}
      onClick={onPress}
    >
      <Icon iconName={icon} sizeInPixels={15} />
    </button>
  );

  return (
    <section className={`tareas densidad-${options.densidad}`} aria-label={texts.title}>
      <header className="tareas-cabecera">
        <div className="tareas-titulo">
          <h1>{texts.title}</h1>
          <span title={list.tasksPath}>{props.placeName} · {props.tasksFolder.split(/[\\/]/).pop()}/todo.txt</span>
        </div>
        <div className="tareas-vistas" role="tablist">
          {(["list", "archive"] as const).map((which) => (
            <button key={which} type="button" role="tab" aria-selected={view === which} className={`tareas-vista${view === which ? " elegida" : ""}`} onClick={() => changeView(which)}>
              {texts.views[which]}
              <span className="tareas-cuenta">{which === "list" ? openCount : archived.length}</span>
            </button>
          ))}
        </div>
        <label className="tareas-buscador">
          <Icon iconName="search" sizeInPixels={14} />
          <input
            ref={searchField}
            type="search"
            value={search}
            placeholder={texts.search}
            aria-label={texts.search}
            onChange={(event) => {
              setSearch(event.target.value);
              setCursor(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === "Escape" || event.key === "ArrowDown") {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
          />
        </label>
        {view === "list" && (
          <button
            type="button"
            className="tareas-orden"
            title={`${texts.sort} (S)`}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              if (sortMenu) return setSortMenu(null);
              const rect = event.currentTarget.getBoundingClientRect();
              setSortMenu({ x: rect.left, y: rect.bottom + 6 });
            }}
          >
            <Icon iconName="arrow-up-down" sizeInPixels={13} />
            {texts.sorts[options.orden]}
          </button>
        )}
        <div className="tareas-iconos">
          {view === "list" && iconButton("rotate-ccw", texts.undo, () => void undo(), { disabled: !list.canUndo, key: "u" })}
          {view === "list" && iconButton("list-checks", texts.selectMany, toggleVisualMode, { active: visualMode, key: "v" })}
          {view === "list" && iconButton("archive", texts.archiveDone, askToArchiveDone, { disabled: !tasks.some((task) => task.done), key: "A" })}
          {iconButton("eye", texts.showDone, () => changeOptions({ mostrar_hechas: !options.mostrar_hechas }), { active: options.mostrar_hechas, key: "H" })}
          {iconButton("panel-left", texts.filtersPanel, () => changeOptions({ panel_de_filtros: !options.panel_de_filtros }), { active: options.panel_de_filtros, key: "[" })}
          {iconButton("panel-right", texts.detailsPanel, () => changeOptions({ panel_de_detalles: !options.panel_de_detalles }), { active: options.panel_de_detalles, key: "]" })}
          {iconButton("sliders-horizontal", texts.options, () => setDialog({ kind: "opciones" }), { key: "," })}
          {iconButton("command", texts.palette, () => setDialog({ kind: "paleta" }), { key: ":" })}
          {iconButton("circle-help", texts.help, () => setDialog({ kind: "ayuda" }), { key: "?" })}
        </div>
        {view === "list" && (
          <button type="button" className="tareas-nueva" title={`${texts.newTask} (n)`} onClick={openNewDraft}>
            <Icon iconName="plus" sizeInPixels={14} />
            {texts.newTask}
          </button>
        )}
        {iconButton("x", texts.backToNotes, props.onClose, { key: "q" })}
      </header>

      {visualMode && (
        <div className="tareas-barra-visual" role="status">
          <span>{visualSelection.size ? texts.selected(visualSelection.size) : texts.clickToChoose}</span>
          <button type="button" className="tareas-chip" disabled={!visualSelection.size} onClick={() => void completeTheSelected()}>{texts.completeSelected}</button>
          <button type="button" className="tareas-chip" disabled={!visualSelection.size} onClick={deleteTheSelected}>{texts.deleteSelected}</button>
          <button type="button" className="tareas-chip" disabled={!visualSelection.size} onClick={() => setVisualSelection(new Set())}>{texts.clearSelection}</button>
        </div>
      )}

      <div className={`tareas-cuerpo${options.panel_de_filtros ? "" : " sin-filtros"}${options.panel_de_detalles ? "" : " sin-detalles"}`}>
        {options.panel_de_filtros && (
          <DugHollow shape="sala" irregularity={0.45} className="tareas-panel tareas-filtros" aria-label={texts.filters}>
            <div className="tareas-panel-cabecera">
              <h2>{texts.filters}</h2>
              <button
                type="button"
                className="tareas-enlace"
                disabled={!hasFilters}
                onClick={() => {
                  changeOptions({ proyecto: null, contexto: null, persona: null });
                  setSearch("");
                  setCursor(null);
                }}
              >
                {texts.clear}
              </button>
            </div>
            <div className="tareas-panel-cuerpo">
              {(["proyecto", "contexto", "persona"] as TagKind[]).map((kind) => {
                const sign = kind === "proyecto" ? "+" : kind === "contexto" ? "@" : "::";
                const existing = existingTags[kind];
                const selected = options[kind];
                return (
                  <section key={kind} className="tareas-filtro">
                    <h3>{texts.classes[kind]}</h3>
                    {existing.length ? (
                      <ul>
                        {existing.map(([name, count]) => (
                          <li key={name}>
                            <button
                              type="button"
                              className={`tareas-filtro-opcion${selected === name ? " elegida" : ""}`}
                              aria-pressed={selected === name}
                              onClick={() => changeFilter(kind, selected === name ? null : name)}
                            >
                              <span className={`etiqueta-${kind}`}>{sign}{name}</span>
                              <span className="tareas-opcion-cuenta">{count}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="tareas-ayuda">{texts.noTags[kind]}</p>
                    )}
                    {selected && !existing.some(([name]) => name === selected) && (
                      <button type="button" className="tareas-enlace" onClick={() => changeFilter(kind, null)}>{texts.removeFilter(`${sign}${selected}`)}</button>
                    )}
                  </section>
                );
              })}
              <section className="tareas-filtro">
                <h3>{texts.savedSearches}</h3>
                {options.busquedas_guardadas.length > 0 && (
                  <ul>
                    {options.busquedas_guardadas.map(([name, query]) => (
                      <li key={name}>
                        <button
                          type="button"
                          className={`tareas-filtro-opcion${search.trim() === query ? " elegida" : ""}`}
                          onClick={() => {
                            setSearch(search.trim() === query ? "" : query);
                            setCursor(null);
                          }}
                          onContextMenu={(event) => {
                            event.preventDefault();
                            changeOptions({ busquedas_guardadas: options.busquedas_guardadas.filter(([other]) => other !== name) });
                          }}
                        >
                          <span>{name}</span>
                          <span className="tareas-opcion-cuenta">{searchCount(tasks, query)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <button type="button" className="tareas-enlace" disabled={!search.trim()} onClick={() => setDialog({ kind: "guardar_busqueda" })}>{texts.saveSearch}</button>
              </section>
            </div>
          </DugHollow>
        )}

        <DugHollow shape="sala" irregularity={0.45} className="tareas-panel tareas-lista">
          <div className="tareas-panel-cabecera">
            <h2>{view === "archive" ? texts.views.archive : texts.views.list}</h2>
            <span className="tareas-cuenta">{rows.length} / {viewTasks.length}</span>
          </div>
          <div className="tareas-panel-cuerpo" ref={listBody}>
            {!rows.length && (
              <p className="tareas-vacia">
                {loading ? texts.loading : viewTasks.length ? texts.noMatches : view === "archive" ? texts.emptyFile : texts.emptyList}
              </p>
            )}
            <ul className="tareas-filas">
              {rows.map((row, position) => {
                const task = viewTasks[row.index];
                if (!task) return null;
                const previousGroup = position > 0 ? rows[position - 1].group : null;
                const startsGroup = row.group && (!previousGroup || previousGroup.which !== row.group.which);
                return (
                  <RowWithGroup
                    key={`${row.index}-${position}`}
                    group={startsGroup && row.group
                      ? row.group.kind === "vencimiento" ? texts.dueGroups[row.group.which] : row.group.which ? `+${row.group.which}` : texts.noProject
                      : null}
                  >
                    <TaskRow
                      task={task}
                      position={position}
                      numeroDeLinea={options.numeros_de_linea && !fromANote(row.index) ? row.index + 1 : null}
                      noteName={fromANote(row.index) ? checkboxNoteName(fromANote(row.index)!.checkbox) : null}
                      isSelected={position === chosenPosition}
                      isInSelection={visualMode && visualSelection.has(row.index)}
                      withCheckbox={view === "list"}
                      today={today}
                      search={search.trim()}
                      onChoose={() => {
                        setCursor({ index: row.index, position });
                        if (visualMode) toggleVisualSelection(row.index);
                      }}
                      onEdit={() => (fromANote(row.index) ? void openNote(row.index, false) : openEditDraft(row.index, "insertar"))}
                      onComplete={() => void completeOrReopen(row.index)}
                    />
                  </RowWithGroup>
                );
              })}
            </ul>
          </div>
        </DugHollow>

        {options.panel_de_detalles && (
          <DugHollow shape="sala" irregularity={0.45} className="tareas-panel tareas-detalles" aria-label={texts.details}>
            <div className="tareas-panel-cabecera">
              <h2>{texts.details}</h2>
            </div>
            <div className="tareas-panel-cuerpo">
              {selectedTask && chosenIndex !== null ? (
                <TaskDetails
                  task={selectedTask}
                  today={today}
                  isFromArchive={view === "archive"}
                  fromANote={fromANote(chosenIndex) ? { name: checkboxNoteName(fromANote(chosenIndex)!.checkbox), linea: fromANote(chosenIndex)!.checkbox.numeroDeLinea + 1 } : null}
                  canIndent={view === "list" && chosenIndex < tasks.length && canIndentInto(tasks, chosenIndex)}
                  actions={{
                    edit: () => openEditDraft(chosenIndex, "insertar"),
                    note: () => void openNote(chosenIndex, !selectedTask.noteLink),
                    complete: () => void completeOrReopen(chosenIndex),
                    reschedule: () => setDialog({ kind: "fecha", index: chosenIndex, key: "due" }),
                    priority: () => setDialog({ kind: "prioridad", index: chosenIndex }),
                    recurrence: () => setDialog({ kind: "recurrencia", index: chosenIndex }),
                    threshold: () => setDialog({ kind: "fecha", index: chosenIndex, key: "t" }),
                    label: (which) => setDialog({ kind: "etiqueta", index: chosenIndex, which }),
                    indent: () => void change((current) => shiftIndent(current, chosenIndex, 1)),
                    outdent: () => void change((current) => shiftIndent(current, chosenIndex, -1)),
                    deleteLabel: () => void change((current) => deleteMany(current, [chosenIndex]), texts.deleted),
                    copyText: () => void copy(onlyText(selectedTask.line)),
                    copyLine: () => void copy(selectedTask.line),
                    restore: () => void restore(chosenIndex),
                    deleteForever: () => deleteFromArchive(chosenIndex),
                  }}
                />
              ) : (
                <p className="tareas-ayuda">{texts.noTask}</p>
              )}
            </div>
          </DugHollow>
        )}
      </div>

      <footer className="tareas-pie">
        <span className={`tareas-modo${visualMode ? " visual" : ""}${leaderKey ? " guia" : ""}`}>{visibleMode}</span>
        <span className="tareas-pistas">
          {hints.map(([key, whatItDoes]) => (
            <span key={key}><kbd>{key}</kbd> {whatItDoes}</span>
          ))}
        </span>
        <span className={`tareas-mensaje${message?.esError ? " error" : ""}`} role="status">{message?.text}</span>
        <span className="tareas-hoy">{today}</span>
      </footer>

      {sortMenu && (
        <ContextMenu
          x={sortMenu.x}
          y={sortMenu.y}
          onClose={() => setSortMenu(null)}
          options={SORTS.map((sort) => ({ text: texts.sorts[sort], isChecked: sort === options.orden, onChoose: () => changeOptions({ orden: sort }) }))}
        />
      )}

      {dialog?.kind === "borrador" && (
        <TaskDraft
          isNew={dialog.isNew}
          initialLines={dialog.lines}
          initialMode={dialog.mode}
          initialTool={dialog.tool}
          today={today}
          existingTags={existingTags}
          daysWithTasks={daysWithTasks}
          onSave={(lines) => saveDraft(dialog, lines)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "fecha" && tasks[dialog.index] && (
        <ChooseDate
          title={texts.date.headings[dialog.key]}
          initialValue={dialog.key === "due" ? tasks[dialog.index].due : tasks[dialog.index].threshold}
          today={today}
          acceptsRelative={dialog.key === "t"}
          daysWithTasks={daysWithTasks}
          onChoose={(value) => {
            void changeATask(dialog.index, (task) => changeValue(task, dialog.key, value));
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "recurrencia" && tasks[dialog.index] && (
        <ChooseRecurrence
          initialValue={tasks[dialog.index].recurrence}
          onChoose={(value) => {
            void changeATask(dialog.index, (task) => changeValue(task, "rec", value));
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "prioridad" && tasks[dialog.index] && (
        <ChoosePriority
          initialValue={tasks[dialog.index].priority}
          onChoose={(priority) => {
            void changeATask(dialog.index, (task) => setPriority(task, priority), texts.priorityChanged(priority));
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "etiqueta" && tasks[dialog.index] && (
        <AskTag
          kind={dialog.which}
          existing={existingTags[dialog.which]}
          onTask={taskTags(tasks[dialog.index], dialog.which)}
          onChoose={(name) => {
            if (!isValidNameFor(dialog.which, name)) return notify(texts.invalidName, true);
            // El proyecto se agrega (como el `+` de Tuxedo); el contexto y la persona se alternan.
            const changeTag = dialog.which === "proyecto" ? addTag : toggleTag;
            void changeATask(dialog.index, (task) => changeTag(task, dialog.which, name));
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "selector" && (
        <FilterSelector
          title={texts.selectors[dialog.which]}
          help={dialog.which === "busqueda" ? texts.savedSearchSelectorHelp : texts.selectorHelp}
          empty={dialog.which === "busqueda" ? texts.noSavedSearches : texts.noTags[dialog.which]}
          options={dialog.which === "busqueda"
            ? options.busquedas_guardadas.map(([name, query]) => ({ value: query, text: name, count: searchCount(tasks, query) }))
            : existingTags[dialog.which].map(([name, count]) => ({
              value: name,
              text: `${dialog.which === "proyecto" ? "+" : dialog.which === "contexto" ? "@" : "::"}${name}`,
              count,
              kind: `etiqueta-${dialog.which}`,
            }))}
          selected={dialog.which === "busqueda" ? search.trim() : options[dialog.which]}
          onMove={(value) => {
            if (dialog.which === "busqueda") setSearch(value);
            else changeFilter(dialog.which, value);
            setCursor(null);
          }}
          onLeave={() => setDialog(null)}
          onRemove={() => {
            if (dialog.which === "busqueda") setSearch(dialog.before ?? "");
            else changeFilter(dialog.which, null);
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "guardar_busqueda" && (
        <AskText
          title={texts.saveSearchTitle}
          label={texts.searchName}
          onAccept={(name) => {
            changeOptions({ busquedas_guardadas: [...options.busquedas_guardadas.filter(([other]) => other !== name), [name, search.trim()]] });
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "confirmar" && (
        <Confirm
          title={dialog.title}
          text={dialog.text}
          onConfirm={() => {
            setDialog(null);
            dialog.onConfirm();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "paleta" && <CommandPalette commands={commands()} onClose={() => setDialog(null)} />}
      {dialog?.kind === "ayuda" && <TasksHelp onClose={() => setDialog(null)} />}
      {dialog?.kind === "opciones" && <ListOptions options={options} change={changeOptions} onClose={() => setDialog(null)} />}
    </section>
  );
}

/** Una fila con el título de su grupo arriba, si empieza uno. */
function RowWithGroup({ group, children }: { group: string | null; children: ReactNode }) {
  return (
    <>
      {group && <li className="tareas-grupo">{group}</li>}
      {children}
    </>
  );
}

/** El texto con las letras que coinciden con la búsqueda resaltadas. */
function HighlightedText({ text, search }: { text: string; search: string }) {
  const positions = search ? matchesInOrder(text, search) : null;
  if (!positions) return <>{text}</>;
  const checked = new Set(positions);
  return <>{[...text].map((letter, i) => (checked.has(i) ? <mark key={i}>{letter}</mark> : letter))}</>;
}

/**
 * Una fila de la lista: casilla, prioridad, texto y sus etiquetas, el vencimiento y marcas de
 * recurrencia, nota y umbral; las de una nota llevan al final el nombre de la nota.
 */
function TaskRow(props: {
  task: Task;
  position: number;
  numeroDeLinea: number | null;
  /** Si es una tarea de una nota, el nombre de la nota (se muestra al final de la fila). */
  noteName: string | null;
  isSelected: boolean;
  isInSelection: boolean;
  withCheckbox: boolean;
  today: string;
  search: string;
  onChoose(): void;
  onEdit(): void;
  onComplete(): void;
}) {
  const texts = useUiText().tasks;
  const { task } = props;
  const text = onlyText(task.line) || bodyWithoutPrefixes(task.line);
  const daysUntilDue = task.due ? daysBetween(props.today, task.due) : null;
  const dueClass = daysUntilDue === null ? "" : daysUntilDue < 0 ? " vencida" : daysUntilDue === 0 ? " hoy" : daysUntilDue <= 2 ? " pronto" : "";
  const classes = ["tareas-fila"];
  if (task.done) classes.push("hecha");
  if (props.isSelected) classes.push("activa");
  if (props.isInSelection) classes.push("en-la-seleccion");
  return (
    <li className={classes.join(" ")} data-posicion={props.position}>
      {props.withCheckbox && (
        <button
          type="button"
          role="checkbox"
          aria-checked={task.done}
          aria-label={`${task.done ? texts.reopen : texts.complete}: ${text}`}
          className="tareas-casilla-de-hecha"
          onClick={props.onComplete}
        >
          {task.done && <Icon iconName="check" sizeInPixels={12} />}
        </button>
      )}
      {props.numeroDeLinea !== null && <span className="tareas-numero">{props.numeroDeLinea}</span>}
      <div className="tareas-fila-contenido" style={{ paddingLeft: Math.min(task.level, 8) * 20 }} onClick={props.onChoose} onDoubleClick={props.onEdit}>
        {task.level > 0 && <span className="tareas-flecha">↳</span>}
        {task.priority && <span className={`tareas-prioridad prioridad-${task.priority.toLowerCase()}`}>{task.priority}</span>}
        <span className="tareas-fila-texto"><HighlightedText text={text} search={props.search} /></span>
        {task.projects.map((name) => <span key={`+${name}`} className="tareas-marca etiqueta-proyecto">+{name}</span>)}
        {task.contexts.map((name) => <span key={`@${name}`} className="tareas-marca etiqueta-contexto">@{name}</span>)}
        {task.personas.map((name) => <span key={`::${name}`} className="tareas-marca etiqueta-persona">::{name}</span>)}
        {task.due && <span className={`tareas-marca tareas-vence${dueClass}`} title={texts.data.due}>{task.due}</span>}
        {task.recurrence && <span className="tareas-marca tareas-simbolo" title={`${texts.data.recurrence}: ${task.recurrence}`}><Icon iconName="repeat" sizeInPixels={12} /></span>}
        {task.noteLink && <span className="tareas-marca tareas-simbolo" title={`${texts.data.linkedNote}: ${task.noteLink}`}><Icon iconName="file-text" sizeInPixels={12} /></span>}
        {isFuture(task, props.today) && <span className="tareas-marca tareas-simbolo" title={`${texts.data.visibleFrom}: ${thresholdDay(task)}`}><Icon iconName="eye-off" sizeInPixels={12} /></span>}
        {props.noteName && (
          <span className="tareas-marca tareas-de-una-nota" title={texts.taskInTheNote(props.noteName)}>
            <Icon iconName="file-text" sizeInPixels={12} />
            {props.noteName}
          </span>
        )}
      </div>
    </li>
  );
}

/** Lo que se puede hacer con la tarea elegida desde el panel de detalles. */
interface DetailActions {
  edit(): void;
  note(): void;
  complete(): void;
  reschedule(): void;
  priority(): void;
  recurrence(): void;
  threshold(): void;
  label(which: TagKind): void;
  indent(): void;
  outdent(): void;
  deleteLabel(): void;
  copyText(): void;
  copyLine(): void;
  restore(): void;
  deleteForever(): void;
}

/** El panel de detalles: los datos de la tarea, su línea de todo.txt con colores y sus acciones. */
function TaskDetails(props: {
  task: Task;
  today: string;
  isFromArchive: boolean;
  /** Si es una tarea de una nota: el nombre de la nota y su línea (contando desde 1). */
  fromANote: { name: string; linea: number } | null;
  canIndent: boolean;
  actions: DetailActions;
}) {
  const texts = useUiText().tasks;
  const { task, actions } = props;
  const daysUntilDue = task.due ? daysBetween(props.today, task.due) : null;
  const rows: [string, ReactNode, string?][] = [
    [texts.data.priority, task.priority ? <span className={`tareas-prioridad prioridad-${task.priority.toLowerCase()}`}>{task.priority}</span> : "—"],
    [texts.data.created, task.creationDate ?? "—"],
  ];
  if (task.due) rows.push([texts.data.due, <>{task.due}{daysUntilDue !== null && <small> · {texts.dueRelative(daysUntilDue)}</small>}</>]);
  rows.push([texts.data.projects, task.projects.map((name) => `+${name}`).join(" ") || "—", "etiqueta-proyecto"]);
  rows.push([texts.data.contexts, task.contexts.map((name) => `@${name}`).join(" ") || "—", "etiqueta-contexto"]);
  rows.push([texts.data.personas, task.personas.map((name) => `::${name}`).join(" ") || "—", "etiqueta-persona"]);
  if (task.notesInLine.length) rows.push([texts.data.notes, <ul className="tareas-notas-en-la-linea">{task.notesInLine.map((note, i) => <li key={i}>{note}</li>)}</ul>]);
  if (task.done) rows.push([texts.data.done, task.completionDate ?? "✓"]);
  if (props.fromANote) rows.push([texts.data.inTheNote, `${props.fromANote.name} · ${texts.lineLabel(props.fromANote.linea)}`]);
  if (task.noteLink) rows.push([texts.data.linkedNote, task.noteLink]);
  if (task.recurrence) rows.push([texts.data.recurrence, task.recurrence]);
  if (task.threshold) rows.push([texts.data.visibleFrom, `${task.threshold}${thresholdDay(task) && thresholdDay(task) !== task.threshold ? ` · ${thresholdDay(task)}` : ""}`]);

  const button = (text: string, onPress: () => void, kind = "", disabled = false) => (
    <button type="button" className={`tareas-chip ${kind}`} disabled={disabled} onClick={onPress}>{text}</button>
  );

  return (
    <div className="tareas-detalle">
      <h3 className={task.done ? "hecha" : ""}>{onlyText(task.line) || bodyWithoutPrefixes(task.line)}</h3>
      <dl className="tareas-datos">
        {rows.map(([name, value, kind]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd className={kind}>{value}</dd>
          </div>
        ))}
      </dl>
      <h4>{texts.rawLine}</h4>
      <pre className="tareas-linea-cruda">
        {lineParts(task.line).map((part, i) =>
          part.kind === "enlace"
            ? <a key={i} href={part.text} target="_blank" rel="noopener noreferrer">{part.text}</a>
            : <span key={i} className={`parte-${part.kind}`}>{part.text}</span>,
        )}
      </pre>
      <h4>{texts.actions}</h4>
      {props.fromANote ? (
        <>
          <p className="tareas-ayuda">{texts.taskFromANote}</p>
          <div className="tareas-acciones">
            {button(task.done ? texts.reopen : texts.complete, actions.complete, "principal")}
            {button(texts.openNote, actions.note)}
          </div>
        </>
      ) : props.isFromArchive ? (
        <div className="tareas-acciones">
          {button(texts.restore, actions.restore, "principal")}
          {task.noteLink && button(texts.openNote, actions.note)}
          {button(texts.deleteForever, actions.deleteForever, "peligroso")}
        </div>
      ) : (
        <>
          <div className="tareas-acciones">
            {button(texts.edit, actions.edit)}
            {button(task.noteLink ? texts.openNote : texts.createNote, actions.note)}
            {button(task.done ? texts.reopen : texts.complete, actions.complete, "principal")}
          </div>
          <div className="tareas-acciones">
            {button(texts.reschedule, actions.reschedule)}
            {button(texts.priorityButton, actions.priority)}
            {button(texts.recurrenceButton, actions.recurrence)}
            {button(texts.thresholdButton, actions.threshold)}
            {button(texts.projectButton, () => actions.label("proyecto"))}
            {button(texts.contextButton, () => actions.label("contexto"))}
            {button(texts.personaButton, () => actions.label("persona"))}
            {button(texts.indent, actions.indent, "", !props.canIndent)}
            {button(texts.outdent, actions.outdent, "", task.level === 0)}
            {button(texts.delete, actions.deleteLabel, "peligroso")}
          </div>
        </>
      )}
      <div className="tareas-acciones">
        {button(texts.copyText, actions.copyText)}
        {button(texts.copyLine, actions.copyLine)}
      </div>
    </div>
  );
}

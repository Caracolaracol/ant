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
import { MenuContextual } from "../ContextMenu";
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
  type Tarea,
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
  onOpenNote(notePath: string, numeroDeLinea?: number): void;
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
  | { kind: "fecha"; index: number; clave: "due" | "t" }
  | { kind: "recurrencia"; index: number }
  | { kind: "prioridad"; index: number }
  | { kind: "etiqueta"; index: number; which: TagKind }
  | { kind: "selector"; which: TagKind | "busqueda"; antes: string | null }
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
const isLinkInsideChamber = (enlace: string) => /\.md$/i.test(enlace) && !/^([\\/]|[A-Za-z]:)/.test(enlace) && !enlace.split(/[\\/]/).includes("..");

export function TasksView(props: Props) {
  const generalTexts = useUiText();
  const texts = generalTexts.tasks;
  const { options: opciones, changeOptions: cambiarOpciones } = props;
  const list = useTaskList(props.tasksFolder, props.store, props.onError);
  const tasks = list.tareas ?? [];
  const archived = list.archivadas ?? [];

  // Las casillas de las notas, si se suman: se buscan al abrir, al volver el foco y después de marcar una.
  const [cells, setCheckboxes] = useState<NoteCheckbox[]>([]);
  const { store: almacen, onError: alFallar } = props;
  const { folder: notesFolder, onlyLooseNotes: soloNotasSueltas } = props.notesWithCheckboxes;
  const withNoteTasks = opciones.tareas_de_las_notas;
  const findTheCheckboxes = useCallback(async () => {
    if (!withNoteTasks) return setCheckboxes([]);
    try {
      setCheckboxes(await almacen.findCheckboxes(notesFolder, soloNotasSueltas));
    } catch (error) {
      alFallar(error);
    }
  }, [withNoteTasks, almacen, notesFolder, soloNotasSueltas, alFallar]);
  useEffect(() => {
    void findTheCheckboxes();
    const onRefocus = () => void findTheCheckboxes();
    window.addEventListener("focus", onRefocus);
    return () => window.removeEventListener("focus", onRefocus);
  }, [findTheCheckboxes]);
  const noteTasks: NoteTask[] = useMemo(() => tasksFromCheckboxes(cells), [cells]);
  // Las de `todo.txt` y, detrás, las de las notas: lo que se muestra, se filtra y se cuenta.
  const all = useMemo(() => [...tasks, ...noteTasks.map((fromANote) => fromANote.tarea)], [tasks, noteTasks]);

  // Hoy, al día aunque la vista quede abierta pasada la medianoche.
  const [hoy, setHoy] = useState(() => todayDate());
  useEffect(() => {
    const timer = setInterval(() => setHoy(todayDate()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const [vista, setVista] = useState<"lista" | "archivo">("lista");
  const [busqueda, setSearch] = useState("");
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
    project: opciones.proyecto,
    context: opciones.contexto,
    persona: opciones.persona,
    search: busqueda,
    showDone: opciones.mostrar_hechas,
    showFuture: opciones.mostrar_futuras,
  };
  const rows: ListRow[] = useMemo(() => {
    if (vista === "archivo") {
      return archived
        .map((tarea, index) => ({ tarea, index: index }))
        .filter(({ tarea }) => !busqueda.trim() || matchesInOrder(bodyWithoutPrefixes(tarea.linea), busqueda.trim()) !== null)
        .map(({ index }) => ({ index, group: null }));
    }
    return listRows(all, filters, opciones.orden, hoy, opciones.semana_empieza_el_lunes);
  }, [vista, all, archived, JSON.stringify(filters), opciones.orden, hoy, opciones.semana_empieza_el_lunes]);
  const viewTasks = vista === "archivo" ? archived : all;
  /** La tarea de una nota que está en ese índice de la lista, o `null` si es de `todo.txt` (o del archivo). */
  const deUnaNota = (index: number): NoteTask | null => (vista === "lista" && index >= tasks.length ? noteTasks[index - tasks.length] ?? null : null);

  // La posición elegida: la del cursor si sigue siendo esa tarea, si no la primera vez que aparece, o la primera fila.
  const chosenPosition = useMemo(() => {
    if (!rows.length) return -1;
    if (cursor && rows[cursor.position]?.index === cursor.index) return cursor.position;
    const where = cursor ? rows.findIndex((row) => row.index === cursor.index) : -1;
    return where >= 0 ? where : Math.min(cursor?.position ?? 0, rows.length - 1);
  }, [rows, cursor]);
  const chosenIndex = chosenPosition >= 0 ? rows[chosenPosition].index : null;
  const selectedTask = chosenIndex !== null ? viewTasks[chosenIndex] ?? null : null;

  const etiquetasExistentes = useMemo(
    () => ({ proyecto: tagsWithCount(all, "proyecto"), contexto: tagsWithCount(all, "contexto"), persona: tagsWithCount(all, "persona") }),
    [all],
  );
  const diasConTareas = useMemo(() => new Set(all.filter((tarea) => !tarea.done && tarea.due).map((tarea) => tarea.due!)), [all]);

  // La fila elegida siempre a la vista.
  useEffect(() => {
    listBody.current?.querySelector(`[data-posicion="${chosenPosition}"]`)?.scrollIntoView({ block: "nearest" });
  }, [chosenPosition, vista]);

  /** Muestra un aviso en el pie. */
  const notify = useCallback((texto: string, esError = false) => setMessage({ text: texto, esError }), []);

  /** Explica por qué no se hizo un cambio (o nada, si se hizo). Devuelve si se hizo. */
  const result = (reason: RejectionReason | null, ifSucceeded?: string) => {
    if (reason === "cambio_fuera") notify(texts.changedOutside, true);
    else if (reason === null && ifSucceeded) notify(ifSucceeded);
    return reason === null;
  };

  /** Lleva el cursor a una posición de la lista. */
  const choosePosition = (posicion: number) => {
    if (!rows.length) return;
    const target = Math.max(0, Math.min(rows.length - 1, posicion));
    setCursor({ index: rows[target].index, position: target });
  };

  /** Deja elegida una tarea por su índice (después de agregarla o moverla). */
  const chooseTask = (indice: number) => setCursor({ index: indice, position: -1 });

  // ── Lo que se hace con las tareas ──

  const change = async (transform: (tareas: Tarea[]) => Tarea[], ifSucceeded?: string) => result(await list.changeTasks(transform), ifSucceeded);

  /** Marca o desmarca la casilla de una tarea de una nota, en la nota misma. */
  const toggleCheckbox = async (fromNote: NoteTask) => {
    try {
      await props.prepareNoteChange?.();
      await almacen.toggleCheckboxAt(fromNote.checkbox, !fromNote.checkbox.hecha);
      notify(fromNote.checkbox.hecha ? texts.reopened : texts.completed);
      props.onChangeNote?.();
    } catch (error) {
      if (isCheckboxChangedError(error)) notify(texts.changedOutside, true);
      else alFallar(error);
    }
    await findTheCheckboxes();
  };

  /** Lo que no se puede hacer desde aquí con una tarea de una nota: se avisa que se cambia en la nota. */
  const notifyItIsFromANote = () => notify(texts.taskFromANote);

  const completeOrReopen = async (index: number) => {
    const fromNote = deUnaNota(index);
    if (fromNote) return toggleCheckbox(fromNote);
    const wasDone = tasks[index]?.done;
    let next: string | null = null;
    const seHizo = await change((current) => {
      const { tasks: newOnes, nextIndex: indiceDeLaSiguiente } = toggleDone(current, index, hoy);
      next = indiceDeLaSiguiente !== null ? newOnes[indiceDeLaSiguiente].due : null;
      return newOnes;
    });
    if (seHizo) notify(wasDone ? texts.reopened : next ? texts.completedWithNext(next) : texts.completed);
  };

  const changeATask = (index: number, cambio: (tarea: Tarea) => Tarea, ifSucceeded?: string) =>
    change((current) => current.map((tarea, i) => (i === index ? cambio(tarea) : tarea)), ifSucceeded);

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
      text: onlyText(archived[index]?.linea ?? ""),
      async onConfirm() {
        result(await list.changeArchived(index, "borrar"), texts.deletedFromFile);
      },
    });

  const restore = async (index: number) => result(await list.changeArchived(index, "restaurar"), texts.restored);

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
    const fromNote = deUnaNota(index);
    if (fromNote) return props.onOpenNote(fromNote.checkbox.ruta, fromNote.checkbox.numeroDeLinea);
    const tarea = viewTasks[index];
    if (!tarea) return;
    let enlace = tarea.noteLink;
    if (!enlace) {
      if (!create || vista === "archivo") return notify(texts.noLinkedNote);
      enlace = [props.newNotesSubfolder, fileNameForTask(tarea)].filter(Boolean).join("/");
    }
    if (!isLinkInsideChamber(enlace)) return notify(texts.noteOutsideChamber, true);
    const ruta = fullPathInChamber(enlace, props.linksFolder);
    try {
      if (create) await props.store.createIfMissing(ruta, initialNoteText(tarea, texts.data));
      if (!tarea.noteLink && !(await changeATask(index, (actual) => changeValue(actual, "note", enlace)))) return;
      props.onOpenNote(ruta);
    } catch (error) {
      props.onError(error);
    }
  };

  const saveDraft = async (draft: Extract<Dialog, { kind: "borrador" }>, lines: DraftLine[]) => {
    let newIndex: number | null = null;
    const seGuardo = await change((current) => {
      if (draft.index === null) {
        const added = addFamily(current, lines, hoy);
        newIndex = added.index;
        return added.tasks;
      }
      newIndex = draft.index;
      return replaceFamily(current, draft.index, lines, hoy);
    });
    if (seGuardo && newIndex !== null) {
      // Una tarea nueva tiene que verse: se quita la búsqueda (los filtros de etiquetas se dejan).
      if (draft.isNew) setSearch("");
      chooseTask(newIndex);
    }
    return seGuardo;
  };

  // ── Abrir ventanitas ──

  const openNewDraft = () => vista === "lista" && setDialog({ kind: "borrador", isNew: true, index: null, lines: [{ level: 0, text: "" }], mode: "insertar" });
  const openEditDraft = (indice: number, modo: "insertar" | "normal", herramienta?: DraftTool) =>
    vista === "lista" && tasks[indice] && setDialog({ kind: "borrador", isNew: false, index: indice, lines: familyLines(tasks, indice), mode: modo, tool: herramienta });

  /** Elige (o quita) un filtro de etiqueta y lo recuerda. */
  const changeFilter = (which: TagKind, nombre: string | null) => {
    cambiarOpciones({ [which]: nombre } as Partial<TaskOptions>);
    setCursor(null);
  };

  const changeView = (newItem: "lista" | "archivo") => {
    setVista(newItem);
    setCursor(null);
    setVisualMode(false);
    setVisualSelection(new Set());
  };

  const toggleVisualMode = () => {
    if (vista !== "lista") return;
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
    const delTodo = [...visualSelection].filter((index) => !deUnaNota(index));
    const fromNotes = [...visualSelection].map(deUnaNota).filter((fromNote): fromNote is NoteTask => fromNote !== null && !fromNote.checkbox.hecha);
    if (delTodo.length && !(await change((current) => completeMany(current, delTodo, hoy), texts.completed))) return;
    for (const deLaNota of fromNotes) await toggleCheckbox(deLaNota);
    setVisualSelection(new Set());
  };

  /** Borra las elegidas de `todo.txt` (las de las notas se borran en la nota). */
  const deleteTheSelected = () => {
    if ([...visualSelection].some((index) => deUnaNota(index))) return notifyItIsFromANote();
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

  const nextSort = () => cambiarOpciones({ orden: SORTS[(SORTS.indexOf(opciones.orden) + 1) % SORTS.length] });

  /** Todas las acciones con nombre y tecla: para la paleta de comandos. */
  const commands = (): PaletteCommand[] => {
    const conTarea = (perform: (index: number) => void) => () => chosenIndex !== null && perform(chosenIndex);
    const fromList: PaletteCommand[] = vista === "lista" ? [
      { name: texts.newTask, tecla: "n", perform: openNewDraft },
      { name: texts.edit, tecla: "e", perform: conTarea((index) => openEditDraft(index, "normal")) },
      { name: `${texts.complete} / ${texts.reopen}`, tecla: "x", perform: conTarea((index) => void completeOrReopen(index)) },
      { name: texts.delete, tecla: "dd", perform: conTarea((index) => void change((current) => deleteMany(current, [index]), texts.deleted)) },
      { name: texts.reschedule, tecla: "r", perform: conTarea((indice) => setDialog({ kind: "fecha", index: indice, clave: "due" })) },
      { name: texts.priorityButton, tecla: "p", perform: conTarea((indice) => setDialog({ kind: "prioridad", index: indice })) },
      { name: texts.recurrenceButton, tecla: "", perform: conTarea((indice) => setDialog({ kind: "recurrencia", index: indice })) },
      { name: texts.thresholdButton, tecla: "", perform: conTarea((indice) => setDialog({ kind: "fecha", index: indice, clave: "t" })) },
      { name: texts.projectButton, tecla: "+", perform: conTarea((indice) => setDialog({ kind: "etiqueta", index: indice, which: "proyecto" })) },
      { name: texts.contextButton, tecla: "c", perform: conTarea((indice) => setDialog({ kind: "etiqueta", index: indice, which: "contexto" })) },
      { name: texts.personaButton, tecla: "m", perform: conTarea((indice) => setDialog({ kind: "etiqueta", index: indice, which: "persona" })) },
      { name: texts.meter, tecla: ">", perform: conTarea((index) => void change((current) => shiftIndent(current, index, 1))) },
      { name: texts.outdent, tecla: "<", perform: conTarea((index) => void change((current) => shiftIndent(current, index, -1))) },
      { name: texts.undo, tecla: "u", perform: () => void undo() },
      { name: texts.selectMany, tecla: "v", perform: toggleVisualMode },
      { name: texts.archiveDone, tecla: "A", perform: askToArchiveDone },
      { name: `${texts.sort}: ${texts.sorts[SORTS[(SORTS.indexOf(opciones.orden) + 1) % SORTS.length]]}`, tecla: "S", perform: nextSort },
    ] : [];
    return [
      ...fromList,
      { name: texts.copyLine, tecla: "yy", perform: conTarea((index) => void copy(viewTasks[index].linea)) },
      { name: texts.copyText, tecla: "yb", perform: conTarea((index) => void copy(onlyText(viewTasks[index].linea))) },
      { name: texts.openNote, tecla: "o", perform: conTarea((index) => void openNote(index, false)) },
      { name: texts.createNote, tecla: "O", perform: conTarea((index) => void openNote(index, true)) },
      { name: texts.search.replace("…", ""), tecla: "/", perform: () => searchField.current?.focus() },
      { name: texts.selectors.proyecto, tecla: "fp", perform: () => setDialog({ kind: "selector", which: "proyecto", antes: opciones.proyecto }) },
      { name: texts.selectors.contexto, tecla: "fc", perform: () => setDialog({ kind: "selector", which: "contexto", antes: opciones.contexto }) },
      { name: texts.selectors.persona, tecla: "fm", perform: () => setDialog({ kind: "selector", which: "persona", antes: opciones.persona }) },
      { name: texts.selectors.busqueda, tecla: "ff", perform: () => setDialog({ kind: "selector", which: "busqueda", antes: busqueda }) },
      { name: texts.saveSearch, tecla: "fs", perform: () => busqueda.trim() && setDialog({ kind: "guardar_busqueda" }) },
      { name: vista === "lista" ? texts.views.archivo : texts.views.lista, tecla: "a", perform: () => changeView(vista === "lista" ? "archivo" : "lista") },
      { name: texts.showDone, tecla: "H", perform: () => cambiarOpciones({ mostrar_hechas: !opciones.mostrar_hechas }) },
      { name: texts.showFuture, tecla: "F", perform: () => cambiarOpciones({ mostrar_futuras: !opciones.mostrar_futuras }) },
      { name: texts.filtersPanel, tecla: "[", perform: () => cambiarOpciones({ panel_de_filtros: !opciones.panel_de_filtros }) },
      { name: texts.detailsPanel, tecla: "]", perform: () => cambiarOpciones({ panel_de_detalles: !opciones.panel_de_detalles }) },
      { name: texts.density, tecla: "D", perform: () => cambiarOpciones({ densidad: DENSITIES[(DENSITIES.indexOf(opciones.densidad) + 1) % DENSITIES.length] }) },
      { name: texts.lineNumbers, tecla: "L", perform: () => cambiarOpciones({ numeros_de_linea: !opciones.numeros_de_linea }) },
      { name: texts.optionsTitle, tecla: ",", perform: () => setDialog({ kind: "opciones" }) },
      { name: texts.help, tecla: "?", perform: () => setDialog({ kind: "ayuda" }) },
      { name: texts.backToNotes, tecla: "q", perform: props.onClose },
    ];
  };

  // ── El teclado ──

  /** Atiende una tecla de la lista; devuelve si era un atajo. */
  const handleKey = (evento: KeyboardEvent): boolean => {
    const tecla = evento.key;
    const leader = leaderKey;
    if (leader) {
      setLeaderKey(null);
      clearTimeout(leaderTimer.current);
    }
    const indice = chosenIndex;
    const inList = vista === "lista";
    const halfPage = Math.max(1, Math.floor((listBody.current?.clientHeight ?? 400) / 2 / 30));

    if (leader === "g" && tecla === "g") return choosePosition(0), true;
    if (leader === "d" && tecla === "d") {
      if (indice === null) return true;
      if (!inList) deleteFromArchive(indice);
      else if (visualMode) deleteTheSelected();
      else if (deUnaNota(indice)) notifyItIsFromANote();
      else void change((current) => deleteMany(current, [indice]), texts.deleted);
      return true;
    }
    if (leader === "y" && (tecla === "y" || tecla === "b")) {
      if (indice !== null) void copy(tecla === "y" ? viewTasks[indice].linea : onlyText(viewTasks[indice].linea));
      return true;
    }
    if (leader === "f") {
      if (tecla === "p" || tecla === "c" || tecla === "m") {
        const cual: TagKind = tecla === "p" ? "proyecto" : tecla === "c" ? "contexto" : "persona";
        setDialog({ kind: "selector", which: cual, antes: opciones[cual] });
      } else if (tecla === "f") setDialog({ kind: "selector", which: "busqueda", antes: busqueda });
      else if (tecla === "s" && busqueda.trim()) setDialog({ kind: "guardar_busqueda" });
      return true;
    }

    if (evento.ctrlKey) {
      if (tecla === "d") choosePosition(chosenPosition + halfPage);
      else if (tecla === "u") choosePosition(chosenPosition - halfPage);
      else if (tecla === "p") setDialog({ kind: "paleta" });
      else return false;
      return true;
    }

    const startLeader = (newItem: LeaderKey) => {
      setLeaderKey(newItem);
      clearTimeout(leaderTimer.current);
      leaderTimer.current = setTimeout(() => setLeaderKey(null), SECOND_KEY_DELAY);
    };

    switch (tecla) {
      case "j": case "ArrowDown": choosePosition(chosenPosition + 1); break;
      case "k": case "ArrowUp": choosePosition(chosenPosition - 1); break;
      case "G": choosePosition(rows.length - 1); break;
      case "g": case "d": case "y": case "f": startLeader(tecla); break;
      case "/": searchField.current?.focus(); break;
      case ":": setDialog({ kind: "paleta" }); break;
      case "?": setDialog({ kind: "ayuda" }); break;
      case ",": setDialog({ kind: "opciones" }); break;
      case "a": changeView(inList ? "archivo" : "lista"); break;
      case "l": changeView("lista"); break;
      case "S": if (inList) nextSort(); break;
      case "H": cambiarOpciones({ mostrar_hechas: !opciones.mostrar_hechas }); break;
      case "F": cambiarOpciones({ mostrar_futuras: !opciones.mostrar_futuras }); break;
      case "[": cambiarOpciones({ panel_de_filtros: !opciones.panel_de_filtros }); break;
      case "]": cambiarOpciones({ panel_de_detalles: !opciones.panel_de_detalles }); break;
      case "D": cambiarOpciones({ densidad: DENSITIES[(DENSITIES.indexOf(opciones.densidad) + 1) % DENSITIES.length] }); break;
      case "L": cambiarOpciones({ numeros_de_linea: !opciones.numeros_de_linea }); break;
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
        if (indice === null) return false;
        if (!inList) {
          if (tecla === "x") void restore(indice);
          else if (tecla === "o") void openNote(indice, false);
          else return false;
          break;
        }
        // Una tarea de una nota: se marca, se elige o se abre en su línea; lo demás se cambia en la nota.
        if (deUnaNota(indice)) {
          if (tecla === " " && visualMode) toggleVisualSelection(indice);
          else if (tecla === "x") visualMode ? void completeTheSelected() : void completeOrReopen(indice);
          else if (["e", "i", "o", "O"].includes(tecla)) void openNote(indice, false);
          else if (["r", "p", "+", "c", "m", ">", "<"].includes(tecla)) notifyItIsFromANote();
          else return false;
          break;
        }
        const tarea = tasks[indice];
        if (tecla === " " && visualMode) toggleVisualSelection(indice);
        else if (tecla === "x") visualMode ? void completeTheSelected() : void completeOrReopen(indice);
        else if (tecla === "e" || tecla === "i") openEditDraft(indice, tecla === "e" ? "normal" : "insertar");
        else if (tecla === "r") setDialog({ kind: "fecha", index: indice, clave: "due" });
        else if (tecla === "p") {
          const newItem = nextPriority(tarea.priority);
          void changeATask(indice, (actual) => setPriority(actual, newItem), texts.priorityChanged(newItem));
        } else if (tecla === "+") setDialog({ kind: "etiqueta", index: indice, which: "proyecto" });
        else if (tecla === "c") setDialog({ kind: "etiqueta", index: indice, which: "contexto" });
        else if (tecla === "m") setDialog({ kind: "etiqueta", index: indice, which: "persona" });
        else if (tecla === ">") void change((current) => shiftIndent(current, indice, 1));
        else if (tecla === "<") void change((current) => shiftIndent(current, indice, -1));
        else if (tecla === "o" || tecla === "O") void openNote(indice, tecla === "O");
        else return false;
      }
    }
    return true;
  };

  // Un solo escucha en la ventana, que siempre usa la versión vigente de `atenderTecla`.
  const handleLatestKey = useRef(handleKey);
  handleLatestKey.current = handleKey;
  useEffect(() => {
    const onKeyDown = (evento: KeyboardEvent) => {
      if (evento.defaultPrevented || evento.isComposing || evento.metaKey || evento.altKey) return;
      const target = evento.target instanceof Element ? evento.target : null;
      if (target?.closest("input, textarea, select, [contenteditable]") || document.querySelector(".modal-fondo")) return;
      if (handleLatestKey.current(evento)) evento.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // ── Dibujar ──

  const visibleMode = leaderKey ? `${leaderKey}…` : visualMode ? texts.modes.visual : vista === "archivo" ? texts.modes.file : texts.modes.list;
  const hints = visualMode ? texts.visualHints : vista === "archivo" ? texts.fileHints : texts.listHints;
  const openCount = all.filter((tarea) => !tarea.done).length;
  const { onChangeOpenCount: alCambiarCuantasAbiertas } = props;
  useEffect(() => {
    if (list.tareas !== null) alCambiarCuantasAbiertas?.(openCount);
  }, [openCount, list.tareas !== null, alCambiarCuantasAbiertas]);
  const hasFilters = Boolean(opciones.proyecto || opciones.contexto || opciones.persona || busqueda.trim());
  const loading = list.tareas === null;

  /** Un botón de icono de la barra de arriba, con su globo. */
  const iconButton = (icon: string, nombre: string, onPress: () => void, buttonOptions: { active?: boolean; disabled?: boolean; tecla?: string } = {}) => (
    <button
      type="button"
      className={`tareas-icono${buttonOptions.active ? " activo" : ""}`}
      title={buttonOptions.tecla ? `${nombre} (${buttonOptions.tecla})` : nombre}
      aria-label={nombre}
      aria-pressed={buttonOptions.active}
      disabled={buttonOptions.disabled}
      onClick={onPress}
    >
      <Icon iconName={icon} sizeInPixels={15} />
    </button>
  );

  return (
    <section className={`tareas densidad-${opciones.densidad}`} aria-label={texts.title}>
      <header className="tareas-cabecera">
        <div className="tareas-titulo">
          <h1>{texts.title}</h1>
          <span title={list.tasksPath}>{props.placeName} · {props.tasksFolder.split(/[\\/]/).pop()}/todo.txt</span>
        </div>
        <div className="tareas-vistas" role="tablist">
          {(["lista", "archivo"] as const).map((which) => (
            <button key={which} type="button" role="tab" aria-selected={vista === which} className={`tareas-vista${vista === which ? " elegida" : ""}`} onClick={() => changeView(which)}>
              {texts.views[which]}
              <span className="tareas-cuenta">{which === "lista" ? openCount : archived.length}</span>
            </button>
          ))}
        </div>
        <label className="tareas-buscador">
          <Icon iconName="search" sizeInPixels={14} />
          <input
            ref={searchField}
            type="search"
            value={busqueda}
            placeholder={texts.search}
            aria-label={texts.search}
            onChange={(evento) => {
              setSearch(evento.target.value);
              setCursor(null);
            }}
            onKeyDown={(evento) => {
              if (evento.key === "Enter" || evento.key === "Escape" || evento.key === "ArrowDown") {
                evento.preventDefault();
                evento.currentTarget.blur();
              }
            }}
          />
        </label>
        {vista === "lista" && (
          <button
            type="button"
            className="tareas-orden"
            title={`${texts.sort} (S)`}
            onMouseDown={(evento) => evento.stopPropagation()}
            onClick={(evento) => {
              if (sortMenu) return setSortMenu(null);
              const rect = evento.currentTarget.getBoundingClientRect();
              setSortMenu({ x: rect.left, y: rect.bottom + 6 });
            }}
          >
            <Icon iconName="arrow-up-down" sizeInPixels={13} />
            {texts.sorts[opciones.orden]}
          </button>
        )}
        <div className="tareas-iconos">
          {vista === "lista" && iconButton("rotate-ccw", texts.undo, () => void undo(), { disabled: !list.canUndo, tecla: "u" })}
          {vista === "lista" && iconButton("list-checks", texts.selectMany, toggleVisualMode, { active: visualMode, tecla: "v" })}
          {vista === "lista" && iconButton("archive", texts.archiveDone, askToArchiveDone, { disabled: !tasks.some((tarea) => tarea.done), tecla: "A" })}
          {iconButton("eye", texts.showDone, () => cambiarOpciones({ mostrar_hechas: !opciones.mostrar_hechas }), { active: opciones.mostrar_hechas, tecla: "H" })}
          {iconButton("panel-left", texts.filtersPanel, () => cambiarOpciones({ panel_de_filtros: !opciones.panel_de_filtros }), { active: opciones.panel_de_filtros, tecla: "[" })}
          {iconButton("panel-right", texts.detailsPanel, () => cambiarOpciones({ panel_de_detalles: !opciones.panel_de_detalles }), { active: opciones.panel_de_detalles, tecla: "]" })}
          {iconButton("sliders-horizontal", texts.options, () => setDialog({ kind: "opciones" }), { tecla: "," })}
          {iconButton("command", texts.palette, () => setDialog({ kind: "paleta" }), { tecla: ":" })}
          {iconButton("circle-help", texts.help, () => setDialog({ kind: "ayuda" }), { tecla: "?" })}
        </div>
        {vista === "lista" && (
          <button type="button" className="tareas-nueva" title={`${texts.newTask} (n)`} onClick={openNewDraft}>
            <Icon iconName="plus" sizeInPixels={14} />
            {texts.newTask}
          </button>
        )}
        {iconButton("x", texts.backToNotes, props.onClose, { tecla: "q" })}
      </header>

      {visualMode && (
        <div className="tareas-barra-visual" role="status">
          <span>{visualSelection.size ? texts.selected(visualSelection.size) : texts.clickToChoose}</span>
          <button type="button" className="tareas-chip" disabled={!visualSelection.size} onClick={() => void completeTheSelected()}>{texts.completeSelected}</button>
          <button type="button" className="tareas-chip" disabled={!visualSelection.size} onClick={deleteTheSelected}>{texts.deleteSelected}</button>
          <button type="button" className="tareas-chip" disabled={!visualSelection.size} onClick={() => setVisualSelection(new Set())}>{texts.clearSelection}</button>
        </div>
      )}

      <div className={`tareas-cuerpo${opciones.panel_de_filtros ? "" : " sin-filtros"}${opciones.panel_de_detalles ? "" : " sin-detalles"}`}>
        {opciones.panel_de_filtros && (
          <DugHollow shape="sala" irregularity={0.45} className="tareas-panel tareas-filtros" aria-label={texts.filters}>
            <div className="tareas-panel-cabecera">
              <h2>{texts.filters}</h2>
              <button
                type="button"
                className="tareas-enlace"
                disabled={!hasFilters}
                onClick={() => {
                  cambiarOpciones({ proyecto: null, contexto: null, persona: null });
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
                const existing = etiquetasExistentes[kind];
                const selected = opciones[kind];
                return (
                  <section key={kind} className="tareas-filtro">
                    <h3>{texts.classes[kind]}</h3>
                    {existing.length ? (
                      <ul>
                        {existing.map(([nombre, count]) => (
                          <li key={nombre}>
                            <button
                              type="button"
                              className={`tareas-filtro-opcion${selected === nombre ? " elegida" : ""}`}
                              aria-pressed={selected === nombre}
                              onClick={() => changeFilter(kind, selected === nombre ? null : nombre)}
                            >
                              <span className={`etiqueta-${kind}`}>{sign}{nombre}</span>
                              <span className="tareas-opcion-cuenta">{count}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="tareas-ayuda">{texts.noTags[kind]}</p>
                    )}
                    {selected && !existing.some(([nombre]) => nombre === selected) && (
                      <button type="button" className="tareas-enlace" onClick={() => changeFilter(kind, null)}>{texts.removeFilter(`${sign}${selected}`)}</button>
                    )}
                  </section>
                );
              })}
              <section className="tareas-filtro">
                <h3>{texts.savedSearches}</h3>
                {opciones.busquedas_guardadas.length > 0 && (
                  <ul>
                    {opciones.busquedas_guardadas.map(([nombre, query]) => (
                      <li key={nombre}>
                        <button
                          type="button"
                          className={`tareas-filtro-opcion${busqueda.trim() === query ? " elegida" : ""}`}
                          onClick={() => {
                            setSearch(busqueda.trim() === query ? "" : query);
                            setCursor(null);
                          }}
                          onContextMenu={(evento) => {
                            evento.preventDefault();
                            cambiarOpciones({ busquedas_guardadas: opciones.busquedas_guardadas.filter(([other]) => other !== nombre) });
                          }}
                        >
                          <span>{nombre}</span>
                          <span className="tareas-opcion-cuenta">{searchCount(tasks, query)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <button type="button" className="tareas-enlace" disabled={!busqueda.trim()} onClick={() => setDialog({ kind: "guardar_busqueda" })}>{texts.saveSearch}</button>
              </section>
            </div>
          </DugHollow>
        )}

        <DugHollow shape="sala" irregularity={0.45} className="tareas-panel tareas-lista">
          <div className="tareas-panel-cabecera">
            <h2>{vista === "archivo" ? texts.views.archivo : texts.views.lista}</h2>
            <span className="tareas-cuenta">{rows.length} / {viewTasks.length}</span>
          </div>
          <div className="tareas-panel-cuerpo" ref={listBody}>
            {!rows.length && (
              <p className="tareas-vacia">
                {loading ? texts.loading : viewTasks.length ? texts.noMatches : vista === "archivo" ? texts.emptyFile : texts.emptyList}
              </p>
            )}
            <ul className="tareas-filas">
              {rows.map((row, posicion) => {
                const tarea = viewTasks[row.index];
                if (!tarea) return null;
                const previousGroup = posicion > 0 ? rows[posicion - 1].group : null;
                const startsGroup = row.group && (!previousGroup || previousGroup.which !== row.group.which);
                return (
                  <RowWithGroup
                    key={`${row.index}-${posicion}`}
                    group={startsGroup && row.group
                      ? row.group.kind === "vencimiento" ? texts.dueGroups[row.group.which] : row.group.which ? `+${row.group.which}` : texts.noProject
                      : null}
                  >
                    <TaskRow
                      tarea={tarea}
                      position={posicion}
                      numeroDeLinea={opciones.numeros_de_linea && !deUnaNota(row.index) ? row.index + 1 : null}
                      noteName={deUnaNota(row.index) ? checkboxNoteName(deUnaNota(row.index)!.checkbox) : null}
                      isSelected={posicion === chosenPosition}
                      isInSelection={visualMode && visualSelection.has(row.index)}
                      withCheckbox={vista === "lista"}
                      hoy={hoy}
                      search={busqueda.trim()}
                      onChoose={() => {
                        setCursor({ index: row.index, position: posicion });
                        if (visualMode) toggleVisualSelection(row.index);
                      }}
                      onEdit={() => (deUnaNota(row.index) ? void openNote(row.index, false) : openEditDraft(row.index, "insertar"))}
                      onComplete={() => void completeOrReopen(row.index)}
                    />
                  </RowWithGroup>
                );
              })}
            </ul>
          </div>
        </DugHollow>

        {opciones.panel_de_detalles && (
          <DugHollow shape="sala" irregularity={0.45} className="tareas-panel tareas-detalles" aria-label={texts.details}>
            <div className="tareas-panel-cabecera">
              <h2>{texts.details}</h2>
            </div>
            <div className="tareas-panel-cuerpo">
              {selectedTask && chosenIndex !== null ? (
                <TaskDetails
                  tarea={selectedTask}
                  hoy={hoy}
                  isFromArchive={vista === "archivo"}
                  fromANote={deUnaNota(chosenIndex) ? { name: checkboxNoteName(deUnaNota(chosenIndex)!.checkbox), linea: deUnaNota(chosenIndex)!.checkbox.numeroDeLinea + 1 } : null}
                  canIndent={vista === "lista" && chosenIndex < tasks.length && canIndentInto(tasks, chosenIndex)}
                  actions={{
                    edit: () => openEditDraft(chosenIndex, "insertar"),
                    note: () => void openNote(chosenIndex, !selectedTask.noteLink),
                    complete: () => void completeOrReopen(chosenIndex),
                    reschedule: () => setDialog({ kind: "fecha", index: chosenIndex, clave: "due" }),
                    priority: () => setDialog({ kind: "prioridad", index: chosenIndex }),
                    recurrence: () => setDialog({ kind: "recurrencia", index: chosenIndex }),
                    umbral: () => setDialog({ kind: "fecha", index: chosenIndex, clave: "t" }),
                    label: (cual) => setDialog({ kind: "etiqueta", index: chosenIndex, which: cual }),
                    meter: () => void change((current) => shiftIndent(current, chosenIndex, 1)),
                    outdent: () => void change((current) => shiftIndent(current, chosenIndex, -1)),
                    deleteLabel: () => void change((current) => deleteMany(current, [chosenIndex]), texts.deleted),
                    copyText: () => void copy(onlyText(selectedTask.linea)),
                    copyLine: () => void copy(selectedTask.linea),
                    restore: () => void restore(chosenIndex),
                    deleteForever: () => deleteFromArchive(chosenIndex),
                  }}
                />
              ) : (
                <p className="tareas-ayuda">{texts.sinTarea}</p>
              )}
            </div>
          </DugHollow>
        )}
      </div>

      <footer className="tareas-pie">
        <span className={`tareas-modo${visualMode ? " visual" : ""}${leaderKey ? " guia" : ""}`}>{visibleMode}</span>
        <span className="tareas-pistas">
          {hints.map(([tecla, whatItDoes]) => (
            <span key={tecla}><kbd>{tecla}</kbd> {whatItDoes}</span>
          ))}
        </span>
        <span className={`tareas-mensaje${message?.esError ? " error" : ""}`} role="status">{message?.text}</span>
        <span className="tareas-hoy">{hoy}</span>
      </footer>

      {sortMenu && (
        <MenuContextual
          x={sortMenu.x}
          y={sortMenu.y}
          onClose={() => setSortMenu(null)}
          options={SORTS.map((sort) => ({ text: texts.sorts[sort], isChecked: sort === opciones.orden, onChoose: () => cambiarOpciones({ orden: sort }) }))}
        />
      )}

      {dialog?.kind === "borrador" && (
        <TaskDraft
          isNew={dialog.isNew}
          initialLines={dialog.lines}
          initialMode={dialog.mode}
          initialTool={dialog.tool}
          hoy={hoy}
          existingTags={etiquetasExistentes}
          daysWithTasks={diasConTareas}
          onSave={(lines) => saveDraft(dialog, lines)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "fecha" && tasks[dialog.index] && (
        <ChooseDate
          title={texts.date.headings[dialog.clave]}
          initialValue={dialog.clave === "due" ? tasks[dialog.index].due : tasks[dialog.index].umbral}
          hoy={hoy}
          acceptsRelative={dialog.clave === "t"}
          daysWithTasks={diasConTareas}
          onChoose={(valor) => {
            void changeATask(dialog.index, (tarea) => changeValue(tarea, dialog.clave, valor));
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "recurrencia" && tasks[dialog.index] && (
        <ChooseRecurrence
          initialValue={tasks[dialog.index].recurrence}
          onChoose={(valor) => {
            void changeATask(dialog.index, (tarea) => changeValue(tarea, "rec", valor));
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "prioridad" && tasks[dialog.index] && (
        <ChoosePriority
          initialValue={tasks[dialog.index].priority}
          onChoose={(priority) => {
            void changeATask(dialog.index, (tarea) => setPriority(tarea, priority), texts.priorityChanged(priority));
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "etiqueta" && tasks[dialog.index] && (
        <AskTag
          kind={dialog.which}
          existing={etiquetasExistentes[dialog.which]}
          deLaTarea={taskTags(tasks[dialog.index], dialog.which)}
          onChoose={(nombre) => {
            if (!isValidNameFor(dialog.which, nombre)) return notify(texts.invalidName, true);
            // El proyecto se agrega (como el `+` de Tuxedo); el contexto y la persona se alternan.
            const cambio = dialog.which === "proyecto" ? addTag : toggleTag;
            void changeATask(dialog.index, (tarea) => cambio(tarea, dialog.which, nombre));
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
            ? opciones.busquedas_guardadas.map(([nombre, query]) => ({ valor: query, text: nombre, count: searchCount(tasks, query) }))
            : etiquetasExistentes[dialog.which].map(([nombre, count]) => ({
              valor: nombre,
              text: `${dialog.which === "proyecto" ? "+" : dialog.which === "contexto" ? "@" : "::"}${nombre}`,
              count: count,
              kind: `etiqueta-${dialog.which}`,
            }))}
          selected={dialog.which === "busqueda" ? busqueda.trim() : opciones[dialog.which]}
          alMover={(valor) => {
            if (dialog.which === "busqueda") setSearch(valor);
            else changeFilter(dialog.which, valor);
            setCursor(null);
          }}
          onLeave={() => setDialog(null)}
          onRemove={() => {
            if (dialog.which === "busqueda") setSearch(dialog.antes ?? "");
            else changeFilter(dialog.which, null);
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "guardar_busqueda" && (
        <AskText
          title={texts.saveSearchTitle}
          label={texts.searchName}
          onAccept={(nombre) => {
            cambiarOpciones({ busquedas_guardadas: [...opciones.busquedas_guardadas.filter(([other]) => other !== nombre), [nombre, busqueda.trim()]] });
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
      {dialog?.kind === "opciones" && <ListOptions options={opciones} change={cambiarOpciones} onClose={() => setDialog(null)} />}
    </section>
  );
}

/** Una fila con el título de su grupo arriba, si empieza uno. */
function RowWithGroup({ group: group, children }: { group: string | null; children: ReactNode }) {
  return (
    <>
      {group && <li className="tareas-grupo">{group}</li>}
      {children}
    </>
  );
}

/** El texto con las letras que coinciden con la búsqueda resaltadas. */
function HighlightedText({ text: text, search: search }: { text: string; search: string }) {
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
  tarea: Tarea;
  position: number;
  numeroDeLinea: number | null;
  /** Si es una tarea de una nota, el nombre de la nota (se muestra al final de la fila). */
  noteName: string | null;
  isSelected: boolean;
  isInSelection: boolean;
  withCheckbox: boolean;
  hoy: string;
  search: string;
  onChoose(): void;
  onEdit(): void;
  onComplete(): void;
}) {
  const texts = useUiText().tasks;
  const { tarea } = props;
  const texto = onlyText(tarea.linea) || bodyWithoutPrefixes(tarea.linea);
  const daysUntilDue = tarea.due ? daysBetween(props.hoy, tarea.due) : null;
  const dueClass = daysUntilDue === null ? "" : daysUntilDue < 0 ? " vencida" : daysUntilDue === 0 ? " hoy" : daysUntilDue <= 2 ? " pronto" : "";
  const classes = ["tareas-fila"];
  if (tarea.done) classes.push("hecha");
  if (props.isSelected) classes.push("activa");
  if (props.isInSelection) classes.push("en-la-seleccion");
  return (
    <li className={classes.join(" ")} data-posicion={props.position}>
      {props.withCheckbox && (
        <button
          type="button"
          role="checkbox"
          aria-checked={tarea.done}
          aria-label={`${tarea.done ? texts.reopen : texts.complete}: ${texto}`}
          className="tareas-casilla-de-hecha"
          onClick={props.onComplete}
        >
          {tarea.done && <Icon iconName="check" sizeInPixels={12} />}
        </button>
      )}
      {props.numeroDeLinea !== null && <span className="tareas-numero">{props.numeroDeLinea}</span>}
      <div className="tareas-fila-contenido" style={{ paddingLeft: Math.min(tarea.level, 8) * 20 }} onClick={props.onChoose} onDoubleClick={props.onEdit}>
        {tarea.level > 0 && <span className="tareas-flecha">↳</span>}
        {tarea.priority && <span className={`tareas-prioridad prioridad-${tarea.priority.toLowerCase()}`}>{tarea.priority}</span>}
        <span className="tareas-fila-texto"><HighlightedText text={texto} search={props.search} /></span>
        {tarea.projects.map((nombre) => <span key={`+${nombre}`} className="tareas-marca etiqueta-proyecto">+{nombre}</span>)}
        {tarea.contexts.map((nombre) => <span key={`@${nombre}`} className="tareas-marca etiqueta-contexto">@{nombre}</span>)}
        {tarea.personas.map((nombre) => <span key={`::${nombre}`} className="tareas-marca etiqueta-persona">::{nombre}</span>)}
        {tarea.due && <span className={`tareas-marca tareas-vence${dueClass}`} title={texts.data.due}>{tarea.due}</span>}
        {tarea.recurrence && <span className="tareas-marca tareas-simbolo" title={`${texts.data.recurrence}: ${tarea.recurrence}`}><Icon iconName="repeat" sizeInPixels={12} /></span>}
        {tarea.noteLink && <span className="tareas-marca tareas-simbolo" title={`${texts.data.linkedNote}: ${tarea.noteLink}`}><Icon iconName="file-text" sizeInPixels={12} /></span>}
        {isFuture(tarea, props.hoy) && <span className="tareas-marca tareas-simbolo" title={`${texts.data.visibleFrom}: ${thresholdDay(tarea)}`}><Icon iconName="eye-off" sizeInPixels={12} /></span>}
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
  umbral(): void;
  label(cual: TagKind): void;
  meter(): void;
  outdent(): void;
  deleteLabel(): void;
  copyText(): void;
  copyLine(): void;
  restore(): void;
  deleteForever(): void;
}

/** El panel de detalles: los datos de la tarea, su línea de todo.txt con colores y sus acciones. */
function TaskDetails(props: {
  tarea: Tarea;
  hoy: string;
  isFromArchive: boolean;
  /** Si es una tarea de una nota: el nombre de la nota y su línea (contando desde 1). */
  fromANote: { name: string; linea: number } | null;
  canIndent: boolean;
  actions: DetailActions;
}) {
  const texts = useUiText().tasks;
  const { tarea, actions: acciones } = props;
  const daysUntilDue = tarea.due ? daysBetween(props.hoy, tarea.due) : null;
  const rows: [string, ReactNode, string?][] = [
    [texts.data.priority, tarea.priority ? <span className={`tareas-prioridad prioridad-${tarea.priority.toLowerCase()}`}>{tarea.priority}</span> : "—"],
    [texts.data.created, tarea.creationDate ?? "—"],
  ];
  if (tarea.due) rows.push([texts.data.due, <>{tarea.due}{daysUntilDue !== null && <small> · {texts.dueRelative(daysUntilDue)}</small>}</>]);
  rows.push([texts.data.projects, tarea.projects.map((nombre) => `+${nombre}`).join(" ") || "—", "etiqueta-proyecto"]);
  rows.push([texts.data.contexts, tarea.contexts.map((nombre) => `@${nombre}`).join(" ") || "—", "etiqueta-contexto"]);
  rows.push([texts.data.personas, tarea.personas.map((nombre) => `::${nombre}`).join(" ") || "—", "etiqueta-persona"]);
  if (tarea.notesInLine.length) rows.push([texts.data.notes, <ul className="tareas-notas-en-la-linea">{tarea.notesInLine.map((note, i) => <li key={i}>{note}</li>)}</ul>]);
  if (tarea.done) rows.push([texts.data.done, tarea.completionDate ?? "✓"]);
  if (props.fromANote) rows.push([texts.data.inTheNote, `${props.fromANote.name} · ${texts.lineaNumero(props.fromANote.linea)}`]);
  if (tarea.noteLink) rows.push([texts.data.linkedNote, tarea.noteLink]);
  if (tarea.recurrence) rows.push([texts.data.recurrence, tarea.recurrence]);
  if (tarea.umbral) rows.push([texts.data.visibleFrom, `${tarea.umbral}${thresholdDay(tarea) && thresholdDay(tarea) !== tarea.umbral ? ` · ${thresholdDay(tarea)}` : ""}`]);

  const boton = (text: string, onPress: () => void, kind = "", deshabilitado = false) => (
    <button type="button" className={`tareas-chip ${kind}`} disabled={deshabilitado} onClick={onPress}>{text}</button>
  );

  return (
    <div className="tareas-detalle">
      <h3 className={tarea.done ? "hecha" : ""}>{onlyText(tarea.linea) || bodyWithoutPrefixes(tarea.linea)}</h3>
      <dl className="tareas-datos">
        {rows.map(([nombre, valor, kind]) => (
          <div key={nombre}>
            <dt>{nombre}</dt>
            <dd className={kind}>{valor}</dd>
          </div>
        ))}
      </dl>
      <h4>{texts.rawLine}</h4>
      <pre className="tareas-linea-cruda">
        {lineParts(tarea.linea).map((part, i) =>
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
            {boton(tarea.done ? texts.reopen : texts.complete, acciones.complete, "principal")}
            {boton(texts.openNote, acciones.note)}
          </div>
        </>
      ) : props.isFromArchive ? (
        <div className="tareas-acciones">
          {boton(texts.restore, acciones.restore, "principal")}
          {tarea.noteLink && boton(texts.openNote, acciones.note)}
          {boton(texts.deleteForever, acciones.deleteForever, "peligroso")}
        </div>
      ) : (
        <>
          <div className="tareas-acciones">
            {boton(texts.edit, acciones.edit)}
            {boton(tarea.noteLink ? texts.openNote : texts.createNote, acciones.note)}
            {boton(tarea.done ? texts.reopen : texts.complete, acciones.complete, "principal")}
          </div>
          <div className="tareas-acciones">
            {boton(texts.reschedule, acciones.reschedule)}
            {boton(texts.priorityButton, acciones.priority)}
            {boton(texts.recurrenceButton, acciones.recurrence)}
            {boton(texts.thresholdButton, acciones.umbral)}
            {boton(texts.projectButton, () => acciones.label("proyecto"))}
            {boton(texts.contextButton, () => acciones.label("contexto"))}
            {boton(texts.personaButton, () => acciones.label("persona"))}
            {boton(texts.meter, acciones.meter, "", !props.canIndent)}
            {boton(texts.outdent, acciones.outdent, "", tarea.level === 0)}
            {boton(texts.delete, acciones.deleteLabel, "peligroso")}
          </div>
        </>
      )}
      <div className="tareas-acciones">
        {boton(texts.copyText, acciones.copyText)}
        {boton(texts.copyLine, acciones.copyLine)}
      </div>
    </div>
  );
}

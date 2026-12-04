// Pruebas automáticas de las tareas (el todo.txt de cada cámara, ver `src/tasks/`): leer y escribir
// líneas, completar con su familia y su recurrencia, sangrías, etiquetas, umbral, filtros, órdenes
// el lenguaje natural en inglés y español y las casillas de las notas. Se corren con `pnpm test`.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addFamily,
  toggleTag,
  toggleDone,
  deleteMany,
  changeValueInLine,
  matchesInOrder,
  completeMany,
  isFuture,
  isValidPersonaName,
  writeFile,
  parseFile,
  parseLine,
  newLine,
  familyLines,
  markDone,
  shiftIndent,
  fileNameForTask,
  setPriority,
  nextPriority,
  replaceFamily,
  splitDone,
  onlyText,
  markUndone,
} from "../../src/tasks/todoTxt.ts";
import { tagsWithCount, listRows, dueGroup, type ListFilters } from "../../src/tasks/listView.ts";
import { parseNaturalLanguage, looksLikeNaturalLanguage, rewriteAsTodoTxt } from "../../src/tasks/naturalLanguage.ts";
import { checkboxesInText, checkboxNoteName, tasksFromCheckboxes } from "../../src/tasks/noteTasks.ts";
import { queensChamberName } from "../../src/tasks/todoTxt.ts";

const HOY = "2026-05-11"; // Un lunes.
const NO_FILTERS: ListFilters = { project: null, context: null, persona: null, search: "", showDone: false, showFuture: false };

test("interpreta una línea con todo", () => {
  const tarea = parseLine("  (A) 2026-04-28 Llamar al dentista @teléfono +salud ::ana due:2026-05-08 rec:+1m t:-3d note:Tasks/dentista.md")!;
  assert.equal(tarea.level, 1);
  assert.equal(tarea.priority, "A");
  assert.equal(tarea.creationDate, "2026-04-28");
  assert.deepEqual(tarea.projects, ["salud"]);
  assert.deepEqual(tarea.contexts, ["teléfono"]);
  assert.deepEqual(tarea.personas, ["ana"]);
  assert.equal(tarea.due, "2026-05-08");
  assert.equal(tarea.recurrence, "+1m");
  assert.equal(tarea.umbral, "-3d");
  assert.equal(tarea.noteLink, "Tasks/dentista.md");
  assert.equal(onlyText(tarea.linea), "Llamar al dentista");
});

test("una persona dentro de comillas, una IPv6 o una fecha inválida no cuentan", () => {
  const tarea = parseLine('Revisar ::1 y std::path note:"habla con ::ana" ::_ed')!;
  assert.deepEqual(tarea.personas, ["_ed"]);
  assert.deepEqual(tarea.notesInLine, ["habla con ::ana"]);
  assert.equal(isValidPersonaName("ed"), false);
  assert.equal(isValidPersonaName("José"), true);
  assert.equal(parseLine("2026-02-30 Algo")!.creationDate, null);
});

test("leer y escribir el archivo conserva las sangrías y salta las líneas vacías", () => {
  const text = "Plan\n  Anuncio\n    Borrador\n\n  Demo\n";
  assert.equal(writeFile(parseFile(text)), "Plan\n  Anuncio\n    Borrador\n  Demo\n");
});

test("completar quita la prioridad y reabrir quita la x", () => {
  const done = markDone(parseLine("(B) 2026-05-01 Enviar informe +trabajo")!, HOY);
  assert.equal(done.linea, "x 2026-05-11 2026-05-01 Enviar informe +trabajo");
  assert.equal(markUndone(done).linea, "2026-05-01 Enviar informe +trabajo");
  assert.equal(markDone(parseLine("Algo")!, HOY).linea, "x 2026-05-11 2026-05-11 Algo");
});

test("completar un padre completa la familia y la recurrencia crea la vez siguiente", () => {
  const tasks = parseFile("2026-05-09 Pagar arriendo due:2026-05-15 rec:+1m\n  Transferir\nOtra\n");
  const { tasks: after, nextIndex: nextIndex } = toggleDone(tasks, 0, HOY);
  assert.equal(nextIndex, 2);
  assert.ok(after[0].done && after[1].done);
  assert.equal(after[2].linea, "2026-05-11 Pagar arriendo due:2026-06-15 rec:+1m");
  // Completar otra vez la de antes (reabrirla y cerrarla) no crea una segunda.
  const reopened = toggleDone(after, 0, HOY).tasks;
  assert.equal(toggleDone(reopened, 0, HOY).nextIndex, null);
  // Sin `+`, la siguiente cuenta desde hoy.
  const free = toggleDone(parseFile("Regar las plantas rec:1w\n"), 0, HOY).tasks;
  assert.match(free[1].linea, /due:2026-05-18/);
});

test("prioridad, etiquetas y valores", () => {
  const tarea = parseLine("2026-05-01 Comprar pan")!;
  assert.equal(setPriority(tarea, "A").linea, "(A) 2026-05-01 Comprar pan");
  assert.equal(setPriority(setPriority(tarea, "A"), null).linea, "2026-05-01 Comprar pan");
  assert.equal(setPriority(markDone(tarea, HOY), "C").linea, "x 2026-05-11 (C) 2026-05-01 Comprar pan");
  assert.deepEqual([null, "A", "B", "C"].map(nextPriority), ["A", "B", "C", null]);
  const withContext = toggleTag(tarea, "contexto", "almacen");
  assert.equal(withContext.linea, "2026-05-01 Comprar pan @almacen");
  assert.equal(toggleTag(withContext, "contexto", "almacen").linea, "2026-05-01 Comprar pan");
  assert.equal(changeValueInLine("Algo due:2026-01-01 x due:2026-02-02", "due", "2026-03-03"), "Algo due:2026-03-03 x");
  assert.equal(changeValueInLine('Algo due:2026-01-01 note:"due:mal"', "due", null), 'Algo note:"due:mal"');
});

test("sangrías, borrar y reemplazar familias", () => {
  const tasks = parseFile("A\nB\n  B1\nC\n");
  assert.equal(writeFile(shiftIndent(tasks, 1, 1)), "A\n  B\n    B1\nC\n");
  assert.equal(shiftIndent(tasks, 0, 1), tasks);
  assert.equal(writeFile(deleteMany(tasks, [1])), "A\nC\n");
  const lines = familyLines(tasks, 1);
  assert.deepEqual(lines, [{ level: 0, text: "B" }, { level: 1, text: "B1" }]);
  const replaced = replaceFamily(tasks, 1, [...lines, { level: 1, text: "B2" }], HOY);
  assert.equal(writeFile(replaced), "A\nB\n  B1\n  2026-05-11 B2\nC\n");
  assert.equal(writeFile(addFamily(tasks, [{ level: 0, text: "(A) Nueva" }, { level: 1, text: "Hija" }], HOY).tasks).split("\n").slice(4).join("\n"),
    "(A) 2026-05-11 Nueva\n  2026-05-11 Hija\n");
  assert.equal(newLine("2026-01-01 Ya fechada", HOY), "2026-01-01 Ya fechada");
});

test("completar y archivar varias", () => {
  const tasks = parseFile("A\n  A1\nB\nx 2026-05-01 2026-04-01 C\n");
  const completed = completeMany(tasks, [0], HOY);
  assert.equal(completed.filter((tarea) => tarea.done).length, 3);
  const { remaining: quedan, archived: archivadas } = splitDone(parseFile("x 2026-05-01 2026-04-01 Padre\n  Hija abierta\nOtra\n"));
  assert.equal(writeFile(quedan), "Hija abierta\nOtra\n");
  assert.equal(archivadas.length, 1);
});

test("umbral: fecha o relativo al vencimiento", () => {
  assert.equal(isFuture(parseLine("Algo t:2026-06-01")!, HOY), true);
  assert.equal(isFuture(parseLine("Algo due:2026-05-20 t:-3d")!, HOY), true);
  assert.equal(isFuture(parseLine("Algo due:2026-05-13 t:-3d")!, HOY), false);
  assert.equal(isFuture(parseLine("Algo t:raro")!, HOY), false);
});

test("filtros por familia, órdenes y grupos", () => {
  const tasks = parseFile([
    "(B) Padre +casa due:2026-05-20",
    "  Hija ::ana",
    "(A) Otra +trabajo due:2026-05-10",
    "x 2026-05-10 2026-05-01 Hecha +casa",
    "Futura t:2026-07-01",
  ].join("\n"));
  const indices = (filters: Partial<ListFilters>, sort: "prioridad" | "vence" | "archivo" | "proyecto" = "archivo") =>
    listRows(tasks, { ...NO_FILTERS, ...filters }, sort, HOY, true).map((row) => row.index);
  assert.deepEqual(indices({}), [0, 1, 2]);
  assert.deepEqual(indices({ project: "casa" }), [0, 1]);
  assert.deepEqual(indices({ persona: "ana" }), [0, 1]);
  assert.deepEqual(indices({ showDone: true, showFuture: true }), [0, 1, 2, 3, 4]);
  assert.deepEqual(indices({ search: "hja" }), []);
  assert.deepEqual(indices({ search: "pdr" }), [0, 1]);
  assert.deepEqual(indices({}, "prioridad"), [2, 0, 1]);
  assert.deepEqual(indices({}, "vence"), [2, 0, 1]);
  const byProject = listRows(tasks, NO_FILTERS, "proyecto", HOY, true);
  assert.deepEqual(byProject.map((row) => row.group && row.group.which), ["casa", "casa", "trabajo"]);
  assert.equal(dueGroup(tasks[2], HOY, true), "vencidas");
  assert.equal(dueGroup(tasks[0], HOY, true), "proxima_semana");
  assert.deepEqual(tagsWithCount(tasks, "proyecto"), [["casa", 1], ["trabajo", 1]]);
});

test("búsqueda con letras en orden", () => {
  assert.deepEqual(matchesInOrder("Comprar pan", "cpn"), [0, 3, 10]);
  assert.equal(matchesInOrder("Comprar pan", "x"), null);
});

test("nombre de la nota de una tarea", () => {
  assert.equal(fileNameForTask(parseLine("(A) Revisar el capítulo 3 +novela")!), "revisar-el-capitulo-3.md");
});

test("lenguaje natural en inglés, como Tuxedo", () => {
  assert.equal(rewriteAsTodoTxt("Buy milk tomorrow", HOY), "Buy milk due:2026-05-12");
  assert.equal(
    rewriteAsTodoTxt("Pay rent monthly on the first of the month, show the todo 3 days before the due date. It's part of project home and context bank", HOY),
    "Pay rent +home @bank due:2026-06-01 rec:+1m t:-3d",
  );
  assert.equal(rewriteAsTodoTxt("Call mom every week starting Friday for project family", HOY), "Call mom +family due:2026-05-15 rec:+1w");
  assert.equal(rewriteAsTodoTxt("Submit timesheet every other friday show 1 day before", HOY), "Submit timesheet due:2026-05-15 rec:+2w t:-1d");
  assert.equal(rewriteAsTodoTxt("Daily standup high priority", HOY), "(A) standup rec:+1d");
  assert.equal(rewriteAsTodoTxt("Annual review April 15 +work @office", HOY), "Annual review +work @office due:2027-04-15");
  assert.equal(looksLikeNaturalLanguage("Algo due:2026-01-01 mañana"), false);
});

test("lenguaje natural en español", () => {
  assert.equal(rewriteAsTodoTxt("Comprar pan mañana", HOY), "Comprar pan due:2026-05-12");
  assert.equal(rewriteAsTodoTxt("Llamar a mamá el viernes", HOY), "Llamar a mamá due:2026-05-15");
  assert.equal(rewriteAsTodoTxt("Pagar la luz cada mes el 20 de mayo, mostrar 3 días antes, proyecto casa", HOY), "Pagar la luz +casa due:2026-05-20 rec:+1m t:-3d");
  assert.equal(rewriteAsTodoTxt("Revisar correo todos los días prioridad alta", HOY), "(A) Revisar correo rec:+1d");
  assert.equal(rewriteAsTodoTxt("Entregar informe en 3 días contexto oficina", HOY), "Entregar informe @oficina due:2026-05-14");
  assert.equal(rewriteAsTodoTxt("Reunión cada lunes", HOY), "Reunión due:2026-05-18 rec:+1w");
  assert.equal(rewriteAsTodoTxt("Pagar la luz cada mes el 20, mostrar 3 días antes, proyecto casa", HOY), "Pagar la luz +casa due:2026-05-20 rec:+1m t:-3d");
  assert.equal(rewriteAsTodoTxt("Cobrar el 5", HOY), "Cobrar due:2026-06-05");
  assert.equal(parseNaturalLanguage("Escribir", HOY), null);
});

test("las casillas de las notas se vuelven tareas, con sus subtareas", () => {
  const cells = [
    ...checkboxesInText("/h/Novela/Cap.md", "# Cap\n- [ ] Revisar +novela due:2026-05-20\n    - [x] Sub\n```\n- [ ] código\n```\n- [ ] Otra\n"),
    ...checkboxesInText("/h/Novela/Ideas.md", "  - [ ] Sangrada al empezar\n"),
  ];
  const tasks = tasksFromCheckboxes(cells);
  assert.deepEqual(tasks.map(({ tarea }) => [tarea.level, tarea.done, tarea.linea]), [
    [0, false, "Revisar +novela due:2026-05-20"],
    [1, true, "Sub"],
    [0, false, "Otra"],
    [0, false, "Sangrada al empezar"],
  ]);
  assert.deepEqual(tasks[0].tarea.projects, ["novela"]);
  assert.equal(tasks[0].checkbox.numeroDeLinea, 1);
  assert.equal(checkboxNoteName(tasks[3].checkbox), "Ideas");
});

test("las tareas del hormiguero van en la cámara de la reina que ya exista", () => {
  assert.equal(queensChamberName(["Novela", "queen's chamber"]), "queen's chamber");
  assert.equal(queensChamberName(["Novela"]), "Queen's chamber");
});

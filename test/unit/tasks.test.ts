// Automated tests of tasks (each chamber's todo.txt, see `src/tasks/`): reading and writing lines,
// completing with family and recurrence, indents, tags, threshold, filters, sort orders, natural
// language in English and Spanish and the notes' checkboxes. Run with `pnpm test`.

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
import { DEFAULT_SETTINGS } from "../../src/settings.ts";
import { getTaskListScope, getTaskListScopeChanges } from "../../src/tasks/taskOptions.ts";

const TODAY = "2026-05-11"; // A Monday.
const NO_FILTERS: ListFilters = { project: null, context: null, persona: null, search: "", showDone: false, showFuture: false };

test("tasks start off for new installations", () => {
  assert.equal(getTaskListScope(DEFAULT_SETTINGS), "off");
});

test("turning tasks off hides either scope without changing its saved setting", () => {
  for (const forWholeAnthill of [false, true]) {
    const original = { tareas_desactivadas: false, tareas_para_todo_el_hormiguero: forWholeAnthill };
    const scope = forWholeAnthill ? "anthill" : "chamber";
    assert.equal(getTaskListScope(original), scope);
    const disabled = { ...original, ...getTaskListScopeChanges("off") };
    assert.equal(getTaskListScope(disabled), "off");
    assert.equal(disabled.tareas_para_todo_el_hormiguero, forWholeAnthill);
    assert.deepEqual({ ...disabled, ...getTaskListScopeChanges(scope) }, original);
  }
});

test("parses a line with everything", () => {
  const task = parseLine("  (A) 2026-04-28 Llamar al dentista @teléfono +salud ::ana due:2026-05-08 rec:+1m t:-3d note:Tasks/dentista.md")!;
  assert.equal(task.level, 1);
  assert.equal(task.priority, "A");
  assert.equal(task.creationDate, "2026-04-28");
  assert.deepEqual(task.projects, ["salud"]);
  assert.deepEqual(task.contexts, ["teléfono"]);
  assert.deepEqual(task.personas, ["ana"]);
  assert.equal(task.due, "2026-05-08");
  assert.equal(task.recurrence, "+1m");
  assert.equal(task.threshold, "-3d");
  assert.equal(task.noteLink, "Tasks/dentista.md");
  assert.equal(onlyText(task.line), "Llamar al dentista");
});

test("a persona inside quotes, an IPv6 address or an invalid date don't count", () => {
  const task = parseLine('Revisar ::1 y std::path note:"habla con ::ana" ::_ed')!;
  assert.deepEqual(task.personas, ["_ed"]);
  assert.deepEqual(task.notesInLine, ["habla con ::ana"]);
  assert.equal(isValidPersonaName("ed"), false);
  assert.equal(isValidPersonaName("José"), true);
  assert.equal(parseLine("2026-02-30 Algo")!.creationDate, null);
});

test("reading and writing the file keeps the indents and skips empty lines", () => {
  const text = "Plan\n  Anuncio\n    Borrador\n\n  Demo\n";
  assert.equal(writeFile(parseFile(text)), "Plan\n  Anuncio\n    Borrador\n  Demo\n");
});

test("completing removes the priority and reopening removes the x", () => {
  const done = markDone(parseLine("(B) 2026-05-01 Enviar informe +trabajo")!, TODAY);
  assert.equal(done.line, "x 2026-05-11 2026-05-01 Enviar informe +trabajo");
  assert.equal(markUndone(done).line, "2026-05-01 Enviar informe +trabajo");
  assert.equal(markDone(parseLine("Algo")!, TODAY).line, "x 2026-05-11 2026-05-11 Algo");
});

test("completing a parent completes the family and recurrence creates the next occurrence", () => {
  const tasks = parseFile("2026-05-09 Pagar arriendo due:2026-05-15 rec:+1m\n  Transferir\nOtra\n");
  const { tasks: after, nextIndex } = toggleDone(tasks, 0, TODAY);
  assert.equal(nextIndex, 2);
  assert.ok(after[0].done && after[1].done);
  assert.equal(after[2].line, "2026-05-11 Pagar arriendo due:2026-06-15 rec:+1m");
  // Completing the previous one again (reopening and closing it) doesn't create a second one.
  const reopened = toggleDone(after, 0, TODAY).tasks;
  assert.equal(toggleDone(reopened, 0, TODAY).nextIndex, null);
  // Without `+`, the next one counts from today.
  const free = toggleDone(parseFile("Regar las plantas rec:1w\n"), 0, TODAY).tasks;
  assert.match(free[1].line, /due:2026-05-18/);
});

test("priority, tags and values", () => {
  const task = parseLine("2026-05-01 Comprar pan")!;
  assert.equal(setPriority(task, "A").line, "(A) 2026-05-01 Comprar pan");
  assert.equal(setPriority(setPriority(task, "A"), null).line, "2026-05-01 Comprar pan");
  assert.equal(setPriority(markDone(task, TODAY), "C").line, "x 2026-05-11 (C) 2026-05-01 Comprar pan");
  assert.deepEqual([null, "A", "B", "C"].map(nextPriority), ["A", "B", "C", null]);
  const withContext = toggleTag(task, "contexto", "almacen");
  assert.equal(withContext.line, "2026-05-01 Comprar pan @almacen");
  assert.equal(toggleTag(withContext, "contexto", "almacen").line, "2026-05-01 Comprar pan");
  assert.equal(changeValueInLine("Algo due:2026-01-01 x due:2026-02-02", "due", "2026-03-03"), "Algo due:2026-03-03 x");
  assert.equal(changeValueInLine('Algo due:2026-01-01 note:"due:mal"', "due", null), 'Algo note:"due:mal"');
});

test("indents, deleting and replacing families", () => {
  const tasks = parseFile("A\nB\n  B1\nC\n");
  assert.equal(writeFile(shiftIndent(tasks, 1, 1)), "A\n  B\n    B1\nC\n");
  assert.equal(shiftIndent(tasks, 0, 1), tasks);
  assert.equal(writeFile(deleteMany(tasks, [1])), "A\nC\n");
  const lines = familyLines(tasks, 1);
  assert.deepEqual(lines, [{ level: 0, text: "B" }, { level: 1, text: "B1" }]);
  const replaced = replaceFamily(tasks, 1, [...lines, { level: 1, text: "B2" }], TODAY);
  assert.equal(writeFile(replaced), "A\nB\n  B1\n  2026-05-11 B2\nC\n");
  assert.equal(writeFile(addFamily(tasks, [{ level: 0, text: "(A) Nueva" }, { level: 1, text: "Hija" }], TODAY).tasks).split("\n").slice(4).join("\n"),
    "(A) 2026-05-11 Nueva\n  2026-05-11 Hija\n");
  assert.equal(newLine("2026-01-01 Ya fechada", TODAY), "2026-01-01 Ya fechada");
});

test("completing and archiving several", () => {
  const tasks = parseFile("A\n  A1\nB\nx 2026-05-01 2026-04-01 C\n");
  const completed = completeMany(tasks, [0], TODAY);
  assert.equal(completed.filter((task) => task.done).length, 3);
  const { remaining, archived } = splitDone(parseFile("x 2026-05-01 2026-04-01 Padre\n  Hija abierta\nOtra\n"));
  assert.equal(writeFile(remaining), "Hija abierta\nOtra\n");
  assert.equal(archived.length, 1);
});

test("threshold: a date or relative to the due date", () => {
  assert.equal(isFuture(parseLine("Algo t:2026-06-01")!, TODAY), true);
  assert.equal(isFuture(parseLine("Algo due:2026-05-20 t:-3d")!, TODAY), true);
  assert.equal(isFuture(parseLine("Algo due:2026-05-13 t:-3d")!, TODAY), false);
  assert.equal(isFuture(parseLine("Algo t:raro")!, TODAY), false);
});

test("filters by family, sort orders and groups", () => {
  const tasks = parseFile([
    "(B) Padre +casa due:2026-05-20",
    "  Hija ::ana",
    "(A) Otra +trabajo due:2026-05-10",
    "x 2026-05-10 2026-05-01 Hecha +casa",
    "Futura t:2026-07-01",
  ].join("\n"));
  const indices = (filters: Partial<ListFilters>, sort: "prioridad" | "vence" | "archivo" | "proyecto" = "archivo") =>
    listRows(tasks, { ...NO_FILTERS, ...filters }, sort, TODAY, true).map((row) => row.index);
  assert.deepEqual(indices({}), [0, 1, 2]);
  assert.deepEqual(indices({ project: "casa" }), [0, 1]);
  assert.deepEqual(indices({ persona: "ana" }), [0, 1]);
  assert.deepEqual(indices({ showDone: true, showFuture: true }), [0, 1, 2, 3, 4]);
  assert.deepEqual(indices({ search: "hja" }), []);
  assert.deepEqual(indices({ search: "pdr" }), [0, 1]);
  assert.deepEqual(indices({}, "prioridad"), [2, 0, 1]);
  assert.deepEqual(indices({}, "vence"), [2, 0, 1]);
  const byProject = listRows(tasks, NO_FILTERS, "proyecto", TODAY, true);
  assert.deepEqual(byProject.map((row) => row.group && row.group.which), ["casa", "casa", "trabajo"]);
  assert.equal(dueGroup(tasks[2], TODAY, true), "vencidas");
  assert.equal(dueGroup(tasks[0], TODAY, true), "proxima_semana");
  assert.deepEqual(tagsWithCount(tasks, "proyecto"), [["casa", 1], ["trabajo", 1]]);
});

test("search with letters in order", () => {
  assert.deepEqual(matchesInOrder("Comprar pan", "cpn"), [0, 3, 10]);
  assert.equal(matchesInOrder("Comprar pan", "x"), null);
});

test("a task's note name", () => {
  assert.equal(fileNameForTask(parseLine("(A) Revisar el capítulo 3 +novela")!), "revisar-el-capitulo-3.md");
});

test("natural language in English, like Tuxedo", () => {
  assert.equal(rewriteAsTodoTxt("Buy milk tomorrow", TODAY), "Buy milk due:2026-05-12");
  assert.equal(
    rewriteAsTodoTxt("Pay rent monthly on the first of the month, show the todo 3 days before the due date. It's part of project home and context bank", TODAY),
    "Pay rent +home @bank due:2026-06-01 rec:+1m t:-3d",
  );
  assert.equal(rewriteAsTodoTxt("Call mom every week starting Friday for project family", TODAY), "Call mom +family due:2026-05-15 rec:+1w");
  assert.equal(rewriteAsTodoTxt("Submit timesheet every other friday show 1 day before", TODAY), "Submit timesheet due:2026-05-15 rec:+2w t:-1d");
  assert.equal(rewriteAsTodoTxt("Daily standup high priority", TODAY), "(A) standup rec:+1d");
  assert.equal(rewriteAsTodoTxt("Annual review April 15 +work @office", TODAY), "Annual review +work @office due:2027-04-15");
  assert.equal(looksLikeNaturalLanguage("Algo due:2026-01-01 mañana"), false);
});

test("natural language in Spanish", () => {
  assert.equal(rewriteAsTodoTxt("Comprar pan mañana", TODAY), "Comprar pan due:2026-05-12");
  assert.equal(rewriteAsTodoTxt("Llamar a mamá el viernes", TODAY), "Llamar a mamá due:2026-05-15");
  assert.equal(rewriteAsTodoTxt("Pagar la luz cada mes el 20 de mayo, mostrar 3 días antes, proyecto casa", TODAY), "Pagar la luz +casa due:2026-05-20 rec:+1m t:-3d");
  assert.equal(rewriteAsTodoTxt("Revisar correo todos los días prioridad alta", TODAY), "(A) Revisar correo rec:+1d");
  assert.equal(rewriteAsTodoTxt("Entregar informe en 3 días contexto oficina", TODAY), "Entregar informe @oficina due:2026-05-14");
  assert.equal(rewriteAsTodoTxt("Reunión cada lunes", TODAY), "Reunión due:2026-05-18 rec:+1w");
  assert.equal(rewriteAsTodoTxt("Pagar la luz cada mes el 20, mostrar 3 días antes, proyecto casa", TODAY), "Pagar la luz +casa due:2026-05-20 rec:+1m t:-3d");
  assert.equal(rewriteAsTodoTxt("Cobrar el 5", TODAY), "Cobrar due:2026-06-05");
  assert.equal(parseNaturalLanguage("Escribir", TODAY), null);
});

test("notes' checkboxes become tasks, with their subtasks", () => {
  const cells = [
    ...checkboxesInText("/h/Novela/Cap.md", "# Cap\n- [ ] Revisar +novela due:2026-05-20\n    - [x] Sub\n```\n- [ ] código\n```\n- [ ] Otra\n"),
    ...checkboxesInText("/h/Novela/Ideas.md", "  - [ ] Sangrada al empezar\n"),
  ];
  const tasks = tasksFromCheckboxes(cells);
  assert.deepEqual(tasks.map(({ task }) => [task.level, task.done, task.line]), [
    [0, false, "Revisar +novela due:2026-05-20"],
    [1, true, "Sub"],
    [0, false, "Otra"],
    [0, false, "Sangrada al empezar"],
  ]);
  assert.deepEqual(tasks[0].task.projects, ["novela"]);
  assert.equal(tasks[0].checkbox.lineNumber, 1);
  assert.equal(checkboxNoteName(tasks[3].checkbox), "Ideas");
});

test("the anthill's tasks go in the existing queen's chamber", () => {
  assert.equal(queensChamberName(["Novela", "queen's chamber"]), "queen's chamber");
  assert.equal(queensChamberName(["Novela"]), "Queen's chamber");
});

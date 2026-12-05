// Las tareas escritas en las notas con casillas de Markdown (`- [ ] Llamar a Ana +editorial
// due:2026-12-10`), que la lista de tareas puede sumar a las de `todo.txt` (opción
// `tareas_de_las_notas`). Rust las busca (`find_checkboxes_in_notes`, en
// `src-tauri/src/note_checkboxes.rs`) y aquí se vuelven tareas: el texto de la casilla se lee
// como una línea de todo.txt (así sus `+proyecto`, `@contexto`, `due:`… cuentan para filtros y
// orden), está hecha si la casilla está marcada, y las casillas anidadas son subtareas de la de
// arriba. Desde la lista solo se marcan o desmarcan (en la nota misma); lo demás se cambia en la nota.

import { invoke } from "@tauri-apps/api/core";
import { parseLine, type Task } from "./todoTxt.ts";

/** Una casilla de una nota, como la manda Rust (`NoteCheckbox`). `numeroDeLinea` cuenta desde 0. */
export interface NoteCheckbox {
  path: string;
  lineNumber: number;
  /** La línea entera, para comprobar al marcarla que la nota no cambió. */
  line: string;
  indent: number;
  done: boolean;
  text: string;
}

/** Una tarea sacada de una nota: la tarea (para mostrarla con las demás) y su casilla. */
export interface NoteTask {
  task: Task;
  checkbox: NoteCheckbox;
}

/** Las casillas de las notas de `carpeta` (y sus subcarpetas, salvo con `soloNotasSueltas`). */
export const findCheckboxesInNotes = (folder: string, onlyLooseNotes: boolean) =>
  invoke<NoteCheckbox[]>("find_checkboxes_in_notes", { folder: folder, onlyLooseNotes: onlyLooseNotes });

/** Marca o desmarca una casilla en su nota (falla con `checkbox-changed` si la línea ya no es la misma). */
export const toggleCheckboxInNote = (checkbox: NoteCheckbox, done: boolean) =>
  invoke<void>("toggle_checkbox_in_note", { path: checkbox.path, lineNumber: checkbox.lineNumber, expectedLine: checkbox.line, done: done });

/** Si un error es el de una casilla que cambió en la nota desde que se leyó. */
export const isCheckboxChangedError = (error: unknown) => String(error).includes("checkbox-changed");

/**
 * Las casillas como tareas, en el orden en que vienen (nota por nota). El nivel de cada una sale
 * de su sangría comparada con las de arriba en la misma nota: la primera de cada nota queda en el
 * nivel 0, así nunca parece subtarea de otra nota (ni de `todo.txt`).
 */
export function tasksFromCheckboxes(cells: NoteCheckbox[]): NoteTask[] {
  const result: NoteTask[] = [];
  let previousPath: string | null = null;
  // Sangrías de las casillas abiertas arriba (la última es la del padre más cercano).
  let indentsAbove: number[] = [];
  for (const checkbox of cells) {
    if (checkbox.path !== previousPath) {
      indentsAbove = [];
      previousPath = checkbox.path;
    }
    while (indentsAbove.length && indentsAbove[indentsAbove.length - 1] >= checkbox.indent) indentsAbove.pop();
    const level = indentsAbove.length;
    indentsAbove.push(checkbox.indent);
    const read = parseLine(checkbox.text) ?? parseLine("—")!;
    result.push({ checkbox, task: { ...read, done: checkbox.done || read.done, level } });
  }
  return result;
}

/** El nombre de la nota de una casilla, sin la carpeta ni `.md` (para mostrarlo junto a la tarea). */
export function checkboxNoteName(checkbox: NoteCheckbox): string {
  const name = checkbox.path.split(/[\\/]/).pop() ?? checkbox.path;
  return name.replace(/\.(md|markdown)$/i, "");
}

/**
 * Busca las casillas en un texto de Markdown (lo mismo que hace Rust, para la página de prueba,
 * que guarda las notas en memoria): fuera de los bloques de código.
 */
export function checkboxesInText(path: string, text: string): NoteCheckbox[] {
  const cells: NoteCheckbox[] = [];
  let inCode = false;
  text.split(/\r?\n/).forEach((line, lineNumber) => {
    if (/^\s*(```|~~~)/.test(line)) {
      inCode = !inCode;
      return;
    }
    const coincidencia = inCode ? null : /^([ \t]*)(?:[-*+]|\d+[.)]) \[([ xX])\] (.*\S)\s*$/.exec(line);
    if (coincidencia) {
      cells.push({ path: path, lineNumber: lineNumber, line: line, indent: coincidencia[1].replace(/\t/g, "    ").length, done: coincidencia[2] !== " ", text: coincidencia[3].trim() });
    }
  });
  return cells;
}

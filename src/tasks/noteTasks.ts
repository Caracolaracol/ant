// Tasks written in notes with Markdown checkboxes (`- [ ] Call Ana +publisher due:2026-12-10`),
// which the task list can add to those in `todo.txt` (option `tareas_de_las_notas`). Rust finds
// them (`find_checkboxes_in_notes`, in `src-tauri/src/note_checkboxes.rs`) and here they become
// tasks: the checkbox's text is read as a todo.txt line (so its `+project`, `@context`, `due:`…
// count for filters and sorting), it's done if the checkbox is checked, and nested checkboxes are
// subtasks of the one above. From the list they're only checked or unchecked (in the note
// itself); everything else is changed in the note.

import { invoke } from "@tauri-apps/api/core";
import { parseLine, type Task } from "./todoTxt.ts";

/** A note's checkbox, as Rust sends it (`NoteCheckbox`). `lineNumber` counts from 0. */
export interface NoteCheckbox {
  path: string;
  lineNumber: number;
  /** The whole line, to check when toggling it that the note didn't change. */
  line: string;
  indent: number;
  done: boolean;
  text: string;
}

/** A task taken from a note: the task (to show it with the others) and its checkbox. */
export interface NoteTask {
  task: Task;
  checkbox: NoteCheckbox;
}

/** The checkboxes of the notes in `folder` (and its subfolders, except with `onlyLooseNotes`). */
export const findCheckboxesInNotes = (folder: string, onlyLooseNotes: boolean) =>
  invoke<NoteCheckbox[]>("find_checkboxes_in_notes", { folder: folder, onlyLooseNotes: onlyLooseNotes });

/** Checks or unchecks a checkbox in its note (fails with `checkbox-changed` if the line isn't the same any more). */
export const toggleCheckboxInNote = (checkbox: NoteCheckbox, done: boolean) =>
  invoke<void>("toggle_checkbox_in_note", { path: checkbox.path, lineNumber: checkbox.lineNumber, expectedLine: checkbox.line, done: done });

/** Whether an error is that of a checkbox that changed in the note since it was read. */
export const isCheckboxChangedError = (error: unknown) => String(error).includes("checkbox-changed");

/**
 * The checkboxes as tasks, in the order they come (note by note). Each one's level comes from its
 * indent compared with those above in the same note: the first of each note stays at level 0, so
 * it never looks like a subtask of another note (or of `todo.txt`).
 */
export function tasksFromCheckboxes(cells: NoteCheckbox[]): NoteTask[] {
  const result: NoteTask[] = [];
  let previousPath: string | null = null;
  // Indents of the open checkboxes above (the last is the nearest parent's).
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

/** The note name of a checkbox, without the folder or `.md` (to show it next to the task). */
export function checkboxNoteName(checkbox: NoteCheckbox): string {
  const name = checkbox.path.split(/[\\/]/).pop() ?? checkbox.path;
  return name.replace(/\.(md|markdown)$/i, "");
}

/**
 * Finds the checkboxes in a Markdown text (the same as Rust does, for the test page, which keeps
 * the notes in memory): outside code blocks.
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

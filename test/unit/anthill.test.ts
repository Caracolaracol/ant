// Automated tests of the anthill and its chambers, the folder tree, diary mode and colors. Run
// with `pnpm test`.

import { exampleAnthill } from "../../src/anthill/exampleAnthill.ts";
import { parseFile } from "../../src/tasks/todoTxt.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { chambersWithoutHidden, changeHiddenFolder } from "../../src/anthill/anthillData.ts";
import {
  findEntryByPath,
  folderContaining,
  foldersContaining,
  isInside,
  isInChamber,
  markAsLeftToRight,
  type TreeEntry,
} from "../../src/folderTree.ts";
import {
  findDiaryFolder,
  dayKey,
  dailyNoteDay,
  daysWithNoteInDiaryFolder,
  daysWithNote,
  anthillDiaryFolderName,
  diaryFolderPath,
} from "../../src/diary.ts";
import {
  ENTRANCE_CHAMBER,
  changesWhenRenamingChamber,
  changesToChooseAnthill,
  openChamberFolder,
  isEntrance,
  openChamberExists,
  chamberDisplayName,
  chamberPath,
} from "../../src/anthill/anthill.ts";
import {
  dataToSave,
  dataToUse,
  dataLeftInSettings,
  chamberDiaryMode,
  fullPathInChamber,
  relativePathInChamber,
  isDataEmpty,
  type ChamberData,
} from "../../src/anthill/chamberData.ts";
import { DEFAULT_SETTINGS, type CompileOptions } from "../../src/settings.ts";
import {
  DEFAULT_COLORS,
  THEMES,
  wheelColorOf,
  readableColor,
  contrastBetween,
  backgroundGradient,
  isLightColor,
  wheelHex,
  paletteForBackground,
} from "../../src/colors.ts";

const note = (path: string): TreeEntry => ({ name: path.split("/").pop()!, path: path, isFolder: false, children: [] });
const folder = (path: string, children: TreeEntry[]): TreeEntry => ({ name: path.split("/").pop()!, path: path, isFolder: true, children: children });

test("knows whether a path is inside a folder (without confusing prefixes)", () => {
  assert.ok(isInside("/n/Libro/a.md", "/n"));
  assert.ok(isInside("/n", "/n/"));
  assert.ok(isInside("C:\\n\\a.md", "C:\\n"));
  assert.ok(!isInside("/novela/a.md", "/n"));
});

test("lists the folders containing a note, from the deepest to the highest", () => {
  assert.deepEqual(foldersContaining("/n/Libro/Parte 1/a.md", "/n"), ["/n/Libro/Parte 1", "/n/Libro"]);
  assert.deepEqual(foldersContaining("/n/a.md", "/n"), []);
});

test("finds entries in the tree at any depth", () => {
  const tree = [folder("/n/Libro", [folder("/n/Libro/Parte", [note("/n/Libro/Parte/a.md")])]), note("/n/b.md")];
  assert.equal(findEntryByPath(tree, "/n/Libro/Parte/a.md")?.name, "a.md");
  assert.equal(findEntryByPath(tree, "/n/b.md")?.name, "b.md");
  assert.equal(findEntryByPath(tree, "/n/c.md"), undefined);
});

test("marks paths as left-to-right text", () => {
  assert.equal(markAsLeftToRight("/a"), "\u200e/a\u200e");
});

test("diary mode: day keys, the Daily folder and the days with a note", () => {
  assert.equal(dayKey(new Date(2026, 0, 5)), "2026-01-05");
  assert.equal(diaryFolderPath("/n/"), "/n/Daily");
  assert.equal(diaryFolderPath("C:\\n"), "C:\\n\\Daily");
  const tree = [folder("/n/daily", [note("/n/daily/2026-11-20.md"), note("/n/daily/ideas.md")]), note("/n/a.md")];
  assert.equal(findDiaryFolder(tree)?.path, "/n/daily");
  assert.deepEqual([...daysWithNote(tree)], ["2026-11-20"]);
  assert.equal(dailyNoteDay("/n/Daily/2026-11-20.md"), "2026-11-20");
  assert.equal(dailyNoteDay("/n/a.md"), null);
  assert.equal(dailyNoteDay(null), null);
});

test("a chamber's path uses the anthill's separator", () => {
  assert.equal(chamberPath("/Users/yo/Hormiguero", "Novela"), "/Users/yo/Hormiguero/Novela");
  assert.equal(chamberPath("/Users/yo/Hormiguero/", "Novela"), "/Users/yo/Hormiguero/Novela");
  assert.equal(chamberPath("C:\\Hormiguero", "Novela"), "C:\\Hormiguero\\Novela");
});

test("the open chamber: assumed fine while the chambers are read, and missing if it's gone", () => {
  const withChamber = { ...DEFAULT_SETTINGS, hormiguero: "/h", camara_abierta: "Novela" };
  assert.equal(openChamberFolder(withChamber, null), "/h/Novela");
  assert.equal(openChamberFolder(withChamber, ["Novela", "Trabajo"]), "/h/Novela");
  assert.equal(openChamberFolder(withChamber, ["Trabajo"]), null, "its folder was deleted or renamed");
  assert.ok(!openChamberExists({ ...withChamber, camara_abierta: null }, ["Novela"]));
  assert.equal(openChamberFolder({ ...withChamber, hormiguero: null }, null), null);
});

test("renaming a chamber updates that chamber's references, not a neighbor's", () => {
  const options = { titulo: "Prueba" } as CompileOptions;
  const settings = {
    ...DEFAULT_SETTINGS,
    hormiguero: "/h",
    camara_abierta: "Novela",
    ultima_nota_abierta: "/h/Novela/parte/a.md",
    fijados: ["/h/Novela/parte/a.md#Inicio", "/h/Novela", "/h/Novelas/a.md"],
    iconos_de_fijados: { "/h/Novela/parte/a.md#Inicio": "book" },
    opciones_de_compilacion_por_carpeta: { "/h/Novela": options },
  };
  assert.deepEqual(changesWhenRenamingChamber(settings, "Novela", "Libro"), {
    camara_abierta: "Libro",
    ultima_nota_abierta: "/h/Libro/parte/a.md",
    fijados: ["/h/Libro/parte/a.md#Inicio", "/h/Libro", "/h/Novelas/a.md"],
    iconos_de_fijados: { "/h/Libro/parte/a.md#Inicio": "book" },
    opciones_de_compilacion_por_carpeta: { "/h/Libro": options },
  });
  const otherChanges = changesWhenRenamingChamber({ ...settings, hormiguero: "C:\\h", ultima_nota_abierta: "C:\\h\\Libro\\a.md" }, "Libro", "Otro");
  assert.equal(otherChanges.camara_abierta, "Novela");
  assert.equal(otherChanges.ultima_nota_abierta, "C:\\h\\Otro\\a.md");
});

test("the «Entrance» is the anthill's root and only the loose notes are its own", () => {
  assert.equal(chamberPath("/h/", ENTRANCE_CHAMBER), "/h");
  assert.ok(isEntrance(ENTRANCE_CHAMBER) && !isEntrance("Novela") && !isEntrance(null));
  assert.equal(chamberDisplayName(ENTRANCE_CHAMBER, "Entrada"), "Entrada");
  assert.equal(chamberDisplayName("Novela", "Entrada"), "Novela");
  const inEntrance = { ...DEFAULT_SETTINGS, hormiguero: "/h", camara_abierta: ENTRANCE_CHAMBER };
  assert.equal(openChamberFolder(inEntrance, [ENTRANCE_CHAMBER, "Novela"]), "/h");
  assert.equal(openChamberFolder(inEntrance, ["Novela"]), null, "without loose notes, the Entrance disappears");
  assert.ok(isInChamber("/h/suelta.md", "/h", true));
  assert.ok(!isInChamber("/h/Novela/a.md", "/h", true), "what's in subfolders belongs to other chambers");
  assert.ok(isInChamber("/h/Novela/Libro/a.md", "/h/Novela", false));
  assert.ok(!isInChamber("/h/suelta.md", "/h/Novela", false));
  assert.equal(folderContaining("/h/Novela/a.md"), "/h/Novela");
  assert.equal(folderContaining("C:\\h\\a.md"), "C:\\h");
});

test("chamber data in .ant/ uses relative paths with /", () => {
  assert.equal(relativePathInChamber("/h/Novela/Libro I/01.md", "/h/Novela/"), "Libro I/01.md");
  assert.equal(relativePathInChamber("/h/Novela", "/h/Novela"), ".");
  assert.equal(relativePathInChamber("C:\\h\\Novela\\Libro\\a.md", "C:\\h\\Novela"), "Libro/a.md");
  assert.equal(fullPathInChamber("Libro/a.md", "C:\\h\\Novela"), "C:\\h\\Novela\\Libro\\a.md");
  assert.equal(fullPathInChamber(".", "/h/Novela/"), "/h/Novela");

  const options = { orden: ["/h/Novela/Libro/b.md", "/h/Novela/Libro/a.md"], excluidas: ["/h/Novela/Libro/a.md"], titulo: "La colonia" } as CompileOptions;
  const dataInApp: ChamberData = {
    fijados: ["/h/Novela/Libro", "/h/Novela/Libro/a.md#Parte 1/2"],
    iconos_de_fijados: { "/h/Novela/Libro": "book" },
    opciones_de_compilacion_por_carpeta: { "/h/Novela/Libro": options },
  };
  const dataInFile = dataToSave(dataInApp, "/h/Novela");
  assert.deepEqual(dataInFile.fijados, ["Libro", "Libro/a.md#Parte 1/2"], "a chapter's heading isn't touched");
  assert.deepEqual(dataInFile.iconos_de_fijados, { Libro: "book" });
  assert.deepEqual(dataInFile.opciones_de_compilacion_por_carpeta.Libro.orden, ["Libro/b.md", "Libro/a.md"]);
  assert.deepEqual(dataToUse(dataInFile, "/h/Novela"), dataInApp, "round trip");
  // On another computer, the same file works with another anthill path.
  assert.deepEqual(dataToUse(dataInFile, "/otro/Novela").fijados, ["/otro/Novela/Libro", "/otro/Novela/Libro/a.md#Parte 1/2"]);
});

test("diary mode belongs to each chamber, and one that never chose uses the settings'", () => {
  const empty: ChamberData = { fijados: [], iconos_de_fijados: {}, opciones_de_compilacion_por_carpeta: {} };
  assert.equal(chamberDiaryMode(empty, { modo_diario: true }), true);
  assert.equal(chamberDiaryMode({ ...empty, modo_diario: false }, { modo_diario: true }), false);
  assert.equal(chamberDiaryMode({ ...empty, modo_diario: true }, { modo_diario: false }), true);
  // It's saved in the chamber's file and comes back the same.
  assert.equal(dataToSave({ ...empty, modo_diario: false }, "/h/Novela").modo_diario, false);
  assert.equal(dataToUse({ ...empty, modo_diario: true }, "/h/Novela").modo_diario, true);
  assert.equal("modo_diario" in dataToSave(empty, "/h/Novela"), false, "without choosing, nothing is written");
});

test("what a chamber had in the settings moves to its file, and the others' stays", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    fijados: ["/h/Novela/a.md", "/h/Trabajo/b.md", "/h/suelta.md#Idea"],
    iconos_de_fijados: { "/h/Novela/a.md": "book", "/h/Trabajo/b.md": "code" },
    opciones_de_compilacion_por_carpeta: { "/h/Novela": { orden: [], excluidas: [] } as unknown as CompileOptions },
  };
  const ofNovel = dataLeftInSettings(settings, "/h/Novela", false);
  assert.deepEqual(ofNovel.chamberData.fijados, ["/h/Novela/a.md"]);
  assert.deepEqual(Object.keys(ofNovel.chamberData.opciones_de_compilacion_por_carpeta), ["/h/Novela"]);
  assert.deepEqual(ofNovel.settingsWithoutThatData.fijados, ["/h/Trabajo/b.md", "/h/suelta.md#Idea"]);
  assert.deepEqual(ofNovel.settingsWithoutThatData.iconos_de_fijados, { "/h/Trabajo/b.md": "code" });
  assert.deepEqual(ofNovel.settingsWithoutThatData.opciones_de_compilacion_por_carpeta, {});
  const ofEntrance = dataLeftInSettings(settings, "/h", true);
  assert.deepEqual(ofEntrance.chamberData.fijados, ["/h/suelta.md#Idea"], "in the Entrance, only what's loose at the root");
  assert.ok(isDataEmpty(dataLeftInSettings(settings, "/h/Personal", false).chamberData));
});

test("the default theme is «Ant», the first one", () => {
  assert.equal(THEMES[0].id, "hormiga");
  assert.equal(DEFAULT_COLORS.acento, "#e5ea15");
});

test("changing anthills asks to choose the chamber again", () => {
  assert.deepEqual(changesToChooseAnthill("/otro"), { hormiguero: "/otro", camara_abierta: null });
});

test("tells light and dark colors apart", () => {
  assert.ok(isLightColor("#f6f3ec"));
  assert.ok(!isLightColor("#1d1d20"));
  assert.ok(!isLightColor("no es un color"));
});

test("diary for the whole anthill: its folder at the root and its days with a note", () => {
  assert.equal(anthillDiaryFolderName(["Novela", "daily", "Trabajo"]), "daily", "ignoring case");
  assert.equal(anthillDiaryFolderName(["Novela"]), null, "doesn't exist yet");
  const entries = [
    { name: "2026-11-03.md", path: "/h/Daily/2026-11-03.md", isFolder: false, children: [] },
    { name: "ideas.md", path: "/h/Daily/ideas.md", isFolder: false, children: [] },
    { name: "2026-11-04.md", path: "/h/Daily/2026-11-04.md", isFolder: true, children: [] },
  ];
  assert.deepEqual([...daysWithNoteInDiaryFolder(entries)], ["2026-11-03"]);
});

test("the color wheel: from the point to the color and back", () => {
  assert.equal(wheelHex({ matiz: 0, saturacion: 1, luz: 0.5 }), "#ff0000");
  assert.equal(wheelHex({ matiz: 120, saturacion: 0, luz: 0.5 }), "#ffffff", "the center is white");
  assert.equal(wheelHex({ matiz: 240, saturacion: 1, luz: 0 }), "#000000");
  assert.equal(wheelHex({ matiz: 240, saturacion: 1, luz: 1 }), "#ffffff");
  for (const color of ["#1d1d20", "#5a1e3c", "#f6f3ec", "#3366cc"]) {
    assert.equal(wheelHex(wheelColorOf(color)), color, `round trip of ${color}`);
  }
  assert.equal(backgroundGradient({ colores: [{ matiz: 0, saturacion: 1, luz: 0.5 }, { matiz: 240, saturacion: 1, luz: 0.5 }], direccion: 90 }), "linear-gradient(90deg, #ff0000, #0000ff)");
});

test("a custom background's palette reads over all its colors", () => {
  const backgrounds = [
    { colores: [{ matiz: 330, saturacion: 0.7, luz: 0.25 }], direccion: 0 }, // dark wine
    { colores: [{ matiz: 330, saturacion: 0.25, luz: 0.55 }], direccion: 0 }, // light pink
    { colores: [{ matiz: 60, saturacion: 1, luz: 0.5 }], direccion: 0 }, // pure yellow, like Ant's accent
    { colores: [{ matiz: 200, saturacion: 0.8, luz: 0.2 }, { matiz: 280, saturacion: 0.6, luz: 0.35 }], direccion: 135 },
  ];
  for (const background of backgrounds) {
    const palette = paletteForBackground(background, {});
    const colors = background.colores.map(wheelHex);
    const worst = (color: string) => Math.min(...colors.map((backgroundColor) => contrastBetween(color, backgroundColor)));
    // Up to 7:1 (WCAG AAA); on a mid tone neither white nor black reaches it, and the best one counts.
    const bestPossible = Math.max(worst("#ffffff"), worst("#000000"));
    assert.ok(worst(palette.texto) >= Math.min(7, bestPossible) - 0.01, `text over ${colors}`);
    assert.ok(worst(palette.tenue) >= 3, `dim over ${colors}`);
    assert.ok(worst(palette.acento) >= 3, `accent over ${colors}`);
    assert.ok(worst(palette.codigo) >= 3, `code over ${colors}`);
  }
  // An accent that already reads isn't touched.
  assert.equal(paletteForBackground(backgrounds[0], {}).acento, DEFAULT_COLORS.acento);
  assert.equal(readableColor("#ffffff", ["#000000"], 7), "#ffffff");
});

test("hidden folders aren't offered as chambers, except the open one", () => {
  const chambers = [".", "Adjuntos", "Novela", "Plantillas"];
  assert.deepEqual(chambersWithoutHidden(chambers, ["Adjuntos", "Plantillas"], "Novela"), [".", "Novela"]);
  // The open one still shows even if hidden (another computer may have hidden it).
  assert.deepEqual(chambersWithoutHidden(chambers, ["Adjuntos", "Novela"], "Novela"), [".", "Novela", "Plantillas"]);
  assert.deepEqual(changeHiddenFolder(["Adjuntos"], "Plantillas", true), ["Adjuntos", "Plantillas"]);
  assert.deepEqual(changeHiddenFolder(["Adjuntos", "Plantillas"], "Plantillas", true), ["Adjuntos", "Plantillas"], "without repeats");
  assert.deepEqual(changeHiddenFolder(["Adjuntos", "Plantillas"], "Adjuntos", false), ["Plantillas"]);
});

test("the example anthill: each pin points to something that exists and the todo.txt parses", () => {
  for (const language of ["en", "es"] as const) {
    const example = exampleAnthill(language, "2026-12-04");
    const paths = example.files.map((file) => file.path);
    assert.equal(new Set(paths).size, paths.length, "without repeated paths");
    for (const { chamberName, data } of example.chambersData) {
      assert.ok(data.fijados.length > 0);
      for (const key of data.fijados) {
        assert.ok(data.iconos_de_fijados[key], `icon of ${key}`);
        const [pathInChamber, chapterTitle] = key.split("#");
        const fullPath = `${chamberName}/${pathInChamber}`;
        const file = example.files.find((possible) => possible.path === fullPath);
        const isFolder = paths.some((path) => path.startsWith(fullPath + "/"));
        assert.ok(file || isFolder, `${language}: the pin ${fullPath} exists`);
        if (chapterTitle) assert.ok(file?.text.includes(`# ${chapterTitle}\n`), `${language}: the chapter ${chapterTitle} exists`);
      }
    }
    assert.ok(paths.some((path) => path.endsWith("/Daily/2026-12-04.md")), "today's daily note");
    const chamberWithTasks = example.chambersData.find(({ data }) => data.modo_tareas)!;
    const todo = example.files.find((file) => file.path === `${chamberWithTasks.chamberName}/Tasks/todo.txt`)!;
    const tasks = parseFile(todo.text);
    assert.equal(tasks.length, 7);
    assert.equal(tasks.filter((task) => task.level > 0).length, 2, "two subtasks");
    assert.equal(tasks.filter((task) => task.done).length, 1);
  }
});

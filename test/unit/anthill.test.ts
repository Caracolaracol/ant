// Pruebas automáticas del hormiguero y sus cámaras, el árbol de carpetas, el modo diario y los colores. Se
// corren con `pnpm test`.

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
  esColorClaro,
  wheelHex,
  paletteForBackground,
} from "../../src/colors.ts";

const note = (ruta: string): TreeEntry => ({ nombre: ruta.split("/").pop()!, ruta, esCarpeta: false, hijos: [] });
const folder = (ruta: string, children: TreeEntry[]): TreeEntry => ({ nombre: ruta.split("/").pop()!, ruta, esCarpeta: true, hijos: children });

test("sabe si una ruta está dentro de una carpeta (sin confundir prefijos)", () => {
  assert.ok(isInside("/n/Libro/a.md", "/n"));
  assert.ok(isInside("/n", "/n/"));
  assert.ok(isInside("C:\\n\\a.md", "C:\\n"));
  assert.ok(!isInside("/novela/a.md", "/n"));
});

test("lista las carpetas que contienen una nota, de la más honda a la más alta", () => {
  assert.deepEqual(foldersContaining("/n/Libro/Parte 1/a.md", "/n"), ["/n/Libro/Parte 1", "/n/Libro"]);
  assert.deepEqual(foldersContaining("/n/a.md", "/n"), []);
});

test("busca entradas en el árbol a cualquier profundidad", () => {
  const tree = [folder("/n/Libro", [folder("/n/Libro/Parte", [note("/n/Libro/Parte/a.md")])]), note("/n/b.md")];
  assert.equal(findEntryByPath(tree, "/n/Libro/Parte/a.md")?.nombre, "a.md");
  assert.equal(findEntryByPath(tree, "/n/b.md")?.nombre, "b.md");
  assert.equal(findEntryByPath(tree, "/n/c.md"), undefined);
});

test("marca las rutas como texto de izquierda a derecha", () => {
  assert.equal(markAsLeftToRight("/a"), "\u200e/a\u200e");
});

test("modo diario: claves de días, la carpeta Daily y los días con nota", () => {
  assert.equal(dayKey(new Date(2026, 0, 5)), "2026-01-05");
  assert.equal(diaryFolderPath("/n/"), "/n/Daily");
  assert.equal(diaryFolderPath("C:\\n"), "C:\\n\\Daily");
  const tree = [folder("/n/daily", [note("/n/daily/2026-11-20.md"), note("/n/daily/ideas.md")]), note("/n/a.md")];
  assert.equal(findDiaryFolder(tree)?.ruta, "/n/daily");
  assert.deepEqual([...daysWithNote(tree)], ["2026-11-20"]);
  assert.equal(dailyNoteDay("/n/Daily/2026-11-20.md"), "2026-11-20");
  assert.equal(dailyNoteDay("/n/a.md"), null);
  assert.equal(dailyNoteDay(null), null);
});

test("la ruta de una cámara usa el separador del hormiguero", () => {
  assert.equal(chamberPath("/Users/yo/Hormiguero", "Novela"), "/Users/yo/Hormiguero/Novela");
  assert.equal(chamberPath("/Users/yo/Hormiguero/", "Novela"), "/Users/yo/Hormiguero/Novela");
  assert.equal(chamberPath("C:\\Hormiguero", "Novela"), "C:\\Hormiguero\\Novela");
});

test("la cámara abierta: se da por buena mientras se leen las cámaras, y falta si ya no está", () => {
  const withChamber = { ...DEFAULT_SETTINGS, hormiguero: "/h", camara_abierta: "Novela" };
  assert.equal(openChamberFolder(withChamber, null), "/h/Novela");
  assert.equal(openChamberFolder(withChamber, ["Novela", "Trabajo"]), "/h/Novela");
  assert.equal(openChamberFolder(withChamber, ["Trabajo"]), null, "se borró o renombró su carpeta");
  assert.ok(!openChamberExists({ ...withChamber, camara_abierta: null }, ["Novela"]));
  assert.equal(openChamberFolder({ ...withChamber, hormiguero: null }, null), null);
});

test("renombrar una cámara actualiza las referencias de esa cámara, no las de una vecina", () => {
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

test("la «Entrada» es la raíz del hormiguero y solo son suyas las notas sueltas", () => {
  assert.equal(chamberPath("/h/", ENTRANCE_CHAMBER), "/h");
  assert.ok(isEntrance(ENTRANCE_CHAMBER) && !isEntrance("Novela") && !isEntrance(null));
  assert.equal(chamberDisplayName(ENTRANCE_CHAMBER, "Entrada"), "Entrada");
  assert.equal(chamberDisplayName("Novela", "Entrada"), "Novela");
  const inEntrance = { ...DEFAULT_SETTINGS, hormiguero: "/h", camara_abierta: ENTRANCE_CHAMBER };
  assert.equal(openChamberFolder(inEntrance, [ENTRANCE_CHAMBER, "Novela"]), "/h");
  assert.equal(openChamberFolder(inEntrance, ["Novela"]), null, "sin notas sueltas, la Entrada desaparece");
  assert.ok(isInChamber("/h/suelta.md", "/h", true));
  assert.ok(!isInChamber("/h/Novela/a.md", "/h", true), "lo de las subcarpetas es de otras cámaras");
  assert.ok(isInChamber("/h/Novela/Libro/a.md", "/h/Novela", false));
  assert.ok(!isInChamber("/h/suelta.md", "/h/Novela", false));
  assert.equal(folderContaining("/h/Novela/a.md"), "/h/Novela");
  assert.equal(folderContaining("C:\\h\\a.md"), "C:\\h");
});

test("los datos de la cámara en .ant/ usan rutas relativas con /", () => {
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
  assert.deepEqual(dataInFile.fijados, ["Libro", "Libro/a.md#Parte 1/2"], "el título de un capítulo no se toca");
  assert.deepEqual(dataInFile.iconos_de_fijados, { Libro: "book" });
  assert.deepEqual(dataInFile.opciones_de_compilacion_por_carpeta.Libro.orden, ["Libro/b.md", "Libro/a.md"]);
  assert.deepEqual(dataToUse(dataInFile, "/h/Novela"), dataInApp, "ida y vuelta");
  // En otro computador, el mismo archivo sirve con otra ruta del hormiguero.
  assert.deepEqual(dataToUse(dataInFile, "/otro/Novela").fijados, ["/otro/Novela/Libro", "/otro/Novela/Libro/a.md#Parte 1/2"]);
});

test("el modo diario es de cada cámara, y la que nunca lo eligió usa el de los ajustes", () => {
  const empty: ChamberData = { fijados: [], iconos_de_fijados: {}, opciones_de_compilacion_por_carpeta: {} };
  assert.equal(chamberDiaryMode(empty, { modo_diario: true }), true);
  assert.equal(chamberDiaryMode({ ...empty, modo_diario: false }, { modo_diario: true }), false);
  assert.equal(chamberDiaryMode({ ...empty, modo_diario: true }, { modo_diario: false }), true);
  // Se guarda en el archivo de la cámara y vuelve igual.
  assert.equal(dataToSave({ ...empty, modo_diario: false }, "/h/Novela").modo_diario, false);
  assert.equal(dataToUse({ ...empty, modo_diario: true }, "/h/Novela").modo_diario, true);
  assert.equal("modo_diario" in dataToSave(empty, "/h/Novela"), false, "sin elegir, no se escribe");
});

test("lo que una cámara tenía en los ajustes pasa a su archivo, y lo de las otras se queda", () => {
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
  assert.deepEqual(ofEntrance.chamberData.fijados, ["/h/suelta.md#Idea"], "en la Entrada, solo lo suelto en la raíz");
  assert.ok(isDataEmpty(dataLeftInSettings(settings, "/h/Personal", false).chamberData));
});

test("el tema por defecto es «Ant», el primero", () => {
  assert.equal(THEMES[0].id, "hormiga");
  assert.equal(DEFAULT_COLORS.acento, "#e5ea15");
});

test("cambiar de hormiguero pide elegir otra vez la cámara", () => {
  assert.deepEqual(changesToChooseAnthill("/otro"), { hormiguero: "/otro", camara_abierta: null });
});

test("distingue colores claros y oscuros", () => {
  assert.ok(esColorClaro("#f6f3ec"));
  assert.ok(!esColorClaro("#1d1d20"));
  assert.ok(!esColorClaro("no es un color"));
});

test("diario para todo el hormiguero: su carpeta en la raíz y sus días con nota", () => {
  assert.equal(anthillDiaryFolderName(["Novela", "daily", "Trabajo"]), "daily", "sin importar mayúsculas");
  assert.equal(anthillDiaryFolderName(["Novela"]), null, "todavía no existe");
  const entries = [
    { nombre: "2026-11-03.md", ruta: "/h/Daily/2026-11-03.md", esCarpeta: false, hijos: [] },
    { nombre: "ideas.md", ruta: "/h/Daily/ideas.md", esCarpeta: false, hijos: [] },
    { nombre: "2026-11-04.md", ruta: "/h/Daily/2026-11-04.md", esCarpeta: true, hijos: [] },
  ];
  assert.deepEqual([...daysWithNoteInDiaryFolder(entries)], ["2026-11-03"]);
});

test("la rueda de colores: del punto al color y de vuelta", () => {
  assert.equal(wheelHex({ matiz: 0, saturacion: 1, luz: 0.5 }), "#ff0000");
  assert.equal(wheelHex({ matiz: 120, saturacion: 0, luz: 0.5 }), "#ffffff", "el centro es blanco");
  assert.equal(wheelHex({ matiz: 240, saturacion: 1, luz: 0 }), "#000000");
  assert.equal(wheelHex({ matiz: 240, saturacion: 1, luz: 1 }), "#ffffff");
  for (const color of ["#1d1d20", "#5a1e3c", "#f6f3ec", "#3366cc"]) {
    assert.equal(wheelHex(wheelColorOf(color)), color, `ida y vuelta de ${color}`);
  }
  assert.equal(backgroundGradient({ colores: [{ matiz: 0, saturacion: 1, luz: 0.5 }, { matiz: 240, saturacion: 1, luz: 0.5 }], direccion: 90 }), "linear-gradient(90deg, #ff0000, #0000ff)");
});

test("la paleta de un fondo propio se lee sobre todos sus colores", () => {
  const backgrounds = [
    { colores: [{ matiz: 330, saturacion: 0.7, luz: 0.25 }], direccion: 0 }, // vino oscuro
    { colores: [{ matiz: 330, saturacion: 0.25, luz: 0.55 }], direccion: 0 }, // rosado claro
    { colores: [{ matiz: 60, saturacion: 1, luz: 0.5 }], direccion: 0 }, // amarillo puro, como el acento de Ant
    { colores: [{ matiz: 200, saturacion: 0.8, luz: 0.2 }, { matiz: 280, saturacion: 0.6, luz: 0.35 }], direccion: 135 },
  ];
  for (const background of backgrounds) {
    const palette = paletteForBackground(background, {});
    const colors = background.colores.map(wheelHex);
    const worst = (color: string) => Math.min(...colors.map((backgroundColor) => contrastBetween(color, backgroundColor)));
    // Hasta 7:1 (WCAG AAA); sobre un tono medio ni el blanco ni el negro llegan, y vale el mejor.
    const bestPossible = Math.max(worst("#ffffff"), worst("#000000"));
    assert.ok(worst(palette.texto) >= Math.min(7, bestPossible) - 0.01, `texto sobre ${colors}`);
    assert.ok(worst(palette.tenue) >= 3, `tenue sobre ${colors}`);
    assert.ok(worst(palette.acento) >= 3, `acento sobre ${colors}`);
    assert.ok(worst(palette.codigo) >= 3, `código sobre ${colors}`);
  }
  // El acento que ya se lee no se toca.
  assert.equal(paletteForBackground(backgrounds[0], {}).acento, DEFAULT_COLORS.acento);
  assert.equal(readableColor("#ffffff", ["#000000"], 7), "#ffffff");
});

test("las carpetas ocultas no se ofrecen como cámaras, salvo la abierta", () => {
  const chambers = [".", "Adjuntos", "Novela", "Plantillas"];
  assert.deepEqual(chambersWithoutHidden(chambers, ["Adjuntos", "Plantillas"], "Novela"), [".", "Novela"]);
  // La abierta se sigue viendo aunque esté oculta (otro computador pudo ocultarla).
  assert.deepEqual(chambersWithoutHidden(chambers, ["Adjuntos", "Novela"], "Novela"), [".", "Novela", "Plantillas"]);
  assert.deepEqual(changeHiddenFolder(["Adjuntos"], "Plantillas", true), ["Adjuntos", "Plantillas"]);
  assert.deepEqual(changeHiddenFolder(["Adjuntos", "Plantillas"], "Plantillas", true), ["Adjuntos", "Plantillas"], "sin repetir");
  assert.deepEqual(changeHiddenFolder(["Adjuntos", "Plantillas"], "Adjuntos", false), ["Plantillas"]);
});

test("el hormiguero de ejemplo: cada fijado apunta a algo que existe y el todo.txt se lee", () => {
  for (const language of ["en", "es"] as const) {
    const example = exampleAnthill(language, "2026-12-04");
    const paths = example.files.map((file) => file.ruta);
    assert.equal(new Set(paths).size, paths.length, "sin rutas repetidas");
    for (const { chamberName: nombreDeLaCamara, data: datos } of example.chambersData) {
      assert.ok(datos.fijados.length > 0);
      for (const clave of datos.fijados) {
        assert.ok(datos.iconos_de_fijados[clave], `icono de ${clave}`);
        const [pathInChamber, chapterTitle] = clave.split("#");
        const fullPath = `${nombreDeLaCamara}/${pathInChamber}`;
        const file = example.files.find((possible) => possible.ruta === fullPath);
        const isFolder = paths.some((ruta) => ruta.startsWith(fullPath + "/"));
        assert.ok(file || isFolder, `${language}: el fijado ${fullPath} existe`);
        if (chapterTitle) assert.ok(file?.text.includes(`# ${chapterTitle}\n`), `${language}: el capítulo ${chapterTitle} existe`);
      }
    }
    assert.ok(paths.some((ruta) => ruta.endsWith("/Daily/2026-12-04.md")), "nota del día de hoy");
    const chamberWithTasks = example.chambersData.find(({ data: datos }) => datos.modo_tareas)!;
    const todo = example.files.find((file) => file.ruta === `${chamberWithTasks.chamberName}/Tasks/todo.txt`)!;
    const tasks = parseFile(todo.text);
    assert.equal(tasks.length, 7);
    assert.equal(tasks.filter((tarea) => tarea.level > 0).length, 2, "dos subtareas");
    assert.equal(tasks.filter((tarea) => tarea.done).length, 1);
  }
});

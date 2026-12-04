// Pruebas automáticas de las tareas (el todo.txt de cada cámara, ver `src/tareas/`): leer y escribir
// líneas, completar con su familia y su recurrencia, sangrías, etiquetas, umbral, filtros, órdenes
// el lenguaje natural en inglés y español y las casillas de las notas. Se corren con `pnpm test`.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  agregarFamilia,
  alternarEtiqueta,
  alternarHecha,
  borrarVarias,
  cambiarValorEnLaLinea,
  coincideEnOrden,
  completarVarias,
  esDelFuturo,
  esNombreDePersonaValido,
  escribirArchivo,
  interpretarArchivo,
  interpretarLinea,
  lineaNueva,
  lineasDeLaFamilia,
  marcarHecha,
  moverSangria,
  nombreDeArchivoParaLaTarea,
  ponerPrioridad,
  prioridadSiguiente,
  reemplazarFamilia,
  separarLasHechas,
  soloElTexto,
  desmarcarHecha,
} from "../../src/tareas/todoTxt.ts";
import { etiquetasConCuenta, filasDeLaLista, grupoDeVencimiento, type FiltrosDeLaLista } from "../../src/tareas/vistaDeLaLista.ts";
import { interpretarLenguajeNatural, pareceLenguajeNatural, reescribirComoTodoTxt } from "../../src/tareas/lenguajeNatural.ts";
import { casillasDelTexto, nombreDeLaNotaDeLaCasilla, tareasDeLasCasillas } from "../../src/tareas/tareasDeLasNotas.ts";
import { nombreDeLaCamaraDeLaReina } from "../../src/tareas/todoTxt.ts";

const HOY = "2026-05-11"; // Un lunes.
const SIN_FILTROS: FiltrosDeLaLista = { proyecto: null, contexto: null, persona: null, busqueda: "", mostrarHechas: false, mostrarFuturas: false };

test("interpreta una línea con todo", () => {
  const tarea = interpretarLinea("  (A) 2026-04-28 Llamar al dentista @teléfono +salud ::ana due:2026-05-08 rec:+1m t:-3d note:Tasks/dentista.md")!;
  assert.equal(tarea.nivel, 1);
  assert.equal(tarea.prioridad, "A");
  assert.equal(tarea.fechaDeCreacion, "2026-04-28");
  assert.deepEqual(tarea.proyectos, ["salud"]);
  assert.deepEqual(tarea.contextos, ["teléfono"]);
  assert.deepEqual(tarea.personas, ["ana"]);
  assert.equal(tarea.vence, "2026-05-08");
  assert.equal(tarea.recurrencia, "+1m");
  assert.equal(tarea.umbral, "-3d");
  assert.equal(tarea.enlaceANota, "Tasks/dentista.md");
  assert.equal(soloElTexto(tarea.linea), "Llamar al dentista");
});

test("una persona dentro de comillas, una IPv6 o una fecha inválida no cuentan", () => {
  const tarea = interpretarLinea('Revisar ::1 y std::path note:"habla con ::ana" ::_ed')!;
  assert.deepEqual(tarea.personas, ["_ed"]);
  assert.deepEqual(tarea.notasEnLaLinea, ["habla con ::ana"]);
  assert.equal(esNombreDePersonaValido("ed"), false);
  assert.equal(esNombreDePersonaValido("José"), true);
  assert.equal(interpretarLinea("2026-02-30 Algo")!.fechaDeCreacion, null);
});

test("leer y escribir el archivo conserva las sangrías y salta las líneas vacías", () => {
  const texto = "Plan\n  Anuncio\n    Borrador\n\n  Demo\n";
  assert.equal(escribirArchivo(interpretarArchivo(texto)), "Plan\n  Anuncio\n    Borrador\n  Demo\n");
});

test("completar quita la prioridad y reabrir quita la x", () => {
  const hecha = marcarHecha(interpretarLinea("(B) 2026-05-01 Enviar informe +trabajo")!, HOY);
  assert.equal(hecha.linea, "x 2026-05-11 2026-05-01 Enviar informe +trabajo");
  assert.equal(desmarcarHecha(hecha).linea, "2026-05-01 Enviar informe +trabajo");
  assert.equal(marcarHecha(interpretarLinea("Algo")!, HOY).linea, "x 2026-05-11 2026-05-11 Algo");
});

test("completar un padre completa la familia y la recurrencia crea la vez siguiente", () => {
  const tareas = interpretarArchivo("2026-05-09 Pagar arriendo due:2026-05-15 rec:+1m\n  Transferir\nOtra\n");
  const { tareas: despues, indiceDeLaSiguiente } = alternarHecha(tareas, 0, HOY);
  assert.equal(indiceDeLaSiguiente, 2);
  assert.ok(despues[0].hecha && despues[1].hecha);
  assert.equal(despues[2].linea, "2026-05-11 Pagar arriendo due:2026-06-15 rec:+1m");
  // Completar otra vez la de antes (reabrirla y cerrarla) no crea una segunda.
  const reabierta = alternarHecha(despues, 0, HOY).tareas;
  assert.equal(alternarHecha(reabierta, 0, HOY).indiceDeLaSiguiente, null);
  // Sin `+`, la siguiente cuenta desde hoy.
  const libre = alternarHecha(interpretarArchivo("Regar las plantas rec:1w\n"), 0, HOY).tareas;
  assert.match(libre[1].linea, /due:2026-05-18/);
});

test("prioridad, etiquetas y valores", () => {
  const tarea = interpretarLinea("2026-05-01 Comprar pan")!;
  assert.equal(ponerPrioridad(tarea, "A").linea, "(A) 2026-05-01 Comprar pan");
  assert.equal(ponerPrioridad(ponerPrioridad(tarea, "A"), null).linea, "2026-05-01 Comprar pan");
  assert.equal(ponerPrioridad(marcarHecha(tarea, HOY), "C").linea, "x 2026-05-11 (C) 2026-05-01 Comprar pan");
  assert.deepEqual([null, "A", "B", "C"].map(prioridadSiguiente), ["A", "B", "C", null]);
  const conContexto = alternarEtiqueta(tarea, "contexto", "almacen");
  assert.equal(conContexto.linea, "2026-05-01 Comprar pan @almacen");
  assert.equal(alternarEtiqueta(conContexto, "contexto", "almacen").linea, "2026-05-01 Comprar pan");
  assert.equal(cambiarValorEnLaLinea("Algo due:2026-01-01 x due:2026-02-02", "due", "2026-03-03"), "Algo due:2026-03-03 x");
  assert.equal(cambiarValorEnLaLinea('Algo due:2026-01-01 note:"due:mal"', "due", null), 'Algo note:"due:mal"');
});

test("sangrías, borrar y reemplazar familias", () => {
  const tareas = interpretarArchivo("A\nB\n  B1\nC\n");
  assert.equal(escribirArchivo(moverSangria(tareas, 1, 1)), "A\n  B\n    B1\nC\n");
  assert.equal(moverSangria(tareas, 0, 1), tareas);
  assert.equal(escribirArchivo(borrarVarias(tareas, [1])), "A\nC\n");
  const lineas = lineasDeLaFamilia(tareas, 1);
  assert.deepEqual(lineas, [{ nivel: 0, texto: "B" }, { nivel: 1, texto: "B1" }]);
  const reemplazadas = reemplazarFamilia(tareas, 1, [...lineas, { nivel: 1, texto: "B2" }], HOY);
  assert.equal(escribirArchivo(reemplazadas), "A\nB\n  B1\n  2026-05-11 B2\nC\n");
  assert.equal(escribirArchivo(agregarFamilia(tareas, [{ nivel: 0, texto: "(A) Nueva" }, { nivel: 1, texto: "Hija" }], HOY).tareas).split("\n").slice(4).join("\n"),
    "(A) 2026-05-11 Nueva\n  2026-05-11 Hija\n");
  assert.equal(lineaNueva("2026-01-01 Ya fechada", HOY), "2026-01-01 Ya fechada");
});

test("completar y archivar varias", () => {
  const tareas = interpretarArchivo("A\n  A1\nB\nx 2026-05-01 2026-04-01 C\n");
  const completadas = completarVarias(tareas, [0], HOY);
  assert.equal(completadas.filter((tarea) => tarea.hecha).length, 3);
  const { quedan, archivadas } = separarLasHechas(interpretarArchivo("x 2026-05-01 2026-04-01 Padre\n  Hija abierta\nOtra\n"));
  assert.equal(escribirArchivo(quedan), "Hija abierta\nOtra\n");
  assert.equal(archivadas.length, 1);
});

test("umbral: fecha o relativo al vencimiento", () => {
  assert.equal(esDelFuturo(interpretarLinea("Algo t:2026-06-01")!, HOY), true);
  assert.equal(esDelFuturo(interpretarLinea("Algo due:2026-05-20 t:-3d")!, HOY), true);
  assert.equal(esDelFuturo(interpretarLinea("Algo due:2026-05-13 t:-3d")!, HOY), false);
  assert.equal(esDelFuturo(interpretarLinea("Algo t:raro")!, HOY), false);
});

test("filtros por familia, órdenes y grupos", () => {
  const tareas = interpretarArchivo([
    "(B) Padre +casa due:2026-05-20",
    "  Hija ::ana",
    "(A) Otra +trabajo due:2026-05-10",
    "x 2026-05-10 2026-05-01 Hecha +casa",
    "Futura t:2026-07-01",
  ].join("\n"));
  const indices = (filtros: Partial<FiltrosDeLaLista>, orden: "prioridad" | "vence" | "archivo" | "proyecto" = "archivo") =>
    filasDeLaLista(tareas, { ...SIN_FILTROS, ...filtros }, orden, HOY, true).map((fila) => fila.indice);
  assert.deepEqual(indices({}), [0, 1, 2]);
  assert.deepEqual(indices({ proyecto: "casa" }), [0, 1]);
  assert.deepEqual(indices({ persona: "ana" }), [0, 1]);
  assert.deepEqual(indices({ mostrarHechas: true, mostrarFuturas: true }), [0, 1, 2, 3, 4]);
  assert.deepEqual(indices({ busqueda: "hja" }), []);
  assert.deepEqual(indices({ busqueda: "pdr" }), [0, 1]);
  assert.deepEqual(indices({}, "prioridad"), [2, 0, 1]);
  assert.deepEqual(indices({}, "vence"), [2, 0, 1]);
  const porProyecto = filasDeLaLista(tareas, SIN_FILTROS, "proyecto", HOY, true);
  assert.deepEqual(porProyecto.map((fila) => fila.grupo && fila.grupo.cual), ["casa", "casa", "trabajo"]);
  assert.equal(grupoDeVencimiento(tareas[2], HOY, true), "vencidas");
  assert.equal(grupoDeVencimiento(tareas[0], HOY, true), "proxima_semana");
  assert.deepEqual(etiquetasConCuenta(tareas, "proyecto"), [["casa", 1], ["trabajo", 1]]);
});

test("búsqueda con letras en orden", () => {
  assert.deepEqual(coincideEnOrden("Comprar pan", "cpn"), [0, 3, 10]);
  assert.equal(coincideEnOrden("Comprar pan", "x"), null);
});

test("nombre de la nota de una tarea", () => {
  assert.equal(nombreDeArchivoParaLaTarea(interpretarLinea("(A) Revisar el capítulo 3 +novela")!), "revisar-el-capitulo-3.md");
});

test("lenguaje natural en inglés, como Tuxedo", () => {
  assert.equal(reescribirComoTodoTxt("Buy milk tomorrow", HOY), "Buy milk due:2026-05-12");
  assert.equal(
    reescribirComoTodoTxt("Pay rent monthly on the first of the month, show the todo 3 days before the due date. It's part of project home and context bank", HOY),
    "Pay rent +home @bank due:2026-06-01 rec:+1m t:-3d",
  );
  assert.equal(reescribirComoTodoTxt("Call mom every week starting Friday for project family", HOY), "Call mom +family due:2026-05-15 rec:+1w");
  assert.equal(reescribirComoTodoTxt("Submit timesheet every other friday show 1 day before", HOY), "Submit timesheet due:2026-05-15 rec:+2w t:-1d");
  assert.equal(reescribirComoTodoTxt("Daily standup high priority", HOY), "(A) standup rec:+1d");
  assert.equal(reescribirComoTodoTxt("Annual review April 15 +work @office", HOY), "Annual review +work @office due:2027-04-15");
  assert.equal(pareceLenguajeNatural("Algo due:2026-01-01 mañana"), false);
});

test("lenguaje natural en español", () => {
  assert.equal(reescribirComoTodoTxt("Comprar pan mañana", HOY), "Comprar pan due:2026-05-12");
  assert.equal(reescribirComoTodoTxt("Llamar a mamá el viernes", HOY), "Llamar a mamá due:2026-05-15");
  assert.equal(reescribirComoTodoTxt("Pagar la luz cada mes el 20 de mayo, mostrar 3 días antes, proyecto casa", HOY), "Pagar la luz +casa due:2026-05-20 rec:+1m t:-3d");
  assert.equal(reescribirComoTodoTxt("Revisar correo todos los días prioridad alta", HOY), "(A) Revisar correo rec:+1d");
  assert.equal(reescribirComoTodoTxt("Entregar informe en 3 días contexto oficina", HOY), "Entregar informe @oficina due:2026-05-14");
  assert.equal(reescribirComoTodoTxt("Reunión cada lunes", HOY), "Reunión due:2026-05-18 rec:+1w");
  assert.equal(reescribirComoTodoTxt("Pagar la luz cada mes el 20, mostrar 3 días antes, proyecto casa", HOY), "Pagar la luz +casa due:2026-05-20 rec:+1m t:-3d");
  assert.equal(reescribirComoTodoTxt("Cobrar el 5", HOY), "Cobrar due:2026-06-05");
  assert.equal(interpretarLenguajeNatural("Escribir", HOY), null);
});

test("las casillas de las notas se vuelven tareas, con sus subtareas", () => {
  const casillas = [
    ...casillasDelTexto("/h/Novela/Cap.md", "# Cap\n- [ ] Revisar +novela due:2026-05-20\n    - [x] Sub\n```\n- [ ] código\n```\n- [ ] Otra\n"),
    ...casillasDelTexto("/h/Novela/Ideas.md", "  - [ ] Sangrada al empezar\n"),
  ];
  const tareas = tareasDeLasCasillas(casillas);
  assert.deepEqual(tareas.map(({ tarea }) => [tarea.nivel, tarea.hecha, tarea.linea]), [
    [0, false, "Revisar +novela due:2026-05-20"],
    [1, true, "Sub"],
    [0, false, "Otra"],
    [0, false, "Sangrada al empezar"],
  ]);
  assert.deepEqual(tareas[0].tarea.proyectos, ["novela"]);
  assert.equal(tareas[0].casilla.numeroDeLinea, 1);
  assert.equal(nombreDeLaNotaDeLaCasilla(tareas[3].casilla), "Ideas");
});

test("las tareas del hormiguero van en la cámara de la reina que ya exista", () => {
  assert.equal(nombreDeLaCamaraDeLaReina(["Novela", "queen's chamber"]), "queen's chamber");
  assert.equal(nombreDeLaCamaraDeLaReina(["Novela"]), "Queen's chamber");
});

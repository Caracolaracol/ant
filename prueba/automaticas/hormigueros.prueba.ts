// Pruebas automáticas del hormiguero y sus cámaras, el árbol de carpetas, el modo diario y los colores. Se
// corren con `pnpm test`.

import { hormigueroDeEjemplo } from "../../src/hormigueros/hormigueroDeEjemplo.ts";
import { interpretarArchivo } from "../../src/tareas/todoTxt.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { camarasSinLasIgnoradas, cambiarCarpetaIgnorada } from "../../src/hormigueros/datosDelHormiguero.ts";
import {
  buscarEntradaPorRuta,
  carpetaQueContieneA,
  carpetasQueContienenA,
  estaDentroDe,
  estaEnLaCamara,
  marcarComoTextoDeIzquierdaADerecha,
  type EntradaDelArbol,
} from "../../src/arbolDeCarpetas.ts";
import {
  buscarCarpetaDelDiario,
  claveDelDia,
  diaDeLaNotaDiaria,
  diasConNotaEnLaCarpetaDelDiario,
  diasQueTienenNota,
  nombreDeLaCarpetaDelDiarioEnElHormiguero,
  rutaDeLaCarpetaDelDiario,
} from "../../src/diario.ts";
import {
  CAMARA_DE_ENTRADA,
  cambiosAlRenombrarCamara,
  cambiosParaElegirHormiguero,
  carpetaDeLaCamaraAbierta,
  esLaEntrada,
  laCamaraAbiertaExiste,
  nombreVisibleDeLaCamara,
  rutaDeLaCamara,
} from "../../src/hormigueros/hormigueros.ts";
import {
  datosParaGuardar,
  datosParaUsar,
  datosQueQuedabanEnLosAjustes,
  modoDiarioDeLaCamara,
  rutaCompletaEnLaCamara,
  rutaRelativaALaCamara,
  sonDatosVacios,
  type DatosDeLaCamara,
} from "../../src/hormigueros/datosDeLaCamara.ts";
import { AJUSTES_POR_DEFECTO, type OpcionesDeCompilacion } from "../../src/ajustes.ts";
import {
  COLORES_POR_DEFECTO,
  TEMAS,
  colorDeLaRuedaDe,
  colorQueSeLee,
  contrasteEntre,
  degradadoDelFondo,
  esColorClaro,
  hexadecimalDeLaRueda,
  paletaParaElFondo,
} from "../../src/colores.ts";

const nota = (ruta: string): EntradaDelArbol => ({ nombre: ruta.split("/").pop()!, ruta, esCarpeta: false, hijos: [] });
const carpeta = (ruta: string, hijos: EntradaDelArbol[]): EntradaDelArbol => ({ nombre: ruta.split("/").pop()!, ruta, esCarpeta: true, hijos });

test("sabe si una ruta está dentro de una carpeta (sin confundir prefijos)", () => {
  assert.ok(estaDentroDe("/n/Libro/a.md", "/n"));
  assert.ok(estaDentroDe("/n", "/n/"));
  assert.ok(estaDentroDe("C:\\n\\a.md", "C:\\n"));
  assert.ok(!estaDentroDe("/novela/a.md", "/n"));
});

test("lista las carpetas que contienen una nota, de la más honda a la más alta", () => {
  assert.deepEqual(carpetasQueContienenA("/n/Libro/Parte 1/a.md", "/n"), ["/n/Libro/Parte 1", "/n/Libro"]);
  assert.deepEqual(carpetasQueContienenA("/n/a.md", "/n"), []);
});

test("busca entradas en el árbol a cualquier profundidad", () => {
  const arbol = [carpeta("/n/Libro", [carpeta("/n/Libro/Parte", [nota("/n/Libro/Parte/a.md")])]), nota("/n/b.md")];
  assert.equal(buscarEntradaPorRuta(arbol, "/n/Libro/Parte/a.md")?.nombre, "a.md");
  assert.equal(buscarEntradaPorRuta(arbol, "/n/b.md")?.nombre, "b.md");
  assert.equal(buscarEntradaPorRuta(arbol, "/n/c.md"), undefined);
});

test("marca las rutas como texto de izquierda a derecha", () => {
  assert.equal(marcarComoTextoDeIzquierdaADerecha("/a"), "\u200e/a\u200e");
});

test("modo diario: claves de días, la carpeta Daily y los días con nota", () => {
  assert.equal(claveDelDia(new Date(2026, 0, 5)), "2026-01-05");
  assert.equal(rutaDeLaCarpetaDelDiario("/n/"), "/n/Daily");
  assert.equal(rutaDeLaCarpetaDelDiario("C:\\n"), "C:\\n\\Daily");
  const arbol = [carpeta("/n/daily", [nota("/n/daily/2026-11-20.md"), nota("/n/daily/ideas.md")]), nota("/n/a.md")];
  assert.equal(buscarCarpetaDelDiario(arbol)?.ruta, "/n/daily");
  assert.deepEqual([...diasQueTienenNota(arbol)], ["2026-11-20"]);
  assert.equal(diaDeLaNotaDiaria("/n/Daily/2026-11-20.md"), "2026-11-20");
  assert.equal(diaDeLaNotaDiaria("/n/a.md"), null);
  assert.equal(diaDeLaNotaDiaria(null), null);
});

test("la ruta de una cámara usa el separador del hormiguero", () => {
  assert.equal(rutaDeLaCamara("/Users/yo/Hormiguero", "Novela"), "/Users/yo/Hormiguero/Novela");
  assert.equal(rutaDeLaCamara("/Users/yo/Hormiguero/", "Novela"), "/Users/yo/Hormiguero/Novela");
  assert.equal(rutaDeLaCamara("C:\\Hormiguero", "Novela"), "C:\\Hormiguero\\Novela");
});

test("la cámara abierta: se da por buena mientras se leen las cámaras, y falta si ya no está", () => {
  const conCamara = { ...AJUSTES_POR_DEFECTO, hormiguero: "/h", camara_abierta: "Novela" };
  assert.equal(carpetaDeLaCamaraAbierta(conCamara, null), "/h/Novela");
  assert.equal(carpetaDeLaCamaraAbierta(conCamara, ["Novela", "Trabajo"]), "/h/Novela");
  assert.equal(carpetaDeLaCamaraAbierta(conCamara, ["Trabajo"]), null, "se borró o renombró su carpeta");
  assert.ok(!laCamaraAbiertaExiste({ ...conCamara, camara_abierta: null }, ["Novela"]));
  assert.equal(carpetaDeLaCamaraAbierta({ ...conCamara, hormiguero: null }, null), null);
});

test("renombrar una cámara actualiza las referencias de esa cámara, no las de una vecina", () => {
  const opciones = { titulo: "Prueba" } as OpcionesDeCompilacion;
  const ajustes = {
    ...AJUSTES_POR_DEFECTO,
    hormiguero: "/h",
    camara_abierta: "Novela",
    ultima_nota_abierta: "/h/Novela/parte/a.md",
    fijados: ["/h/Novela/parte/a.md#Inicio", "/h/Novela", "/h/Novelas/a.md"],
    iconos_de_fijados: { "/h/Novela/parte/a.md#Inicio": "book" },
    opciones_de_compilacion_por_carpeta: { "/h/Novela": opciones },
  };
  assert.deepEqual(cambiosAlRenombrarCamara(ajustes, "Novela", "Libro"), {
    camara_abierta: "Libro",
    ultima_nota_abierta: "/h/Libro/parte/a.md",
    fijados: ["/h/Libro/parte/a.md#Inicio", "/h/Libro", "/h/Novelas/a.md"],
    iconos_de_fijados: { "/h/Libro/parte/a.md#Inicio": "book" },
    opciones_de_compilacion_por_carpeta: { "/h/Libro": opciones },
  });
  const otrosCambios = cambiosAlRenombrarCamara({ ...ajustes, hormiguero: "C:\\h", ultima_nota_abierta: "C:\\h\\Libro\\a.md" }, "Libro", "Otro");
  assert.equal(otrosCambios.camara_abierta, "Novela");
  assert.equal(otrosCambios.ultima_nota_abierta, "C:\\h\\Otro\\a.md");
});

test("la «Entrada» es la raíz del hormiguero y solo son suyas las notas sueltas", () => {
  assert.equal(rutaDeLaCamara("/h/", CAMARA_DE_ENTRADA), "/h");
  assert.ok(esLaEntrada(CAMARA_DE_ENTRADA) && !esLaEntrada("Novela") && !esLaEntrada(null));
  assert.equal(nombreVisibleDeLaCamara(CAMARA_DE_ENTRADA, "Entrada"), "Entrada");
  assert.equal(nombreVisibleDeLaCamara("Novela", "Entrada"), "Novela");
  const enLaEntrada = { ...AJUSTES_POR_DEFECTO, hormiguero: "/h", camara_abierta: CAMARA_DE_ENTRADA };
  assert.equal(carpetaDeLaCamaraAbierta(enLaEntrada, [CAMARA_DE_ENTRADA, "Novela"]), "/h");
  assert.equal(carpetaDeLaCamaraAbierta(enLaEntrada, ["Novela"]), null, "sin notas sueltas, la Entrada desaparece");
  assert.ok(estaEnLaCamara("/h/suelta.md", "/h", true));
  assert.ok(!estaEnLaCamara("/h/Novela/a.md", "/h", true), "lo de las subcarpetas es de otras cámaras");
  assert.ok(estaEnLaCamara("/h/Novela/Libro/a.md", "/h/Novela", false));
  assert.ok(!estaEnLaCamara("/h/suelta.md", "/h/Novela", false));
  assert.equal(carpetaQueContieneA("/h/Novela/a.md"), "/h/Novela");
  assert.equal(carpetaQueContieneA("C:\\h\\a.md"), "C:\\h");
});

test("los datos de la cámara en .ant/ usan rutas relativas con /", () => {
  assert.equal(rutaRelativaALaCamara("/h/Novela/Libro I/01.md", "/h/Novela/"), "Libro I/01.md");
  assert.equal(rutaRelativaALaCamara("/h/Novela", "/h/Novela"), ".");
  assert.equal(rutaRelativaALaCamara("C:\\h\\Novela\\Libro\\a.md", "C:\\h\\Novela"), "Libro/a.md");
  assert.equal(rutaCompletaEnLaCamara("Libro/a.md", "C:\\h\\Novela"), "C:\\h\\Novela\\Libro\\a.md");
  assert.equal(rutaCompletaEnLaCamara(".", "/h/Novela/"), "/h/Novela");

  const opciones = { orden: ["/h/Novela/Libro/b.md", "/h/Novela/Libro/a.md"], excluidas: ["/h/Novela/Libro/a.md"], titulo: "La colonia" } as OpcionesDeCompilacion;
  const datosEnLaApp: DatosDeLaCamara = {
    fijados: ["/h/Novela/Libro", "/h/Novela/Libro/a.md#Parte 1/2"],
    iconos_de_fijados: { "/h/Novela/Libro": "book" },
    opciones_de_compilacion_por_carpeta: { "/h/Novela/Libro": opciones },
  };
  const datosEnElArchivo = datosParaGuardar(datosEnLaApp, "/h/Novela");
  assert.deepEqual(datosEnElArchivo.fijados, ["Libro", "Libro/a.md#Parte 1/2"], "el título de un capítulo no se toca");
  assert.deepEqual(datosEnElArchivo.iconos_de_fijados, { Libro: "book" });
  assert.deepEqual(datosEnElArchivo.opciones_de_compilacion_por_carpeta.Libro.orden, ["Libro/b.md", "Libro/a.md"]);
  assert.deepEqual(datosParaUsar(datosEnElArchivo, "/h/Novela"), datosEnLaApp, "ida y vuelta");
  // En otro computador, el mismo archivo sirve con otra ruta del hormiguero.
  assert.deepEqual(datosParaUsar(datosEnElArchivo, "/otro/Novela").fijados, ["/otro/Novela/Libro", "/otro/Novela/Libro/a.md#Parte 1/2"]);
});

test("el modo diario es de cada cámara, y la que nunca lo eligió usa el de los ajustes", () => {
  const vacios: DatosDeLaCamara = { fijados: [], iconos_de_fijados: {}, opciones_de_compilacion_por_carpeta: {} };
  assert.equal(modoDiarioDeLaCamara(vacios, { modo_diario: true }), true);
  assert.equal(modoDiarioDeLaCamara({ ...vacios, modo_diario: false }, { modo_diario: true }), false);
  assert.equal(modoDiarioDeLaCamara({ ...vacios, modo_diario: true }, { modo_diario: false }), true);
  // Se guarda en el archivo de la cámara y vuelve igual.
  assert.equal(datosParaGuardar({ ...vacios, modo_diario: false }, "/h/Novela").modo_diario, false);
  assert.equal(datosParaUsar({ ...vacios, modo_diario: true }, "/h/Novela").modo_diario, true);
  assert.equal("modo_diario" in datosParaGuardar(vacios, "/h/Novela"), false, "sin elegir, no se escribe");
});

test("lo que una cámara tenía en los ajustes pasa a su archivo, y lo de las otras se queda", () => {
  const ajustes = {
    ...AJUSTES_POR_DEFECTO,
    fijados: ["/h/Novela/a.md", "/h/Trabajo/b.md", "/h/suelta.md#Idea"],
    iconos_de_fijados: { "/h/Novela/a.md": "book", "/h/Trabajo/b.md": "code" },
    opciones_de_compilacion_por_carpeta: { "/h/Novela": { orden: [], excluidas: [] } as unknown as OpcionesDeCompilacion },
  };
  const deLaNovela = datosQueQuedabanEnLosAjustes(ajustes, "/h/Novela", false);
  assert.deepEqual(deLaNovela.datosDeLaCamara.fijados, ["/h/Novela/a.md"]);
  assert.deepEqual(Object.keys(deLaNovela.datosDeLaCamara.opciones_de_compilacion_por_carpeta), ["/h/Novela"]);
  assert.deepEqual(deLaNovela.ajustesSinEsosDatos.fijados, ["/h/Trabajo/b.md", "/h/suelta.md#Idea"]);
  assert.deepEqual(deLaNovela.ajustesSinEsosDatos.iconos_de_fijados, { "/h/Trabajo/b.md": "code" });
  assert.deepEqual(deLaNovela.ajustesSinEsosDatos.opciones_de_compilacion_por_carpeta, {});
  const deLaEntrada = datosQueQuedabanEnLosAjustes(ajustes, "/h", true);
  assert.deepEqual(deLaEntrada.datosDeLaCamara.fijados, ["/h/suelta.md#Idea"], "en la Entrada, solo lo suelto en la raíz");
  assert.ok(sonDatosVacios(datosQueQuedabanEnLosAjustes(ajustes, "/h/Personal", false).datosDeLaCamara));
});

test("el tema por defecto es «Ant», el primero", () => {
  assert.equal(TEMAS[0].id, "hormiga");
  assert.equal(COLORES_POR_DEFECTO.acento, "#e5ea15");
});

test("cambiar de hormiguero pide elegir otra vez la cámara", () => {
  assert.deepEqual(cambiosParaElegirHormiguero("/otro"), { hormiguero: "/otro", camara_abierta: null });
});

test("distingue colores claros y oscuros", () => {
  assert.ok(esColorClaro("#f6f3ec"));
  assert.ok(!esColorClaro("#1d1d20"));
  assert.ok(!esColorClaro("no es un color"));
});

test("diario para todo el hormiguero: su carpeta en la raíz y sus días con nota", () => {
  assert.equal(nombreDeLaCarpetaDelDiarioEnElHormiguero(["Novela", "daily", "Trabajo"]), "daily", "sin importar mayúsculas");
  assert.equal(nombreDeLaCarpetaDelDiarioEnElHormiguero(["Novela"]), null, "todavía no existe");
  const entradas = [
    { nombre: "2026-11-03.md", ruta: "/h/Daily/2026-11-03.md", esCarpeta: false, hijos: [] },
    { nombre: "ideas.md", ruta: "/h/Daily/ideas.md", esCarpeta: false, hijos: [] },
    { nombre: "2026-11-04.md", ruta: "/h/Daily/2026-11-04.md", esCarpeta: true, hijos: [] },
  ];
  assert.deepEqual([...diasConNotaEnLaCarpetaDelDiario(entradas)], ["2026-11-03"]);
});

test("la rueda de colores: del punto al color y de vuelta", () => {
  assert.equal(hexadecimalDeLaRueda({ matiz: 0, saturacion: 1, luz: 0.5 }), "#ff0000");
  assert.equal(hexadecimalDeLaRueda({ matiz: 120, saturacion: 0, luz: 0.5 }), "#ffffff", "el centro es blanco");
  assert.equal(hexadecimalDeLaRueda({ matiz: 240, saturacion: 1, luz: 0 }), "#000000");
  assert.equal(hexadecimalDeLaRueda({ matiz: 240, saturacion: 1, luz: 1 }), "#ffffff");
  for (const color of ["#1d1d20", "#5a1e3c", "#f6f3ec", "#3366cc"]) {
    assert.equal(hexadecimalDeLaRueda(colorDeLaRuedaDe(color)), color, `ida y vuelta de ${color}`);
  }
  assert.equal(degradadoDelFondo({ colores: [{ matiz: 0, saturacion: 1, luz: 0.5 }, { matiz: 240, saturacion: 1, luz: 0.5 }], direccion: 90 }), "linear-gradient(90deg, #ff0000, #0000ff)");
});

test("la paleta de un fondo propio se lee sobre todos sus colores", () => {
  const fondos = [
    { colores: [{ matiz: 330, saturacion: 0.7, luz: 0.25 }], direccion: 0 }, // vino oscuro
    { colores: [{ matiz: 330, saturacion: 0.25, luz: 0.55 }], direccion: 0 }, // rosado claro
    { colores: [{ matiz: 60, saturacion: 1, luz: 0.5 }], direccion: 0 }, // amarillo puro, como el acento de Ant
    { colores: [{ matiz: 200, saturacion: 0.8, luz: 0.2 }, { matiz: 280, saturacion: 0.6, luz: 0.35 }], direccion: 135 },
  ];
  for (const fondo of fondos) {
    const paleta = paletaParaElFondo(fondo, {});
    const colores = fondo.colores.map(hexadecimalDeLaRueda);
    const peor = (color: string) => Math.min(...colores.map((colorDelFondo) => contrasteEntre(color, colorDelFondo)));
    // Hasta 7:1 (WCAG AAA); sobre un tono medio ni el blanco ni el negro llegan, y vale el mejor.
    const mejorPosible = Math.max(peor("#ffffff"), peor("#000000"));
    assert.ok(peor(paleta.texto) >= Math.min(7, mejorPosible) - 0.01, `texto sobre ${colores}`);
    assert.ok(peor(paleta.tenue) >= 3, `tenue sobre ${colores}`);
    assert.ok(peor(paleta.acento) >= 3, `acento sobre ${colores}`);
    assert.ok(peor(paleta.codigo) >= 3, `código sobre ${colores}`);
  }
  // El acento que ya se lee no se toca.
  assert.equal(paletaParaElFondo(fondos[0], {}).acento, COLORES_POR_DEFECTO.acento);
  assert.equal(colorQueSeLee("#ffffff", ["#000000"], 7), "#ffffff");
});

test("las carpetas ocultas no se ofrecen como cámaras, salvo la abierta", () => {
  const camaras = [".", "Adjuntos", "Novela", "Plantillas"];
  assert.deepEqual(camarasSinLasIgnoradas(camaras, ["Adjuntos", "Plantillas"], "Novela"), [".", "Novela"]);
  // La abierta se sigue viendo aunque esté oculta (otro computador pudo ocultarla).
  assert.deepEqual(camarasSinLasIgnoradas(camaras, ["Adjuntos", "Novela"], "Novela"), [".", "Novela", "Plantillas"]);
  assert.deepEqual(cambiarCarpetaIgnorada(["Adjuntos"], "Plantillas", true), ["Adjuntos", "Plantillas"]);
  assert.deepEqual(cambiarCarpetaIgnorada(["Adjuntos", "Plantillas"], "Plantillas", true), ["Adjuntos", "Plantillas"], "sin repetir");
  assert.deepEqual(cambiarCarpetaIgnorada(["Adjuntos", "Plantillas"], "Adjuntos", false), ["Plantillas"]);
});

test("el hormiguero de ejemplo: cada fijado apunta a algo que existe y el todo.txt se lee", () => {
  for (const idioma of ["en", "es"] as const) {
    const ejemplo = hormigueroDeEjemplo(idioma, "2026-12-04");
    const rutas = ejemplo.archivos.map((archivo) => archivo.ruta);
    assert.equal(new Set(rutas).size, rutas.length, "sin rutas repetidas");
    for (const { nombreDeLaCamara, datos } of ejemplo.datosDeLasCamaras) {
      assert.ok(datos.fijados.length > 0);
      for (const clave of datos.fijados) {
        assert.ok(datos.iconos_de_fijados[clave], `icono de ${clave}`);
        const [rutaEnLaCamara, tituloDelCapitulo] = clave.split("#");
        const rutaCompleta = `${nombreDeLaCamara}/${rutaEnLaCamara}`;
        const archivo = ejemplo.archivos.find((posible) => posible.ruta === rutaCompleta);
        const esCarpeta = rutas.some((ruta) => ruta.startsWith(rutaCompleta + "/"));
        assert.ok(archivo || esCarpeta, `${idioma}: el fijado ${rutaCompleta} existe`);
        if (tituloDelCapitulo) assert.ok(archivo?.texto.includes(`# ${tituloDelCapitulo}\n`), `${idioma}: el capítulo ${tituloDelCapitulo} existe`);
      }
    }
    assert.ok(rutas.some((ruta) => ruta.endsWith("/Daily/2026-12-04.md")), "nota del día de hoy");
    const camaraConTareas = ejemplo.datosDeLasCamaras.find(({ datos }) => datos.modo_tareas)!;
    const todo = ejemplo.archivos.find((archivo) => archivo.ruta === `${camaraConTareas.nombreDeLaCamara}/Tasks/todo.txt`)!;
    const tareas = interpretarArchivo(todo.texto);
    assert.equal(tareas.length, 7);
    assert.equal(tareas.filter((tarea) => tarea.nivel > 0).length, 2, "dos subtareas");
    assert.equal(tareas.filter((tarea) => tarea.hecha).length, 1);
  }
});

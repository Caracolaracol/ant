/*! Ant: filtros y órdenes portados de Tuxedo (https://github.com/webstonehq/tuxedo), licencia MIT,
 * © 2026 Webstone Technologies Inc. Texto completo en THIRD_PARTY_LICENSES.md. */
// Qué tareas se ven en la lista y en qué orden, como en Tuxedo Task: filtros por proyecto,
// contexto y persona, búsqueda, hechas y futuras a la vista o no, y cuatro órdenes (prioridad,
// vencimiento con grupos «Vencidas, Hoy, Esta semana…», el del archivo y por proyecto, con un
// grupo por proyecto). Las familias nunca se separan: la tarea de más arriba decide si la familia
// pasa los filtros de proyecto, contexto y búsqueda, y el orden mueve familias enteras.
// Lógica pura, probada en `prueba/automaticas/tareas.prueba.ts`.

import { coincideEnOrden, cuerpoSinPrefijos, esDelFuturo, indiceDelPadre, indicesDeLaFamilia, interpretarFecha, raizDeLaFamilia, sumarDias, escribirFecha, type ClaseDeEtiqueta, type Tarea } from "./todoTxt.ts";

export type OrdenDeLaLista = "prioridad" | "vence" | "archivo" | "proyecto";
export const ORDENES: OrdenDeLaLista[] = ["prioridad", "vence", "archivo", "proyecto"];

/** Los grupos del orden por vencimiento. */
export type GrupoDeVencimiento = "vencidas" | "hoy" | "esta_semana" | "proxima_semana" | "despues" | "sin_fecha";

/** Lo que decide qué se ve. */
export interface FiltrosDeLaLista {
  proyecto: string | null;
  contexto: string | null;
  persona: string | null;
  busqueda: string;
  mostrarHechas: boolean;
  mostrarFuturas: boolean;
}

/** Una fila de la lista: qué tarea (su índice en el archivo) y bajo qué grupo va, si el orden agrupa. */
export interface FilaDeLaLista {
  indice: number;
  grupo: { clase: "vencimiento"; cual: GrupoDeVencimiento } | { clase: "proyecto"; cual: string | null } | null;
}

/** Si una tarea pasa el filtro de proyecto, contexto y búsqueda (la búsqueda, letras en orden en su texto). */
function pasaLosFiltrosDeLaRaiz(tarea: Tarea, filtros: FiltrosDeLaLista): boolean {
  if (filtros.proyecto && !tarea.proyectos.includes(filtros.proyecto)) return false;
  if (filtros.contexto && !tarea.contextos.includes(filtros.contexto)) return false;
  const busqueda = filtros.busqueda.trim();
  return !busqueda || coincideEnOrden(cuerpoSinPrefijos(tarea.linea), busqueda) !== null;
}

/** Si la tarea se ve por sí misma (hecha o futura, según lo que se muestra). */
function seMuestraPorSuEstado(tarea: Tarea, filtros: FiltrosDeLaLista, hoy: string): boolean {
  if (tarea.hecha && !filtros.mostrarHechas) return false;
  return filtros.mostrarFuturas || !esDelFuturo(tarea, hoy);
}

/**
 * Si la tarea `indice` se ve con estos filtros. La raíz de su familia decide proyecto, contexto y
 * búsqueda; con una persona elegida, basta que alguien de la familia (a la vista) la tenga
 * asignada, así se ve la subtarea de alguien junto a su padre.
 */
export function seVeLaTarea(tareas: Tarea[], indice: number, filtros: FiltrosDeLaLista, hoy: string): boolean {
  if (!seMuestraPorSuEstado(tareas[indice], filtros, hoy)) return false;
  const raiz = raizDeLaFamilia(tareas, indice);
  if (!pasaLosFiltrosDeLaRaiz(tareas[raiz], filtros)) return false;
  if (!filtros.persona) return true;
  return indicesDeLaFamilia(tareas, raiz).some((i) => seMuestraPorSuEstado(tareas[i], filtros, hoy) && tareas[i].personas.includes(filtros.persona!));
}

/** La raíz visible de una tarea: su antepasado más alto que también se ve (o ella misma). */
function raizVisible(tareas: Tarea[], indice: number, visibles: Set<number>): number {
  let raiz = indice;
  for (let padre = indiceDelPadre(tareas, raiz); padre !== null && visibles.has(padre); padre = indiceDelPadre(tareas, raiz)) raiz = padre;
  return raiz;
}

/** Agrupa los índices visibles por familia (raíz visible → miembros en el orden del archivo), en orden de aparición. */
function familiasVisibles(tareas: Tarea[], indices: number[]): Map<number, number[]> {
  const visibles = new Set(indices);
  const familias = new Map<number, number[]>();
  for (const indice of indices) {
    const raiz = raizVisible(tareas, indice, visibles);
    if (!familias.has(raiz)) familias.set(raiz, []);
    familias.get(raiz)!.push(indice);
  }
  return familias;
}

/** Compara dos fechas como texto, con las que faltan al final. */
const compararFechas = (a: string | null, b: string | null) => (a ?? "z").localeCompare(b ?? "z");

/** El último día de esta semana y de la próxima (la semana empieza el lunes o el domingo). */
function finesDeSemana(hoy: string, empiezaElLunes: boolean): [string, string] | null {
  const dia = interpretarFecha(hoy);
  if (!dia) return null;
  const diasDesdeQueEmpezo = empiezaElLunes ? (dia.getUTCDay() + 6) % 7 : dia.getUTCDay();
  const finDeEsta = sumarDias(dia, 6 - diasDesdeQueEmpezo);
  return [escribirFecha(finDeEsta), escribirFecha(sumarDias(finDeEsta, 7))];
}

/** En qué grupo del orden por vencimiento va una tarea. */
export function grupoDeVencimiento(tarea: Tarea, hoy: string, empiezaElLunes: boolean): GrupoDeVencimiento {
  if (!tarea.vence) return "sin_fecha";
  const fines = finesDeSemana(hoy, empiezaElLunes);
  if (!fines) return "despues";
  if (tarea.vence < hoy) return "vencidas";
  if (tarea.vence === hoy) return "hoy";
  if (tarea.vence <= fines[0]) return "esta_semana";
  if (tarea.vence <= fines[1]) return "proxima_semana";
  return "despues";
}

/** Las filas de la lista, con sus grupos si el orden agrupa. */
export function filasDeLaLista(
  tareas: Tarea[],
  filtros: FiltrosDeLaLista,
  orden: OrdenDeLaLista,
  hoy: string,
  semanaEmpiezaElLunes: boolean,
): FilaDeLaLista[] {
  const indices = tareas.map((_tarea, i) => i).filter((i) => seVeLaTarea(tareas, i, filtros, hoy));
  const familias = familiasVisibles(tareas, indices);
  const raices = [...familias.keys()];

  if (orden === "proyecto") {
    // Cada familia va bajo cada proyecto de su raíz (en orden alfabético), y al final las sin proyecto.
    const proyectos = [...new Set(raices.flatMap((raiz) => tareas[raiz].proyectos))].sort((a, b) => a.localeCompare(b));
    const filas: FilaDeLaLista[] = [];
    for (const proyecto of proyectos) {
      for (const raiz of raices) {
        if (tareas[raiz].proyectos.includes(proyecto)) filas.push(...familias.get(raiz)!.map((indice) => ({ indice, grupo: { clase: "proyecto" as const, cual: proyecto } })));
      }
    }
    for (const raiz of raices) {
      if (!tareas[raiz].proyectos.length) filas.push(...familias.get(raiz)!.map((indice) => ({ indice, grupo: { clase: "proyecto" as const, cual: null } })));
    }
    return filas;
  }

  if (orden === "prioridad") {
    raices.sort((a, b) => (tareas[a].prioridad ?? "Z{").localeCompare(tareas[b].prioridad ?? "Z{") || compararFechas(tareas[a].vence, tareas[b].vence) || a - b);
  } else if (orden === "vence") {
    raices.sort((a, b) => compararFechas(tareas[a].vence, tareas[b].vence) || a - b);
  }
  return raices.flatMap((raiz) => {
    const grupo = orden === "vence" ? { clase: "vencimiento" as const, cual: grupoDeVencimiento(tareas[raiz], hoy, semanaEmpiezaElLunes) } : null;
    return familias.get(raiz)!.map((indice) => ({ indice, grupo }));
  });
}

/**
 * Las etiquetas de la barra de filtros con cuántas tareas abiertas las tienen: de más a menos y
 * luego por nombre. No dependen de los filtros elegidos (como en Tuxedo).
 */
export function etiquetasConCuenta(tareas: Tarea[], clase: ClaseDeEtiqueta): [string, number][] {
  const cuentas = new Map<string, number>();
  for (const tarea of tareas) {
    if (tarea.hecha) continue;
    const etiquetas = clase === "proyecto" ? tarea.proyectos : clase === "contexto" ? tarea.contextos : tarea.personas;
    for (const nombre of new Set(etiquetas)) cuentas.set(nombre, (cuentas.get(nombre) ?? 0) + 1);
  }
  return [...cuentas].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Cuántas tareas abiertas coinciden con una búsqueda guardada. */
export function cuentaDeLaBusqueda(tareas: Tarea[], busqueda: string): number {
  return tareas.filter((tarea) => !tarea.hecha && coincideEnOrden(cuerpoSinPrefijos(tarea.linea), busqueda) !== null).length;
}

/** Cuántas tareas abiertas hay (para el botón de la barra lateral). */
export const cuantasQuedanAbiertas = (tareas: Tarea[]) => tareas.filter((tarea) => !tarea.hecha).length;

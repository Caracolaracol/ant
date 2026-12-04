// Las tareas escritas en las notas con casillas de Markdown (`- [ ] Llamar a Ana +editorial
// due:2026-12-10`), que la lista de tareas puede sumar a las de `todo.txt` (opción
// `tareas_de_las_notas`). Rust las busca (`buscar_casillas_en_las_notas`, en
// `src-tauri/src/tareas_en_las_notas.rs`) y aquí se vuelven tareas: el texto de la casilla se lee
// como una línea de todo.txt (así sus `+proyecto`, `@contexto`, `due:`… cuentan para filtros y
// orden), está hecha si la casilla está marcada, y las casillas anidadas son subtareas de la de
// arriba. Desde la lista solo se marcan o desmarcan (en la nota misma); lo demás se cambia en la nota.

import { invoke } from "@tauri-apps/api/core";
import { interpretarLinea, type Tarea } from "./todoTxt.ts";

/** Una casilla de una nota, como la manda Rust (`CasillaDeNota`). `numeroDeLinea` cuenta desde 0. */
export interface CasillaDeNota {
  ruta: string;
  numeroDeLinea: number;
  /** La línea entera, para comprobar al marcarla que la nota no cambió. */
  linea: string;
  sangria: number;
  hecha: boolean;
  texto: string;
}

/** Una tarea sacada de una nota: la tarea (para mostrarla con las demás) y su casilla. */
export interface TareaDeUnaNota {
  tarea: Tarea;
  casilla: CasillaDeNota;
}

/** Las casillas de las notas de `carpeta` (y sus subcarpetas, salvo con `soloNotasSueltas`). */
export const buscarCasillasEnLasNotas = (carpeta: string, soloNotasSueltas: boolean) =>
  invoke<CasillaDeNota[]>("buscar_casillas_en_las_notas", { carpeta, soloNotasSueltas });

/** Marca o desmarca una casilla en su nota (falla con `casilla-cambiada` si la línea ya no es la misma). */
export const marcarCasillaEnLaNota = (casilla: CasillaDeNota, hecha: boolean) =>
  invoke<void>("marcar_casilla_en_la_nota", { ruta: casilla.ruta, numeroDeLinea: casilla.numeroDeLinea, lineaEsperada: casilla.linea, hecha });

/** Si un error es el de una casilla que cambió en la nota desde que se leyó. */
export const esErrorDeCasillaCambiada = (error: unknown) => String(error).includes("casilla-cambiada");

/**
 * Las casillas como tareas, en el orden en que vienen (nota por nota). El nivel de cada una sale
 * de su sangría comparada con las de arriba en la misma nota: la primera de cada nota queda en el
 * nivel 0, así nunca parece subtarea de otra nota (ni de `todo.txt`).
 */
export function tareasDeLasCasillas(casillas: CasillaDeNota[]): TareaDeUnaNota[] {
  const resultado: TareaDeUnaNota[] = [];
  let rutaAnterior: string | null = null;
  // Sangrías de las casillas abiertas arriba (la última es la del padre más cercano).
  let sangriasDeArriba: number[] = [];
  for (const casilla of casillas) {
    if (casilla.ruta !== rutaAnterior) {
      sangriasDeArriba = [];
      rutaAnterior = casilla.ruta;
    }
    while (sangriasDeArriba.length && sangriasDeArriba[sangriasDeArriba.length - 1] >= casilla.sangria) sangriasDeArriba.pop();
    const nivel = sangriasDeArriba.length;
    sangriasDeArriba.push(casilla.sangria);
    const leida = interpretarLinea(casilla.texto) ?? interpretarLinea("—")!;
    resultado.push({ casilla, tarea: { ...leida, hecha: casilla.hecha || leida.hecha, nivel } });
  }
  return resultado;
}

/** El nombre de la nota de una casilla, sin la carpeta ni `.md` (para mostrarlo junto a la tarea). */
export function nombreDeLaNotaDeLaCasilla(casilla: CasillaDeNota): string {
  const nombre = casilla.ruta.split(/[\\/]/).pop() ?? casilla.ruta;
  return nombre.replace(/\.(md|markdown)$/i, "");
}

/**
 * Busca las casillas en un texto de Markdown (lo mismo que hace Rust, para la página de prueba,
 * que guarda las notas en memoria): fuera de los bloques de código.
 */
export function casillasDelTexto(ruta: string, texto: string): CasillaDeNota[] {
  const casillas: CasillaDeNota[] = [];
  let enCodigo = false;
  texto.split(/\r?\n/).forEach((linea, numeroDeLinea) => {
    if (/^\s*(```|~~~)/.test(linea)) {
      enCodigo = !enCodigo;
      return;
    }
    const coincidencia = enCodigo ? null : /^([ \t]*)(?:[-*+]|\d+[.)]) \[([ xX])\] (.*\S)\s*$/.exec(linea);
    if (coincidencia) {
      casillas.push({ ruta, numeroDeLinea, linea, sangria: coincidencia[1].replace(/\t/g, "    ").length, hecha: coincidencia[2] !== " ", texto: coincidencia[3].trim() });
    }
  });
  return casillas;
}

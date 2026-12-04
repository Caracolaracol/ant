// Cómo se ve una lista de tareas (la de una cámara o la de todo el hormiguero): el orden, los filtros elegidos, si se muestran las
// hechas y las futuras, los paneles, la densidad de las filas, los números de línea, el día en que
// empieza la semana, las búsquedas guardadas y si suma las casillas (`- [ ]`) de las notas. Se
// guarda en los datos de la cámara (`.ant/camaras/…`, `opciones_de_tareas`) o, con una lista para
// todo el hormiguero, en `.ant/hormiguero.json`: así viaja con las notas. Lo que falte toma el
// valor de por defecto.

import type { OrdenDeLaLista } from "./vistaDeLaLista.ts";

export type DensidadDeLasFilas = "compacta" | "comoda" | "holgada";
export const DENSIDADES: DensidadDeLasFilas[] = ["compacta", "comoda", "holgada"];

export interface OpcionesDeLasTareas {
  orden: OrdenDeLaLista;
  mostrar_hechas: boolean;
  mostrar_futuras: boolean;
  panel_de_filtros: boolean;
  panel_de_detalles: boolean;
  densidad: DensidadDeLasFilas;
  numeros_de_linea: boolean;
  semana_empieza_el_lunes: boolean;
  /** Filtros elegidos (se recuerdan al cerrar), o `null`. */
  proyecto: string | null;
  contexto: string | null;
  persona: string | null;
  /** Búsquedas con nombre: [nombre, lo que se busca]. */
  busquedas_guardadas: [string, string][];
  /** Si la lista suma las tareas escritas en las notas con casillas (`- [ ]`, ver `tareasDeLasNotas.ts`). */
  tareas_de_las_notas: boolean;
}

export const OPCIONES_DE_LAS_TAREAS_POR_DEFECTO: OpcionesDeLasTareas = {
  orden: "prioridad",
  mostrar_hechas: false,
  mostrar_futuras: false,
  panel_de_filtros: true,
  panel_de_detalles: true,
  densidad: "comoda",
  numeros_de_linea: false,
  semana_empieza_el_lunes: true,
  proyecto: null,
  contexto: null,
  persona: null,
  busquedas_guardadas: [],
  tareas_de_las_notas: false,
};

/** Las opciones guardadas completas, con las de por defecto donde falten. */
export function opcionesCompletas(guardadas: Partial<OpcionesDeLasTareas> | null | undefined): OpcionesDeLasTareas {
  return { ...OPCIONES_DE_LAS_TAREAS_POR_DEFECTO, ...(guardadas ?? {}) };
}

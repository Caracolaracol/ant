// Cuántas tareas abiertas hay, para el botón Tareas de la barra lateral: las del `todo.txt` y, si
// la lista suma las casillas de las notas, también las `- [ ]` sin marcar. Se cuenta al cambiar de
// lista, al volver el foco a la ventana y cuando se pide (al cerrar la lista); mientras la lista
// está abierta, ella misma avisa la cuenta al cambiar (`cambiarCuenta`), así el botón queda al
// día sin leer los archivos de más.

import { useCallback, useEffect, useState } from "react";
import { rutaCompletaEnLaCamara } from "../hormigueros/datosDeLaCamara";
import { interpretarArchivo } from "./todoTxt";
import { ALMACEN_DEL_DISCO, NOMBRE_DEL_ARCHIVO_DE_TAREAS } from "./useListaDeTareas";
import { cuantasQuedanAbiertas } from "./vistaDeLaLista";

/**
 * `carpetaDeLasTareas` es `null` si no hay lista (o la cámara está bloqueada): entonces no se lee
 * nada. `notasConCasillas` dice dónde buscar las casillas, o `null` si no se suman.
 */
export function useCuantasTareasAbiertas(carpetaDeLasTareas: string | null, notasConCasillas: { carpeta: string; soloNotasSueltas: boolean } | null) {
  const [cuenta, setCuenta] = useState<number | null>(null);
  const carpetaDeLasNotas = notasConCasillas?.carpeta ?? null;
  const soloNotasSueltas = notasConCasillas?.soloNotasSueltas ?? false;

  const releerCuenta = useCallback(() => {
    if (!carpetaDeLasTareas) return setCuenta(null);
    Promise.all([
      ALMACEN_DEL_DISCO.leer(rutaCompletaEnLaCamara(NOMBRE_DEL_ARCHIVO_DE_TAREAS, carpetaDeLasTareas)),
      carpetaDeLasNotas ? ALMACEN_DEL_DISCO.buscarCasillas(carpetaDeLasNotas, soloNotasSueltas) : Promise.resolve([]),
    ]).then(
      ([texto, casillas]) => setCuenta(cuantasQuedanAbiertas(interpretarArchivo(texto ?? "")) + casillas.filter((casilla) => !casilla.hecha).length),
      () => setCuenta(null),
    );
  }, [carpetaDeLasTareas, carpetaDeLasNotas, soloNotasSueltas]);

  useEffect(() => {
    releerCuenta();
    window.addEventListener("focus", releerCuenta);
    return () => window.removeEventListener("focus", releerCuenta);
  }, [releerCuenta]);

  return { cuantasAbiertas: cuenta, cambiarCuenta: setCuenta, releerCuenta };
}

// Las cámaras del hormiguero (sus carpetas de primer nivel), para la bienvenida, Ajustes y saber
// si la cámara abierta sigue existiendo, y lo de todo el hormiguero en `.ant/hormiguero.json`: las
// carpetas que el usuario dijo que no son cámaras y las opciones de su lista de tareas (si es una
// para todo el hormiguero). Se leen al cambiar de hormiguero y cada vez que la ventana recupera el
// foco, por si se creó, borró o renombró una carpeta desde fuera de la app.

import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listarCamarasDelHormiguero } from "./hormigueros";
import { cambiarCarpetaIgnorada, guardarDatosDelHormiguero, leerDatosDelHormiguero } from "./datosDelHormiguero";
import { opcionesCompletas, type OpcionesDeLasTareas } from "../tareas/opcionesDeLasTareas";

/**
 * Devuelve `camarasDelHormiguero` (`null` mientras no se leyeron, `[]` si no hay hormiguero o no se
 * pudo leer), `releerCamarasDelHormiguero`, que termina cuando la lista ya está al día (por
 * ejemplo, para abrir una cámara recién cavada sabiendo que ya aparece), `carpetasIgnoradas` e
 * `ignorarCarpeta`, que la quita (o la devuelve) de las cámaras y lo guarda en `.ant/`.
 */
export function useCamarasDelHormiguero(carpetaDelHormiguero: string | null, mostrarError: (error: unknown) => void) {
  const [camarasDelHormiguero, setCamarasDelHormiguero] = useState<string[] | null>(null);
  const [carpetasIgnoradas, setCarpetasIgnoradas] = useState<string[]>([]);
  const [opcionesDeTareas, setOpcionesDeTareas] = useState<Partial<OpcionesDeLasTareas> | null>(null);
  const opcionesDeTareasVigentes = useRef(opcionesDeTareas);
  opcionesDeTareasVigentes.current = opcionesDeTareas;
  const carpetaVigente = useRef(carpetaDelHormiguero);
  carpetaVigente.current = carpetaDelHormiguero;
  const ignoradasVigentes = useRef(carpetasIgnoradas);
  ignoradasVigentes.current = carpetasIgnoradas;

  const releerCamarasDelHormiguero = useCallback(async () => {
    const carpeta = carpetaVigente.current;
    if (!carpeta) {
      setCarpetasIgnoradas([]);
      return setCamarasDelHormiguero([]);
    }
    const [camarasLeidas, datosLeidos] = await Promise.all([
      listarCamarasDelHormiguero(carpeta).catch(() => []),
      leerDatosDelHormiguero(carpeta).catch(() => null),
    ]);
    // Si mientras se leía se cambió de hormiguero, esta lista ya no sirve.
    if (carpetaVigente.current !== carpeta) return;
    setCamarasDelHormiguero(camarasLeidas);
    if (datosLeidos) {
      setCarpetasIgnoradas(datosLeidos.carpetas_ignoradas);
      setOpcionesDeTareas(datosLeidos.opciones_de_tareas ?? null);
    }
  }, []);

  /** Quita una carpeta de las cámaras (o la devuelve) y lo guarda en `.ant/hormiguero.json`. */
  const ignorarCarpeta = useCallback(
    (nombreDeLaCarpeta: string, seIgnora: boolean) => {
      const carpeta = carpetaVigente.current;
      if (!carpeta) return;
      const ignoradasNuevas = cambiarCarpetaIgnorada(ignoradasVigentes.current, nombreDeLaCarpeta, seIgnora);
      setCarpetasIgnoradas(ignoradasNuevas);
      // Se lee de nuevo antes de guardar, para no pisar lo que otro computador haya agregado.
      leerDatosDelHormiguero(carpeta)
        .then((datosDeAhora) =>
          guardarDatosDelHormiguero(carpeta, {
            ...datosDeAhora,
            carpetas_ignoradas: cambiarCarpetaIgnorada(datosDeAhora.carpetas_ignoradas, nombreDeLaCarpeta, seIgnora),
          }),
        )
        .catch(mostrarError);
    },
    [mostrarError],
  );

  /**
   * Cambia las opciones de la lista de tareas de todo el hormiguero y las guarda en
   * `.ant/hormiguero.json` (releyéndolo antes, para no pisar lo que otro computador agregó).
   */
  const cambiarOpcionesDeTareasDelHormiguero = useCallback(
    (cambios: Partial<OpcionesDeLasTareas>) => {
      const carpeta = carpetaVigente.current;
      if (!carpeta) return;
      setOpcionesDeTareas({ ...opcionesCompletas(opcionesDeTareasVigentes.current), ...cambios });
      leerDatosDelHormiguero(carpeta)
        .then((datosDeAhora) =>
          guardarDatosDelHormiguero(carpeta, { ...datosDeAhora, opciones_de_tareas: { ...opcionesCompletas(datosDeAhora.opciones_de_tareas), ...cambios } }),
        )
        .catch(mostrarError);
    },
    [mostrarError],
  );

  useEffect(() => {
    setCamarasDelHormiguero(null);
    setCarpetasIgnoradas([]);
    setOpcionesDeTareas(null);
    releerCamarasDelHormiguero();
  }, [carpetaDelHormiguero, releerCamarasDelHormiguero]);
  useEffect(() => {
    const dejarDeEscuchar = getCurrentWindow().onFocusChanged(({ payload: laVentanaTieneElFoco }) => {
      if (laVentanaTieneElFoco) releerCamarasDelHormiguero();
    });
    return () => void dejarDeEscuchar.then((dejar) => dejar());
  }, [releerCamarasDelHormiguero]);

  return {
    camarasDelHormiguero,
    releerCamarasDelHormiguero,
    carpetasIgnoradas,
    ignorarCarpeta,
    /** Las opciones de la lista de tareas de todo el hormiguero, completas. */
    opcionesDeTareasDelHormiguero: opcionesCompletas(opcionesDeTareas),
    cambiarOpcionesDeTareasDelHormiguero,
  };
}

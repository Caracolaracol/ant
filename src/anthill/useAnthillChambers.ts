// Las cámaras del hormiguero (sus carpetas de primer nivel), para la bienvenida, Ajustes y saber
// si la cámara abierta sigue existiendo, y lo de todo el hormiguero en `.ant/hormiguero.json`: las
// carpetas que el usuario dijo que no son cámaras y las opciones de su lista de tareas (si es una
// para todo el hormiguero). Se leen al cambiar de hormiguero y cada vez que la ventana recupera el
// foco, por si se creó, borró o renombró una carpeta desde fuera de la app.

import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listAnthillChambers } from "./anthill";
import { changeHiddenFolder, saveAnthillData, readAnthillData } from "./anthillData";
import { completeOptions, type TaskOptions } from "../tasks/taskOptions";

/**
 * Devuelve `camarasDelHormiguero` (`null` mientras no se leyeron, `[]` si no hay hormiguero o no se
 * pudo leer), `releerCamarasDelHormiguero`, que termina cuando la lista ya está al día (por
 * ejemplo, para abrir una cámara recién cavada sabiendo que ya aparece), `carpetasIgnoradas` e
 * `ignorarCarpeta`, que la quita (o la devuelve) de las cámaras y lo guarda en `.ant/`.
 */
export function useAnthillChambers(anthillFolder: string | null, showError: (error: unknown) => void) {
  const [anthillChambers, setAnthillChambers] = useState<string[] | null>(null);
  const [hiddenFolders, setHiddenFolders] = useState<string[]>([]);
  const [taskOptionsState, setTaskOptions] = useState<Partial<TaskOptions> | null>(null);
  const latestTaskOptions = useRef(taskOptionsState);
  latestTaskOptions.current = taskOptionsState;
  const latestFolder = useRef(anthillFolder);
  latestFolder.current = anthillFolder;
  const latestHidden = useRef(hiddenFolders);
  latestHidden.current = hiddenFolders;

  const rereadAnthillChambers = useCallback(async () => {
    const folder = latestFolder.current;
    if (!folder) {
      setHiddenFolders([]);
      return setAnthillChambers([]);
    }
    const [readChambers, readData] = await Promise.all([
      listAnthillChambers(folder).catch(() => []),
      readAnthillData(folder).catch(() => null),
    ]);
    // Si mientras se leía se cambió de hormiguero, esta lista ya no sirve.
    if (latestFolder.current !== folder) return;
    setAnthillChambers(readChambers);
    if (readData) {
      setHiddenFolders(readData.carpetas_ignoradas);
      setTaskOptions(readData.opciones_de_tareas ?? null);
    }
  }, []);

  /** Quita una carpeta de las cámaras (o la devuelve) y lo guarda en `.ant/hormiguero.json`. */
  const hideFolder = useCallback(
    (folderName: string, isHidden: boolean) => {
      const folder = latestFolder.current;
      if (!folder) return;
      const newHidden = changeHiddenFolder(latestHidden.current, folderName, isHidden);
      setHiddenFolders(newHidden);
      // Se lee de nuevo antes de guardar, para no pisar lo que otro computador haya agregado.
      readAnthillData(folder)
        .then((currentData) =>
          saveAnthillData(folder, {
            ...currentData,
            carpetas_ignoradas: changeHiddenFolder(currentData.carpetas_ignoradas, folderName, isHidden),
          }),
        )
        .catch(showError);
    },
    [showError],
  );

  /**
   * Cambia las opciones de la lista de tareas de todo el hormiguero y las guarda en
   * `.ant/hormiguero.json` (releyéndolo antes, para no pisar lo que otro computador agregó).
   */
  const changeAnthillTaskOptions = useCallback(
    (changes: Partial<TaskOptions>) => {
      const folder = latestFolder.current;
      if (!folder) return;
      setTaskOptions({ ...completeOptions(latestTaskOptions.current), ...changes });
      readAnthillData(folder)
        .then((currentData) =>
          saveAnthillData(folder, { ...currentData, opciones_de_tareas: { ...completeOptions(currentData.opciones_de_tareas), ...changes } }),
        )
        .catch(showError);
    },
    [showError],
  );

  useEffect(() => {
    setAnthillChambers(null);
    setHiddenFolders([]);
    setTaskOptions(null);
    rereadAnthillChambers();
  }, [anthillFolder, rereadAnthillChambers]);
  useEffect(() => {
    const stopListening = getCurrentWindow().onFocusChanged(({ payload: windowHasFocus }) => {
      if (windowHasFocus) rereadAnthillChambers();
    });
    return () => void stopListening.then((dejar) => dejar());
  }, [rereadAnthillChambers]);

  return {
    anthillChambers: anthillChambers,
    rereadAnthillChambers: rereadAnthillChambers,
    hiddenFolders: hiddenFolders,
    hideFolder: hideFolder,
    /** Las opciones de la lista de tareas de todo el hormiguero, completas. */
    anthillTaskOptions: completeOptions(taskOptionsState),
    changeAnthillTaskOptions: changeAnthillTaskOptions,
  };
}

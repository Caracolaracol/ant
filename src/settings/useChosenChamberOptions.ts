// Opciones del editor, modo diario, lista de tareas y apariencia de la cámara que se configura en Ajustes → Editor
// o Ajustes → Apariencia, que puede no ser la abierta. La abierta usa lo que ya maneja App (sus datos de `.ant/` en memoria, así el
// editor cambia al instante); otra cámara se lee y se guarda aquí, directo en su archivo de
// `.ant/camaras/`, y App la lee de nuevo al abrirla.
//
// Las opciones del editor, el modo diario, las tareas y la apariencia no tienen rutas, así que el archivo de otra cámara se
// cambia tal cual se leyó (con sus rutas relativas), sin convertirlo. Si esa cámara todavía no
// tiene archivo, antes se pasa a él lo que tenía en `ajustes.json` (como hace `useDatosDeLaCamara`
// al abrirla), para que no se pierda.

import { useCallback, useEffect, useRef, useState } from "react";
import { chamberEditorOptions, type Settings, type EditorOptions } from "../settings";
import {
  EMPTY_CHAMBER_DATA,
  dataToSave,
  dataLeftInSettings,
  saveChamberData,
  readChamberData,
  chamberDiaryMode,
  chamberTasksMode,
  type ChamberData,
} from "../anthill/chamberData";
import { isEntrance, chamberPath } from "../anthill/anthill";
import { fullAppearance, type Appearance } from "../appearance";
import { completeOptions, type TaskOptions } from "../tasks/taskOptions";

/** Lo que el área Editor necesita de una cámara. */
export interface ChamberOptions {
  editorOptions: EditorOptions;
  changeEditorOptions(changes: Partial<EditorOptions>): void;
  /** Si tiene diario propio, o `null` si no puede tenerlo (la «Entrada»: su `Daily` sería otra cámara). */
  diaryMode: boolean | null;
  changeDiaryMode(isActive: boolean): void;
  /** Si tiene lista de tareas, o `null` si no puede tenerla (la «Entrada»: su `todo.txt` sería una nota suelta). */
  tasksMode: boolean | null;
  changeTasksMode(estaActivo: boolean): void;
  /** Cómo se ve su lista de tareas (aquí importa si suma las casillas de las notas). */
  taskOptionsState: TaskOptions;
  changeTaskOptionsOf(cambios: Partial<TaskOptions>): void;
  /** Su apariencia propia, o `null` si usa la de todo el hormiguero. */
  appearance: Appearance | null;
  /** Le da una apariencia propia (o `null`: vuelve a usar la del hormiguero). */
  changeAppearance(apariencia: Appearance | null): void;
}

interface Params {
  settings: Settings;
  changeSettings(cambios: Partial<Settings>): void;
  /** Cámara que se configura (`CAMARA_DE_ENTRADA` para la «Entrada»). */
  chosenChamber: string | null;
  /** Lo de la cámara abierta, que maneja App. */
  ofOpenChamber: ChamberOptions;
  showError(error: unknown): void;
}

export function useChosenChamberOptions({ settings: ajustes, changeSettings: cambiarAjustes, chosenChamber: camaraElegida, ofOpenChamber: deLaCamaraAbierta, showError: mostrarError }: Params): ChamberOptions {
  const anthillFolder = ajustes.hormiguero;
  const isTheOpenOne = camaraElegida === null || camaraElegida === ajustes.camara_abierta;

  // Lo leído del archivo de la otra cámara: `null` en `datos` si todavía no tiene archivo.
  const [fileRead, setFileRead] = useState<{ chamber: string; data: ChamberData | null } | null>(null);
  const latestSettings = useRef(ajustes);
  latestSettings.current = ajustes;
  // Las escrituras se encadenan: dos cambios seguidos no se pisan.
  const lastSaved = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (isTheOpenOne || !anthillFolder || !camaraElegida) return;
    let isStillCurrent = true;
    readChamberData(anthillFolder, camaraElegida).then(
      (datos) => isStillCurrent && setFileRead({ chamber: camaraElegida, data: datos }),
      mostrarError,
    );
    return () => {
      isStillCurrent = false;
    };
  }, [isTheOpenOne, anthillFolder, camaraElegida, mostrarError]);

  const otherData = fileRead && fileRead.chamber === camaraElegida ? fileRead : null;

  /** Cambia unos datos de la otra cámara y los guarda en su archivo. */
  const changeOtherData = useCallback(
    (computeChanges: (currentData: ChamberData) => Partial<ChamberData>) => {
      if (!anthillFolder || !camaraElegida || !otherData) return;
      let base = otherData.data;
      let settingsWithoutMoved: Partial<Settings> | null = null;
      if (!base) {
        // Sin archivo todavía: va en él lo que esa cámara tenía en los ajustes (con rutas relativas).
        const chamberFolder = chamberPath(anthillFolder, camaraElegida);
        const { chamberData: datosDeLaCamara, settingsWithoutThatData: ajustesSinEsosDatos } = dataLeftInSettings(latestSettings.current, chamberFolder, isEntrance(camaraElegida));
        base = dataToSave(datosDeLaCamara, chamberFolder);
        settingsWithoutMoved = ajustesSinEsosDatos;
      }
      const newData = { ...base, ...computeChanges(base) };
      setFileRead({ chamber: camaraElegida, data: newData });
      lastSaved.current = lastSaved.current
        .catch(() => {})
        .then(() => saveChamberData(anthillFolder, camaraElegida, newData))
        .then(() => {
          // Primero el archivo y después se quita de los ajustes: si falla, no se pierde nada.
          if (settingsWithoutMoved) cambiarAjustes(settingsWithoutMoved);
        });
      lastSaved.current.catch(mostrarError);
    },
    [anthillFolder, camaraElegida, otherData, cambiarAjustes, mostrarError],
  );

  if (isTheOpenOne) return deLaCamaraAbierta;
  const datos = otherData?.data ?? EMPTY_CHAMBER_DATA;
  const opcionesDelEditor = chamberEditorOptions(datos, ajustes);
  return {
    editorOptions: opcionesDelEditor,
    changeEditorOptions: (changes) =>
      changeOtherData((currentData) => ({
        opciones_del_editor: { ...chamberEditorOptions(currentData, latestSettings.current), ...changes },
        editor: null,
      })),
    diaryMode: camaraElegida && isEntrance(camaraElegida) ? null : chamberDiaryMode(datos, ajustes),
    changeDiaryMode: (isActive) => changeOtherData(() => ({ modo_diario: isActive })),
    tasksMode: camaraElegida && isEntrance(camaraElegida) ? null : chamberTasksMode(datos),
    changeTasksMode: (isActive) => changeOtherData(() => ({ modo_tareas: isActive })),
    taskOptionsState: completeOptions(datos.opciones_de_tareas),
    changeTaskOptionsOf: (changes) =>
      changeOtherData((currentData) => ({ opciones_de_tareas: { ...completeOptions(currentData.opciones_de_tareas), ...changes } })),
    appearance: datos.apariencia ? fullAppearance(datos.apariencia) : null,
    changeAppearance: (appearance) => changeOtherData(() => ({ apariencia: appearance })),
  };
}

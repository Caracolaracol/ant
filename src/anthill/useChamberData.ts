// Datos de la cámara abierta guardados en `.ant/` del hormiguero (fijados, sus iconos, las
// opciones de «Compilar y exportar», las del editor, el modo diario y las tareas; ver `chamberData.ts`). Se leen al abrir la cámara y cada
// vez que la ventana recupera el foco (por si llegaron cambios de otro computador por una
// sincronización), y se guardan apenas cambian.
//
// La primera vez que se abre una cámara sin archivo, se pasa a él lo que esa cámara tenía en
// `ajustes.json` (de las versiones de antes) y se quita de los ajustes.

import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Settings } from "../settings";
import {
  EMPTY_CHAMBER_DATA,
  ChamberData,
  dataToSave,
  dataToUse,
  dataLeftInSettings,
  saveChamberData,
  readChamberData,
  isDataEmpty,
} from "./chamberData";
import { isEntrance } from "./anthill";

interface Params {
  anthillFolder: string | null;
  /** Nombre de la cámara abierta (`CAMARA_DE_ENTRADA` para la «Entrada»), o `null`. */
  chamberName: string | null;
  /** Carpeta de la cámara abierta, o `null` si no hay ninguna (o ya no existe). */
  chamberFolder: string | null;
  /** Los ajustes al día, para pasar al archivo lo que la cámara tenía en ellos. */
  latestSettings: { current: Settings };
  changeSettings(changes: Partial<Settings>): void;
  showError(error: unknown): void;
}

export function useChamberData({ anthillFolder: carpetaDelHormiguero, chamberName: nombreDeLaCamara, chamberFolder: carpetaDeLaCamara, latestSettings: ajustesVigentes, changeSettings: cambiarAjustes, showError: mostrarError }: Params) {
  const [datosDeLaCamara, setChamberData] = useState<ChamberData>(EMPTY_CHAMBER_DATA);
  // De qué cámara son los datos de ahora: al cambiar de cámara, hasta leer los suyos siguen los de
  // la anterior (ver `sonDeLaCamaraAbierta` al final).
  const [dataIdentifier, setDataIdentifier] = useState<string | null>(null);
  // La cámara a la que pertenecen los datos de ahora: una lectura que vuelve tarde, de otra
  // cámara, se descarta; y no se guarda nada hasta haber leído la cámara abierta.
  const openChamberName = carpetaDelHormiguero && nombreDeLaCamara && carpetaDeLaCamara
    ? { anthillFolder: carpetaDelHormiguero, chamberName: nombreDeLaCamara, chamberFolder: carpetaDeLaCamara }
    : null;
  const chamberIdentifier = openChamberName ? `${carpetaDelHormiguero}\n${nombreDeLaCamara}` : null;
  const latestChamber = useRef({ camaraAbierta: openChamberName, identificadorDeLaCamara: chamberIdentifier });
  latestChamber.current = { camaraAbierta: openChamberName, identificadorDeLaCamara: chamberIdentifier };
  const latestData = useRef<{ identifier: string | null; data: ChamberData }>({ identifier: null, data: EMPTY_CHAMBER_DATA });
  const savesInProgress = useRef(new Map<string, Promise<void>>());

  /** Serializa las escrituras de `.ant/` para que la última no se pise con una anterior. */
  const saveData = useCallback((chamber: { anthillFolder: string; chamberName: string; chamberFolder: string }, data: ChamberData) => {
    const folder = chamber.chamberFolder;
    const previousSave = savesInProgress.current.get(folder);
    const saved = (async () => {
      await previousSave?.catch(() => {});
      await saveChamberData(chamber.anthillFolder, chamber.chamberName, dataToSave(data, folder));
    })().finally(() => {
      if (savesInProgress.current.get(folder) === saved) savesInProgress.current.delete(folder);
    });
    savesInProgress.current.set(folder, saved);
    return saved;
  }, []);

  /** Espera a que terminen los cambios de Ajustes antes de mover el archivo de la cámara. */
  const waitForChamberSave = (folder: string) => savesInProgress.current.get(folder);

  /** Deja los datos de una cámara como los de ahora. */
  const useData = useCallback((identificador: string, datos: ChamberData) => {
    latestData.current = { identifier: identificador, data: datos };
    setChamberData(datos);
    setDataIdentifier(identificador);
  }, []);

  /** Lee los datos de la cámara abierta (o los pasa desde los ajustes si todavía no tiene archivo). */
  const rereadChamberData = useCallback(async () => {
    const { camaraAbierta: chamber, identificadorDeLaCamara: identificador } = latestChamber.current;
    if (!chamber || !identificador) {
      latestData.current = { identifier: null, data: EMPTY_CHAMBER_DATA };
      setDataIdentifier(null);
      return setChamberData(EMPTY_CHAMBER_DATA);
    }
    const fileData = await readChamberData(chamber.anthillFolder, chamber.chamberName);
    if (latestChamber.current.identificadorDeLaCamara !== identificador) return;
    if (fileData) return useData(identificador, dataToUse(fileData, chamber.chamberFolder));

    const { chamberData: settingsData, settingsWithoutThatData: ajustesSinEsosDatos } = dataLeftInSettings(
      ajustesVigentes.current,
      chamber.chamberFolder,
      isEntrance(chamber.chamberName),
    );
    useData(identificador, settingsData);
    if (isDataEmpty(settingsData)) return;
    // Primero se guarda el archivo y solo después se quita de los ajustes: si falla, no se pierde nada.
    await saveData(chamber, settingsData);
    cambiarAjustes(ajustesSinEsosDatos);
  }, [ajustesVigentes, cambiarAjustes, saveData, useData]);

  useEffect(() => {
    rereadChamberData().catch(mostrarError);
  }, [chamberIdentifier, carpetaDeLaCamara, rereadChamberData, mostrarError]);
  useEffect(() => {
    const stopListening = getCurrentWindow().onFocusChanged(({ payload: windowHasFocus }) => {
      if (windowHasFocus) rereadChamberData().catch(mostrarError);
    });
    return () => void stopListening.then((dejar) => dejar());
  }, [rereadChamberData, mostrarError]);

  /**
   * Cambia algunos datos de la cámara abierta y los guarda en su archivo. Recibe una función con
   * los datos de ahora, así dos cambios seguidos no se pisan.
   */
  const changeChamberData = useCallback((computeChanges: (currentData: ChamberData) => Partial<ChamberData>) => {
    const { camaraAbierta: chamber, identificadorDeLaCamara: identifier } = latestChamber.current;
    if (!chamber || latestData.current.identifier !== identifier) return;
    const newData = { ...latestData.current.data, ...computeChanges(latestData.current.data) };
    useData(identifier!, newData);
    saveData(chamber, newData).catch(mostrarError);
  }, [saveData, useData, mostrarError]);

  /** Si los datos ya son los de la cámara abierta (y no los de la anterior, mientras se leen). */
  const areFromOpenChamber = dataIdentifier === chamberIdentifier;

  return { datosDeLaCamara, areFromOpenChamber: areFromOpenChamber, changeChamberData: changeChamberData, waitForChamberSave: waitForChamberSave };
}

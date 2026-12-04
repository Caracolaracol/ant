// Estado del cifrado de las cámaras para la ventana: si la cámara abierta está cifrada y, en ese
// caso, bloqueada o desbloqueada; y cuáles cámaras del hormiguero están cifradas (para el candado
// del selector y Ajustes). Bloquea sola la cámara cifrada que se deja al pasar a otra (y Rust
// olvida todas las llaves al cerrar Ant). Lo que hay que hacer en la ventana al bloquear (guardar
// y cerrar sus notas, que el editor olvide su texto) lo pasa `App` como `prepararseParaBloquear`.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  EncryptionState,
  lockChamberInRust,
  encryptChamber,
  unlockChamberWithPassword,
  readEncryptionState,
  listEncryptedChambers,
  removeEncryptionFromChamber,
} from "./encryptedChambers";

interface Params {
  anthillFolder: string | null;
  anthillChambers: string[] | null;
  /** Carpeta de la cámara abierta, o `null`. */
  chamberFolder: string | null;
  /** Guarda y cierra lo abierto de una cámara antes de bloquearla. */
  prepareToLock(carpetaDeLaCamara: string): Promise<void>;
  showError(error: unknown): void;
}

export function useChamberEncryption({ anthillFolder: carpetaDelHormiguero, anthillChambers: camarasDelHormiguero, chamberFolder: carpetaDeLaCamara, prepareToLock: prepararseParaBloquear, showError: mostrarError }: Params) {
  // Estado de cifrado leído y de qué cámara es (así, recién cambiada la cámara, no se usa el de la
  // anterior), y nombres de las cámaras cifradas.
  const [readState, setReadState] = useState<{ folder: string | null; estado: EncryptionState | null }>({ folder: null, estado: null });
  const openChamberState = readState.folder === carpetaDeLaCamara ? readState.estado : null;
  const setOpenChamberState = useCallback(
    (estado: EncryptionState | null) => setReadState({ folder: carpetaDeLaCamara, estado }),
    [carpetaDeLaCamara],
  );
  const [encryptedChambers, setEncryptedChambers] = useState<string[]>([]);
  const latestPrepareToLock = useRef(prepararseParaBloquear);
  latestPrepareToLock.current = prepararseParaBloquear;

  /** Vuelve a leer el estado de la cámara abierta y la lista de cámaras cifradas. */
  const rereadEncryption = useCallback(async () => {
    const [estado, encryptedSet] = await Promise.all([
      carpetaDeLaCamara ? readEncryptionState(carpetaDeLaCamara) : Promise.resolve(null),
      carpetaDelHormiguero && camarasDelHormiguero ? listEncryptedChambers(carpetaDelHormiguero, camarasDelHormiguero) : Promise.resolve([]),
    ]);
    setReadState({ folder: carpetaDeLaCamara, estado });
    setEncryptedChambers(encryptedSet);
  }, [carpetaDeLaCamara, carpetaDelHormiguero, camarasDelHormiguero]);

  useEffect(() => {
    rereadEncryption().catch(mostrarError);
  }, [rereadEncryption, mostrarError]);

  /** Bloquea una cámara cifrada: primero cierra lo suyo en la ventana, después Rust olvida su llave. */
  const lockChamber = useCallback(async (folder: string) => {
    await latestPrepareToLock.current(folder);
    await lockChamberInRust(folder);
    if (folder === carpetaDeLaCamara) setOpenChamberState("bloqueada");
  }, [carpetaDeLaCamara, setOpenChamberState]);

  // Al pasar a otra cámara, la cámara cifrada que se deja se bloquea sola.
  const previousChamber = useRef<{ folder: string | null; estado: EncryptionState | null }>({ folder: null, estado: null });
  useEffect(() => {
    const anterior = previousChamber.current;
    if (anterior.folder && anterior.folder !== carpetaDeLaCamara && anterior.estado === "desbloqueada") {
      lockChamber(anterior.folder).catch(mostrarError);
    }
    previousChamber.current = { folder: carpetaDeLaCamara, estado: openChamberState };
  }, [carpetaDeLaCamara, openChamberState, lockChamber, mostrarError]);

  /** Desbloquea la cámara abierta con su contraseña (falla si es incorrecta). */
  const unlockOpenChamber = useCallback(async (password: string) => {
    if (!carpetaDeLaCamara) return;
    await unlockChamberWithPassword(carpetaDeLaCamara, password);
    setOpenChamberState("desbloqueada");
  }, [carpetaDeLaCamara, setOpenChamberState]);

  /**
   * Cifra una cámara. Si es la abierta queda desbloqueada (sus notas siguen abiertas); si es otra,
   * se bloquea enseguida.
   */
  const encryptAChamber = useCallback(async (folder: string, password: string) => {
    await encryptChamber(folder, password);
    if (folder !== carpetaDeLaCamara) await lockChamber(folder);
    await rereadEncryption();
  }, [carpetaDeLaCamara, lockChamber, rereadEncryption]);

  /** Quita el cifrado de una cámara (pide su contraseña). */
  const removeChamberEncryption = useCallback(async (folder: string, password: string) => {
    await removeEncryptionFromChamber(folder, password);
    await rereadEncryption();
  }, [rereadEncryption]);

  return {
    openChamberState: openChamberState,
    isChamberLocked: openChamberState === "bloqueada",
    encryptedChambers: encryptedChambers,
    unlockOpenChamber: unlockOpenChamber,
    lockChamber: lockChamber,
    encryptAChamber: encryptAChamber,
    removeChamberEncryption: removeChamberEncryption,
  };
}

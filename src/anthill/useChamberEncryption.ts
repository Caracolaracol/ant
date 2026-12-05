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
  prepareToLock(chamberFolder: string): Promise<void>;
  showError(error: unknown): void;
}

export function useChamberEncryption({ anthillFolder, anthillChambers, chamberFolder, prepareToLock, showError }: Params) {
  // Estado de cifrado leído y de qué cámara es (así, recién cambiada la cámara, no se usa el de la
  // anterior), y nombres de las cámaras cifradas.
  const [readState, setReadState] = useState<{ folder: string | null; estado: EncryptionState | null }>({ folder: null, estado: null });
  const openChamberState = readState.folder === chamberFolder ? readState.estado : null;
  const setOpenChamberState = useCallback(
    (state: EncryptionState | null) => setReadState({ folder: chamberFolder, estado: state }),
    [chamberFolder],
  );
  const [encryptedChambers, setEncryptedChambers] = useState<string[]>([]);
  const latestPrepareToLock = useRef(prepareToLock);
  latestPrepareToLock.current = prepareToLock;

  /** Vuelve a leer el estado de la cámara abierta y la lista de cámaras cifradas. */
  const rereadEncryption = useCallback(async () => {
    const [state, encryptedSet] = await Promise.all([
      chamberFolder ? readEncryptionState(chamberFolder) : Promise.resolve(null),
      anthillFolder && anthillChambers ? listEncryptedChambers(anthillFolder, anthillChambers) : Promise.resolve([]),
    ]);
    setReadState({ folder: chamberFolder, estado: state });
    setEncryptedChambers(encryptedSet);
  }, [chamberFolder, anthillFolder, anthillChambers]);

  useEffect(() => {
    rereadEncryption().catch(showError);
  }, [rereadEncryption, showError]);

  /** Bloquea una cámara cifrada: primero cierra lo suyo en la ventana, después Rust olvida su llave. */
  const lockChamber = useCallback(async (folder: string) => {
    await latestPrepareToLock.current(folder);
    await lockChamberInRust(folder);
    if (folder === chamberFolder) setOpenChamberState("bloqueada");
  }, [chamberFolder, setOpenChamberState]);

  // Al pasar a otra cámara, la cámara cifrada que se deja se bloquea sola.
  const previousChamber = useRef<{ folder: string | null; estado: EncryptionState | null }>({ folder: null, estado: null });
  useEffect(() => {
    const previous = previousChamber.current;
    if (previous.folder && previous.folder !== chamberFolder && previous.estado === "desbloqueada") {
      lockChamber(previous.folder).catch(showError);
    }
    previousChamber.current = { folder: chamberFolder, estado: openChamberState };
  }, [chamberFolder, openChamberState, lockChamber, showError]);

  /** Desbloquea la cámara abierta con su contraseña (falla si es incorrecta). */
  const unlockOpenChamber = useCallback(async (password: string) => {
    if (!chamberFolder) return;
    await unlockChamberWithPassword(chamberFolder, password);
    setOpenChamberState("desbloqueada");
  }, [chamberFolder, setOpenChamberState]);

  /**
   * Cifra una cámara. Si es la abierta queda desbloqueada (sus notas siguen abiertas); si es otra,
   * se bloquea enseguida.
   */
  const encryptAChamber = useCallback(async (folder: string, password: string) => {
    await encryptChamber(folder, password);
    if (folder !== chamberFolder) await lockChamber(folder);
    await rereadEncryption();
  }, [chamberFolder, lockChamber, rereadEncryption]);

  /** Quita el cifrado de una cámara (pide su contraseña). */
  const removeChamberEncryption = useCallback(async (folder: string, password: string) => {
    await removeEncryptionFromChamber(folder, password);
    await rereadEncryption();
  }, [rereadEncryption]);

  return {
    openChamberState,
    isChamberLocked: openChamberState === "bloqueada",
    encryptedChambers,
    unlockOpenChamber,
    lockChamber,
    encryptAChamber,
    removeChamberEncryption,
  };
}

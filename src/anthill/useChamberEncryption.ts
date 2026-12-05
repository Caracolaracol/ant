// Encryption state of the chambers for the window: whether the open chamber is encrypted and, if
// so, locked or unlocked; and which of the anthill's chambers are encrypted (for the padlock in
// the selector and Settings). It locks by itself the encrypted chamber left behind when moving to
// another (and Rust forgets all keys when Ant closes). What the window must do on locking (save
// and close its notes, make the editor forget their text) is passed by `App` as `prepareToLock`.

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
  /** Folder of the open chamber, or `null`. */
  chamberFolder: string | null;
  /** Saves and closes what's open of a chamber before locking it. */
  prepareToLock(chamberFolder: string): Promise<void>;
  showError(error: unknown): void;
}

export function useChamberEncryption({ anthillFolder, anthillChambers, chamberFolder, prepareToLock, showError }: Params) {
  // Encryption state read and which chamber it's for (so, right after changing chambers, the
  // previous one's isn't used), and names of the encrypted chambers.
  const [readState, setReadState] = useState<{ folder: string | null; estado: EncryptionState | null }>({ folder: null, estado: null });
  const openChamberState = readState.folder === chamberFolder ? readState.estado : null;
  const setOpenChamberState = useCallback(
    (state: EncryptionState | null) => setReadState({ folder: chamberFolder, estado: state }),
    [chamberFolder],
  );
  const [encryptedChambers, setEncryptedChambers] = useState<string[]>([]);
  const latestPrepareToLock = useRef(prepareToLock);
  latestPrepareToLock.current = prepareToLock;

  /** Rereads the open chamber's state and the list of encrypted chambers. */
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

  /** Locks an encrypted chamber: first closes its things in the window, then Rust forgets its key. */
  const lockChamber = useCallback(async (folder: string) => {
    await latestPrepareToLock.current(folder);
    await lockChamberInRust(folder);
    if (folder === chamberFolder) setOpenChamberState("locked");
  }, [chamberFolder, setOpenChamberState]);

  // When moving to another chamber, the encrypted chamber left behind locks by itself.
  const previousChamber = useRef<{ folder: string | null; estado: EncryptionState | null }>({ folder: null, estado: null });
  useEffect(() => {
    const previous = previousChamber.current;
    if (previous.folder && previous.folder !== chamberFolder && previous.estado === "unlocked") {
      lockChamber(previous.folder).catch(showError);
    }
    previousChamber.current = { folder: chamberFolder, estado: openChamberState };
  }, [chamberFolder, openChamberState, lockChamber, showError]);

  /** Unlocks the open chamber with its password (fails if it's wrong). */
  const unlockOpenChamber = useCallback(async (password: string) => {
    if (!chamberFolder) return;
    await unlockChamberWithPassword(chamberFolder, password);
    setOpenChamberState("unlocked");
  }, [chamberFolder, setOpenChamberState]);

  /**
   * Encrypts a chamber. If it's the open one it stays unlocked (its notes stay open); if it's
   * another, it's locked right away.
   */
  const encryptAChamber = useCallback(async (folder: string, password: string) => {
    await encryptChamber(folder, password);
    if (folder !== chamberFolder) await lockChamber(folder);
    await rereadEncryption();
  }, [chamberFolder, lockChamber, rereadEncryption]);

  /** Removes a chamber's encryption (asks for its password). */
  const removeChamberEncryption = useCallback(async (folder: string, password: string) => {
    await removeEncryptionFromChamber(folder, password);
    await rereadEncryption();
  }, [rereadEncryption]);

  return {
    openChamberState,
    isChamberLocked: openChamberState === "locked",
    encryptedChambers,
    unlockOpenChamber,
    lockChamber,
    encryptAChamber,
    removeChamberEncryption,
  };
}

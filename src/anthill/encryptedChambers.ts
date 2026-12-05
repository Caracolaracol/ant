// Encrypted chambers from the interface: calls to `src-tauri/src/encrypted_chambers.rs` (encrypt a
// chamber with a password, unlock it, lock it, remove its encryption and know which ones are
// encrypted) and the errors Rust returns as codes (`chamber-locked`, `wrong-password`), which here
// are put into the app's language. What encrypting means and how it's stored is explained in the Rust file.

import { invoke } from "@tauri-apps/api/core";
import type { UiTexts } from "../language";

/** Whether a chamber is encrypted and, if so, whether it's locked or unlocked. */
export type EncryptionState = "unencrypted" | "locked" | "unlocked";

export const readEncryptionState = (chamberFolder: string) => invoke<EncryptionState>("encryption_state", { chamberFolder: chamberFolder });

/** Names of the encrypted chambers among `chambers` (to mark them with a padlock). */
export const listEncryptedChambers = (anthillFolder: string, chambers: string[]) =>
  invoke<string[]>("encrypted_chambers_list", { anthillFolder: anthillFolder, chambers: chambers });

/** Encrypts a chamber with a password; it stays unlocked. */
export const encryptChamber = (chamberFolder: string, password: string) => invoke<void>("encrypt_chamber", { chamberFolder: chamberFolder, password: password });

export const unlockChamberWithPassword = (chamberFolder: string, password: string) =>
  invoke<void>("unlock_chamber", { chamberFolder: chamberFolder, password: password });

export const lockChamberInRust = (chamberFolder: string) => invoke<void>("lock_chamber", { chamberFolder: chamberFolder });

/** Decrypts all of the chamber's files and deletes its key (asks for the password). */
export const removeEncryptionFromChamber = (chamberFolder: string, password: string) =>
  invoke<void>("remove_chamber_encryption", { chamberFolder: chamberFolder, password: password });

/** Rust's error codes for encrypted chambers. */
export const CHAMBER_LOCKED_ERROR = "chamber-locked";
export const WRONG_PASSWORD_ERROR = "wrong-password";

/** Whether an error is the one of a locked chamber (reading or saving a note of an encrypted chamber without unlocking). */
export const isChamberLockedError = (error: unknown) => String(error) === CHAMBER_LOCKED_ERROR;

/** Text to show an error: those of encrypted chambers in the app's language; the rest, as is. */
export function errorText(error: unknown, uiText: UiTexts): string {
  const text = String(error);
  if (text === CHAMBER_LOCKED_ERROR) return uiText.errorChamberLocked;
  if (text === WRONG_PASSWORD_ERROR) return uiText.errorWrongPassword;
  return text;
}

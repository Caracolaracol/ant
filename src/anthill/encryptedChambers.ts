// Cámaras cifradas desde la interfaz: llamadas a `src-tauri/src/encrypted_chambers.rs` (cifrar una
// cámara con contraseña, desbloquearla, bloquearla, quitarle el cifrado y saber cuáles lo están) y
// los errores que Rust devuelve como código (`camara-bloqueada`, `contrasena-incorrecta`), que aquí
// se pasan al idioma de la app. Lo que es cifrar y cómo se guarda está explicado en el archivo de Rust.

import { invoke } from "@tauri-apps/api/core";
import type { UiTexts } from "../language";

/** Si una cámara está cifrada y, en ese caso, si está bloqueada o desbloqueada. */
export type EncryptionState = "sin_cifrar" | "bloqueada" | "desbloqueada";

export const readEncryptionState = (chamberFolder: string) => invoke<EncryptionState>("estado_de_cifrado", { carpetaDeLaCamara: chamberFolder });

/** Nombres de las cámaras cifradas entre `camaras` (para marcarlas con un candado). */
export const listEncryptedChambers = (anthillFolder: string, chambers: string[]) =>
  invoke<string[]>("camaras_cifradas", { carpetaDelHormiguero: anthillFolder, camaras: chambers });

/** Cifra una cámara con una contraseña; queda desbloqueada. */
export const encryptChamber = (chamberFolder: string, password: string) => invoke<void>("cifrar_camara", { carpetaDeLaCamara: chamberFolder, contrasena: password });

export const unlockChamberWithPassword = (chamberFolder: string, password: string) =>
  invoke<void>("desbloquear_camara", { carpetaDeLaCamara: chamberFolder, contrasena: password });

export const lockChamberInRust = (chamberFolder: string) => invoke<void>("bloquear_camara", { carpetaDeLaCamara: chamberFolder });

/** Descifra todos los archivos de la cámara y borra su llave (pide la contraseña). */
export const removeEncryptionFromChamber = (chamberFolder: string, password: string) =>
  invoke<void>("quitar_cifrado_de_la_camara", { carpetaDeLaCamara: chamberFolder, contrasena: password });

/** Códigos de error de Rust para las cámaras cifradas. */
export const CHAMBER_LOCKED_ERROR = "camara-bloqueada";
export const WRONG_PASSWORD_ERROR = "contrasena-incorrecta";

/** Si un error es el de una cámara bloqueada (leer o guardar una nota de una cámara cifrada sin desbloquear). */
export const isChamberLockedError = (error: unknown) => String(error) === CHAMBER_LOCKED_ERROR;

/** Texto para mostrar un error: los de las cámaras cifradas en el idioma de la app; los demás, tal cual. */
export function errorText(error: unknown, uiText: UiTexts): string {
  const text = String(error);
  if (text === CHAMBER_LOCKED_ERROR) return uiText.errorChamberLocked;
  if (text === WRONG_PASSWORD_ERROR) return uiText.errorWrongPassword;
  return text;
}

// Escucha un evento que manda Rust a la ventana (los ítems del menú, `before-quit`) mientras
// el componente que lo usa está montado. Los nombres de los eventos están en `EVENTOS_DE_RUST`,
// iguales a los de `src-tauri/src/menu.rs` y `lib.rs`.

import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";

/** Eventos que Rust manda a la ventana principal. */
export const RUST_EVENTS = {
  openSettings: "open-settings",
  openWelcome: "open-welcome",
  digNewChamber: "new-chamber",
  openCompile: "open-compile",
  beforeQuit: "before-quit",
} as const;

export type RustEvent = (typeof RUST_EVENTS)[keyof typeof RUST_EVENTS];

/** Llama a `alRecibirElEvento` cada vez que llega `nombreDelEvento`. Conviene pasarle un callback estable (`useCallback`). */
export function useRustEvent(eventName: RustEvent, onEvent: () => void) {
  useEffect(() => {
    const stopListening = listen(eventName, onEvent);
    return () => void stopListening.then((stop) => stop());
  }, [eventName, onEvent]);
}

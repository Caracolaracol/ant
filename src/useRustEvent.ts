// Escucha un evento que manda Rust a la ventana (los ítems del menú, `antes-de-salir`) mientras
// el componente que lo usa está montado. Los nombres de los eventos están en `EVENTOS_DE_RUST`,
// iguales a los de `src-tauri/src/menu.rs` y `lib.rs`.

import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";

/** Eventos que Rust manda a la ventana principal. */
export const RUST_EVENTS = {
  openSettings: "abrir-ajustes",
  openWelcome: "abrir-bienvenida",
  digNewChamber: "nueva-camara",
  openCompile: "abrir-compilar",
  beforeQuit: "antes-de-salir",
} as const;

export type RustEvent = (typeof RUST_EVENTS)[keyof typeof RUST_EVENTS];

/** Llama a `alRecibirElEvento` cada vez que llega `nombreDelEvento`. Conviene pasarle un callback estable (`useCallback`). */
export function useRustEvent(eventName: RustEvent, onEvent: () => void) {
  useEffect(() => {
    const stopListening = listen(eventName, onEvent);
    return () => void stopListening.then((dejar) => dejar());
  }, [eventName, onEvent]);
}

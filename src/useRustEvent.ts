// Listens to an event Rust sends to the window (the menu items, `before-quit`) while the
// component using it is mounted. The event names are in `RUST_EVENTS`, the same as in
// `src-tauri/src/menu.rs` and `lib.rs`.

import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";

/** Events Rust sends to the main window. */
export const RUST_EVENTS = {
  openSettings: "open-settings",
  openWelcome: "open-welcome",
  digNewChamber: "new-chamber",
  openCompile: "open-compile",
  beforeQuit: "before-quit",
} as const;

export type RustEvent = (typeof RUST_EVENTS)[keyof typeof RUST_EVENTS];

/** Calls `onEvent` every time `eventName` arrives. Best pass it a stable callback (`useCallback`). */
export function useRustEvent(eventName: RustEvent, onEvent: () => void) {
  useEffect(() => {
    const stopListening = listen(eventName, onEvent);
    return () => void stopListening.then((stop) => stop());
  }, [eventName, onEvent]);
}

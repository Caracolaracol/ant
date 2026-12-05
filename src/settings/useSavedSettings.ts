// The app settings inside the interface: the current state, changing them (they apply instantly
// and are saved) and listening for when they're saved. Rust saves and reads them
// (`src-tauri/src/settings.rs`); the format is in `settings.ts`.

import { useCallback, useEffect, useRef, useState } from "react";
import { Settings, listenToSettingsChanges, saveSettingsToDisk, readSavedSettings } from "../settings";

/**
 * `initialSettings` come already read from `main.tsx`: that way the welcome or the default theme
 * don't flash for an instant too early. `showError` receives the errors when saving.
 */
export function useSavedSettings(initialSettings: Settings, showError: (error: unknown) => void) {
  const [settings, setSettings] = useState<Settings>(initialSettings);
  // A copy in a ref so the callbacks, which aren't recreated, always read the latest.
  const latestSettings = useRef(settings);
  latestSettings.current = settings;

  // Rereads the settings on start and updates them every time they're saved.
  useEffect(() => {
    readSavedSettings().then(setSettings, showError);
    const stopListening = listenToSettingsChanges(setSettings);
    return () => void stopListening.then((stop) => stop());
  }, [showError]);

  /** Changes some settings: they apply instantly and are saved. */
  const changeSettings = useCallback((changes: Partial<Settings>) => {
    const newSettings = { ...latestSettings.current, ...changes };
    latestSettings.current = newSettings;
    setSettings(newSettings);
    saveSettingsToDisk(newSettings).catch(showError);
  }, [showError]);

  return { settings, latestSettings, changeSettings };
}

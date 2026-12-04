// Los ajustes de la app dentro de la interfaz: el estado vigente, cambiarlos (se aplican al
// instante y se guardan) y escuchar cuando se guardan. Los guarda y lee Rust
// (`src-tauri/src/settings.rs`); el formato está en `settings.ts`.

import { useCallback, useEffect, useRef, useState } from "react";
import { Settings, listenToSettingsChanges, saveSettingsToDisk, readSavedSettings } from "../settings";

/**
 * `ajustesIniciales` ya vienen leídos de `main.tsx`: así la bienvenida o el tema por defecto no
 * aparecen un instante antes de tiempo. `mostrarError` recibe los errores al guardar.
 */
export function useSavedSettings(initialSettings: Settings, showError: (error: unknown) => void) {
  const [settings, setSettings] = useState<Settings>(initialSettings);
  // Copia en una ref para que los callbacks, que no se vuelven a crear, lean siempre lo último.
  const latestSettings = useRef(settings);
  latestSettings.current = settings;

  // Vuelve a leer los ajustes al iniciar y los pone al día cada vez que se guardan.
  useEffect(() => {
    readSavedSettings().then(setSettings, showError);
    const stopListening = listenToSettingsChanges(setSettings);
    return () => void stopListening.then((dejar) => dejar());
  }, [showError]);

  /** Cambia algunos ajustes: se aplican al instante y se guardan. */
  const changeSettings = useCallback((changes: Partial<Settings>) => {
    const newSettings = { ...latestSettings.current, ...changes };
    latestSettings.current = newSettings;
    setSettings(newSettings);
    saveSettingsToDisk(newSettings).catch(showError);
  }, [showError]);

  return { settings: settings, latestSettings: latestSettings, changeSettings: changeSettings };
}

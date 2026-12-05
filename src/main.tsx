// Interface entry point: mounts the main window (`App`), the app's only window (Settings, the
// welcome and the dialogs open inside it). It also applies what affects the whole app: the
// language from Settings → General (with `UiTextsContext`), on start and every time the settings
// change, and the whole anthill's appearance on start (after that `App` applies it, since it
// knows whether the open chamber has its own).

import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { DEFAULT_SETTINGS, Settings, listenToSettingsChanges, readSavedSettings } from "./settings";
import { settingsAppearance, applyAppearance } from "./appearance";
import { UiTextsContext, validLanguage, textsForLanguage } from "./language";

/** Applies the document language (`lang` attribute) from the settings. */
function applyLanguage(settings: Partial<Settings>) {
  document.documentElement.lang = validLanguage(settings.idioma);
}

/** Root: provides the current language's texts and switches them when the settings change. */
function Root({ initialSettings }: { initialSettings: Settings }) {
  const [language, setLanguage] = useState(validLanguage(initialSettings.idioma));
  useEffect(() => {
    const stopListening = listenToSettingsChanges((newSettings) => {
      applyLanguage(newSettings);
      setLanguage(validLanguage(newSettings.idioma));
    });
    return () => void stopListening.then((stop) => stop());
  }, []);
  return (
    <UiTextsContext.Provider value={textsForLanguage(language)}>
      <App initialSettings={initialSettings} />
    </UiTextsContext.Provider>
  );
}

// The settings are read before mounting, so the default theme, language or the welcome don't
// flash for an instant; if reading fails, the window opens anyway, in English and with the
// colors of `App.css`.
readSavedSettings()
  .catch(() => DEFAULT_SETTINGS)
  .then((settings) => {
    applyAppearance(settingsAppearance(settings));
    applyLanguage(settings);
    ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
      <React.StrictMode>
        <Root initialSettings={settings} />
      </React.StrictMode>,
    );
  });

// Punto de entrada de la interfaz: monta la ventana principal (`App`), la única ventana de la app
// (Ajustes, la bienvenida y los diálogos se abren dentro de ella). También aplica lo que afecta a
// la app entera: el idioma de Ajustes → General (con `ContextoDeTextos`), al abrir y cada vez que
// cambian los ajustes, y la apariencia de todo el hormiguero al abrir (después la aplica `App`,
// que sabe si la cámara abierta tiene una propia).

import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { DEFAULT_SETTINGS, Settings, listenToSettingsChanges, readSavedSettings } from "./settings";
import { settingsAppearance, applyAppearance } from "./appearance";
import { UiTextsContext, validLanguage, textsForLanguage } from "./language";

/** Aplica el idioma del documento (atributo `lang`) a partir de los ajustes. */
function applyLanguage(settings: Partial<Settings>) {
  document.documentElement.lang = validLanguage(settings.idioma);
}

/** Raíz: entrega los textos del idioma actual y los cambia cuando cambian los ajustes. */
function Root({ initialSettings: initialSettings }: { initialSettings: Settings }) {
  const [language, setLanguage] = useState(validLanguage(initialSettings.idioma));
  useEffect(() => {
    const stopListening = listenToSettingsChanges((newSettings) => {
      applyLanguage(newSettings);
      setLanguage(validLanguage(newSettings.idioma));
    });
    return () => void stopListening.then((dejar) => dejar());
  }, []);
  return (
    <UiTextsContext.Provider value={textsForLanguage(language)}>
      <App initialSettings={initialSettings} />
    </UiTextsContext.Provider>
  );
}

// Los ajustes se leen antes de montar, para no ver un instante el tema, el idioma por defecto o
// la bienvenida; si la lectura falla, la ventana se abre igual, en inglés y con los colores de
// `App.css`.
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

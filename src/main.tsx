// Punto de entrada de la interfaz: monta la ventana principal (`App`), la única ventana de la app
// (Ajustes, la bienvenida y los diálogos se abren dentro de ella). También aplica lo que afecta a
// la app entera: el idioma de Ajustes → General (con `ContextoDeTextos`), al abrir y cada vez que
// cambian los ajustes, y la apariencia de todo el hormiguero al abrir (después la aplica `App`,
// que sabe si la cámara abierta tiene una propia).

import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AJUSTES_POR_DEFECTO, Ajustes, escucharCambiosDeAjustes, leerAjustesGuardados } from "./settings";
import { aparienciaDeLosAjustes, aplicarApariencia } from "./appearance";
import { ContextoDeTextos, idiomaValido, textosDelIdioma } from "./language";

/** Aplica el idioma del documento (atributo `lang`) a partir de los ajustes. */
function aplicarIdioma(ajustes: Partial<Ajustes>) {
  document.documentElement.lang = idiomaValido(ajustes.idioma);
}

/** Raíz: entrega los textos del idioma actual y los cambia cuando cambian los ajustes. */
function Raiz({ ajustesIniciales }: { ajustesIniciales: Ajustes }) {
  const [idioma, setIdioma] = useState(idiomaValido(ajustesIniciales.idioma));
  useEffect(() => {
    const dejarDeEscuchar = escucharCambiosDeAjustes((ajustesNuevos) => {
      aplicarIdioma(ajustesNuevos);
      setIdioma(idiomaValido(ajustesNuevos.idioma));
    });
    return () => void dejarDeEscuchar.then((dejar) => dejar());
  }, []);
  return (
    <ContextoDeTextos.Provider value={textosDelIdioma(idioma)}>
      <App ajustesIniciales={ajustesIniciales} />
    </ContextoDeTextos.Provider>
  );
}

// Los ajustes se leen antes de montar, para no ver un instante el tema, el idioma por defecto o
// la bienvenida; si la lectura falla, la ventana se abre igual, en inglés y con los colores de
// `App.css`.
leerAjustesGuardados()
  .catch(() => AJUSTES_POR_DEFECTO)
  .then((ajustes) => {
    aplicarApariencia(aparienciaDeLosAjustes(ajustes));
    aplicarIdioma(ajustes);
    ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
      <React.StrictMode>
        <Raiz ajustesIniciales={ajustes} />
      </React.StrictMode>,
    );
  });

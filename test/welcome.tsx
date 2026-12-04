// Página de prueba de la bienvenida fuera de Tauri (`pnpm dev`, luego
// http://localhost:1420/test/welcome.html). `?es` la muestra en español, `?n=3` abre en la
// página 3, `?hormiguero` como si ya hubiera hormiguero (con cámaras para elegir) y `?vuelta`
// como cuando ya hay hormiguero y cámara (con «Volver a mis notas»). Crear o elegir carpetas no
// funciona aquí porque necesita Tauri.

import { useState } from "react";
import ReactDOM from "react-dom/client";
import "../src/App.css";
import { Welcome } from "../src/welcome/Welcome";
import { UiTextsContext, Language, textsForLanguage } from "../src/language";

const params = new URLSearchParams(location.search);
const hasAnthill = params.has("hormiguero") || params.has("vuelta");

function TestPage() {
  const [language, setLanguage] = useState<Language>(params.has("es") ? "es" : "en");
  return (
    <UiTextsContext.Provider value={textsForLanguage(language)}>
      <Welcome
        language={language}
        onChangeLanguage={setLanguage}
        anthillFolder={hasAnthill ? "/Users/yo/Documents/Hormiguero" : null}
        anthillChambers={hasAnthill ? ["Novela", "Personal"] : []}
        onChooseAnthill={(folder) => console.log("hormiguero", folder)}
        onChooseChamber={(chamber) => console.log("cámara", chamber)}
        onClose={params.has("vuelta") ? () => console.log("cerrar") : undefined}
      />
    </UiTextsContext.Provider>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(<TestPage />);

// Abre en la página pedida (`?n=`), sin animación.
const initialChamber = Number(params.get("n") ?? 1) - 1;
if (initialChamber > 0) {
  setTimeout(() => {
    const nest = document.querySelector<HTMLElement>(".bienvenida-nido")!;
    nest.style.scrollSnapType = "none";
    nest.scrollLeft = initialChamber * nest.clientWidth;
  }, 50);
}

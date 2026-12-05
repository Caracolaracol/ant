// Test page of the welcome outside Tauri (`pnpm dev`, then
// http://localhost:1420/test/welcome.html). `?es` shows it in Spanish, `?n=3` opens on page 3,
// `?hormiguero` as if there already were an anthill (with chambers to choose) and `?vuelta` as
// when there already are an anthill and a chamber (with «Back to my notes»). Creating or choosing
// folders doesn't work here because it needs Tauri.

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

// Opens on the requested page (`?n=`), without animation.
const initialChamber = Number(params.get("n") ?? 1) - 1;
if (initialChamber > 0) {
  setTimeout(() => {
    const nest = document.querySelector<HTMLElement>(".welcome-nest")!;
    nest.style.scrollSnapType = "none";
    nest.scrollLeft = initialChamber * nest.clientWidth;
  }, 50);
}

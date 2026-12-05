// Pruebas automáticas de la apariencia (`src/appearance.ts`): cuál se ve, fondo de un color o en
// degradado, colores del texto «auto» o fijos, temas y las variables de la tipografía. Se corren
// con `pnpm test`.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fullAppearance,
  appearanceWithAutomaticColor,
  appearanceWithFixedColor,
  appearanceWithGradient,
  appearanceWithSolidBackground,
  appearanceWithTheme,
  appearanceWithTypography,
  visibleAppearance,
  startingGradient,
  windowBackground,
  appearanceTheme,
  typographyVariables,
} from "../../src/appearance.ts";
import { contrastBetween } from "../../src/colors.ts";

const fromSettings = { colores_elegidos: { acento: "#ff0000" }, fondo_propio: null, colores_fijos: [], typography: null };
const ofChamber = fullAppearance({ colores_elegidos: { acento: "#00ff00" } });

test("se ve la apariencia de la cámara solo si tiene una y se permite", () => {
  assert.equal(visibleAppearance({ ...fromSettings, apariencia_por_camara: false }, ofChamber).colores_elegidos.acento, "#ff0000");
  assert.equal(visibleAppearance({ ...fromSettings, apariencia_por_camara: true }, ofChamber).colores_elegidos.acento, "#00ff00");
  assert.equal(visibleAppearance({ ...fromSettings, apariencia_por_camara: true }, null).colores_elegidos.acento, "#ff0000");
  assert.deepEqual(visibleAppearance({ ...fromSettings, apariencia_por_camara: true }, null).tipografia, {});
});

test("un fondo sólido claro cambia el texto que sigue al fondo, pero no el fijo ni las barras", () => {
  const withFixedText = appearanceWithFixedColor(fullAppearance({}), "acento", "#123456");
  const clara = appearanceWithSolidBackground(withFixedText, { fondo: "#f6f3ec" });
  assert.equal(clara.colores_elegidos.fondo, "#f6f3ec");
  assert.equal(clara.colores_elegidos["fondo-bajo"], undefined, "las barras se eligen aparte");
  assert.ok(contrastBetween(clara.colores_elegidos.texto, "#f6f3ec") >= 7, "el texto se lee");
  assert.equal(clara.colores_elegidos.acento, "#123456", "el fijo no cambia");
  // Cambiar solo las barras no toca el texto.
  const withBars = appearanceWithSolidBackground(clara, { "fondo-bajo": "#e0ddd5" });
  assert.equal(withBars.colores_elegidos.texto, clara.colores_elegidos.texto);
  assert.equal(withBars.colores_elegidos["fondo-bajo"], "#e0ddd5");
});

test("el degradado es uno u otro con el fondo sólido", () => {
  const base = fullAppearance({ colores_elegidos: { fondo: "#2b2540" } });
  const gradient = startingGradient(base);
  assert.equal(gradient.colores.length, 2);
  const withGradient = appearanceWithGradient(base, gradient);
  assert.ok(withGradient.fondo_propio);
  assert.match(windowBackground(withGradient), /^linear-gradient\(135deg/);
  const backToSolid = appearanceWithSolidBackground(withGradient, { fondo: withGradient.colores_elegidos.fondo });
  assert.equal(backToSolid.fondo_propio, null);
  assert.equal(windowBackground(backToSolid), withGradient.colores_elegidos.fondo);
});

test("un color fijo vuelve a seguir al fondo", () => {
  const fixed = appearanceWithFixedColor(fullAppearance({ colores_elegidos: { fondo: "#f6f3ec" } }), "texto", "#ffffff");
  assert.deepEqual(fixed.colores_fijos, ["texto"]);
  const automatic = appearanceWithAutomaticColor(fixed, "texto");
  assert.deepEqual(automatic.colores_fijos, []);
  assert.ok(contrastBetween(automatic.colores_elegidos.texto, "#f6f3ec") >= 7);
});

test("los temas dejan un fondo sólido sin colores fijos y se reconocen", () => {
  const withTheme = appearanceWithTheme(appearanceWithFixedColor(fullAppearance({}), "texto", "#ffffff"), "papel");
  assert.equal(appearanceTheme(withTheme), "papel");
  assert.deepEqual(withTheme.colores_fijos, []);
  assert.equal(appearanceTheme(fullAppearance({})), "hormiga", "sin colores, el de por defecto");
  assert.equal(appearanceTheme(appearanceWithFixedColor(withTheme, "acento", "#000001")), undefined);
});

test("variables de la tipografía", () => {
  const withEditor = appearanceWithTypography(fullAppearance({}), "editor", { fuente: "serif", tamano: 18 });
  const variables = typographyVariables(withEditor.tipografia);
  assert.match(variables["--fuente-del-editor"]!, /serif$/);
  assert.equal(variables["--tamano-del-editor"], "18px");
  assert.equal(variables["--tamano-del-editor-con-libro"], "1em", "el tamaño elegido manda sobre el de libro");
  assert.equal(variables["--fuente-de-la-barra"], null, "lo que no se eligió se quita");
  const withoutSize = typographyVariables(appearanceWithTypography(withEditor, "editor", { tamano: null }).tipografia);
  assert.equal(withoutSize["--tamano-del-editor-con-libro"], null);
});

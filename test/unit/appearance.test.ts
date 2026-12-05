// Automated tests of the appearance (`src/appearance.ts`): which one shows, single-color or
// gradient background, «auto» or fixed text colors, themes and the typography variables. Run
// with `pnpm test`.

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

test("the chamber's appearance shows only if it has one and it's allowed", () => {
  assert.equal(visibleAppearance({ ...fromSettings, apariencia_por_camara: false }, ofChamber).colores_elegidos.acento, "#ff0000");
  assert.equal(visibleAppearance({ ...fromSettings, apariencia_por_camara: true }, ofChamber).colores_elegidos.acento, "#00ff00");
  assert.equal(visibleAppearance({ ...fromSettings, apariencia_por_camara: true }, null).colores_elegidos.acento, "#ff0000");
  assert.deepEqual(visibleAppearance({ ...fromSettings, apariencia_por_camara: true }, null).tipografia, {});
});

test("a light solid background changes the text that follows the background, but not the fixed one or the bars", () => {
  const withFixedText = appearanceWithFixedColor(fullAppearance({}), "acento", "#123456");
  const clara = appearanceWithSolidBackground(withFixedText, { fondo: "#f6f3ec" });
  assert.equal(clara.colores_elegidos.fondo, "#f6f3ec");
  assert.equal(clara.colores_elegidos["fondo-bajo"], undefined, "the bars are chosen separately");
  assert.ok(contrastBetween(clara.colores_elegidos.texto, "#f6f3ec") >= 7, "the text reads");
  assert.equal(clara.colores_elegidos.acento, "#123456", "the fixed one doesn't change");
  // Changing only the bars doesn't touch the text.
  const withBars = appearanceWithSolidBackground(clara, { "fondo-bajo": "#e0ddd5" });
  assert.equal(withBars.colores_elegidos.texto, clara.colores_elegidos.texto);
  assert.equal(withBars.colores_elegidos["fondo-bajo"], "#e0ddd5");
});

test("the gradient is one or the other with the solid background", () => {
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

test("a fixed color goes back to following the background", () => {
  const fixed = appearanceWithFixedColor(fullAppearance({ colores_elegidos: { fondo: "#f6f3ec" } }), "texto", "#ffffff");
  assert.deepEqual(fixed.colores_fijos, ["texto"]);
  const automatic = appearanceWithAutomaticColor(fixed, "texto");
  assert.deepEqual(automatic.colores_fijos, []);
  assert.ok(contrastBetween(automatic.colores_elegidos.texto, "#f6f3ec") >= 7);
});

test("themes leave a solid background without fixed colors and are recognized", () => {
  const withTheme = appearanceWithTheme(appearanceWithFixedColor(fullAppearance({}), "texto", "#ffffff"), "papel");
  assert.equal(appearanceTheme(withTheme), "papel");
  assert.deepEqual(withTheme.colores_fijos, []);
  assert.equal(appearanceTheme(fullAppearance({})), "hormiga", "without colors, the default one");
  assert.equal(appearanceTheme(appearanceWithFixedColor(withTheme, "acento", "#000001")), undefined);
});

test("typography variables", () => {
  const withEditor = appearanceWithTypography(fullAppearance({}), "editor", { fuente: "serif", tamano: 18 });
  const variables = typographyVariables(withEditor.tipografia);
  assert.match(variables["--editor-font"]!, /serif$/);
  assert.equal(variables["--editor-size"], "18px");
  assert.equal(variables["--editor-size-with-book-font"], "1em", "the chosen size wins over the book one");
  assert.equal(variables["--sidebar-font"], null, "what wasn't chosen is removed");
  const withoutSize = typographyVariables(appearanceWithTypography(withEditor, "editor", { tamano: null }).tipografia);
  assert.equal(withoutSize["--editor-size-with-book-font"], null);
});

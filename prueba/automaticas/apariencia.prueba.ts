// Pruebas automáticas de la apariencia (`src/apariencia.ts`): cuál se ve, fondo de un color o en
// degradado, colores del texto «auto» o fijos, temas y las variables de la tipografía. Se corren
// con `pnpm test`.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aparienciaCompleta,
  aparienciaConColorAutomatico,
  aparienciaConColorFijo,
  aparienciaConDegradado,
  aparienciaConFondoSolido,
  aparienciaConTema,
  aparienciaConTipografia,
  aparienciaQueSeVe,
  degradadoParaEmpezar,
  fondoDeLaVentana,
  temaDeLaApariencia,
  variablesDeLaTipografia,
} from "../../src/apariencia.ts";
import { contrasteEntre } from "../../src/colores.ts";

const deLosAjustes = { colores_elegidos: { acento: "#ff0000" }, fondo_propio: null, colores_fijos: [], tipografia: null };
const deLaCamara = aparienciaCompleta({ colores_elegidos: { acento: "#00ff00" } });

test("se ve la apariencia de la cámara solo si tiene una y se permite", () => {
  assert.equal(aparienciaQueSeVe({ ...deLosAjustes, apariencia_por_camara: false }, deLaCamara).colores_elegidos.acento, "#ff0000");
  assert.equal(aparienciaQueSeVe({ ...deLosAjustes, apariencia_por_camara: true }, deLaCamara).colores_elegidos.acento, "#00ff00");
  assert.equal(aparienciaQueSeVe({ ...deLosAjustes, apariencia_por_camara: true }, null).colores_elegidos.acento, "#ff0000");
  assert.deepEqual(aparienciaQueSeVe({ ...deLosAjustes, apariencia_por_camara: true }, null).tipografia, {});
});

test("un fondo sólido claro cambia el texto que sigue al fondo, pero no el fijo ni las barras", () => {
  const conTextoFijo = aparienciaConColorFijo(aparienciaCompleta({}), "acento", "#123456");
  const clara = aparienciaConFondoSolido(conTextoFijo, { fondo: "#f6f3ec" });
  assert.equal(clara.colores_elegidos.fondo, "#f6f3ec");
  assert.equal(clara.colores_elegidos["fondo-bajo"], undefined, "las barras se eligen aparte");
  assert.ok(contrasteEntre(clara.colores_elegidos.texto, "#f6f3ec") >= 7, "el texto se lee");
  assert.equal(clara.colores_elegidos.acento, "#123456", "el fijo no cambia");
  // Cambiar solo las barras no toca el texto.
  const conBarras = aparienciaConFondoSolido(clara, { "fondo-bajo": "#e0ddd5" });
  assert.equal(conBarras.colores_elegidos.texto, clara.colores_elegidos.texto);
  assert.equal(conBarras.colores_elegidos["fondo-bajo"], "#e0ddd5");
});

test("el degradado es uno u otro con el fondo sólido", () => {
  const base = aparienciaCompleta({ colores_elegidos: { fondo: "#2b2540" } });
  const degradado = degradadoParaEmpezar(base);
  assert.equal(degradado.colores.length, 2);
  const conDegradado = aparienciaConDegradado(base, degradado);
  assert.ok(conDegradado.fondo_propio);
  assert.match(fondoDeLaVentana(conDegradado), /^linear-gradient\(135deg/);
  const deVueltaASolido = aparienciaConFondoSolido(conDegradado, { fondo: conDegradado.colores_elegidos.fondo });
  assert.equal(deVueltaASolido.fondo_propio, null);
  assert.equal(fondoDeLaVentana(deVueltaASolido), conDegradado.colores_elegidos.fondo);
});

test("un color fijo vuelve a seguir al fondo", () => {
  const fija = aparienciaConColorFijo(aparienciaCompleta({ colores_elegidos: { fondo: "#f6f3ec" } }), "texto", "#ffffff");
  assert.deepEqual(fija.colores_fijos, ["texto"]);
  const automatica = aparienciaConColorAutomatico(fija, "texto");
  assert.deepEqual(automatica.colores_fijos, []);
  assert.ok(contrasteEntre(automatica.colores_elegidos.texto, "#f6f3ec") >= 7);
});

test("los temas dejan un fondo sólido sin colores fijos y se reconocen", () => {
  const conTema = aparienciaConTema(aparienciaConColorFijo(aparienciaCompleta({}), "texto", "#ffffff"), "papel");
  assert.equal(temaDeLaApariencia(conTema), "papel");
  assert.deepEqual(conTema.colores_fijos, []);
  assert.equal(temaDeLaApariencia(aparienciaCompleta({})), "hormiga", "sin colores, el de por defecto");
  assert.equal(temaDeLaApariencia(aparienciaConColorFijo(conTema, "acento", "#000001")), undefined);
});

test("variables de la tipografía", () => {
  const conEditor = aparienciaConTipografia(aparienciaCompleta({}), "editor", { fuente: "serif", tamano: 18 });
  const variables = variablesDeLaTipografia(conEditor.tipografia);
  assert.match(variables["--fuente-del-editor"]!, /serif$/);
  assert.equal(variables["--tamano-del-editor"], "18px");
  assert.equal(variables["--tamano-del-editor-con-libro"], "1em", "el tamaño elegido manda sobre el de libro");
  assert.equal(variables["--fuente-de-la-barra"], null, "lo que no se eligió se quita");
  const sinTamano = variablesDeLaTipografia(aparienciaConTipografia(conEditor, "editor", { tamano: null }).tipografia);
  assert.equal(sinTamano["--tamano-del-editor-con-libro"], null);
});

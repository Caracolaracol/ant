// Apariencia de la app (Ajustes → Apariencia): los colores, el fondo y la tipografía, juntos.
// Puede ser una para todo el hormiguero (en `ajustes.json`, de este computador) o, con
// «Cada cámara con su apariencia» (`Ajustes.apariencia_por_camara`), una propia de cada cámara
// (`apariencia` de sus datos en `.ant/`, que viaja con las notas); la cámara que no tiene una
// usa la del hormiguero. `App` aplica la que se ve (`aparienciaQueSeVe` → `aplicarApariencia`).
//
// El fondo es de un color (los colores `fondo` y `fondo-bajo`, elegidos con selectores simples) o
// un degradado (`fondo_propio`: la rueda, hasta tres colores). Nunca los dos: con degradado, las
// barras salen de su primer color. Los colores del texto siguen al fondo para que se lean
// (`paletaParaElFondo`), salvo los que el usuario fijó a mano (`colores_fijos`).
//
// La tipografía elige letra y tamaño para cada parte de la ventana; se aplica con variables CSS
// (`--fuente-del-editor`, `--tamano-de-la-barra`…) que leen `App.css`, `editor/tema.ts` y
// `editor/escritor.ts`. Sin elegir, cada parte usa lo de `App.css` (y el editor, la serif de
// «Letra de libro» si la cámara la tiene).

import type { Ajustes, FondoPropio } from "./settings";
import { COLORES_POR_DEFECTO, TEMAS, aplicarColores, colorDeLaRuedaDe, degradadoDelFondo, paletaParaElFondo, type ColoresPorVariable } from "./colors.ts";

/** Partes de la ventana con su propia letra y tamaño (sus nombres en `language.tsx`). */
export const PARTES_CON_TIPOGRAFIA = ["editor", "titulos", "barra", "estado"] as const;
export type ParteConTipografia = (typeof PARTES_CON_TIPOGRAFIA)[number];

/** Letra (`id` de `FUENTES`) y tamaño en píxeles de una parte; `null` es el de por defecto. */
export interface TipografiaDeUnaParte {
  fuente: string | null;
  tamano: number | null;
}
export type TipografiaDeLaApp = Partial<Record<ParteConTipografia, TipografiaDeUnaParte>>;

/** Letras que se ofrecen, todas del sistema (sin descargar nada). Sus nombres en `language.tsx`. */
export const FUENTES: { id: string; css: string }[] = [
  { id: "mono", css: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace' },
  { id: "sans", css: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
  { id: "redondeada", css: 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif' },
  { id: "serif", css: 'ui-serif, "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif' },
  { id: "maquina", css: '"American Typewriter", "Courier New", Courier, monospace' },
];

/** Tamaños de cada parte cuando no se eligió otro (los de `App.css` y `editor/tema.ts`). */
export const TAMANOS_POR_DEFECTO: Record<ParteConTipografia, number> = { editor: 15, titulos: 22, barra: 13, estado: 12 };
export const TAMANO_MINIMO_DE_LA_LETRA = 9;
export const TAMANO_MAXIMO_DE_LA_LETRA = 40;

/** Variables CSS de la letra y el tamaño de cada parte. */
const VARIABLES_DE_CADA_PARTE: Record<ParteConTipografia, { fuente: string; tamano: string }> = {
  editor: { fuente: "--fuente-del-editor", tamano: "--tamano-del-editor" },
  titulos: { fuente: "--fuente-de-los-titulos", tamano: "--tamano-de-los-titulos" },
  barra: { fuente: "--fuente-de-la-barra", tamano: "--tamano-de-la-barra" },
  estado: { fuente: "--fuente-de-la-barra-de-estado", tamano: "--tamano-de-la-barra-de-estado" },
};

/** Colores que no son el fondo: siguen al fondo salvo que se fijen a mano. */
export const VARIABLES_DEL_TEXTO = ["texto", "tenue", "titulo", "acento", "codigo", "seleccion", "coincidencia"] as const;

/** Todo lo que define cómo se ve la app. Igual en los ajustes y en los datos de una cámara. */
export interface Apariencia {
  colores_elegidos: ColoresPorVariable;
  /** El degradado (o un color de la rueda); `null` es un fondo de un color, el de `colores_elegidos`. */
  fondo_propio: FondoPropio | null;
  /** Colores del texto elegidos a mano, que no cambian con el fondo. */
  colores_fijos: string[];
  tipografia: TipografiaDeLaApp;
}

/** Completa una apariencia leída de un archivo (le pueden faltar campos). */
export const aparienciaCompleta = (apariencia: Partial<Apariencia>): Apariencia => ({
  colores_elegidos: apariencia.colores_elegidos ?? {},
  fondo_propio: apariencia.fondo_propio ?? null,
  colores_fijos: apariencia.colores_fijos ?? [],
  tipografia: apariencia.tipografia ?? {},
});

/** La apariencia de todo el hormiguero, la de los ajustes. */
export const aparienciaDeLosAjustes = (ajustes: Partial<Ajustes>): Apariencia =>
  aparienciaCompleta({ ...ajustes, tipografia: ajustes.tipografia ?? {} });

/** Los cambios de ajustes que guardan una apariencia como la de todo el hormiguero. */
export const ajustesConLaApariencia = (apariencia: Apariencia): Partial<Ajustes> => ({
  colores_elegidos: apariencia.colores_elegidos,
  fondo_propio: apariencia.fondo_propio,
  colores_fijos: apariencia.colores_fijos,
  tipografia: apariencia.tipografia,
});

/** La apariencia que se ve: la de la cámara abierta si tiene una (y se permite), si no la del hormiguero. */
export function aparienciaQueSeVe(ajustes: Partial<Ajustes>, aparienciaDeLaCamara: Partial<Apariencia> | null | undefined): Apariencia {
  return ajustes.apariencia_por_camara && aparienciaDeLaCamara ? aparienciaCompleta(aparienciaDeLaCamara) : aparienciaDeLosAjustes(ajustes);
}

/** El color de una variable en una apariencia: el elegido o el de por defecto. */
export const colorDeLaApariencia = (apariencia: Apariencia, nombreDeLaVariable: string) =>
  apariencia.colores_elegidos[nombreDeLaVariable] ?? COLORES_POR_DEFECTO[nombreDeLaVariable];

/** Si el fondo es un degradado (o un color de la rueda) y no un color sólido. */
export const tieneDegradado = (apariencia: Apariencia) => apariencia.fondo_propio !== null;

/** El fondo de la ventana como valor CSS: el degradado, o el color sólido. */
export const fondoDeLaVentana = (apariencia: Apariencia) =>
  apariencia.fondo_propio && apariencia.fondo_propio.colores.length > 1 ? degradadoDelFondo(apariencia.fondo_propio) : colorDeLaApariencia(apariencia, "fondo");

/** Un fondo sólido visto como fondo de la rueda (de un color), para calcular su paleta. */
const fondoDeUnColor = (color: string): FondoPropio => ({ colores: [colorDeLaRuedaDe(color)], direccion: 135 });

/** La paleta de un fondo sin los colores que el usuario fijó (esos se quedan como están). */
function paletaSinLosFijos(fondoPropio: FondoPropio, apariencia: Apariencia): ColoresPorVariable {
  const paleta = paletaParaElFondo(fondoPropio, apariencia.colores_elegidos);
  for (const nombreDeLaVariable of apariencia.colores_fijos) delete paleta[nombreDeLaVariable];
  return paleta;
}

/**
 * Fondo de un color: la ventana (`fondo`) y las barras (`fondo-bajo`). Si cambia la ventana, los
 * colores del texto que no se fijaron se recalculan para que se lean sobre ella.
 */
export function aparienciaConFondoSolido(apariencia: Apariencia, cambios: { fondo?: string; "fondo-bajo"?: string }): Apariencia {
  const paleta = cambios.fondo ? paletaSinLosFijos(fondoDeUnColor(cambios.fondo), apariencia) : {};
  delete paleta.fondo;
  delete paleta["fondo-bajo"];
  return {
    ...apariencia,
    fondo_propio: null,
    colores_elegidos: { ...apariencia.colores_elegidos, ...paleta, ...cambios },
  };
}

/** Fondo en degradado: las barras salen de su primer color y el texto que no se fijó lo sigue. */
export function aparienciaConDegradado(apariencia: Apariencia, fondoPropio: FondoPropio): Apariencia {
  const paleta = paletaSinLosFijos(fondoPropio, apariencia);
  const colorDelFondo = paletaParaElFondo(fondoPropio, apariencia.colores_elegidos);
  return {
    ...apariencia,
    fondo_propio: fondoPropio,
    colores_elegidos: { ...apariencia.colores_elegidos, ...paleta, fondo: colorDelFondo.fondo, "fondo-bajo": colorDelFondo["fondo-bajo"] },
  };
}

/** El degradado con el que se empieza al pasar de un color a degradado: el fondo y otro, 45° de matiz más allá. */
export function degradadoParaEmpezar(apariencia: Apariencia): FondoPropio {
  const colorDeLaRueda = colorDeLaRuedaDe(colorDeLaApariencia(apariencia, "fondo"));
  // Un fondo gris (sin saturación) no cambiaría al girar el matiz: se le da un poco de color.
  const saturacion = Math.max(colorDeLaRueda.saturacion, 0.35);
  return {
    colores: [{ ...colorDeLaRueda, saturacion }, { ...colorDeLaRueda, saturacion, matiz: (colorDeLaRueda.matiz + 45) % 360 }],
    direccion: 135,
  };
}

/** Un color del texto elegido a mano: queda fijo. */
export const aparienciaConColorFijo = (apariencia: Apariencia, nombreDeLaVariable: string, color: string): Apariencia => ({
  ...apariencia,
  colores_elegidos: { ...apariencia.colores_elegidos, [nombreDeLaVariable]: color },
  colores_fijos: [...apariencia.colores_fijos.filter((nombre) => nombre !== nombreDeLaVariable), nombreDeLaVariable],
});

/** Un color del texto vuelve a seguir al fondo: se recalcula ya con el fondo de ahora. */
export function aparienciaConColorAutomatico(apariencia: Apariencia, nombreDeLaVariable: string): Apariencia {
  const fondo = apariencia.fondo_propio ?? fondoDeUnColor(colorDeLaApariencia(apariencia, "fondo"));
  const paleta = paletaParaElFondo(fondo, apariencia.colores_elegidos);
  return {
    ...apariencia,
    colores_elegidos: { ...apariencia.colores_elegidos, [nombreDeLaVariable]: paleta[nombreDeLaVariable] },
    colores_fijos: apariencia.colores_fijos.filter((nombre) => nombre !== nombreDeLaVariable),
  };
}

/** Un tema listo: todos sus colores, de un color sólido y sin colores fijos. La tipografía queda. */
export function aparienciaConTema(apariencia: Apariencia, idDelTema: string): Apariencia {
  const posicion = TEMAS.findIndex((tema) => tema.id === idDelTema);
  // El primer tema es el de `App.css`: elegirlo deja los colores sin cambios guardados.
  const colores = posicion <= 0 ? {} : { ...TEMAS[posicion].colores };
  return { ...apariencia, colores_elegidos: colores, fondo_propio: null, colores_fijos: [] };
}

/** El tema que coincide con todos los colores que se ven, o `undefined` si se retocó o hay degradado. */
export function temaDeLaApariencia(apariencia: Apariencia): string | undefined {
  if (apariencia.fondo_propio) return undefined;
  return TEMAS.find((tema) => Object.entries(tema.colores).every(([nombre, color]) => colorDeLaApariencia(apariencia, nombre) === color))?.id;
}

/** Cambia la letra o el tamaño de una parte. */
export const aparienciaConTipografia = (apariencia: Apariencia, parte: ParteConTipografia, cambios: Partial<TipografiaDeUnaParte>): Apariencia => ({
  ...apariencia,
  tipografia: {
    ...apariencia.tipografia,
    [parte]: { fuente: null, tamano: null, ...apariencia.tipografia[parte], ...cambios },
  },
});

/** La letra CSS de un `id` de `FUENTES`, o `null` si no es ninguna. */
export const fuenteCss = (idDeLaFuente: string | null | undefined) => FUENTES.find((fuente) => fuente.id === idDeLaFuente)?.css ?? null;

/**
 * Las variables CSS de una tipografía: valor de cada una, o `null` para quitarla (y que se use el
 * de por defecto). El tamaño del editor tiene dos: el normal y el de «Letra de libro», que sin un
 * tamaño elegido agranda la letra (`1.2em`) y con uno elegido usa ese tal cual.
 */
export function variablesDeLaTipografia(tipografia: TipografiaDeLaApp): Record<string, string | null> {
  const variables: Record<string, string | null> = {};
  for (const parte of PARTES_CON_TIPOGRAFIA) {
    const { fuente, tamano } = tipografia[parte] ?? { fuente: null, tamano: null };
    variables[VARIABLES_DE_CADA_PARTE[parte].fuente] = fuenteCss(fuente);
    variables[VARIABLES_DE_CADA_PARTE[parte].tamano] = tamano ? `${tamano}px` : null;
  }
  variables["--tamano-del-editor-con-libro"] = tipografia.editor?.tamano ? "1em" : null;
  return variables;
}

/** Pone la apariencia en la ventana: colores, fondo y tipografía. */
export function aplicarApariencia(apariencia: Apariencia) {
  aplicarColores(apariencia.colores_elegidos, apariencia.fondo_propio);
  const estiloDelDocumento = document.documentElement.style;
  for (const [variable, valor] of Object.entries(variablesDeLaTipografia(apariencia.tipografia))) {
    if (valor) estiloDelDocumento.setProperty(variable, valor);
    else estiloDelDocumento.removeProperty(variable);
  }
}

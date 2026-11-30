// Modo diario desde la interfaz: fechas en formato `AAAA-MM-DD` (el nombre de cada nota diaria),
// el título con que nace cada nota y la llamada a Rust (`src-tauri/src/diario.rs`) que crea la
// carpeta `Daily` y la nota del día si todavía no existen. El diario puede ser de cada cámara (su
// `Daily`) o uno para todo el hormiguero (`Daily` en la raíz, aparte de las cámaras).

import { invoke } from "@tauri-apps/api/core";
import type { EntradaDelArbol } from "./arbolDeCarpetas";

/** Nombre de la carpeta de notas diarias, dentro de la cámara o del hormiguero (igual que en Rust). */
export const NOMBRE_DE_LA_CARPETA_DEL_DIARIO = "Daily";

/** Ruta donde se crearía la carpeta `Daily` dentro de la cámara, con el mismo separador que use su ruta. */
export const rutaDeLaCarpetaDelDiario = (carpetaDeLaCamara: string) =>
  `${carpetaDeLaCamara.replace(/[\\/]+$/, "")}${carpetaDeLaCamara.includes("\\") ? "\\" : "/"}${NOMBRE_DE_LA_CARPETA_DEL_DIARIO}`;

/** Fecha local como `AAAA-MM-DD` (no se usa `toISOString`, que pasa a UTC y puede cambiar el día). */
export function claveDelDia(dia: Date): string {
  const conDosCifras = (numero: number) => String(numero).padStart(2, "0");
  return `${dia.getFullYear()}-${conDosCifras(dia.getMonth() + 1)}-${conDosCifras(dia.getDate())}`;
}

/**
 * Título con que nace la nota de un día, en el idioma de la interfaz (`codigoDeIdioma`):
 * «# Friday, November 20, 2026» o «# Viernes 20 de noviembre de 2026».
 */
function tituloDeLaNotaDelDia(dia: Date, codigoDeIdioma: string): string {
  let fechaEscrita = dia.toLocaleDateString(codigoDeIdioma, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  // En español: «viernes, 20 de noviembre de 2026» → «Viernes 20 de noviembre de 2026».
  if (codigoDeIdioma.startsWith("es")) fechaEscrita = fechaEscrita.charAt(0).toUpperCase() + fechaEscrita.slice(1).replace(",", "");
  return `# ${fechaEscrita}\n\n`;
}

/**
 * Devuelve la ruta de la nota de `dia` en la carpeta `Daily` de `carpetaDondeVaElDiario` (la
 * cámara, o el hormiguero si el diario es uno para todo), creándola si no existe (Rust usa la
 * carpeta `Daily` que ya haya, aunque esté escrita `daily` o `DAILY`).
 */
export const abrirOCrearNotaDelDia = (carpetaDondeVaElDiario: string, dia: Date, codigoDeIdioma: string) =>
  invoke<string>("abrir_o_crear_nota_del_dia", {
    carpetaDeLaCamara: carpetaDondeVaElDiario,
    claveDelDia: claveDelDia(dia),
    textoInicial: tituloDeLaNotaDelDia(dia, codigoDeIdioma),
  });

/** Carpeta `Daily` del primer nivel del árbol, sin importar mayúsculas (`Daily`, `daily`…). */
export const buscarCarpetaDelDiario = (arbolDeLaCamara: EntradaDelArbol[]) =>
  arbolDeLaCamara.find(
    (entrada) => entrada.esCarpeta && entrada.nombre.toLowerCase() === NOMBRE_DE_LA_CARPETA_DEL_DIARIO.toLowerCase(),
  );

/** Días que ya tienen nota, según el árbol de la cámara abierta (`Daily/AAAA-MM-DD.md`). */
export const diasQueTienenNota = (arbolDeLaCamara: EntradaDelArbol[]) =>
  diasConNotaEnLaCarpetaDelDiario(buscarCarpetaDelDiario(arbolDeLaCamara)?.hijos ?? []);

/** Días que ya tienen nota, según lo que hay dentro de la carpeta `Daily` (`AAAA-MM-DD.md`). */
export function diasConNotaEnLaCarpetaDelDiario(entradasDelDiario: EntradaDelArbol[]): Set<string> {
  const dias = new Set<string>();
  for (const entrada of entradasDelDiario) {
    const nombreConFecha = /^(\d{4}-\d{2}-\d{2})\.md$/.exec(entrada.nombre);
    if (nombreConFecha && !entrada.esCarpeta) dias.add(nombreConFecha[1]);
  }
  return dias;
}

/**
 * Diario para todo el hormiguero (`Ajustes.diario_para_todo_el_hormiguero`): su carpeta es `Daily`
 * en la raíz del hormiguero, aparte de las cámaras. Devuelve el nombre con que ya existe entre las
 * carpetas de primer nivel (sin importar mayúsculas, como hace Rust), o `null` si todavía no existe.
 */
export const nombreDeLaCarpetaDelDiarioEnElHormiguero = (carpetasDePrimerNivel: string[]) =>
  carpetasDePrimerNivel.find((nombre) => nombre.toLowerCase() === NOMBRE_DE_LA_CARPETA_DEL_DIARIO.toLowerCase()) ?? null;

/** Si `ruta` es una nota diaria (`…/Daily/AAAA-MM-DD.md`), devuelve su `AAAA-MM-DD`; si no, `null`. */
export function diaDeLaNotaDiaria(ruta: string | null): string | null {
  const rutaConFecha = ruta && /[\\/]Daily[\\/](\d{4}-\d{2}-\d{2})\.md$/i.exec(ruta);
  return rutaConFecha ? rutaConFecha[1] : null;
}

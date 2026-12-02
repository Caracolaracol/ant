// Novedades de Ant para la página «What's new» / «Novedades» del sitio, leídas del
// `CHANGELOG.md` de la raíz del repositorio al compilar. El CHANGELOG es técnico y en inglés (son
// las notas de cada versión en GitHub); bajo el título de cada versión va además un bloque oculto
// con lo mismo en palabras sencillas, en los dos idiomas:
//
//   ## [0.5.3] - 2026-12-02
//
//   <!-- web
//   en: You can keep several notes open at once, as tabs.
//   es: Puedes tener varias notas abiertas a la vez, en pestañas.
//
//   en: …
//   es: …
//   -->
//
// Cada par `en:` / `es:` es una novedad, separada de la siguiente por una línea en blanco; una
// frase larga puede seguir en la línea de abajo. Una versión publicada sin su bloque, o con una
// novedad a la que le falta un idioma, hace fallar la compilación del sitio: así no se olvida.

import changelog from '../../../CHANGELOG.md?raw';
import type { Idioma } from './sitio';

export interface Novedad {
  en: string;
  es: string;
}

export interface VersionDeAnt {
  /** `0.5.3` */
  numero: string;
  /** `2026-12-02` */
  fecha: string;
  novedades: Novedad[];
}

/** Lee del texto de un CHANGELOG las versiones publicadas (sin «Unreleased»), de la más nueva a la más vieja. */
export function leerVersiones(textoDelChangelog: string): VersionDeAnt[] {
  const versiones: VersionDeAnt[] = [];
  const titulosDeVersion = [...textoDelChangelog.matchAll(/^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})$/gm)];
  titulosDeVersion.forEach((titulo, i) => {
    const [, numero, fecha] = titulo;
    const finDeLaSeccion = titulosDeVersion[i + 1]?.index ?? textoDelChangelog.length;
    const seccion = textoDelChangelog.slice(titulo.index! + titulo[0].length, finDeLaSeccion);
    const bloqueWeb = seccion.match(/<!-- web\n([\s\S]*?)-->/);
    if (!bloqueWeb) throw new Error(`CHANGELOG.md: la versión ${numero} no tiene su bloque <!-- web … --> para el sitio`);
    versiones.push({ numero, fecha, novedades: leerNovedades(bloqueWeb[1], numero) });
  });
  return versiones;
}

/** Los pares `en:` / `es:` de un bloque web, separados por líneas en blanco. */
function leerNovedades(bloque: string, numeroDeLaVersion: string): Novedad[] {
  return bloque
    .split(/\n\s*\n/)
    .map((grupo) => grupo.trim())
    .filter((grupo) => grupo !== '')
    .map((grupo) => {
      const textos: Partial<Record<Idioma, string>> = {};
      let idiomaActual: Idioma | null = null;
      for (const linea of grupo.split('\n')) {
        const comienzo = linea.match(/^(en|es):\s*(.*)$/);
        if (comienzo) {
          idiomaActual = comienzo[1] as Idioma;
          textos[idiomaActual] = comienzo[2].trim();
        } else if (idiomaActual) {
          // Una frase larga que sigue en la línea de abajo.
          textos[idiomaActual] = `${textos[idiomaActual]} ${linea.trim()}`;
        }
      }
      if (!textos.en || !textos.es) {
        throw new Error(`CHANGELOG.md: en la versión ${numeroDeLaVersion} hay una novedad sin «en:» o sin «es:»:\n${grupo}`);
      }
      return { en: textos.en, es: textos.es };
    });
}

/** Las versiones de Ant, de la más nueva a la más vieja. */
export const versionesDeAnt = leerVersiones(changelog);

/** Fecha de una versión escrita para leer: «December 2, 2026» o «2 de diciembre de 2026». */
export function fechaParaLeer(fecha: string, idioma: Idioma): string {
  return new Intl.DateTimeFormat(idioma === 'es' ? 'es' : 'en', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${fecha}T00:00:00Z`));
}

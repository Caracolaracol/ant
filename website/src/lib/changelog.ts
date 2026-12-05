// Ant's what's new for the website's «What's new» / «Novedades» page, read at build time from the
// `CHANGELOG.md` at the repository's root. The CHANGELOG is technical and in English (it's each
// version's release notes on GitHub); under each version's heading there's also a hidden block with
// the same in plain words, in both languages:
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
// Each `en:` / `es:` pair is one change, separated from the next by a blank line; a long sentence
// can continue on the line below. A published version without its block, or with a change missing
// a language, makes the website build fail: that way it isn't forgotten.

import changelog from '../../../CHANGELOG.md?raw';
import type { Language } from './site';

export interface ChangelogItem {
  en: string;
  es: string;
}

export interface AntVersion {
  /** `0.5.3` */
  number: string;
  /** `2026-12-02` */
  date: string;
  changes: ChangelogItem[];
}

/** Reads the published versions (without «Unreleased») from a CHANGELOG's text, newest first. */
export function readVersions(changelogText: string): AntVersion[] {
  const versions: AntVersion[] = [];
  const versionTitles = [...changelogText.matchAll(/^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})$/gm)];
  versionTitles.forEach((title, i) => {
    const [, number, date] = title;
    const sectionEnd = versionTitles[i + 1]?.index ?? changelogText.length;
    const section = changelogText.slice(title.index! + title[0].length, sectionEnd);
    const webBlock = section.match(/<!-- web\n([\s\S]*?)-->/);
    if (!webBlock) throw new Error(`CHANGELOG.md: version ${number} has no <!-- web … --> block for the website`);
    versions.push({ number, date, changes: readChangelog(webBlock[1], number) });
  });
  return versions;
}

/** The `en:` / `es:` pairs of a web block, separated by blank lines. */
function readChangelog(block: string, versionNumber: string): ChangelogItem[] {
  return block
    .split(/\n\s*\n/)
    .map((group) => group.trim())
    .filter((group) => group !== '')
    .map((group) => {
      const texts: Partial<Record<Language, string>> = {};
      let currentLanguage: Language | null = null;
      for (const line of group.split('\n')) {
        const beginning = line.match(/^(en|es):\s*(.*)$/);
        if (beginning) {
          currentLanguage = beginning[1] as Language;
          texts[currentLanguage] = beginning[2].trim();
        } else if (currentLanguage) {
          // A long sentence continuing on the line below.
          texts[currentLanguage] = `${texts[currentLanguage]} ${line.trim()}`;
        }
      }
      if (!texts.en || !texts.es) {
        throw new Error(`CHANGELOG.md: version ${versionNumber} has a change without «en:» or «es:»:\n${group}`);
      }
      return { en: texts.en, es: texts.es };
    });
}

/** Ant's versions, newest first. */
export const antVersions = readVersions(changelog);

/** A version's date written to be read: «December 2, 2026» or «2 de diciembre de 2026». */
export function readableDate(date: string, language: Language): string {
  return new Intl.DateTimeFormat(language === 'es' ? 'es' : 'en', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

// Data shared across the website (links), the languages and each page's route in each language.
// The website is in English by default (`/ant/`) and in Spanish under `/ant/es/`.

export const site = {
  name: 'Ant',
  repo: 'https://github.com/Caracolaracol/ant',
  license: 'https://github.com/Caracolaracol/ant/blob/main/LICENSE',
  downloads: 'https://github.com/Caracolaracol/ant/releases/latest',
  changelog: 'https://github.com/Caracolaracol/ant/blob/main/CHANGELOG.md',
  left: 'https://github.com/hundredrabbits/Left',
  hundredRabbits: 'https://100r.co',
  author: 'Agustín Rojas',
  portfolio: 'https://agustinrojasm.vercel.app',
};

export type Language = 'en' | 'es';
export type Section = 'home' | 'docs' | 'changelog';

/** Internal website route with the GitHub Pages base in front. */
export function route(trail = '') {
  return `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${trail.replace(/^\//, '')}`;
}

/** Route of a section in a language (the home page, the documentation or what's new). */
export function routeOf(language: Language, section: Section = 'home') {
  const routes = {
    en: { home: '', docs: 'documentation/', changelog: 'changelog/' },
    es: { home: 'es/', docs: 'es/documentacion/', changelog: 'es/novedades/' },
  };
  return route(routes[language][section]);
}

/** Returns the text in the requested language: `t('Hello', 'Hola')`. */
export const translator = (language: Language) => (en: string, es: string) => (language === 'es' ? es : en);

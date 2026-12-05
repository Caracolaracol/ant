// Astro configuration for Ant's website, published on GitHub Pages at
// https://caracolaracol.github.io/ant/ (that's why `base` is `/ant`). English at the root and
// Spanish under /es/.
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://caracolaracol.github.io',
  base: '/ant',
  trailingSlash: 'always',
  output: 'static',
  // The Spanish documentation lived for a while at /documentacion/; now it lives under /es/.
  redirects: { '/documentacion': '/ant/es/documentacion/' },
});

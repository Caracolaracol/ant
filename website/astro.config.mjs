// Astro configuration for Ant's website, published by GitHub Pages at the root of its custom
// domain. English at / and Spanish under /es/.
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://ant.agustinrojasm.com',
  trailingSlash: 'always',
  output: 'static',
  // The Spanish documentation lived for a while at /documentacion/; now it lives under /es/.
  redirects: { '/documentacion': '/es/documentacion/' },
});

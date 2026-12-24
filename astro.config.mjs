// @ts-check
import { defineConfig } from 'astro/config';

import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  site: 'https://omnimon.com.mx',
  // Stylesheets ship as hashed /_astro/ assets with immutable one-year
  // caching (public/.htaccess) instead of ~35 KB of inline CSS repeated
  // uncacheable in every HTML page (issue #70). Astro's default 'auto'
  // inlines only below its small-size threshold.
  vite: {
    plugins: [tailwindcss()]
  }
});

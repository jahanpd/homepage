import { defineConfig } from 'astro/config';

import tailwindcss from '@tailwindcss/vite';

import react from '@astrojs/react';

import { redirectOldEssays } from './src/lib/redirects.mjs';

// https://astro.build/config
export default defineConfig({
  build: {
    // Example: Generate `page.html` instead of `page/index.html` during build.
    format: 'file'
  },

  // Keep the spaces between inline elements, such as the menu links.
  compressHTML: true,

  site: 'https://www.jcpd.xyz',

  vite: {
    plugins: [tailwindcss()],
  },

  integrations: [react(), redirectOldEssays()],

  redirects: { '/blogmap': '/essays.html' },
});
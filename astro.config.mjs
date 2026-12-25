// @ts-check
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';

export default defineConfig({
  // Override both to deploy somewhere else, e.g. BASE_PATH=/blog/ for a project page.
  site: process.env.SITE_URL || 'https://jiapuliu.github.io',
  base: process.env.BASE_PATH || '/',
  output: 'static',
  trailingSlash: 'always',
  integrations: [sitemap()],
  // Code blocks are deliberately monochrome.
  markdown: { syntaxHighlight: false },
});

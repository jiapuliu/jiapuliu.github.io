// @ts-check
import { satteri } from '@astrojs/markdown-satteri';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { hastPlugins } from './src/lib/markdown.ts';

export default defineConfig({
  // Override both to deploy somewhere else, e.g. BASE_PATH=/blog/ for a project page.
  site: process.env.SITE_URL || 'https://jiapuliu.github.io',
  base: process.env.BASE_PATH || '/',
  output: 'static',
  trailingSlash: 'always',
  integrations: [sitemap()],
  markdown: {
    // Code blocks are deliberately monochrome.
    syntaxHighlight: false,
    processor: satteri({ hastPlugins }),
  },
});

import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { postSchema } from './lib/schema';

// Top-level files only: the file name becomes the URL segment /writing/<name>/.
const writing = defineCollection({
  loader: glob({ base: './src/content/writing', pattern: '*.md' }),
  schema: postSchema,
});

export const collections = { writing };
